import type { BackgroundAudioController } from "./background-audio-host";
import type { KeyboardControlsProps } from "./keyboard-controls";
import type { HotspotCorners, HotspotPosition } from "./hotspot/types";
import type { SceneLoadProgress } from "./scene-load-progress";
import type { PanoVideoController } from "./video/types";
import type { WebVRMode, WebVRState } from "./webvr/types";

/** Rendering capability only; target pages may still reject embedding. */
export type PanoIframeSupport = Readonly<{
  sameOrigin: "native" | "limited";
  crossOrigin: "native" | "unsupported";
}>;

export const NATIVE_IFRAME_SUPPORT: PanoIframeSupport = Object.freeze({
  sameOrigin: "native",
  crossOrigin: "native",
});
export const SPATIAL_IFRAME_SUPPORT: PanoIframeSupport = Object.freeze({
  sameOrigin: "limited",
  crossOrigin: "unsupported",
});

export type PanoViewerState = {
  /** Horizontal look angle in degrees. Positive values look right. */
  yaw: number;
  /** Vertical look angle in degrees. Positive values look up. */
  pitch: number;
  /** Vertical perspective field of view in degrees. */
  fov: number;
};

export type SetPanoViewerOptions = {
  /** Apply the new view immediately instead of preserving current inertia. */
  immediate?: boolean;
};

/** Built-in interpolation curves for imperative panorama navigation. */
export type PanoViewEasing = "linear" | "easeInOutCubic";

/** Common options for timed imperative panorama navigation. */
export type PanoViewNavigationOptions = {
  /**
   * Animation time in milliseconds. When omitted, duration is derived from
   * angular distance, FOV, and `speed`. Pass 0 to apply immediately.
   */
  duration?: number;
  /**
   * Peak screen speed in viewport heights per second. Used only when
   * `duration` is omitted. Defaults to the viewer `navigation.speed` or 0.8.
   */
  speed?: number;
  /**
   * Acceleration from rest, in viewport heights per second squared.
   * Defaults to 1.2. Pass 0 to start at cruise speed.
   */
  acceleration?: number;
  /**
   * Deceleration before stopping, in viewport heights per second squared.
   * Defaults to 0.8, gentler than the start. Pass 0 to stop without slowing down.
   */
  deceleration?: number;
  /**
   * When true, long turns at a narrow FOV temporarily widen mid-path so the
   * image does not rush past. The widening is capped to limit edge distortion
   * (about 1.3x edge stretch and 120° horizontal). Defaults to the viewer
   * `navigation.flyOut`.
   */
  flyOut?: boolean;
  /**
   * Interpolation curve. Omit to accelerate from rest, cruise, then decelerate
   * to a stop. `"linear"` and `"easeInOutCubic"` bypass that speed profile.
   */
  easing?: PanoViewEasing;
  /** Whether yaw crosses the ±180° seam through the shorter path. Defaults to true. */
  shortestPath?: boolean;
};

/** Viewer-level defaults for imperative panorama navigation. */
export type PanoViewNavigationDefaults = {
  /**
   * Peak screen speed in viewport heights per second when `duration` is
   * omitted. Defaults to 0.8.
   */
  speed?: number;
  /**
   * Acceleration from rest, in viewport heights per second squared.
   * Defaults to 1.2. `0` starts at cruise speed.
   */
  acceleration?: number;
  /**
   * Deceleration before stopping, in viewport heights per second squared.
   * Defaults to 0.8. `0` stops without slowing down.
   */
  deceleration?: number;
  /** Lower clamp for automatic durations, in milliseconds. Defaults to 300. */
  minDuration?: number;
  /** Upper clamp for automatic durations, in milliseconds. Defaults to 5000. */
  maxDuration?: number;
  /**
   * Default interpolation curve. Omit for the accelerate / cruise / decelerate
   * profile. `"linear"` and `"easeInOutCubic"` bypass it.
   */
  easing?: PanoViewEasing;
  /**
   * Default for long narrow-FOV turns: temporarily widen mid-path.
   * Defaults to false.
   */
  flyOut?: boolean;
};

/** Navigation options that may also change the field of view. */
export type PanoViewLookToOptions = PanoViewNavigationOptions & {
  /** Target vertical field of view in degrees. Omit to preserve the current FOV. */
  fov?: number;
};

export type PanoViewNavigationResult = {
  status: "completed" | "cancelled" | "not-found";
};

export type PanoRendererBackend = "webgpu" | "webgl";

export type PanoViewerHandle = {
  /** The active canvas backend, or null while no renderer is ready. */
  getRendererBackend: () => PanoRendererBackend | null;
  /** Capture the current viewer frame as an encoded PNG or JPEG. */
  captureScreenshot: (options?: PanoScreenshotOptions) => Promise<Blob>;
  // -- View --
  getView: () => PanoViewerState;
  setView: (
    view: Partial<PanoViewerState>,
    options?: SetPanoViewerOptions,
  ) => void;
  reset: () => void;
  /** Animate to a yaw/pitch position, optionally changing FOV. */
  lookTo: (
    position: HotspotPosition,
    options?: PanoViewLookToOptions,
  ) => Promise<PanoViewNavigationResult>;
  /** Animate yaw and pitch while preserving the current FOV. */
  moveTo: (
    position: HotspotPosition,
    options?: PanoViewNavigationOptions,
  ) => Promise<PanoViewNavigationResult>;
  /** Animate FOV while preserving the current yaw and pitch. */
  zoomTo: (
    fov: number,
    options?: Omit<PanoViewNavigationOptions, "shortestPath">,
  ) => Promise<PanoViewNavigationResult>;
  /** Read the displayed rectangle corners of a mounted image or video hotspot. */
  getHotspotCorners: (id: string) => HotspotCorners | null;
  /** Animate to the representative position of a mounted hotspot. */
  lookToHotspot: (
    id: string,
    options?: PanoViewLookToOptions,
  ) => Promise<PanoViewNavigationResult>;

  /** Runs the same first-interaction media activation used by PanoViewer. */
  activateMedia: () => Promise<void>;

  // -- Fullscreen --
  enterFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
  toggleFullscreen: () => Promise<void>;
  isFullscreen: () => boolean;

  /** Read the latest first-picture loading snapshot, also for standalone sources. */
  getSceneLoadProgress: () => SceneLoadProgress;
  /** Observe changes after subscription. Read the current snapshot with getSceneLoadProgress. */
  subscribeSceneLoadProgress: (listener: (progress: SceneLoadProgress) => void) => () => void;

  // -- Scenes (no-op / null without <Scenes />) --
  setScene: (id: string) => boolean;
  nextScene: () => boolean;
  previousScene: () => boolean;
  getActiveSceneId: () => string | null;
  getSceneIds: () => readonly string[];
  isSceneTransitioning: () => boolean;

  // -- WebVR (no-op / false / null without <WebVR />) --
  enterVR: () => Promise<boolean>;
  exitVR: () => Promise<void>;
  toggleVR: () => Promise<boolean>;
  isVRAvailable: () => boolean;
  isVREnabled: () => boolean;
  getVRMode: () => WebVRMode | null;
  getVRState: () => WebVRState;
  /** Subscribe with subscribeVR. Limited means snapshot rendering, not full browser interaction. */
  getIframeSupport: () => PanoIframeSupport;
  subscribeVR: (onStoreChange: () => void) => () => void;
  requestVRPermission: () => Promise<boolean>;

  // -- Video (no-op / null without <PanoVideo />) --
  getVideo: () => PanoVideoController | null;
  subscribeVideo: (onStoreChange: () => void) => () => void;
  playVideo: () => Promise<void>;
  pauseVideo: () => void;
  toggleVideo: () => void;
  seekVideo: (time: number) => void;
  setVideoVolume: (volume: number) => void;
  setVideoMuted: (muted: boolean) => void;
  toggleVideoMuted: () => void;

  // -- Background Audio (no-op / null without <BackgroundAudio />) --
  getBackgroundAudio: () => BackgroundAudioController | null;
  subscribeBackgroundAudio: (onStoreChange: () => void) => () => void;
  playBackgroundAudio: () => Promise<void>;
  pauseBackgroundAudio: () => void;
  toggleBackgroundAudio: () => void;
  setBackgroundAudioVolume: (volume: number) => void;
  setBackgroundAudioMuted: (muted: boolean) => void;
  toggleBackgroundAudioMuted: () => void;

  /** @deprecated Control an AutoRotate component's enabled prop instead. */
  startAutoRotate: () => void;
  /** @deprecated Control an AutoRotate component's enabled prop instead. */
  stopAutoRotate: () => void;
};

export type MouseControlButton = "left" | "middle" | "right";

/** Options for the default mouse control channel (also MouseControls props). */
export type MouseControlsOptions = {
  /** Whether mouse handling is active. Defaults to true. */
  enabled?: boolean;
  /** Pointer drag speed: 0.35 (default) tracks 1:1; other values scale displacement relative to it. */
  rotateSpeed?: number;
  /** Wheel zoom multiplier. Defaults to 0.08. */
  zoomSpeed?: number;
  /** Whether mouse-wheel zoom is enabled. Defaults to true. */
  wheel?: boolean;
  /** Inverts drag direction. Defaults to the all-mode `invert` value. */
  invert?: boolean;
  /** Mouse buttons that may drag the panorama. Defaults to `["left"]`. */
  buttons?: readonly MouseControlButton[];
};

/** Options for the default touch control channel (also TouchControls props). */
export type TouchControlsOptions = {
  /** Whether touch handling is active. Defaults to true. */
  enabled?: boolean;
  /** Pointer drag speed: 0.35 (default) tracks 1:1; other values scale displacement relative to it. */
  rotateSpeed?: number;
  /** Inverts drag direction. Defaults to the all-mode `invert` value. */
  invert?: boolean;
  /** Whether two-finger pinch zoom is enabled. Defaults to true. */
  pinchZoom?: boolean;
};

export type PanoramaControlsOptions = {
  /**
   * Master switch for user view controls. Defaults to true. Setting
   * `controls={false}` on PanoViewer still disables all user input.
   */
  enabled?: boolean;
  /** Enables drag and zoom inertia. Defaults to true. */
  inertia?: boolean;
  /** Rotation speed multiplier on drag release, from 0 to 3. Defaults to 1. Use 0 to disable coasting. */
  inertiaStrength?: number;
  /** Rotation deceleration after drag release, from 1 to 32 in seconds^-1. Defaults to 8. */
  inertiaDamping?: number;
  /** Wheel and pinch zoom coasting strength, from 0 to 3. Defaults to 1. Use 0 to disable coasting. */
  zoomInertiaStrength?: number;
  /** Zoom coasting deceleration, from 1 to 32 in seconds^-1. Defaults to 6 for wheel and 12 for pinch. */
  zoomInertiaDamping?: number;
  /** @deprecated Render <AutoRotate enabled /> inside PanoViewer instead. */
  autoRotate?: boolean;
  /** @deprecated Use AutoRotate's speed prop instead. */
  autoRotateSpeed?: number;
  /**
   * Inverts drag/pan direction for mouse and touch. Defaults to false.
   * Per-channel `invert` on MouseControls / TouchControls overrides this.
   */
  invert?: boolean;
  /**
   * Allows pitch and FOV to briefly overshoot hard limits while dragging,
   * then spring back on release. Defaults to false.
   */
  bouncingLimits?: boolean;
  /**
   * Maximum FOV change rate in degrees per second for wheel and keyboard
   * zoom. When omitted, no extra rate cap is applied.
   */
  fovSpeed?: number;
  /**
   * Minimum angular speed threshold for ending coasting. Defaults to 0.01.
   * The viewer also stops coasting when the remaining motion is visually small.
   */
  frictionStop?: number;
  /**
   * Default pointer drag speed for mouse and touch. 0.35 tracks 1:1; other values scale displacement relative to it.
   * Prefer `controls.mouse` / `controls.touch` for per-channel overrides.
   */
  rotateSpeed?: number;
  /**
   * Default wheel zoom multiplier for mouse. Defaults to 0.08.
   * Prefer `controls.mouse.zoomSpeed` for overrides.
   */
  zoomSpeed?: number;
  /**
   * Rotation target-following speed outside anchored pointer drags, in seconds^-1. Defaults to 14; use 0 for
   * immediate response. Must be a non-negative finite number.
   */
  rotateDamping?: number;
  /**
   * Zoom target-following speed in seconds^-1. Defaults to 16, with faster
   * following for continuous wheel and pinch input. Use 0 for immediate
   * target following. Must be a non-negative finite number.
   */
  zoomDamping?: number;
  /**
   * Mouse channel. `true` / omit mounts defaults; `false` disables the
   * default instance; an object merges with defaults and supports `enabled`.
   * Rendering `<MouseControls />` as a child also replaces the default.
   */
  mouse?: boolean | MouseControlsOptions;
  /**
   * Touch channel. Same shape as `mouse`.
   */
  touch?: boolean | TouchControlsOptions;
  /**
   * Keyboard channel. Same shape as `mouse`. Rendering `<KeyboardControls />`
   * as a child replaces the default (no need to set this to false).
   */
  keyboard?: boolean | KeyboardControlsProps;
};
import type { PanoScreenshotOptions } from "./screenshot";
