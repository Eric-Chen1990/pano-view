import { SpatialHostContext } from "./spatial/host";
import {
  DRAG_INERTIA_DAMPING, WHEEL_ZOOM_INERTIA_DAMPING, WHEEL_ZOOM_INERTIA_GAIN,
  resolveFollowDamping, resolveInertiaDamping, resolveInertiaStrength,
} from "./drag-motion";
import {
  applyLimitedYawDelta,
  clampViewAxis,
  constrainViewYaw,
  limitedYawDelta,
  parseViewLimits,
  resolveViewLimits,
  type PanoViewLimits,
} from "./view-limits";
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
} from "./gyro-orientation";
import type { GyroPose, GyroTouchMode } from "./gyro-types";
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

const MAX_PITCH = 90;
const BOUNCE_OVERSHOOT_PITCH = 12;
const BOUNCE_OVERSHOOT_FOV_RATIO = 0.15;
const DEFAULT_ZOOM_INERTIA_DAMPING = 12;
const DEFAULT_ROTATE_DAMPING = 14;
const DEFAULT_ZOOM_DAMPING = 16;
const DEFAULT_FRICTION_STOP = 0.01;
const VIEW_SETTLE_EPSILON = 0.001;
/** Cap demand-mode wake deltas so the first frame after idle does not jump. */
const MAX_FRAME_DELTA_SECONDS = 1 / 30;
export const POINTER_VELOCITY_MAX_AGE_MS = 100;

export type ApplyViewDeltaOptions = {
  zoomEvent?: WheelEvent | PointerEvent;
  pinch?: { id: object; clientX: number; clientY: number };
  /** When true, records yaw/pitch/fov velocity for post-drag inertia. */
  recordVelocity?: boolean;
  /**
   * Yaw and pitch speed in degrees per second to keep after this update.
   * A released drag uses this so inertia follows the pointer, not the short
   * display filter. Ignored while gyro is controlling the view.
   */
  velocity?: { yaw: number; pitch: number };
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
  getPointerDragState: () => { revision: number; anchored: boolean };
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
    options?: { cancelled?: boolean },
  ) => void;
  /** Whether an interaction lock or the opening animation blocks view input. */
  isInteractionLocked: () => boolean;
  /**
   * True while pointer/keyboard input, post-drag inertia, or an interaction
   * lock is active. Used by idle timers and AutoRotate pause logic.
   */
  isUserInteracting: () => boolean;
  /** Records a user interaction that pauses AutoRotate until resumeDelay. */
  markUserInteraction: () => void;
  /** Latest AutoRotate hold caused by user input or a completed navigation. */
  getRotationHold: () => AutoRotateHold | null;
  /** Enables or disables device-orientation control. */
  setGyroActive: (active: boolean) => void;
  /** Updates the latest device-orientation pose. */
  setGyroPose: (pose: GyroPose) => void;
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
  resolve: (result: PanoViewNavigationResult) => void;
};

type PanoramaViewRuntimeProps = {
  initialView: PanoViewerState;
  fallbackStereo: boolean;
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

/** Only a recent, normally released drag may continue as a flick. */
export function shouldKeepPointerInertia(
  sampledAt: number | null,
  releasedAt: number,
  cancelled = false,
): boolean {
  return !cancelled && sampledAt !== null && releasedAt >= sampledAt &&
    releasedAt - sampledAt <= POINTER_VELOCITY_MAX_AGE_MS;
}

function viewsEqual(a: PanoViewerState, b: PanoViewerState): boolean {
  return a.yaw === b.yaw && a.pitch === b.pitch && a.fov === b.fov;
}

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
    fallbackStereo,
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
  const { camera, gl, invalidate } = useThree();
  const invalidateRef = useRef(invalidate);
  invalidateRef.current = invalidate;
  const xrSession = useXR((state) => state.session);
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
  const zoomVelocityRef = useRef(0);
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
  const portalZoomInput = useRef<PortalZoomInput | null>(null);
  const wheelGesture = useRef<{ id: object; at: number } | null>(null);
  const consumedPortalGesture = useRef<object | null>(null);
  const endedPinch = useRef<object | null>(null);
  const keyboardActiveRef = useRef(false);
  const gyroActiveRef = useRef(false);
  /** True only after a real device pose was applied; fake VR stays on rotateDamping. */
  const gyroPoseDrivingRef = useRef(false);
  const gyroPoseRef = useRef<GyroPose>({ yaw: 0, pitch: 0, roll: 0 });
  const gyroOffsetRef = useRef({ yaw: 0, pitch: 0 });
  const gyroTouchModeRef = useRef<GyroTouchMode>("full");
  const webVRTouchModeRef = useRef<GyroTouchMode | null>(null);
  const cameraRollRef = useRef(0);
  const lastVelocitySampleAtRef = useRef<number | null>(null);
  const wheelZoomRef = useRef(false);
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
        limits.fov.min - fovOvershoot,
        limits.fov.max + fovOvershoot,
      ),
    };
  };

  const stopVelocity = () => {
    yawVelocityRef.current = 0;
    pitchVelocityRef.current = 0;
    zoomVelocityRef.current = 0;
    lastVelocitySampleAtRef.current = null;
  };

  const cancelNavigation = () => {
    const navigation = activeNavigationRef.current;
    if (!navigation) {
      return;
    }
    activeNavigationRef.current = null;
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
    if (freezeView) {
      targetViewRef.current = { ...viewRef.current };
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
    if (setOptions?.immediate !== false) {
      stopVelocity();
    }
    markDirty();
  };

  const startNavigation = (
    targetInput: Partial<PanoViewerState>,
    options?: PanoViewNavigationOptions,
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
      markNavigationHold();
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
        resolve,
      };
    });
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
    const at = zoomEvent ? performance.now() : 0;
    let gesture = pinch?.id;
    if (zoomEvent?.type === "wheel") {
      const previous = wheelGesture.current;
      gesture = previous && at - previous.at < 400 ? previous.id : {};
      wheelGesture.current = { id: gesture, at };
    }
    if (applyOptions?.source === "touch" && webVRTouchModeRef.current === "off" && delta.fov === undefined) return false;
    if (isIntroInputLocked()) return false;
    cancelNavigation();
    if (
      interactionLockCountRef.current > 0 ||
      xrSessionRef.current != null
    ) {
      return false;
    }

    markUserInteraction();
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
    const nextFov =
      delta.fov !== undefined && Number.isFinite(delta.fov)
        ? current.fov + delta.fov
        : current.fov;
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
    if (applyOptions?.source === "touch" && delta.fov === undefined) {
      zoomVelocityRef.current = 0;
    }
    if (
      !gyroControlsView &&
      releaseVelocity &&
      Number.isFinite(releaseVelocity.yaw) &&
      Number.isFinite(releaseVelocity.pitch)
    ) {
      yawVelocityRef.current = releaseVelocity.yaw;
      pitchVelocityRef.current = releaseVelocity.pitch;
      lastVelocitySampleAtRef.current = performance.now();
    } else if (applyOptions?.recordVelocity && !gyroControlsView) {
      const now = performance.now();
      const previousAt = lastVelocitySampleAtRef.current;
      const elapsed =
        previousAt === null
          ? 1 / 60
          : Math.max((now - previousAt) / 1000, 1 / 120);
      lastVelocitySampleAtRef.current = now;

      if (delta.yaw !== undefined && Number.isFinite(delta.yaw)) {
        yawVelocityRef.current = limitedYawDelta(current.yaw, targetViewRef.current.yaw, limitsRef.current.yaw) / elapsed;
      }
      if (delta.pitch !== undefined && Number.isFinite(delta.pitch)) {
        pitchVelocityRef.current = (targetViewRef.current.pitch - current.pitch) / elapsed;
      }
      if (delta.fov !== undefined && Number.isFinite(delta.fov)) {
        wheelZoomRef.current = false;
        zoomVelocityRef.current = clamp(delta.fov / elapsed, -180, 180);
      }
    } else if (delta.fov !== undefined && Number.isFinite(delta.fov)) {
      // Replace the last impulse so a wheel burst or trackpad momentum does not compound it.
      wheelZoomRef.current = applyOptions?.zoomEvent?.type === "wheel" && !interactingRef.current;
      const wheelStep = wheelZoomRef.current ? targetViewRef.current.fov - current.fov : 0;
      zoomVelocityRef.current = clamp(wheelStep * WHEEL_ZOOM_INERTIA_GAIN, -180, 180) *
        resolveInertiaStrength(optionsRef.current.zoomInertiaStrength);
    }

    return true;
  };

  useImperativeHandle(
    ref,
    () => ({
      getView: () => ({ ...viewRef.current }),
      getPointerDragState: () => ({ revision: pointerRevisionRef.current, anchored: !gyroActiveRef.current && xrSessionRef.current == null }),
      setSceneViewLimits: (limits) => {
        sceneLimitsRef.current = parseViewLimits(limits);
        refreshLimits();
      },
      setSceneInitialView: (view) => {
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
      setPointerActive: (source, active, releaseOptions) => {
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
          cancelNavigation();
        }
        syncInteracting();
        if (active !== wasActive) {
          markUserInteraction();
        }
        if (active && !wasActive) {
          if (!gyroActiveRef.current) {
            targetViewRef.current = { ...targetViewRef.current, yaw: viewRef.current.yaw, pitch: viewRef.current.pitch };
          }
          eventBusRef.current.emit("viewinteractionstart", { source });
        } else if (!active && wasActive) {
          eventBusRef.current.emit("viewinteractionend", { source });
        }
        if (active || !shouldKeepPointerInertia(
          lastVelocitySampleAtRef.current,
          performance.now(),
          releaseOptions?.cancelled,
        )) {
          stopVelocity();
        }
        if (!active && !mouseActiveRef.current && !touchActiveRef.current) {
          if (wasActive) {
            const strength = resolveInertiaStrength(optionsRef.current.inertiaStrength);
            yawVelocityRef.current *= strength;
            pitchVelocityRef.current *= strength;
            zoomVelocityRef.current *= resolveInertiaStrength(optionsRef.current.zoomInertiaStrength);
            if (hasInertia()) markDirty();
          }
          lastVelocitySampleAtRef.current = null;
          snapTargetToHardLimits();
        }
      },
      isInteractionLocked,
      isUserInteracting,
      markUserInteraction,
      getRotationHold: () =>
        rotationHoldRef.current ? { ...rotationHoldRef.current } : null,
      setGyroActive: (active: boolean) => {
        if (gyroActiveRef.current !== active) pointerRevisionRef.current += 1;
        if (active) {
          cancelNavigation();
        }
        gyroActiveRef.current = active;
        gyroOffsetRef.current = { yaw: 0, pitch: 0 };
        stopVelocity();
        if (!active) {
          markUserInteraction();
          gyroPoseDrivingRef.current = false;
          cameraRollRef.current = 0;
          markDirty();
        }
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
        if (movement < GYRO_POSE_EPSILON) {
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
      setGyroTouchMode: (mode: GyroTouchMode) => {
        gyroTouchModeRef.current = mode;
      },
      setWebVRTouchMode: (mode: GyroTouchMode | null) => {
        if (webVRTouchModeRef.current !== mode) pointerRevisionRef.current += 1;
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
    const delta = Math.min(deltaSeconds, MAX_FRAME_DELTA_SECONDS);
    if (xrSessionRef.current && gl.xr.isPresenting) {
      cancelNavigation();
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
      eulerRef.current.set(
        MathUtils.degToRad(viewRef.current.pitch),
        MathUtils.degToRad(-viewRef.current.yaw),
        MathUtils.degToRad(cameraRollRef.current),
        "YXZ",
      );
      camera.quaternion.setFromEuler(eulerRef.current);
      if (camera.fov !== viewRef.current.fov) {
        camera.fov = viewRef.current.fov;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();

      const emittedView = { ...viewRef.current };
      const lastEmitted = lastEmittedViewRef.current;
      if (!lastEmitted || !viewsEqual(lastEmitted, emittedView)) {
        lastEmittedViewRef.current = emittedView;
        eventBusRef.current.emit("viewchange", emittedView);
      }

      if (completed) {
        activeNavigationRef.current = null;
        markNavigationHold();
        settledRef.current = true;
        eventBusRef.current.emit("viewsettled", emittedView);
        navigation.resolve({ status: "completed" });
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
    if (!interactingRef.current && !gyroActiveRef.current && inertiaEnabled && hasInertia()) {
      const rotationDamping = resolveInertiaDamping(optionsRef.current.inertiaDamping, DRAG_INERTIA_DAMPING);
      const zoomDamping = resolveInertiaDamping(optionsRef.current.zoomInertiaDamping,
        wheelZoomRef.current ? WHEEL_ZOOM_INERTIA_DAMPING : DEFAULT_ZOOM_INERTIA_DAMPING);
      const rotationDecay = Math.exp(-rotationDamping * delta);
      const zoomDecay = Math.exp(-zoomDamping * delta);
      if (resolveInertiaStrength(optionsRef.current.inertiaStrength) === 0) {
        yawVelocityRef.current = pitchVelocityRef.current = 0;
      }
      if (resolveInertiaStrength(optionsRef.current.zoomInertiaStrength) === 0) {
        zoomVelocityRef.current = 0;
      }

      if (yawVelocityRef.current !== 0 && Math.abs(yawVelocityRef.current) >= frictionStop) {
        const previousYaw = targetViewRef.current.yaw;
        targetViewRef.current.yaw = applyLimitedYawDelta(previousYaw, yawVelocityRef.current * delta, limitsRef.current.yaw);
        yawVelocityRef.current = targetViewRef.current.yaw === previousYaw ? 0 : yawVelocityRef.current * rotationDecay;
        markDirty();
      } else {
        yawVelocityRef.current = 0;
      }

      if (pitchVelocityRef.current !== 0 && Math.abs(pitchVelocityRef.current) >= frictionStop) {
        targetViewRef.current.pitch += pitchVelocityRef.current * delta;
        pitchVelocityRef.current *= rotationDecay;
        markDirty();
      } else {
        pitchVelocityRef.current = 0;
      }

      if (zoomVelocityRef.current !== 0 && Math.abs(zoomVelocityRef.current) >= frictionStop) {
        const bounds = limitsRef.current.fov;
        const travelTime = (1 - zoomDecay) / zoomDamping;
        const fov = clampViewAxis(targetViewRef.current.fov + zoomVelocityRef.current * travelTime, bounds);
        targetViewRef.current.fov = fov;
        zoomVelocityRef.current = fov === bounds.min || fov === bounds.max ? 0 : zoomVelocityRef.current * zoomDecay;
        markDirty();
      } else {
        zoomVelocityRef.current = 0;
      }
    } else if (!inertiaEnabled) {
      stopVelocity();
    }

    if (!interactingRef.current) {
      targetViewRef.current = hardConstrainView(targetViewRef.current);
    } else {
      targetViewRef.current = softConstrainView(targetViewRef.current);
    }

    if (!dirtyRef.current) {
      return;
    }

    const targetView = targetViewRef.current;
    const rotateDamping = resolveFollowDamping(
      optionsRef.current.rotateDamping,
      DEFAULT_ROTATE_DAMPING,
    );
    const zoomDamping = resolveFollowDamping(
      optionsRef.current.zoomDamping,
      DEFAULT_ZOOM_DAMPING,
    );
    const rotationFactor = gyroPoseDrivingRef.current
      ? 1
      : dampingFactor(rotateDamping, delta);
    const zoomFactor = dampingFactor(zoomDamping, delta);
    const yawDelta = limitedYawDelta(viewRef.current.yaw, targetView.yaw, limitsRef.current.yaw);
    const smoothedView = {
      yaw: normalizeYaw(viewRef.current.yaw + yawDelta * rotationFactor),
      pitch:
        viewRef.current.pitch +
        (targetView.pitch - viewRef.current.pitch) * rotationFactor,
      fov:
        viewRef.current.fov +
        (targetView.fov - viewRef.current.fov) * zoomFactor,
    };
    const hasSettled =
      Math.abs(shortestYawDelta(smoothedView.yaw, targetView.yaw)) <
        VIEW_SETTLE_EPSILON &&
      Math.abs(smoothedView.pitch - targetView.pitch) < VIEW_SETTLE_EPSILON &&
      Math.abs(smoothedView.fov - targetView.fov) < VIEW_SETTLE_EPSILON;
    viewRef.current = hasSettled ? { ...targetView } : smoothedView;
    eulerRef.current.set(
      MathUtils.degToRad(viewRef.current.pitch),
      MathUtils.degToRad(-viewRef.current.yaw),
      MathUtils.degToRad(cameraRollRef.current),
      "YXZ",
    );
    camera.quaternion.setFromEuler(eulerRef.current);
    if (camera.fov !== viewRef.current.fov) {
      camera.fov = viewRef.current.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();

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

    dirtyRef.current = !hasSettled;
    if (
      dirtyRef.current ||
      interactingRef.current ||
      keyboardActiveRef.current ||
      gyroActiveRef.current
    ) {
      invalidate();
    }
    // In fallback VR, commit the gyro pose before preparing the stereo cameras.
  }, fallbackStereo ? -0.9 : 0);

  return null;
});
