import { SpatialHostContext } from "./spatial/host";
import { PANORAMA_CAMERA_FRAME_PRIORITY } from "./frame-priority";
import {
  DRAG_INERTIA_DAMPING, WHEEL_ZOOM_INERTIA_DAMPING, WHEEL_ZOOM_INERTIA_GAIN,
  resolveFollowDamping, resolveInertiaDamping, resolveInertiaStrength,
} from "./drag-motion";
import { advanceRotationBrake, fovToZoom, pendingRotationTravel, ROTATION_BRAKE_SECONDS, stepCoast, zoomToFov } from "./panorama-motion";
import {
  applyLimitedYawDelta,
  clampViewAxis,
  constrainViewYaw,
  limitedYawDelta,
  parseViewLimits,
  resolveViewLimits,
  type PanoViewLimits,
} from "./view-limits";
import { containEquirectView, verticalFovFromHorizontal } from "../../../shared/equirect-coverage";
import { commitViewProjection } from "./projection/architectural";
import { PanoramaProjectionContext } from "./projection/host";
import {
  recordResizeFovState,
  resolveResizeFov,
  resolveResizeFovMode,
  type ResizeFovState,
} from "./resize-fov";
import { WebVRRuntimeContext } from "./webvr/host";
import { useFrame, useThree } from "@react-three/fiber";
import { useXR } from "@react-three/xr";
import {
  createContext,
  useContext,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import type { RefObject } from "react";
import { Euler, MathUtils, PerspectiveCamera } from "three";
import {
  reclaimGyroOffsets,
  reduceGyroPitchOffset,
  resolveGyroExitView,
  resolveGyroResetView,
  shortestGyroYawDelta,
} from "./gyro-orientation";
import {
  createGyroControlClaims,
  gyroViewIsControlled,
  setGyroControlClaim,
  type GyroControlOwner,
} from "./gyro-control";
import type { GyroExitMode, GyroPose, GyroTouchMode } from "./gyro-types";
import { GYRO_POSE_EPSILON } from "./gyro-types";
import type { PanoEventBus } from "./pano-event-bus";
import type {
  PanoramaControlsOptions,
  PanoViewLookToOptions,
  PanoViewNavigationDefaults,
  PanoViewNavigationOptions,
  PanoViewNavigationResult,
  PanoViewerState,
  SetPanoViewerOptions,
} from "./types";
import type { HotspotPosition } from "./hotspot/types";
import { LittlePlanetIntroContext } from "./little-planet/host";
import {
  prefersReducedMotion,
  resolveNavigationPlan,
  sampleNavigationFov,
  sampleNavigationProgress,
  type NavigationProfile,
} from "./view-navigation";

function alignCameraToRenderer(
  camera: PerspectiveCamera,
  renderer: { coordinateSystem?: PerspectiveCamera["coordinateSystem"] },
) {
  if (renderer.coordinateSystem !== undefined && camera.coordinateSystem !== renderer.coordinateSystem) {
    camera.coordinateSystem = renderer.coordinateSystem;
  }
}

const MAX_PITCH = 90;
const BOUNCE_OVERSHOOT_PITCH = 12;
const BOUNCE_OVERSHOOT_FOV_RATIO = 0.15;
const DEFAULT_ZOOM_INERTIA_DAMPING = 12;
const DEFAULT_ROTATE_DAMPING = 14;
const DEFAULT_ZOOM_DAMPING = 16;
const PRECISE_ZOOM_DAMPING = 48;
const DEFAULT_FRICTION_STOP = 0.01;
const VIEW_SETTLE_EPSILON = 0.001;
/** Cap demand-mode wake deltas so the first frame after idle does not jump. */
const MAX_FRAME_DELTA_SECONDS = 1 / 30;

export type ApplyViewDeltaOptions = {
  zoomEvent?: WheelEvent | PointerEvent;
  pinch?: { id: object; clientX: number; clientY: number };
  /** A relative change in log magnification, with optional wheel tuning. */
  gestureZoom?: { delta: number; precision?: number; fovCap?: number };
  /**
   * Yaw and pitch speed in degrees per second to keep after this update.
   * A released drag uses this so inertia follows the pointer, not the short
   * display filter. Ignored while gyro is controlling the view.
   */
  velocity?: { yaw: number; pitch: number; stopSpeed: number };
  /** Absolute rotation relative to the rendered pose at drag start. */
  pointerOrigin?: PanoViewerState;
  /** Input channel applying the delta. */
  source?: "mouse" | "touch" | "keyboard";
};

export type PortalZoomInput = {
  event: WheelEvent | PointerEvent;
  gesture: object;
  focus: { clientX: number; clientY: number };
  originCamera?: PerspectiveCamera;
  at: number;
  amount: number;
  speed: number;
  zoomingIn: boolean;
  continuedAtLimit: boolean;
};

/** Why AutoRotate is waiting before it may start or resume. */
export type AutoRotateHoldReason = "user" | "navigation";

export type AutoRotateHold = {
  at: number;
  reason: AutoRotateHoldReason;
};

export type PanoramaViewRuntimeHandle = {
  getView: () => PanoViewerState;
  getPointerDragState: () => { revision: number; anchored: boolean; brakeStep?: { yaw: number; pitch: number } };
  /** Internal scene override, applied before the incoming initial view. */
  setSceneViewLimits: (limits: PanoViewLimits | undefined) => void;
  /**
   * Scene landing view used by AutoRotate FOV restore. Falls back to the
   * viewer initial view when cleared.
   */
  setSceneInitialView: (view: Partial<PanoViewerState> | undefined) => void;
  constrainSceneView: (view: PanoViewerState, sceneLimits?: PanoViewLimits) => PanoViewerState;
  /** Target view used by drag/zoom input before camera smoothing. */
  getTargetView: () => PanoViewerState;
  getPortalZoomInput: () => PortalZoomInput | null;
  consumePortalZoom: (input: PortalZoomInput) => void;
  endPortalPinch: (id: object, cancelled: boolean) => void;
  aimPortalZoom: (position: HotspotPosition, amount: number) => void;
  setView: (
    view: Partial<PanoViewerState>,
    options?: SetPanoViewerOptions,
  ) => void;
  reset: () => void;
  lookTo: (
    position: HotspotPosition,
    options?: PanoViewLookToOptions,
  ) => Promise<PanoViewNavigationResult>;
  moveTo: (
    position: HotspotPosition,
    options?: PanoViewNavigationOptions,
  ) => Promise<PanoViewNavigationResult>;
  zoomTo: (
    fov: number,
    options?: Omit<PanoViewNavigationOptions, "shortestPath">,
  ) => Promise<PanoViewNavigationResult>;
  /**
   * Adjusts the target view by relative deltas without snapping the current
   * view. Returns false while an interaction lock is held.
   */
  applyViewDelta: (
    delta: Partial<PanoViewerState>,
    options?: ApplyViewDeltaOptions,
  ) => boolean;
  /** Marks whether keyboard navigation is currently driving the view. */
  setKeyboardActive: (active: boolean) => void;
  /** Marks whether mouse or touch input is currently driving the view. */
  setPointerActive: (
    source: "mouse" | "touch",
    active: boolean,
    options?: { cancelled?: boolean; zoomVelocity?: number; brakeOnRegrab?: boolean },
  ) => void;
  /** Whether an interaction lock or the opening animation blocks view input. */
  isInteractionLocked: () => boolean;
  /**
   * True while pointer/keyboard input, post-drag inertia, or an interaction
   * lock is active. Used by idle timers and AutoRotate pause logic.
   */
  isUserInteracting: () => boolean;
  isPointerMotion: () => boolean;
  lastAutoRotationAt: () => number;
  /** Records a user interaction that pauses AutoRotate until resumeDelay. */
  markUserInteraction: () => void;
  /** Latest AutoRotate hold caused by user input or a completed navigation. */
  getRotationHold: () => AutoRotateHold | null;
  /** Enables or disables device-orientation control for one owner. */
  setGyroActive: (active: boolean, owner?: GyroControlOwner) => void;
  releaseOrdinaryGyro: (mode: GyroExitMode, beforeEnable: PanoViewerState, duration: number) => void;
  cancelGyroReturn: () => void;
  /** Updates the latest device-orientation pose. */
  setGyroPose: (pose: GyroPose) => void;
  /** Drops touch offset and shows the requested yaw and pitch. */
  resetGyroView: (yaw: number, pitch: number) => void;
  /** Configures how pointer deltas combine with the gyro pose. */
  setGyroTouchMode: (mode: GyroTouchMode) => void;
  setWebVRTouchMode: (mode: GyroTouchMode | null) => void;
  applyAutoRotation: (delta: { yaw: number; fov?: number }) => boolean;
  /**
   * Constrained scene or viewer initial view used by AutoRotate FOV restore.
   * Scene overrides take precedence; reset() still uses the viewer initial view.
   */
  getInitialView: () => PanoViewerState;
  acquireInteractionLock: (options?: { freezeView?: boolean }) => () => void;
};

export const PanoramaViewContext = createContext<
  RefObject<PanoramaViewRuntimeHandle | null> | null
>(null);

type ActiveNavigation = {
  from: PanoViewerState;
  target: PanoViewerState;
  yawDelta: number;
  startedAt: number;
  duration: number;
  peakFov: number | null;
  profile: NavigationProfile;
  gyroReturnRoll?: number;
  resolve: (result: PanoViewNavigationResult) => void;
};

type PanoramaViewRuntimeProps = {
  initialView: PanoViewerState;
  resumeView: RefObject<PanoViewerState | null>;
  viewLimits?: PanoViewLimits;
  minFov: number;
  maxFov: number;
  navigation?: PanoViewNavigationDefaults;
  options: PanoramaControlsOptions;
  eventBus: PanoEventBus;
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeYaw(yaw: number): number {
  return MathUtils.euclideanModulo(yaw + 180, 360) - 180;
}

function shortestYawDelta(from: number, to: number): number {
  return normalizeYaw(to - from);
}

function dampingFactor(damping: number, deltaSeconds: number): number {
  return damping === 0 ? 1 : 1 - Math.exp(-damping * deltaSeconds);
}

function resolveFrictionStop(value: number | undefined): number {
  return Number.isFinite(value) && value! >= 0 ? value! : DEFAULT_FRICTION_STOP;
}

function viewsEqual(a: PanoViewerState, b: PanoViewerState): boolean {
  return a.yaw === b.yaw && a.pitch === b.pitch && a.fov === b.fov;
}

type RotationBrake = {
  yawDirection: number;
  pitchDirection: number;
  travel: number;
  velocity: number;
  startedAt: number;
  elapsed: number;
};

/**
 * Internal canvas host for view following, inertia, and interaction locks.
 * Not part of the public API — input is provided by Mouse/Touch/Keyboard.
 */
export const PanoramaViewRuntime = forwardRef<
  PanoramaViewRuntimeHandle,
  PanoramaViewRuntimeProps
>(function PanoramaViewRuntime(
  {
    initialView,
    resumeView,
    viewLimits,
    minFov,
    maxFov,
    navigation,
    options,
    eventBus,
  },
  ref,
) {
  const { camera, gl, invalidate, size } = useThree();
  const invalidateRef = useRef(invalidate);
  invalidateRef.current = invalidate;
  const xrSession = useXR((state) => state.session);
  const projection = useContext(PanoramaProjectionContext);
  const vr = useContext(WebVRRuntimeContext);
  const horizontalApplied = useRef(false);
  const resizeFovState = useRef<ResizeFovState | null>(null);
  const resizeFovSize = useRef({ width: 0, height: 0 });
  const projectionSeen = useRef(0);
  const xrSessionRef = useRef(xrSession);
  const pointerRevisionRef = useRef(0);
  const restoredView = useRef(resumeView.current);
  const initialViewOnMount = useRef(initialView);
  const viewRef = useRef<PanoViewerState>({ ...(restoredView.current ?? initialView) });
  const targetViewRef = useRef<PanoViewerState>({ ...viewRef.current });
  const initialViewRef = useRef<PanoViewerState>({ ...initialView });
  const sceneInitialViewRef = useRef<Partial<PanoViewerState> | undefined>(
    undefined,
  );
  const rotationHoldRef = useRef<AutoRotateHold | null>(null);
  const yawVelocityRef = useRef(0);
  const pitchVelocityRef = useRef(0);
  const rotationStopSpeedRef = useRef(0);
  const rotationCoastAtRef = useRef<number | null>(null);
  const lastRotationStepAtRef = useRef(0);
  const rotationBrakeRef = useRef<RotationBrake | null>(null);
  const zoomVelocityRef = useRef(0);
  const zoomCoastAtRef = useRef<number | null>(null);
  const gestureZoomRef = useRef<{ wheel: boolean; direction: number; precision: number } | null>(null);
  const dirtyRef = useRef(true);
  const settledRef = useRef(false);
  const interactingRef = useRef(false);
  const mouseActiveRef = useRef(false);
  const touchActiveRef = useRef(false);
  const spatialHost = useContext(SpatialHostContext);
  const introHost = useContext(LittlePlanetIntroContext);
  const introRef = useRef(introHost);
  introRef.current = introHost;
  const interactionLockCountRef = useRef(0);
  const autoRotationAtRef = useRef(-Infinity);
  const portalZoomInput = useRef<PortalZoomInput | null>(null);
  const wheelGesture = useRef<{ id: object; at: number } | null>(null);
  const consumedPortalGesture = useRef<object | null>(null);
  const endedPinch = useRef<object | null>(null);
  const keyboardActiveRef = useRef(false);
  const gyroClaimsRef = useRef(createGyroControlClaims());
  const gyroActiveRef = useRef(false);
  /** True only after a real device pose was applied; fake VR stays on rotateDamping. */
  const gyroPoseDrivingRef = useRef(false);
  const gyroPoseRef = useRef<GyroPose>({ yaw: 0, pitch: 0, roll: 0 });
  const gyroOffsetRef = useRef({ yaw: 0, pitch: 0 });
  const gyroTouchModeRef = useRef<GyroTouchMode>("full");
  const webVRTouchModeRef = useRef<GyroTouchMode | null>(null);
  const cameraRollRef = useRef(0);
  const optionsRef = useRef(options);
  const eventBusRef = useRef(eventBus);
  const lastEmittedViewRef = useRef<PanoViewerState | null>(null);
  const eulerRef = useRef(new Euler(0, 0, 0, "YXZ"));
  const xrEulerRef = useRef(new Euler(0, 0, 0, "YXZ"));
  const baseLimitsRef = useRef(viewLimits);
  const sceneLimitsRef = useRef<PanoViewLimits | undefined>(undefined);
  const legacyFovRef = useRef({ minFov, maxFov });
  const limitsRef = useRef(resolveViewLimits(viewLimits, undefined, minFov, maxFov));
  const activeNavigationRef = useRef<ActiveNavigation | null>(null);
  const navigationDefaultsRef = useRef(navigation);

  optionsRef.current = options;
  eventBusRef.current = eventBus;
  xrSessionRef.current = xrSession;
  baseLimitsRef.current = viewLimits;
  legacyFovRef.current = { minFov, maxFov };
  navigationDefaultsRef.current = navigation;

  const hasInertia = () =>
    yawVelocityRef.current !== 0 ||
    pitchVelocityRef.current !== 0 ||
    zoomVelocityRef.current !== 0;

  const isIntroInputLocked = () => introRef.current?.isInputLocked() === true;
  const isInteractionLocked = () => interactionLockCountRef.current > 0 || isIntroInputLocked();

  const isUserInteracting = () =>
    mouseActiveRef.current ||
    touchActiveRef.current ||
    keyboardActiveRef.current ||
    gyroActiveRef.current ||
    interactionLockCountRef.current > 0 ||
    xrSessionRef.current != null ||
    activeNavigationRef.current != null ||
    introRef.current?.isPlaying() === true ||
    hasInertia() || Boolean(spatialHost?.mode && spatialHost.surfaces.size);

  const markUserInteraction = () => {
    rotationHoldRef.current = {
      at: performance.now(),
      reason: "user",
    };
  };

  const markNavigationHold = () => {
    rotationHoldRef.current = {
      at: performance.now(),
      reason: "navigation",
    };
  };

  const syncInteracting = () => {
    interactingRef.current = mouseActiveRef.current || touchActiveRef.current;
  };

  const hardConstrainView = (
    view: Partial<PanoViewerState>,
    current: PanoViewerState = targetViewRef.current,
    limits = limitsRef.current,
  ): PanoViewerState => {
    return {
      yaw: constrainViewYaw(Number.isFinite(view.yaw) ? view.yaw! : current.yaw, limits.yaw),
      pitch: clampViewAxis(Number.isFinite(view.pitch) ? view.pitch! : current.pitch, limits.pitch),
      fov: clampViewAxis(Number.isFinite(view.fov) ? view.fov! : current.fov, limits.fov),
    };
  };

  const softConstrainView = (
    view: Partial<PanoViewerState>,
    current: PanoViewerState = targetViewRef.current,
  ): PanoViewerState => {
    const constrained = hardConstrainView(view, current);
    if (optionsRef.current.bouncingLimits !== true || !interactingRef.current)
      return constrained;
    const limits = limitsRef.current;
    const fovOvershoot = Math.max(limits.fov.max - limits.fov.min, 1) * BOUNCE_OVERSHOOT_FOV_RATIO;
    return {
      yaw: constrained.yaw,
      pitch: limits.hardPitch ? constrained.pitch : clamp(
        view.pitch ?? current.pitch,
        -MAX_PITCH - BOUNCE_OVERSHOOT_PITCH,
        MAX_PITCH + BOUNCE_OVERSHOOT_PITCH,
      ),
      fov: limits.hardFov ? constrained.fov : clamp(
        view.fov ?? current.fov,
        Math.max(1, limits.fov.min - fovOvershoot),
        Math.min(179, limits.fov.max + fovOvershoot),
      ),
    };
  };

  const stopVelocity = () => {
    yawVelocityRef.current = 0;
    pitchVelocityRef.current = 0;
    zoomVelocityRef.current = 0;
    rotationCoastAtRef.current = zoomCoastAtRef.current = null;
    rotationBrakeRef.current = null;
  };

  const applyRotationTravel = (yawTravel: number, pitchTravel: number) => {
    const from = viewRef.current;
    const limits = limitsRef.current;
    const yaw = applyLimitedYawDelta(from.yaw, yawTravel, limits.yaw);
    const pitch = clampViewAxis(from.pitch + pitchTravel, limits.pitch);
    viewRef.current = { ...from, yaw, pitch };
    targetViewRef.current = { ...targetViewRef.current, yaw, pitch };
    return {
      yawClipped: Math.abs(limitedYawDelta(from.yaw, yaw, limits.yaw) - yawTravel) > 1e-8,
      pitchClipped: Math.abs(pitch - from.pitch - pitchTravel) > 1e-8,
    };
  };

  const interruptMotion = () => {
    const needsFrame = !settledRef.current || hasInertia() || !viewsEqual(targetViewRef.current, viewRef.current);
    stopVelocity();
    gestureZoomRef.current = null;
    portalZoomInput.current = null;
    wheelGesture.current = null;
    targetViewRef.current = gyroActiveRef.current
      ? { ...targetViewRef.current, fov: viewRef.current.fov }
      : { ...viewRef.current };
    if (needsFrame) markDirty();
  };

  const rebaseResizeFov = (verticalFov: number, width = resizeFovSize.current.width, height = resizeFovSize.current.height) => {
    const settings = projection?.settings.current;
    const enabled = settings?.mode === "perspective" || settings?.mode === undefined;
    resizeFovState.current = enabled
      ? recordResizeFovState(resolveResizeFovMode(settings?.resizeFov), width, height, verticalFov)
      : null;
  };

  const cancelNavigation = () => {
    const navigation = activeNavigationRef.current;
    if (!navigation) {
      return;
    }
    activeNavigationRef.current = null;
    if (navigation.gyroReturnRoll !== undefined) {
      cameraRollRef.current = 0;
      targetViewRef.current = { ...viewRef.current };
      markUserInteraction();
      markDirty();
    }
    rebaseResizeFov(viewRef.current.fov);
    navigation.resolve({ status: "cancelled" });
  };

  const markDirty = () => {
    dirtyRef.current = true;
    settledRef.current = false;
    invalidateRef.current();
  };

  const snapTargetToHardLimits = () => {
    const next = hardConstrainView(targetViewRef.current);
    if (
      next.yaw !== targetViewRef.current.yaw ||
      next.pitch !== targetViewRef.current.pitch ||
      next.fov !== targetViewRef.current.fov
    ) {
      targetViewRef.current = next;
      markDirty();
    }
  };

  const acquireInteractionLock = ({ freezeView = false } = {}) => {
    cancelNavigation();
    portalZoomInput.current = null;
    pointerRevisionRef.current += 1;
    interactionLockCountRef.current += 1;
    const freezeGesture = gestureZoomRef.current !== null || hasInertia();
    stopVelocity();
    if (mouseActiveRef.current) {
      mouseActiveRef.current = false;
      eventBusRef.current.emit("viewinteractionend", { source: "mouse" });
    }
    if (touchActiveRef.current) {
      touchActiveRef.current = false;
      eventBusRef.current.emit("viewinteractionend", { source: "touch" });
    }
    syncInteracting();
    if (freezeView || freezeGesture) {
      targetViewRef.current = { ...viewRef.current };
      gestureZoomRef.current = null;
      snapTargetToHardLimits();
      markUserInteraction();
      markDirty();
    }

    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      interactionLockCountRef.current = Math.max(
        0,
        interactionLockCountRef.current - 1,
      );
      if (freezeView) invalidateRef.current();
    };
  };

  const refreshLimits = () => {
    const next = resolveViewLimits(
      baseLimitsRef.current, sceneLimitsRef.current,
      legacyFovRef.current.minFov, legacyFovRef.current.maxFov,
    );
    if (JSON.stringify(next) === JSON.stringify(limitsRef.current)) return;
    pointerRevisionRef.current += 1;
    limitsRef.current = next;
    cancelNavigation();
    stopVelocity();
    viewRef.current = hardConstrainView(viewRef.current);
    targetViewRef.current = hardConstrainView(targetViewRef.current);
    if (gyroActiveRef.current) {
      gyroOffsetRef.current = {
        yaw: shortestYawDelta(gyroPoseRef.current.yaw, viewRef.current.yaw),
        pitch: viewRef.current.pitch - gyroPoseRef.current.pitch,
      };
    }
    markDirty();
  };

  const setView = (
    view: Partial<PanoViewerState>,
    setOptions?: SetPanoViewerOptions,
  ) => {
    if (introRef.current?.isPlaying()) introRef.current.finish();
    cancelNavigation();
    portalZoomInput.current = null;
    pointerRevisionRef.current += 1;
    const nextView = hardConstrainView(view);
    if (gyroActiveRef.current) {
      gyroOffsetRef.current = {
        yaw: shortestYawDelta(gyroPoseRef.current.yaw, nextView.yaw),
        pitch: nextView.pitch - gyroPoseRef.current.pitch,
      };
    }
    targetViewRef.current = nextView;
    viewRef.current = nextView;
    rotationBrakeRef.current = null;
    if (setOptions?.immediate !== false) {
      stopVelocity();
      gestureZoomRef.current = null;
    }
    rebaseResizeFov(nextView.fov);
    markDirty();
  };

  const startNavigation = (
    targetInput: Partial<PanoViewerState>,
    options?: PanoViewNavigationOptions,
    gyroReturnRoll?: number,
  ): Promise<PanoViewNavigationResult> => {
    if (isIntroInputLocked()) return Promise.resolve({ status: "cancelled" });
    cancelNavigation();
    portalZoomInput.current = null;
    if (
      xrSessionRef.current != null ||
      gyroActiveRef.current ||
      interactionLockCountRef.current > 0
    ) {
      return Promise.resolve({ status: "cancelled" });
    }

    pointerRevisionRef.current += 1;
    const from = { ...viewRef.current };
    const safeTargetInput = {
      yaw:
        targetInput.yaw !== undefined && Number.isFinite(targetInput.yaw)
          ? targetInput.yaw
          : from.yaw,
      pitch:
        targetInput.pitch !== undefined && Number.isFinite(targetInput.pitch)
          ? targetInput.pitch
          : from.pitch,
      fov:
        targetInput.fov !== undefined && Number.isFinite(targetInput.fov)
          ? targetInput.fov
          : from.fov,
    };
    const target = hardConstrainView(safeTargetInput, from);
    const rawYawDelta =
      targetInput.yaw !== undefined && Number.isFinite(targetInput.yaw)
        ? safeTargetInput.yaw - from.yaw
        : 0;
    const yawDelta = limitedYawDelta(
      from.yaw,
      options?.shortestPath === false ? from.yaw + rawYawDelta : target.yaw,
      limitsRef.current.yaw,
      options?.shortestPath !== false,
    );
    const plan = resolveNavigationPlan({
      from,
      target,
      yawDelta,
      options,
      defaults: navigationDefaultsRef.current,
      fovLimits: limitsRef.current.fov,
      aspect: camera instanceof PerspectiveCamera ? camera.aspect : undefined,
      reducedMotion: prefersReducedMotion(),
    });
    stopVelocity();
    targetViewRef.current = target;
    markDirty();

    if (plan.duration === 0) {
      viewRef.current = target;
      rebaseResizeFov(target.fov);
      if (gyroReturnRoll === undefined) markNavigationHold();
      return Promise.resolve({ status: "completed" });
    }

    return new Promise((resolve) => {
      activeNavigationRef.current = {
        from,
        target,
        yawDelta,
        startedAt: performance.now(),
        duration: plan.duration,
        peakFov: plan.peakFov,
        profile: plan.profile,
        gyroReturnRoll,
        resolve,
      };
    });
  };

  const setGyroActive = (active: boolean, owner: GyroControlOwner = "ordinary") => {
    const { effectiveChanged, wasActive } = setGyroControlClaim(gyroClaimsRef.current, owner, active);
    const nextActive = gyroViewIsControlled(gyroClaimsRef.current);
    if (effectiveChanged) pointerRevisionRef.current += 1;
    if (active && (!wasActive || owner === "vr")) {
      cancelNavigation();
      targetViewRef.current = { ...viewRef.current };
      gyroOffsetRef.current = { yaw: 0, pitch: 0 };
      gyroPoseDrivingRef.current = false;
      stopVelocity();
    }
    gyroActiveRef.current = nextActive;
    if (!nextActive && wasActive) {
      markUserInteraction();
      gyroPoseDrivingRef.current = false;
      cameraRollRef.current = 0;
      gyroOffsetRef.current = { yaw: 0, pitch: 0 };
      markDirty();
    }
  };

  const cancelGyroReturn = () => {
    if (activeNavigationRef.current?.gyroReturnRoll !== undefined) cancelNavigation();
  };

  const lookTo = (
    position: HotspotPosition,
    options?: PanoViewLookToOptions,
  ) =>
    startNavigation(
      {
        yaw: position.yaw,
        pitch: position.pitch,
        fov: options?.fov ?? viewRef.current.fov,
      },
      options,
    );

  const moveTo = (
    position: HotspotPosition,
    options?: PanoViewNavigationOptions,
  ) =>
    startNavigation(
      {
        yaw: position.yaw,
        pitch: position.pitch,
        fov: viewRef.current.fov,
      },
      options,
    );

  const zoomTo = (
    fov: number,
    options?: Omit<PanoViewNavigationOptions, "shortestPath">,
  ) =>
    startNavigation(
      {
        yaw: viewRef.current.yaw,
        pitch: viewRef.current.pitch,
        fov,
      },
      options,
    );

  const applyViewDelta = (
    delta: Partial<PanoViewerState>,
    applyOptions?: ApplyViewDeltaOptions,
  ): boolean => {
    const zoomEvent = applyOptions?.zoomEvent;
    const pinch = applyOptions?.pinch;
    const gestureZoom = applyOptions?.gestureZoom;
    if (gestureZoom && (!Number.isFinite(gestureZoom.delta) || gestureZoom.delta === 0)) return false;
    const isWheel = zoomEvent?.type === "wheel";
    const at = zoomEvent ? performance.now() : 0;
    let gesture = pinch?.id;
    if (isWheel) {
      const previous = wheelGesture.current;
      gesture = previous && at - previous.at < 400 ? previous.id : {};
      wheelGesture.current = { id: gesture, at };
    }
    if (applyOptions?.source === "touch" && webVRTouchModeRef.current === "off" && delta.fov === undefined && !gestureZoom) return false;
    if (isIntroInputLocked()) return false;
    cancelNavigation();
    if (
      interactionLockCountRef.current > 0 ||
      xrSessionRef.current != null
    ) {
      return false;
    }

    markUserInteraction();
    if (gestureZoom || delta.yaw !== undefined || delta.pitch !== undefined || applyOptions?.velocity) {
      rotationBrakeRef.current = null;
    }
    if (gestureZoom) {
      const previous = gestureZoomRef.current;
      const direction = Math.sign(gestureZoom.delta);
      const wasCoasting = yawVelocityRef.current !== 0 || pitchVelocityRef.current !== 0;
      yawVelocityRef.current = pitchVelocityRef.current = 0;
      rotationCoastAtRef.current = null;
      if (wasCoasting && !gyroActiveRef.current) {
        targetViewRef.current = { ...targetViewRef.current, yaw: viewRef.current.yaw, pitch: viewRef.current.pitch };
      }
      if (previous && (previous.wheel !== isWheel || previous.direction !== direction)) {
        targetViewRef.current = { ...targetViewRef.current, fov: viewRef.current.fov };
      }
      zoomVelocityRef.current = 0;
      zoomCoastAtRef.current = null;
      gestureZoomRef.current = { wheel: isWheel, direction, precision: gestureZoom.precision ?? 1 };
    } else if (delta.fov !== undefined) {
      gestureZoomRef.current = null;
      zoomVelocityRef.current = 0;
    }
    const current = targetViewRef.current;
    const origin = !gyroActiveRef.current ? applyOptions?.pointerOrigin : undefined;
    const reference = origin ?? current;
    const gyroMode = webVRTouchModeRef.current ?? gyroTouchModeRef.current;
    const gyroControlsView = gyroActiveRef.current;
    const appliesTouchMode =
      (gyroControlsView || webVRTouchModeRef.current !== null) && applyOptions?.source === "touch";
    const acceptsYaw =
      !appliesTouchMode ||
      gyroMode === "horizontaloffset" ||
      gyroMode === "full";
    const acceptsPitch = !appliesTouchMode || gyroMode === "full";
    const nextYaw =
      acceptsYaw && delta.yaw !== undefined && Number.isFinite(delta.yaw)
        ? applyLimitedYawDelta(reference.yaw, delta.yaw, limitsRef.current.yaw)
        : current.yaw;
    const nextPitch =
      acceptsPitch && delta.pitch !== undefined && Number.isFinite(delta.pitch)
        ? reference.pitch + delta.pitch
        : current.pitch;
    let nextFov = gestureZoom
      ? zoomToFov(fovToZoom(current.fov) + gestureZoom.delta)
      : delta.fov !== undefined && Number.isFinite(delta.fov)
        ? current.fov + delta.fov
        : current.fov;
    const fovCap = gestureZoom?.fovCap;
    if (fovCap !== undefined && Number.isFinite(fovCap) && fovCap > 0) {
      nextFov = current.fov + clamp(nextFov - current.fov, -fovCap, fovCap);
    }
    if (zoomEvent && gesture && nextFov !== current.fov &&
        (gesture !== consumedPortalGesture.current || nextFov > current.fov)) {
      const previous = portalZoomInput.current;
      const zoomingIn = nextFov < current.fov;
      const sameGesture = previous?.gesture === gesture;
      const step = (current.fov - nextFov) / current.fov;
      const speed = zoomingIn && sameGesture ? step / Math.max(1 / 60, (at - previous.at) / 1000) : 0;
      portalZoomInput.current = {
        event: zoomEvent, gesture, at, zoomingIn,
        focus: sameGesture ? previous.focus : pinch ?? zoomEvent,
        originCamera: sameGesture ? previous.originCamera : camera instanceof PerspectiveCamera ? camera.clone() : undefined,
        amount: zoomingIn ? (sameGesture ? previous.amount : 0) + step : 0,
        speed: zoomingIn && sameGesture ? MathUtils.lerp(previous.speed, speed, 0.35) : speed,
        continuedAtLimit: zoomingIn && current.fov <= limitsRef.current.fov.min + 0.01,
      };
    } else if (!zoomEvent) {
      portalZoomInput.current = null;
    }

    targetViewRef.current = softConstrainView({
      yaw: nextYaw,
      pitch: nextPitch,
      fov: nextFov,
    });
    if (origin) {
      viewRef.current = { ...viewRef.current, yaw: targetViewRef.current.yaw, pitch: targetViewRef.current.pitch };
    }
    if (gyroControlsView) {
      if (acceptsYaw && delta.yaw !== undefined && Number.isFinite(delta.yaw)) {
        gyroOffsetRef.current.yaw = shortestYawDelta(gyroPoseRef.current.yaw, targetViewRef.current.yaw);
      }
      if (
        acceptsPitch &&
        delta.pitch !== undefined &&
        Number.isFinite(delta.pitch)
      ) {
        gyroOffsetRef.current.pitch = targetViewRef.current.pitch - gyroPoseRef.current.pitch;
      }
    }
    markDirty();

    const releaseVelocity = applyOptions?.velocity;
    if (
      !gyroControlsView &&
      releaseVelocity &&
      Number.isFinite(releaseVelocity.yaw) &&
      Number.isFinite(releaseVelocity.pitch)
    ) {
      yawVelocityRef.current = releaseVelocity.yaw;
      pitchVelocityRef.current = releaseVelocity.pitch;
      rotationStopSpeedRef.current = releaseVelocity.stopSpeed;
    } else if (gestureZoom && isWheel && !interactingRef.current && !gyroControlsView) {
      // Replace each impulse and suppress the viewer's tail for continuous trackpad input.
      const step = fovToZoom(targetViewRef.current.fov) - fovToZoom(current.fov);
      const precision = gestureZoom.precision ?? 0;
      const gain = WHEEL_ZOOM_INERTIA_GAIN * (1 - precision) ** 2;
      zoomVelocityRef.current = clamp(step * gain, -2.5, 2.5) *
        resolveInertiaStrength(optionsRef.current.zoomInertiaStrength);
      zoomCoastAtRef.current = at;
    }

    return true;
  };

  useImperativeHandle(
    ref,
    () => ({
      getView: () => ({ ...viewRef.current }),
      getPointerDragState: () => {
        const brake = rotationBrakeRef.current;
        const travel = brake ? pendingRotationTravel(brake, (performance.now() - brake.startedAt) / 1000) : 0;
        return {
          revision: pointerRevisionRef.current,
          anchored: !gyroActiveRef.current && xrSessionRef.current == null,
          brakeStep: brake ? { yaw: brake.yawDirection * travel, pitch: brake.pitchDirection * travel } : undefined,
        };
      },
      setSceneViewLimits: (limits) => {
        sceneLimitsRef.current = parseViewLimits(limits);
        refreshLimits();
      },
      setSceneInitialView: (view) => {
        if (view !== sceneInitialViewRef.current) cancelGyroReturn();
        sceneInitialViewRef.current = view;
      },
      constrainSceneView: (view, sceneLimits) => hardConstrainView(
        view, view, resolveViewLimits(baseLimitsRef.current, sceneLimits,
          legacyFovRef.current.minFov, legacyFovRef.current.maxFov),
      ),
      getTargetView: () => ({ ...targetViewRef.current }),
      getPortalZoomInput: () => {
        const input = portalZoomInput.current;
        if (!input) return null;
        const activePinch = input.event.type !== "wheel" && input.gesture !== endedPinch.current;
        return activePinch || performance.now() - input.at <= 400 ? input : null;
      },
      consumePortalZoom: (input) => {
        consumedPortalGesture.current = input.gesture;
        portalZoomInput.current = null;
      },
      endPortalPinch: (id, cancelled) => {
        endedPinch.current = id;
        if (cancelled && portalZoomInput.current?.gesture === id) portalZoomInput.current = null;
      },
      aimPortalZoom: (position, amount) => {
        if (gyroActiveRef.current || isInteractionLocked() || prefersReducedMotion()) return;
        const current = targetViewRef.current;
        const gain = Math.min(0.4, amount * 2);
        targetViewRef.current = softConstrainView({
          yaw: applyLimitedYawDelta(current.yaw, limitedYawDelta(current.yaw, position.yaw, limitsRef.current.yaw) * gain, limitsRef.current.yaw),
          pitch: current.pitch + (position.pitch - current.pitch) * gain,
          fov: current.fov,
        });
        markDirty();
      },
      setView,
      reset: () => {
        if (isIntroInputLocked()) return;
        markUserInteraction();
        setView(initialViewRef.current);
      },
      lookTo,
      moveTo,
      zoomTo,
      applyViewDelta,
      setKeyboardActive: (active: boolean) => {
        if (active && isIntroInputLocked()) return;
        const wasActive = keyboardActiveRef.current;
        keyboardActiveRef.current = active;
        if (active) {
          cancelNavigation();
          rotationBrakeRef.current = null;
          if (!wasActive && !interactingRef.current && (hasInertia() || gestureZoomRef.current)) {
            interruptMotion();
          }
        }
        if (active !== wasActive) {
          markUserInteraction();
        }
        if (active && !wasActive) {
          eventBusRef.current.emit("viewinteractionstart", {
            source: "keyboard",
          });
        } else if (!active && wasActive) {
          eventBusRef.current.emit("viewinteractionend", {
            source: "keyboard",
          });
        }
      },
      setPointerActive: (source, active, pointerOptions) => {
        if (active && isIntroInputLocked()) return;
        const wasActive =
          source === "mouse"
            ? mouseActiveRef.current
            : touchActiveRef.current;
        if (source === "mouse") {
          mouseActiveRef.current = active;
        } else {
          touchActiveRef.current = active;
        }
        if (active) {
          const yaw = yawVelocityRef.current;
          const pitch = pitchVelocityRef.current;
          const speed = Math.hypot(yaw, pitch);
          const threshold = Math.max(resolveFrictionStop(optionsRef.current.frictionStop), rotationStopSpeedRef.current);
          const coastAt = rotationCoastAtRef.current ?? lastRotationStepAtRef.current;
          const canBrake = source === "mouse" && pointerOptions?.brakeOnRegrab &&
            !interactingRef.current && !keyboardActiveRef.current && !gyroActiveRef.current &&
            xrSessionRef.current == null && webVRTouchModeRef.current == null &&
            !isInteractionLocked() && !introRef.current?.isPlaying() &&
            optionsRef.current.inertia !== false &&
            resolveInertiaStrength(optionsRef.current.inertiaStrength) > 0 &&
            speed > threshold &&
            !prefersReducedMotion();
          cancelNavigation();
          interruptMotion();
          if (canBrake) {
            // A press can land just before the next frame. Keep the coast since the
            // last frame pending so an immediate drag still grabs the displayed pose.
            const startedAt = performance.now();
            const dt = clamp((startedAt - coastAt) / 1000, 0, MAX_FRAME_DELTA_SECONDS);
            const damping = resolveInertiaDamping(optionsRef.current.inertiaDamping, DRAG_INERTIA_DAMPING);
            rotationBrakeRef.current = {
              ...stepCoast(speed, damping, threshold, dt),
              yawDirection: yaw / speed,
              pitchDirection: pitch / speed,
              startedAt,
              elapsed: 0,
            };
          }
        }
        syncInteracting();
        if (active !== wasActive) {
          markUserInteraction();
        }
        if (active && !wasActive) {
          eventBusRef.current.emit("viewinteractionstart", { source });
        } else if (!active && wasActive) {
          eventBusRef.current.emit("viewinteractionend", { source });
        }
        if (!active && wasActive) {
          rotationBrakeRef.current = null;
          if (pointerOptions?.cancelled || interactingRef.current) {
            interruptMotion();
          } else {
            const strength = resolveInertiaStrength(optionsRef.current.inertiaStrength);
            const speed = Math.hypot(yawVelocityRef.current, pitchVelocityRef.current);
            // Guard extreme projections near the poles or at very wide custom FOVs.
            const gain = speed > 0 ? Math.min(strength, 540 / speed) : 0;
            yawVelocityRef.current *= gain;
            pitchVelocityRef.current *= gain;
            const zoomVelocity = pointerOptions?.zoomVelocity ?? 0;
            const pinch = gestureZoomRef.current;
            if (pinch && !pinch.wheel && pinch.direction === Math.sign(zoomVelocity) && !gyroActiveRef.current) {
              zoomVelocityRef.current = clamp(zoomVelocity * 0.3, -1.5, 1.5) *
                resolveInertiaStrength(optionsRef.current.zoomInertiaStrength);
            }
            rotationCoastAtRef.current = zoomCoastAtRef.current = performance.now();
          }
          if (!interactingRef.current) snapTargetToHardLimits();
          if (!settledRef.current || hasInertia()) markDirty();
        }
      },
      isInteractionLocked,
      isUserInteracting,
      isPointerMotion: () => !gyroActiveRef.current && !activeNavigationRef.current &&
        !isInteractionLocked() && (interactingRef.current || hasInertia() || rotationBrakeRef.current !== null),
      lastAutoRotationAt: () => autoRotationAtRef.current,
      markUserInteraction,
      getRotationHold: () =>
        rotationHoldRef.current ? { ...rotationHoldRef.current } : null,
      setGyroActive,
      cancelGyroReturn,
      releaseOrdinaryGyro: (mode, beforeEnable, duration) => {
        const roll = shortestGyroYawDelta(0, cameraRollRef.current);
        setGyroActive(false, "ordinary");
        if (gyroActiveRef.current || xrSessionRef.current || isInteractionLocked()) return;
        const current = viewRef.current;
        const target = hardConstrainView(resolveGyroExitView(mode, current, beforeEnable));
        const shouldAnimate = !prefersReducedMotion() && (roll !== 0 || !viewsEqual(current, target));
        void startNavigation(target, {
          duration: shouldAnimate ? duration : 0,
          easing: "easeInOutCubic",
          flyOut: false,
        }, roll);
      },
      setGyroPose: (pose: GyroPose) => {
        if (
          !gyroActiveRef.current ||
          isInteractionLocked() ||
          !Number.isFinite(pose.yaw) ||
          !Number.isFinite(pose.pitch) ||
          !Number.isFinite(pose.roll)
        ) {
          return;
        }

        const previous = gyroPoseRef.current;
        const pitchDelta = pose.pitch - previous.pitch;
        const viewMovement =
          Math.abs(shortestYawDelta(previous.yaw, pose.yaw)) +
          Math.abs(pitchDelta);
        const movement =
          viewMovement + Math.abs(previous.roll - pose.roll);
        if (gyroPoseDrivingRef.current && movement < GYRO_POSE_EPSILON) {
          return;
        }

        if (webVRTouchModeRef.current === null && gyroTouchModeRef.current === "full") {
          gyroOffsetRef.current.pitch = reduceGyroPitchOffset(
            gyroOffsetRef.current.pitch,
            pitchDelta,
          );
        }

        gyroPoseRef.current = { ...pose };
        gyroPoseDrivingRef.current = true;
        const constrained = hardConstrainView({
          yaw: pose.yaw + gyroOffsetRef.current.yaw,
          pitch: pose.pitch + gyroOffsetRef.current.pitch,
        });
        targetViewRef.current = constrained;
        const reclaimed = reclaimGyroOffsets(
          pose.yaw,
          pose.pitch,
          constrained.yaw,
          constrained.pitch,
        );
        gyroOffsetRef.current.yaw = reclaimed.yaw;
        gyroOffsetRef.current.pitch = reclaimed.pitch;
        cameraRollRef.current = pose.roll;
        // Roll-only updates still need a frame (stereo / camera roll).
        markDirty();
      },
      resetGyroView: (yaw: number, pitch: number) => {
        const reset = resolveGyroResetView(yaw, pitch);
        if (!Number.isFinite(reset.yaw) || !Number.isFinite(reset.pitch)) return;
        gyroPoseRef.current = { yaw: reset.yaw, pitch: reset.pitch, roll: 0 };
        gyroOffsetRef.current = { yaw: reset.touchYaw, pitch: reset.touchPitch };
        if (!gyroActiveRef.current) return;
        const constrained = hardConstrainView({
          yaw: reset.yaw + reset.touchYaw,
          pitch: reset.pitch + reset.touchPitch,
        });
        targetViewRef.current = constrained;
        const reclaimed = reclaimGyroOffsets(
          reset.yaw,
          reset.pitch,
          constrained.yaw,
          constrained.pitch,
        );
        gyroOffsetRef.current.yaw = reclaimed.yaw;
        gyroOffsetRef.current.pitch = reclaimed.pitch;
        cameraRollRef.current = 0;
        gyroPoseDrivingRef.current = true;
        markDirty();
      },
      setGyroTouchMode: (mode: GyroTouchMode) => {
        gyroTouchModeRef.current = mode;
      },
      setWebVRTouchMode: (mode: GyroTouchMode | null) => {
        if (webVRTouchModeRef.current !== mode) {
          pointerRevisionRef.current += 1;
          rotationBrakeRef.current = null;
        }
        webVRTouchModeRef.current = mode;
      },
      acquireInteractionLock,
      getInitialView: () =>
        hardConstrainView(
          sceneInitialViewRef.current ?? {},
          initialViewRef.current,
        ),
      applyAutoRotation: (delta) => {
        const yawDelta = delta.yaw;
        const fovDelta =
          delta.fov !== undefined && Number.isFinite(delta.fov)
            ? delta.fov
            : undefined;
        const inertiaFinished =
          yawVelocityRef.current === 0 &&
          pitchVelocityRef.current === 0 &&
          zoomVelocityRef.current === 0;
        if (
          !Number.isFinite(yawDelta) ||
          xrSessionRef.current != null ||
          activeNavigationRef.current != null ||
          introRef.current?.isPlaying() === true ||
          gyroActiveRef.current ||
          interactionLockCountRef.current > 0 ||
          interactingRef.current ||
          keyboardActiveRef.current ||
          !inertiaFinished
        ) {
          return false;
        }

        const current = targetViewRef.current;
        const nextYaw = applyLimitedYawDelta(
          current.yaw,
          yawDelta,
          limitsRef.current.yaw,
        );
        const nextFov =
          fovDelta === undefined
            ? current.fov
            : hardConstrainView({ fov: fovDelta }, current).fov;
        if (nextYaw === current.yaw && nextFov === current.fov) {
          return false;
        }
        targetViewRef.current = {
          ...current,
          yaw: nextYaw,
          fov: nextFov,
        };
        autoRotationAtRef.current = performance.now();
        markDirty();
        return true;
      },
    }),
    [],
  );

  useEffect(
    () => () => {
      cancelNavigation();
    },
    [],
  );

  useLayoutEffect(() => {
    refreshLimits();
  }, [viewLimits, minFov, maxFov]);

  useEffect(() => {
    initialViewRef.current = { ...initialView };
    const view = initialView === initialViewOnMount.current
      ? restoredView.current ?? initialView
      : initialView;
    resumeView.current = null;
    setView(view);
  }, [initialView, resumeView]);

  useFrame((_, deltaSeconds) => {
    if (!(camera instanceof PerspectiveCamera)) {
      return;
    }
    if (size.width > 0 && size.height > 0) {
      resizeFovSize.current = { width: size.width, height: size.height };
    }
    const delta = Math.min(deltaSeconds, MAX_FRAME_DELTA_SECONDS);
    if (xrSessionRef.current && gl.xr.isPresenting) {
      cancelNavigation();
      rotationBrakeRef.current = null;
      const xrCamera = gl.xr.getCamera();
      xrEulerRef.current.setFromQuaternion(xrCamera.quaternion, "YXZ");
      const nextView = {
        yaw: normalizeYaw(-MathUtils.radToDeg(xrEulerRef.current.y)),
        pitch: clamp(
          MathUtils.radToDeg(xrEulerRef.current.x),
          -MAX_PITCH,
          MAX_PITCH,
        ),
        fov: viewRef.current.fov,
      };
      viewRef.current = nextView;
      targetViewRef.current = nextView;
      const lastEmitted = lastEmittedViewRef.current;
      if (!lastEmitted || !viewsEqual(lastEmitted, nextView)) {
        lastEmittedViewRef.current = { ...nextView };
        eventBusRef.current.emit("viewchange", { ...nextView });
      }
      return;
    }

    const navigation = activeNavigationRef.current;
    if (navigation) {
      const progress = Math.min(
        1,
        Math.max(0, (performance.now() - navigation.startedAt) / navigation.duration),
      );
      const easedProgress = sampleNavigationProgress(progress, navigation.profile);
      const nextView = {
        yaw: normalizeYaw(navigation.from.yaw + navigation.yawDelta * easedProgress),
        pitch:
          navigation.from.pitch +
          (navigation.target.pitch - navigation.from.pitch) * easedProgress,
        fov: sampleNavigationFov(
          navigation.from.fov,
          navigation.target.fov,
          easedProgress,
          navigation.peakFov,
        ),
      };
      const completed = progress === 1;
      viewRef.current = completed ? { ...navigation.target } : nextView;
      if (navigation.gyroReturnRoll !== undefined) {
        cameraRollRef.current = navigation.gyroReturnRoll * (1 - easedProgress);
      }
      alignCameraToRenderer(camera, gl);
      const navigatingSettings = projection?.settings.current;
      const navigatingArchitectural = navigatingSettings?.mode === "architectural"
        ? navigatingSettings.architectural
        : 0;
      commitViewProjection(camera, viewRef.current, cameraRollRef.current, navigatingArchitectural);

      const emittedView = { ...viewRef.current };
      const lastEmitted = lastEmittedViewRef.current;
      if (!lastEmitted || !viewsEqual(lastEmitted, emittedView)) {
        lastEmittedViewRef.current = emittedView;
        eventBusRef.current.emit("viewchange", emittedView);
      }

      if (completed) {
        activeNavigationRef.current = null;
        if (navigation.gyroReturnRoll === undefined) markNavigationHold();
        else markUserInteraction();
        settledRef.current = true;
        eventBusRef.current.emit("viewsettled", emittedView);
        navigation.resolve({ status: "completed" });
        rebaseResizeFov(viewRef.current.fov, size.width, size.height);
        dirtyRef.current = false;
      } else {
        settledRef.current = false;
        dirtyRef.current = true;
        invalidate();
      }
      return;
    }

    const frictionStop = resolveFrictionStop(optionsRef.current.frictionStop);
    const inertiaEnabled = optionsRef.current.inertia !== false;
    if ((hasInertia() || rotationBrakeRef.current) && (!inertiaEnabled || prefersReducedMotion())) {
      stopVelocity();
    }
    const brake = rotationBrakeRef.current;
    if (brake) {
      if (isInteractionLocked() || xrSessionRef.current != null ||
          resolveInertiaStrength(optionsRef.current.inertiaStrength) === 0) {
        rotationBrakeRef.current = null;
      } else {
        const elapsed = (performance.now() - brake.startedAt) / 1000;
        const travel = advanceRotationBrake(brake, elapsed);
        if (travel > 0) {
          const { yawClipped, pitchClipped } = applyRotationTravel(brake.yawDirection * travel, brake.pitchDirection * travel);
          if (yawClipped) brake.yawDirection = 0;
          if (pitchClipped) brake.pitchDirection = 0;
          dirtyRef.current = true;
        }
        if (elapsed >= ROTATION_BRAKE_SECONDS || !brake.velocity || (brake.yawDirection === 0 && brake.pitchDirection === 0)) {
          rotationBrakeRef.current = null;
        }
      }
    }
    if (!interactingRef.current && !gyroActiveRef.current && hasInertia()) {
      // A suspended or idle frame must not spend time from before the gesture.
      const now = performance.now();
      const coastDelta = (startedAt: number | null) => Math.max(0, Math.min(
        deltaSeconds, 0.1, startedAt === null ? Infinity : (now - startedAt) / 1000,
      ));
      dirtyRef.current = true;
      const limits = limitsRef.current;
      const yawSpeed = yawVelocityRef.current;
      const pitchSpeed = pitchVelocityRef.current;
      const rotationSpeed = Math.hypot(yawSpeed, pitchSpeed);
      if (rotationSpeed > 0) {
        const damping = resolveInertiaDamping(optionsRef.current.inertiaDamping, DRAG_INERTIA_DAMPING);
        const threshold = Math.max(frictionStop, rotationStopSpeedRef.current);
        const step = stepCoast(rotationSpeed, damping, threshold, coastDelta(rotationCoastAtRef.current));
        lastRotationStepAtRef.current = now;
        rotationCoastAtRef.current = null;
        if (resolveInertiaStrength(optionsRef.current.inertiaStrength) === 0 || step.travel === 0 && step.velocity === 0) {
          yawVelocityRef.current = pitchVelocityRef.current = 0;
        } else if (step.travel > 0) {
          const yawTravel = step.travel * yawSpeed / rotationSpeed;
          const pitchTravel = step.travel * pitchSpeed / rotationSpeed;
          const { yawClipped, pitchClipped } = applyRotationTravel(yawTravel, pitchTravel);
          yawVelocityRef.current = yawClipped ? 0 : yawSpeed * step.velocity / rotationSpeed;
          pitchVelocityRef.current = pitchClipped ? 0 : pitchSpeed * step.velocity / rotationSpeed;
        }
      }

      if (zoomVelocityRef.current !== 0) {
        const damping = resolveInertiaDamping(optionsRef.current.zoomInertiaDamping,
          gestureZoomRef.current?.wheel ? WHEEL_ZOOM_INERTIA_DAMPING : DEFAULT_ZOOM_INERTIA_DAMPING);
        const threshold = Math.max(0.008, MathUtils.degToRad(frictionStop));
        const step = stepCoast(zoomVelocityRef.current, damping, threshold, coastDelta(zoomCoastAtRef.current));
        zoomCoastAtRef.current = null;
        if (resolveInertiaStrength(optionsRef.current.zoomInertiaStrength) === 0) {
          zoomVelocityRef.current = 0;
        } else if (step.travel !== 0) {
          const bounds = limits.fov;
          const targetFov = targetViewRef.current.fov;
          const targetZoom = fovToZoom(targetFov);
          const nextZoom = clamp(targetZoom + step.travel, fovToZoom(bounds.max), fovToZoom(bounds.min));
          const applied = nextZoom - targetZoom;
          const fov = clampViewAxis(zoomToFov(nextZoom), bounds);
          targetViewRef.current = { ...targetViewRef.current, fov };
          viewRef.current = { ...viewRef.current, fov: zoomToFov(fovToZoom(viewRef.current.fov) + applied) };
          zoomVelocityRef.current = Math.abs(applied - step.travel) > 1e-10 ? 0 : step.velocity;
        } else {
          zoomVelocityRef.current = step.velocity;
        }
      }
    }

    if (!interactingRef.current) {
      targetViewRef.current = hardConstrainView(targetViewRef.current);
    } else {
      targetViewRef.current = softConstrainView(targetViewRef.current);
    }

    const settings = projection?.settings.current;
    if ((settings?.revision ?? 0) !== projectionSeen.current) {
      projectionSeen.current = settings?.revision ?? 0;
      dirtyRef.current = true;
    }
    const deviceProjection = gl.xr.isPresenting || vr?.mode != null;
    const coverage = projection?.coverage.current;
    const contain = !deviceProjection && (projection?.sceneContain.current ?? settings?.containCoverage ?? false);
    if (contain && coverage) {
      const contained = containEquirectView(
        targetViewRef.current,
        coverage,
        size.width / Math.max(1, size.height),
      );
      if (contained.yaw !== targetViewRef.current.yaw || contained.pitch !== targetViewRef.current.pitch) {
        targetViewRef.current = contained;
        dirtyRef.current = true;
      }
    }
    const horizontal = projection?.sceneHorizontalFov.current
      ?? (settings?.fovLocked ? undefined : settings?.initialHorizontalFov);
    if (!deviceProjection && horizontal && !horizontalApplied.current && camera.aspect > 0 &&
      Math.abs(viewRef.current.fov - initialViewRef.current.fov) < 0.5) {
      horizontalApplied.current = true;
      const fov = verticalFovFromHorizontal(horizontal, size.width / Math.max(1, size.height));
      viewRef.current = { ...viewRef.current, fov };
      targetViewRef.current = { ...targetViewRef.current, fov };
      dirtyRef.current = true;
    }

    const resizeMode = resolveResizeFovMode(settings?.resizeFov);
    const resizeEnabled = !deviceProjection && (settings?.mode ?? "perspective") === "perspective";
    const resized = resolveResizeFov({
      mode: resizeMode,
      width: size.width,
      height: size.height,
      verticalFov: targetViewRef.current.fov,
      limits: limitsRef.current.fov,
      state: resizeFovState.current,
      enabled: resizeEnabled,
    });
    resizeFovState.current = resized.state;
    if (resized.changed) {
      viewRef.current = { ...viewRef.current, fov: resized.fov };
      targetViewRef.current = { ...targetViewRef.current, fov: resized.fov };
      zoomVelocityRef.current = 0;
      dirtyRef.current = true;
      if (contain && coverage) {
        const contained = containEquirectView(
          targetViewRef.current,
          coverage,
          size.width / Math.max(1, size.height),
        );
        if (contained.yaw !== targetViewRef.current.yaw || contained.pitch !== targetViewRef.current.pitch) {
          targetViewRef.current = contained;
        }
      }
    }

    if (!dirtyRef.current) {
      return;
    }

    const targetView = targetViewRef.current;
    const rotateDamping = resolveFollowDamping(
      optionsRef.current.rotateDamping,
      DEFAULT_ROTATE_DAMPING,
    );
    const rotationFactor = gyroPoseDrivingRef.current
      ? 1
      : dampingFactor(rotateDamping, delta);
    const gestureZoom = gestureZoomRef.current;
    const defaultZoomDamping = gestureZoom
      ? MathUtils.lerp(DEFAULT_ZOOM_DAMPING, PRECISE_ZOOM_DAMPING, gestureZoom.precision)
      : DEFAULT_ZOOM_DAMPING;
    const zoomFactor = dampingFactor(resolveFollowDamping(optionsRef.current.zoomDamping, defaultZoomDamping), delta);
    const yawDelta = limitedYawDelta(viewRef.current.yaw, targetView.yaw, limitsRef.current.yaw);
    const smoothedView = {
      yaw: normalizeYaw(viewRef.current.yaw + yawDelta * rotationFactor),
      pitch:
        viewRef.current.pitch +
        (targetView.pitch - viewRef.current.pitch) * rotationFactor,
      fov: gestureZoom
        ? zoomToFov(MathUtils.lerp(fovToZoom(viewRef.current.fov), fovToZoom(targetView.fov), zoomFactor))
        : MathUtils.lerp(viewRef.current.fov, targetView.fov, zoomFactor),
    };
    const hasReachedTarget =
      Math.abs(limitedYawDelta(smoothedView.yaw, targetView.yaw, limitsRef.current.yaw)) <
        VIEW_SETTLE_EPSILON &&
      Math.abs(smoothedView.pitch - targetView.pitch) < VIEW_SETTLE_EPSILON &&
      Math.abs(smoothedView.fov - targetView.fov) < VIEW_SETTLE_EPSILON;
    const motionPending = hasInertia() && !interactingRef.current && !gyroActiveRef.current;
    const hasSettled = hasReachedTarget && !motionPending && !interactingRef.current;
    viewRef.current = hasReachedTarget ? { ...targetView } : smoothedView;
    alignCameraToRenderer(camera, gl);
    const architectural = !deviceProjection && settings?.mode === "architectural" ? settings.architectural : 0;
    commitViewProjection(camera, viewRef.current, cameraRollRef.current, architectural);

    const nextView = { ...viewRef.current };
    const lastEmitted = lastEmittedViewRef.current;
    if (!lastEmitted || !viewsEqual(lastEmitted, nextView)) {
      lastEmittedViewRef.current = nextView;
      eventBusRef.current.emit("viewchange", nextView);
    }

    const wasSettled = settledRef.current;
    settledRef.current = hasSettled;
    if (hasSettled && !wasSettled) {
      eventBusRef.current.emit("viewsettled", nextView);
    }

    if (hasSettled) gestureZoomRef.current = null;
    dirtyRef.current = !hasReachedTarget || motionPending;
    if (
      dirtyRef.current ||
      rotationBrakeRef.current ||
      interactingRef.current ||
      keyboardActiveRef.current ||
      gyroActiveRef.current
    ) {
      invalidate();
    }
    // In fallback VR, commit the gyro pose before preparing the stereo cameras.
  }, PANORAMA_CAMERA_FRAME_PRIORITY);

  return null;
});
