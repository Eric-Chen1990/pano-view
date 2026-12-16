import { useFrame, useThree } from "@react-three/fiber";
import {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Quaternion } from "three";
import {
  applyGyroCalibration,
  applyGyroPoseOffset,
  createRelativeCalibration,
  deviceOrientationToQuaternion,
  getScreenOrientationAngle,
  gravityGyroYawOffset,
  gyroFrameShouldContinue,
  gyroHeadingIsReliable,
  gyroPoseAngleDelta,
  gyroSampleShouldWake,
  gyroSensorIntervalSeconds,
  gyroScreenAngleChanged,
  gyroSensorTimestamp,
  posesNearlyEqual,
  quaternionToGyroPose,
  resolveGyroResetView,
  selectGyroReanchorView,
  shouldReanchorGyro,
  shortestGyroYawDelta,
} from "./gyro-orientation";
import type { DeviceOrientationSample } from "./gyro-orientation";
import type { GyroExitMode, GyroMode, GyroPose, GyroTouchMode } from "./gyro-types";
import { ordinaryGyroShouldDrive } from "./gyro-control";
import { PanoEventBusContext } from "./pano-event-bus";
import { PanoramaViewContext } from "./panorama-view-runtime";
import { WebVRRuntimeContext } from "./webvr/host";
import type { PanoViewerState } from "./types";

export type { GyroExitMode, GyroMode, GyroTouchMode } from "./gyro-types";

type DeviceOrientationEventWithCompass = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
};

type DeviceOrientationEventConstructorWithPermission =
  typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<"granted" | "denied">;
  };

let deviceOrientationPermissionState: "unknown" | "granted" | "denied" =
  "unknown";

export type GyroHandle = {
  resetSensor: (yaw?: number, pitch?: number) => void;
  isAvailable: () => boolean;
  isEnabled: () => boolean;
  /**
   * Requests iOS sensor permission. Call this directly from a user gesture
   * before setting `enabled` to true.
   */
  requestPermission: () => Promise<boolean>;
};

export type GyroProps = {
  /** Whether device-orientation control is requested. Defaults to false. */
  enabled?: boolean;
  /** Whether device roll levels the camera. Defaults to true. */
  camroll?: boolean;
  /** Pitch follows gravity by default. Relative mode anchors to the opening pose. */
  mode?: GyroMode;
  /** Whether to follow compass-oriented headings. Defaults to false. */
  absolute?: boolean;
  /** Panorama yaw that represents North, in degrees. Defaults to 0. */
  north?: number;
  /** Sensor smoothing from 0 (none) to 0.99 (strong). Defaults to 0. */
  friction?: number;
  /** How touch dragging combines with gyro movement. Defaults to "full". */
  touchMode?: GyroTouchMode;
  /** Seconds used to blend from the current view when enabling. Defaults to 0.5. */
  softstart?: number;
  /** View to settle on when disabling. Defaults to "level". */
  exitMode?: GyroExitMode;
  /** Seconds used to return the view and level camera roll. Defaults to 0.5. */
  softstop?: number;
  /** Allow capability detection on desktop-class devices. Defaults to false. */
  desktopSupport?: boolean;
  onAvailable?: () => void;
  onUnavailable?: () => void;
  onEnable?: () => void;
  onDisable?: () => void;
  onDenied?: () => void;
};

function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  return (
    /Android|iPad|iPhone|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function finiteOr(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? value! : fallback;
}

function resolveFriction(value: number | undefined): number {
  return Math.min(Math.max(finiteOr(value, 0), 0), 0.99);
}

function resolveTransitionSeconds(value: number | undefined): number {
  return Math.max(finiteOr(value, 0.5), 0);
}

/**
 * Adds device-orientation navigation to the nearest PanoViewer.
 * Sensor access is opt-in and disabled by default.
 */
const GyroRuntime = forwardRef<GyroHandle, GyroProps & { webVR?: boolean; vrEntryYaw?: number }>(function GyroRuntime(
  {
    enabled = false,
    camroll = true,
    mode = "gravity",
    absolute = false,
    north = 0,
    friction = 0,
    touchMode = "full",
    webVR = false,
    vrEntryYaw,
    softstart = 0.5,
    exitMode = "level",
    softstop = 0.5,
    desktopSupport = false,
    onAvailable,
    onUnavailable,
    onEnable,
    onDisable,
    onDenied,
  },
  ref,
) {
  const controlsRef = useContext(PanoramaViewContext);
  const eventBus = useContext(PanoEventBusContext);
  const vr = useContext(WebVRRuntimeContext);
  const vrMode = vr?.mode ?? null;
  const vrHost = vr?.host;
  const pausedForVR = !webVR && !ordinaryGyroShouldDrive(vrMode);
  const { gl, invalidate } = useThree();
  const invalidateRef = useRef(invalidate);
  invalidateRef.current = invalidate;
  const [internallyDisabled, setInternallyDisabled] = useState(false);
  const [available, setAvailableState] = useState(false);
  const availableRef = useRef(false);
  const availabilityReportedRef = useRef<boolean | null>(null);
  const activeRef = useRef(false);
  const permissionRef = useRef(deviceOrientationPermissionState);
  const absoluteEventSourceRef = useRef<"standard" | "absolute" | null>(null);
  const rawQuaternionRef = useRef(new Quaternion());
  const scratchQuaternionRef = useRef(new Quaternion());
  const hasRawQuaternionRef = useRef(false);
  const latestSensorAtRef = useRef<number | null>(null);
  const calibrationRef = useRef(new Quaternion());
  const calibratedQuaternionRef = useRef(new Quaternion());
  const poseOffsetRef = useRef({ yaw: 0, pitch: 0 });
  const pendingHeadingRef = useRef<number | null>(null);
  const compassYawOffsetRef = useRef(0);
  const screenAngleRef = useRef(0);
  const startPoseRef = useRef<GyroPose | null>(null);
  const enabledAtRef = useRef(0);
  const filteredPoseRef = useRef<GyroPose | null>(null);
  const lastAppliedPoseRef = useRef<GyroPose | null>(null);
  const lastSamplePoseRef = useRef<GyroPose | null>(null);
  const lastSampleAtRef = useRef<number | null>(null);
  const lastWakeQuaternionRef = useRef(new Quaternion());
  const hasWakeQuaternionRef = useRef(false);
  const previousYawRef = useRef<number | undefined>(undefined);
  const previousRelativeYawRef = useRef<number | undefined>(undefined);
  const wasPausedForVRRef = useRef(false);
  const gyroOwner = webVR ? "vr" : "ordinary";
  const absoluteRef = useRef(absolute);
  const northRef = useRef(north);
  const beforeEnableRef = useRef<PanoViewerState | null>(null);
  const exitRef = useRef({ requested: false, exitMode, softstop });
  exitRef.current = { requested: !enabled || internallyDisabled, exitMode, softstop };
  absoluteRef.current = absolute;
  northRef.current = north;
  const callbacksRef = useRef({
    onAvailable,
    onUnavailable,
    onEnable,
    onDisable,
    onDenied,
  });
  callbacksRef.current = {
    onAvailable,
    onUnavailable,
    onEnable,
    onDisable,
    onDenied,
  };

  if (!controlsRef) {
    throw new Error("<Gyro> must be rendered inside <PanoViewer>.");
  }

  const emit = useCallback(
    (
      type:
        | "gyroavailable"
        | "gyrounavailable"
        | "gyroenable"
        | "gyrodisable"
        | "gyrodenied",
    ) => {
      eventBus?.emit(type, undefined);
      switch (type) {
        case "gyroavailable":
          callbacksRef.current.onAvailable?.();
          break;
        case "gyrounavailable":
          callbacksRef.current.onUnavailable?.();
          break;
        case "gyroenable":
          callbacksRef.current.onEnable?.();
          break;
        case "gyrodisable":
          callbacksRef.current.onDisable?.();
          break;
        case "gyrodenied":
          callbacksRef.current.onDenied?.();
          break;
        default: {
          const exhaustive: never = type;
          return exhaustive;
        }
      }
    },
    [eventBus],
  );

  const setAvailable = useCallback(
    (nextAvailable: boolean) => {
      availableRef.current = nextAvailable;
      setAvailableState(nextAvailable);
      if (availabilityReportedRef.current === nextAvailable) {
        return;
      }
      availabilityReportedRef.current = nextAvailable;
      emit(nextAvailable ? "gyroavailable" : "gyrounavailable");
    },
    [emit],
  );

  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (!availableRef.current) {
      return false;
    }
    if (typeof DeviceOrientationEvent === "undefined") {
      setAvailable(false);
      return false;
    }
    const constructor =
      DeviceOrientationEvent as DeviceOrientationEventConstructorWithPermission;
    if (typeof constructor.requestPermission !== "function") {
      permissionRef.current = "granted";
      deviceOrientationPermissionState = "granted";
      return true;
    }
    if (
      permissionRef.current === "granted" ||
      deviceOrientationPermissionState === "granted"
    ) {
      permissionRef.current = "granted";
      return true;
    }
    try {
      const result = await constructor.requestPermission();
      permissionRef.current = result;
      deviceOrientationPermissionState = result;
      if (result === "granted") {
        setAvailable(true);
        return true;
      }
    } catch {
      permissionRef.current = "denied";
      deviceOrientationPermissionState = "denied";
    }
    emit("gyrodenied");
    return false;
  }, [emit, setAvailable]);

  const isPausedForVR = useCallback(
    () => webVR
      ? vrHost?.snapshot.mode !== "mobilevr"
      : !ordinaryGyroShouldDrive(vrHost?.snapshot.mode),
    [vrHost, webVR],
  );

  const deactivate = useCallback(() => {
    if (activeRef.current) {
      activeRef.current = false;
      const controls = controlsRef.current;
      const exit = exitRef.current;
      const beforeEnable = beforeEnableRef.current;
      if (controls && gyroOwner === "ordinary" && exit.requested && beforeEnable && !isPausedForVR()) {
        controls.releaseOrdinaryGyro(
          exit.exitMode,
          beforeEnable,
          resolveTransitionSeconds(exit.softstop) * 1000,
        );
      } else {
        controls?.setGyroActive(false, gyroOwner);
      }
      emit("gyrodisable");
    }
    beforeEnableRef.current = null;
    hasRawQuaternionRef.current = false;
    latestSensorAtRef.current = null;
    absoluteEventSourceRef.current = null;
    filteredPoseRef.current = null;
    lastAppliedPoseRef.current = null;
    lastSamplePoseRef.current = null;
    lastSampleAtRef.current = null;
    hasWakeQuaternionRef.current = false;
    previousYawRef.current = undefined;
    previousRelativeYawRef.current = undefined;
  }, [controlsRef, emit, gyroOwner, isPausedForVR]);

  const readDevicePose = useCallback(() => {
    const pose = quaternionToGyroPose(
      rawQuaternionRef.current,
      previousYawRef.current,
    );
    previousYawRef.current = pose.yaw;
    if (absoluteRef.current) {
      pose.yaw += finiteOr(northRef.current, 0);
    }
    return pose;
  }, []);

  const calibrate = useCallback(
    (yaw: number, pitch: number, manual = false) => {
      const followCompass = absoluteRef.current;
      if (mode === "gravity") {
        const rawPose = readDevicePose();
        pendingHeadingRef.current =
          !followCompass && !gyroHeadingIsReliable(rawPose.pitch) ? yaw : null;
        poseOffsetRef.current = {
          yaw: gravityGyroYawOffset(rawPose.yaw, yaw, followCompass && !manual),
          pitch: manual ? pitch - rawPose.pitch : 0,
        };
        return;
      }
      createRelativeCalibration(rawQuaternionRef.current, yaw, pitch, calibrationRef.current);
      compassYawOffsetRef.current = followCompass && manual
        ? shortestGyroYawDelta(readDevicePose().yaw, yaw)
        : 0;
    },
    [mode, readDevicePose],
  );

  const startTracking = useCallback((view: PanoViewerState) => {
    calibrate(mode === "gravity" && webVR ? vrEntryYaw ?? view.yaw : view.yaw, view.pitch);
    startPoseRef.current = { ...view, roll: 0 };
    enabledAtRef.current = performance.now();
    filteredPoseRef.current = null;
    lastAppliedPoseRef.current = null;
    lastSamplePoseRef.current = null;
    lastSampleAtRef.current = null;
    previousRelativeYawRef.current = undefined;
  }, [calibrate, mode, vrEntryYaw, webVR]);

  const resetSensor = useCallback(
    (yaw?: number, pitch?: number) => {
      if (!activeRef.current || !hasRawQuaternionRef.current || isPausedForVR()) {
        return;
      }
      const view = controlsRef.current?.getTargetView();
      const targetYaw = finiteOr(yaw, view?.yaw ?? 0);
      const targetPitch = finiteOr(pitch, view?.pitch ?? 0);
      const reset = resolveGyroResetView(targetYaw, targetPitch);
      calibrate(reset.yaw, reset.pitch, true);
      controlsRef.current?.resetGyroView(reset.yaw, reset.pitch);
      startPoseRef.current = {
        yaw: reset.yaw,
        pitch: reset.pitch,
        roll: 0,
      };
      enabledAtRef.current = performance.now();
      filteredPoseRef.current = null;
      lastSamplePoseRef.current = null;
      lastSampleAtRef.current = null;
    },
    [calibrate, controlsRef, isPausedForVR],
  );

  useImperativeHandle(
    ref,
    () => ({
      resetSensor,
      isAvailable: () => availableRef.current,
      isEnabled: () => activeRef.current,
      requestPermission,
    }),
    [requestPermission, resetSensor],
  );

  useEffect(() => {
    if (!enabled) {
      setInternallyDisabled(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled && !internallyDisabled && !webVR && !isPausedForVR()) {
      controlsRef.current?.cancelGyroReturn();
    }
  }, [controlsRef, enabled, internallyDisabled, isPausedForVR, webVR]);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      window.isSecureContext &&
      typeof DeviceOrientationEvent !== "undefined" &&
      (desktopSupport || isMobileDevice());
    setAvailable(supported);
  }, [desktopSupport, setAvailable]);

  useEffect(() => {
    if (!webVR) controlsRef.current?.setGyroTouchMode(touchMode);
  }, [controlsRef, touchMode, webVR]);

  useEffect(() => {
    if (!enabled || internallyDisabled || touchMode !== "disablegyro") {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" && !isPausedForVR()) {
        setInternallyDisabled(true);
      }
    };
    gl.domElement.addEventListener("pointerdown", onPointerDown);
    return () => {
      gl.domElement.removeEventListener("pointerdown", onPointerDown);
    };
  }, [enabled, gl, internallyDisabled, isPausedForVR, touchMode]);

  useEffect(() => {
    if (!enabled || internallyDisabled || !available) {
      deactivate();
      return;
    }

    let disposed = false;
    const onOrientation = (event: DeviceOrientationEvent) => {
      if (
        disposed ||
        event.alpha === null ||
        event.beta === null ||
        event.gamma === null ||
        !Number.isFinite(event.alpha) ||
        !Number.isFinite(event.beta) ||
        !Number.isFinite(event.gamma)
      ) {
        return;
      }
      const compassEvent = event as DeviceOrientationEventWithCompass;
      const hasCompassHeading = Number.isFinite(
        compassEvent.webkitCompassHeading,
      );
      if (absolute) {
        const eventSource =
          event.type === "deviceorientationabsolute" ? "absolute" : "standard";
        if (
          eventSource === "standard" &&
          event.absolute !== true &&
          !hasCompassHeading
        ) {
          return;
        }
        if (
          absoluteEventSourceRef.current !== null &&
          absoluteEventSourceRef.current !== eventSource
        ) {
          return;
        }
        absoluteEventSourceRef.current = eventSource;
      }
      const sample: DeviceOrientationSample = {
        alpha: event.alpha,
        beta: event.beta,
        gamma: event.gamma,
        compassHeading:
          absolute && hasCompassHeading
            ? compassEvent.webkitCompassHeading
            : undefined,
      };
      const screenAngle = getScreenOrientationAngle();
      if (gyroScreenAngleChanged(screenAngleRef.current, screenAngle)) {
        // Screen rotation changes the camera basis in a single sample.
        screenAngleRef.current = screenAngle;
        lastSamplePoseRef.current = null;
        lastSampleAtRef.current = null;
        filteredPoseRef.current = null;
      }
      deviceOrientationToQuaternion(
        sample,
        screenAngleRef.current,
        scratchQuaternionRef.current,
      );
      const wake = gyroSampleShouldWake(
        hasWakeQuaternionRef.current ? lastWakeQuaternionRef.current : null,
        scratchQuaternionRef.current,
      );
      rawQuaternionRef.current.copy(scratchQuaternionRef.current);
      latestSensorAtRef.current = gyroSensorTimestamp(event.timeStamp, performance.now());
      hasRawQuaternionRef.current = true;
      if (wake) {
        lastWakeQuaternionRef.current.copy(scratchQuaternionRef.current);
        hasWakeQuaternionRef.current = true;
        if (!isPausedForVR()) invalidateRef.current();
      }
      if (!activeRef.current && !isPausedForVR()) {
        const view = controlsRef.current?.getView() ?? {
          yaw: 0,
          pitch: 0,
          fov: 75,
        };
        beforeEnableRef.current = view;
        startTracking(view);
        activeRef.current = true;
        controlsRef.current?.setGyroActive(true, gyroOwner);
        invalidateRef.current();
        emit("gyroenable");
      }
    };
    const onScreenOrientation = () => {
      const screenAngle = getScreenOrientationAngle();
      if (!gyroScreenAngleChanged(screenAngleRef.current, screenAngle)) {
        return;
      }
      // Ordinary Gyro updates the angle before the next sensor sample, so the
      // discontinuity check must drop the previous basis here.
      screenAngleRef.current = screenAngle;
      lastSamplePoseRef.current = null;
      lastSampleAtRef.current = null;
      filteredPoseRef.current = null;
    };

    onScreenOrientation();
    void requestPermission().then((granted) => {
      if (!granted || disposed) {
        return;
      }
      onScreenOrientation();
      window.addEventListener("deviceorientation", onOrientation);
      if (absolute) {
        window.addEventListener(
          "deviceorientationabsolute",
          onOrientation as EventListener,
        );
      }
      if (!webVR) {
        window.screen.orientation?.addEventListener(
          "change",
          onScreenOrientation,
        );
        window.addEventListener("orientationchange", onScreenOrientation);
      }
    });

    return () => {
      disposed = true;
      window.removeEventListener("deviceorientation", onOrientation);
      if (absolute) {
        window.removeEventListener(
          "deviceorientationabsolute",
          onOrientation as EventListener,
        );
      }
      if (!webVR) {
        window.screen.orientation?.removeEventListener(
          "change",
          onScreenOrientation,
        );
        window.removeEventListener("orientationchange", onScreenOrientation);
      }
      deactivate();
    };
  }, [
    absolute,
    available,
    controlsRef,
    deactivate,
    emit,
    enabled,
    internallyDisabled,
    gyroOwner,
    isPausedForVR,
    requestPermission,
    startTracking,
    webVR,
  ]);

  useEffect(() => {
    const wasPaused = wasPausedForVRRef.current;
    wasPausedForVRRef.current = pausedForVR;
    if (webVR || !wasPaused || pausedForVR || !activeRef.current) {
      return;
    }
    const controls = controlsRef.current;
    if (!controls) return;
    const view = controls.getView();
    controls.setGyroActive(true, "ordinary");
    controls.resetGyroView(view.yaw, view.pitch);
    startTracking(view);
    invalidateRef.current();
  }, [controlsRef, pausedForVR, startTracking, webVR]);

  const readTargetPose = (): GyroPose => {
    if (mode === "gravity") {
      const pose = readDevicePose();
      const heading = pendingHeadingRef.current;
      if (heading !== null) {
        if (!gyroHeadingIsReliable(pose.pitch)) {
          return { ...pose, yaw: heading, pitch: pose.pitch + poseOffsetRef.current.pitch };
        }
        poseOffsetRef.current.yaw = shortestGyroYawDelta(pose.yaw, heading);
        pendingHeadingRef.current = null;
      }
      return applyGyroPoseOffset(pose, poseOffsetRef.current);
    }
    const pose = applyGyroCalibration(
      rawQuaternionRef.current,
      calibrationRef.current,
      calibratedQuaternionRef.current,
      previousRelativeYawRef.current,
    );
    previousRelativeYawRef.current = pose.yaw;
    if (absolute) pose.yaw = readDevicePose().yaw + compassYawOffsetRef.current;
    return pose;
  };

  useFrame((state, deltaSeconds) => {
    if (isPausedForVR() || wasPausedForVRRef.current || !activeRef.current || !hasRawQuaternionRef.current) {
      return;
    }

    let targetPose = readTargetPose();
    if (!camroll) {
      targetPose.roll = 0;
    }

    const sampleAt = latestSensorAtRef.current;
    const previousSample = lastSamplePoseRef.current;
    const sampleInterval = gyroSensorIntervalSeconds(lastSampleAtRef.current, sampleAt);
    if (previousSample && sampleInterval !== null) {
      const angleDelta = mode === "gravity"
        ? Math.abs(shortestGyroYawDelta(previousSample.yaw, targetPose.yaw))
        : gyroPoseAngleDelta(previousSample, targetPose);
      if (!absolute && shouldReanchorGyro(angleDelta, sampleInterval)) {
        const anchor = selectGyroReanchorView(previousSample);
        if (mode === "relative") {
          calibrate(anchor.yaw, anchor.pitch);
        } else {
          poseOffsetRef.current.yaw += shortestGyroYawDelta(targetPose.yaw, anchor.yaw);
        }
        targetPose = readTargetPose();
        if (!camroll) {
          targetPose.roll = 0;
        }
        if (!webVR) {
          filteredPoseRef.current = {
            yaw: anchor.yaw,
            pitch: targetPose.pitch,
            roll: targetPose.roll,
          };
        }
      }
    }
    if (sampleAt !== null && (lastSampleAtRef.current === null || sampleInterval !== null)) {
      lastSamplePoseRef.current = { ...targetPose };
      lastSampleAtRef.current = sampleAt;
    }

    const softstartMs = resolveTransitionSeconds(softstart) * 1000;
    const startPose = startPoseRef.current;
    if (startPose && softstartMs > 0) {
      const progress = Math.min(
        Math.max((performance.now() - enabledAtRef.current) / softstartMs, 0),
        1,
      );
      targetPose = {
        yaw:
          startPose.yaw +
          shortestGyroYawDelta(startPose.yaw, targetPose.yaw) * progress,
        pitch: startPose.pitch + (targetPose.pitch - startPose.pitch) * progress,
        roll:
          startPose.roll +
          shortestGyroYawDelta(startPose.roll, targetPose.roll) * progress,
      };
      if (progress === 1) {
        startPoseRef.current = null;
      }
    }

    const previous = filteredPoseRef.current;
    const retention = resolveFriction(friction);
    const follow =
      retention === 0 ? 1 : 1 - Math.pow(retention, deltaSeconds * 60);
    const filteredPose = previous
      ? {
          yaw:
            previous.yaw +
            shortestGyroYawDelta(previous.yaw, targetPose.yaw) * follow,
          pitch: previous.pitch + (targetPose.pitch - previous.pitch) * follow,
          roll:
            previous.roll +
            shortestGyroYawDelta(previous.roll, targetPose.roll) * follow,
        }
      : targetPose;
    filteredPoseRef.current = filteredPose;

    if (!controlsRef.current?.isInteractionLocked()) {
      const lastApplied = lastAppliedPoseRef.current;
      if (!lastApplied || !posesNearlyEqual(lastApplied, filteredPose)) {
        lastAppliedPoseRef.current = { ...filteredPose };
        controlsRef.current?.setGyroPose(filteredPose);
      }
    }
    const softstartActive =
      startPoseRef.current !== null && resolveTransitionSeconds(softstart) > 0;
    if (gyroFrameShouldContinue(filteredPose, targetPose, softstartActive)) {
      state.invalidate();
    }
  }, -1);

  return null;
});

export const Gyro = forwardRef<GyroHandle, GyroProps>(function Gyro(props, ref) {
  return <GyroRuntime {...props} ref={ref} />;
});

// WebVR owns its touch policy for the session; the ordinary Gyro keeps its own.
export const WebVRGyro = forwardRef<GyroHandle, GyroProps & { vrEntryYaw?: number }>(function WebVRGyro(props, ref) {
  return <GyroRuntime {...props} ref={ref} webVR />;
});
