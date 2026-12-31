import { PanoFilterCompareChrome } from "./pano-filter/compare-chrome";
import { AnnotationCameraBridge, AnnotationContext, createAnnotationHost } from "./annotations/host";
import { usePanoUiTranslation } from "./ui-translation";
import { getWebVRIframeSupport } from "./webvr/host";
import { cancelPendingWebXRSession } from "./webvr/webgpu-xr";
import { SpatialHostContext, createSpatialHost } from "./spatial/host";
import { SpatialPanels } from "./spatial/panel";
import { SpatialMediaControls } from "./spatial/media-controls";
import { parseViewLimits, type PanoViewLimits } from "./view-limits";
import { resolveResizeFovMode, type PanoResizeFov } from "./resize-fov";
import { Canvas, events as createPointerEvents, type RootStore } from "@react-three/fiber";
import { CompareChrome } from "./compare/chrome";
import { aimComparePointer, CompareHostContext, createCompareHost } from "./compare/view";
import { createXRStore, XR } from "@react-three/xr";
import {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ComponentPropsWithoutRef,
  CSSProperties,
  ReactNode,
} from "react";
import {
  BackgroundAudioHostContext,
  createBackgroundAudioHost,
  subscribeBackgroundAudioStore,
} from "./background-audio-host";
import { cn } from "./cn";
import { preventWheelPageScroll, wheelTargetCanScroll } from "./contain-wheel";
import { createSceneLoadProgressStore, SceneLoadProgressContext } from "./scene-load-progress";
import { createXRAudioPose } from "./audio/xr-audio-pose";
import { isPanoAudioUnlocked, resumePanoAudio } from "./audio/howl";
import { AutoRotate } from "./auto-rotate";
import {
  ControlClaimsContext,
  DefaultControlChannelContext,
  createControlClaims,
  resetControlClaims,
} from "./control-claims";
import {
  exitElementFullscreen,
  getFullscreenElement,
  isFullscreenEnabled,
  requestElementFullscreen,
  subscribeFullscreenChange,
} from "./fullscreen";
import {
  acquireIphoneLandscapeFullscreen,
  isIphoneLandscapeFullscreenActive,
  releaseIphoneLandscapeFullscreen,
  subscribeIphoneLandscapeFullscreen,
  supportsIphoneLandscapeFullscreen,
} from "./ios-landscape-fullscreen";
import { IphoneLandscapeFullscreenChrome } from "./ios-landscape-fullscreen-chrome";
import {
  HotspotAccessibilityContext,
  useHotspotAccessibilityLayer,
} from "./hotspot/accessibility";
import {
  createHotspotTargetRegistry,
  HotspotTargetRegistryContext,
} from "./hotspot/target-registry";
import type {
  HotspotSizing,
  PanoramaDropEvent,
  PanoramaPointerEvent,
} from "./hotspot/types";
import { HotspotSizingProvider } from "./hotspot/sizing-context";
import {
  KeyboardControls,
  type KeyboardControlsProps,
} from "./keyboard-controls";
import { MouseControls } from "./mouse-controls";
import { createLittlePlanetIntroHost, LittlePlanetIntroContext } from "./little-planet/host";
import { createProjectionRefs, PanoramaProjectionContext } from "./projection/host";
import { FisheyePass } from "./projection/fisheye-pass";
import { LittlePlanetIntro } from "./little-planet/pass";
import type { PanoLittlePlanetIntroOptions } from "./little-planet/options";
import {
  createPanoFilterHost,
  PanoFilterHostContext,
} from "./pano-filter/host";
import {
  createPanoMediaActivationHost,
  getPanoMediaActivationRevision,
  hasPanoMediaActivationIntent,
  needsMediaGesture,
  PanoMediaActivationHostContext,
  subscribePanoMediaActivation,
  type PanoMediaActivationControls,
  type PanoMediaActivationOptions,
} from "./media-activation";
import { isMediaActivationEvent } from "./media-activation-event";
import {
  PanoContextMenu,
  PanoContextMenuActionsContext,
  PanoContextMenuOverlayContext,
  usePanoContextMenuOverlay,
  type PanoContextMenuProps,
} from "./pano-context-menu";
import {
  createPanoEventBus,
  PanoEventBusContext,
} from "./pano-event-bus";
import {
  PanoCursorController,
  resolvePanoCursors,
  type PanoCursors,
} from "./pano-cursor";
import { WebGPUFrame } from "./webgpu-frame";
import { createScreenshotHost, ScreenshotContext, ScreenshotFrame, type PanoScreenshotOptions } from "./screenshot";
import { usePanoRenderer, WebGPURuntimeContext } from "./pano-renderer";
import { PanoPerformanceCollector } from "./performance/collector";
import {
  createPanoPerformanceHost,
  PanoPerformanceHostContext,
} from "./performance/host";
import { PanoQualityContext, PanoQualityTraceBridge } from "./performance/quality-context";
import { AdaptiveDpr, PanoramaDetailDpr, type AdaptiveResolution } from "./performance/adaptive-dpr";
import { StartupPresentation } from "./performance/startup-presentation";
import type { PanoQualityTrace } from "./performance/quality-trace";
import { createMediaRecoveryRegistry } from "./media-recovery";
import { createMediaLifecycle, MediaLifecycleContext } from "./media-lifecycle";
import { MediaRecoveryContext } from "./media-recovery-context";
import { PanoEvents } from "./pano-events";
import { createPanoModalHost } from "./overlay/modal-host";
import { partitionPanoOverlay } from "./overlay/partition";
import {
  PanoModalHostContext,
  PanoOverlayContext,
  PanoOverlayOutletContext,
  usePanoOverlayHost,
  type PanoOverlayRenderContext,
} from "./overlay/pano-overlay";
import { PanoramaEventSurface } from "./panorama-event-surface";
import {
  DEFAULT_PANORAMA_CAMERA_FAR,
  DEFAULT_PANORAMA_CAMERA_NEAR,
} from "./panorama-radius";
import {
  PanoramaViewContext,
  PanoramaViewRuntime,
  type PanoramaViewRuntimeHandle,
} from "./panorama-view-runtime";
import { clampPanoPitch } from "./hotspot/coordinates";
import {
  createScenesHost,
  ScenesHostContext,
} from "./scenes-host";
import { TouchControls } from "./touch-controls";
import {
  PanoChromeOverlayContext,
  usePanoChromeOverlay,
} from "./video/chrome-overlay";
import {
  capturePanoVideoXRRecovery,
  createPanoVideoHost,
  PanoVideoHostContext,
  subscribePanoVideoStore,
} from "./video/host";
import { PanoVideoChromeBridge } from "./video/pano-video-chrome-bridge";
import { PanoVideoVR } from "./video/pano-video-vr";
import { WebVRChromeBridge } from "./webvr/chrome";
import {
  createWebVRHost,
  isMobileVRWaitingForLandscape,
  subscribeWebVRHost,
  WebVRRuntimeContext,
} from "./webvr/host";
import { createWebVRStereoView } from "./webvr/stereo-view";
import { createWebXRHeadView, PanoramaXROrigin } from "./webvr/xr-origin";
import type {
  MouseControlsOptions,
  PanoramaControlsOptions,
  PanoViewNavigationDefaults,
  PanoViewerHandle,
  PanoViewerState,
  TouchControlsOptions,
} from "./types";

const DEFAULT_VIEW: PanoViewerState = {
  yaw: 0,
  pitch: 0,
  fov: 75,
};

const DEFAULT_POINTER_ROTATE_SPEED = 0.35;
const DEFAULT_MOUSE_ZOOM_SPEED = 0.08;

const DEFAULT_CANVAS_STYLE: CSSProperties = {
  display: "block",
  height: "100%",
  width: "100%",
};

export type PanoViewerProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "children" | "onChange" | "contextMenu"
> & {
  children?: ReactNode;
  /** Defaults to auto, which prefers WebGPU and falls back to WebGL. */
  renderer?: "auto" | "webgl";
  /** Viewer-local DOM UI, rendered outside the Three.js tree, including in fullscreen. */
  renderOverlay?: (context: PanoOverlayRenderContext) => ReactNode;
  initialView?: Partial<PanoViewerState>;
  /** Optional first-scene camera animation. Defaults to false. */
  littlePlanetIntro?: boolean | PanoLittlePlanetIntroOptions;
  /**
   * Defaults for imperative `lookTo` / `moveTo` / `zoomTo` / `lookToHotspot`
   * when a call omits `duration`. See `PanoViewNavigationDefaults`.
   */
  navigation?: PanoViewNavigationDefaults;
  /** Camera-center limits; scene limits override individual axes. */
  viewLimits?: PanoViewLimits;
  /** Perspective, vertical-preserving architectural view, or interactive fisheye. */
  viewProjection?: "perspective" | "architectural" | "fisheye";
  /** Architectural correction from 0 to 1. Defaults to 1 in that mode. */
  architectural?: number;
  /** Fisheye amount from 0 to 1. Defaults to 1 in that mode. */
  fisheye?: number;
  /** Keep the viewport inside a cropped panorama when the image is large enough. */
  containCoverage?: boolean;
  /**
   * Field of view kept when the container aspect ratio changes.
   * Defaults to `"vertical"`. `"horizontal"` keeps the left-right span.
   * `"long-edge"` keeps the longer container side, which suits orientation changes.
   * Camera state, navigation, events, and FOV limits still use vertical degrees.
   */
  resizeFov?: PanoResizeFov;
  minFov?: number;
  maxFov?: number;
  controls?: boolean | PanoramaControlsOptions;
  /**
   * Canvas cursor. `true` / omit uses grab / grabbing / pointer / move;
   * `false` leaves the canvas cursor unchanged; an object merges with the
   * defaults (`default`, `dragging`, `hotspot`, `hotspotDragging`).
   */
  cursors?: boolean | PanoCursors;
  /**
   * Cross-device floating hotspot size compensation.
   * Omit uses the built-in default (enabled). `false` disables. An object
   * sets `targetSizePx` / `maxScale`. Project `hotspotSizing` and per-hotspot
   * `sizing` override this value.
   */
  hotspotSizing?: HotspotSizing;
  /**
   * Default context menu. `true` / omit mounts Reset view + Fullscreen;
   * `false` skips the default instance; an object merges appearance and
   * may use `items` (full replace, supports preset ids), or `prepend` /
   * `append` to keep the defaults and add entries. The browser's native
   * context menu is always suppressed on the viewer, including overlays.
   */
  contextMenu?: boolean | PanoContextMenuProps;
  /**
   * Defaults to enabled when a mounted child intends to begin playing media.
   * Unlocks audible playback on the first user gesture when the browser
   * requires one, or immediately when autoplay policy already allows it.
   * Set false to retain the 2.x behavior with no automatic activation.
   */
  mediaActivation?: false | PanoMediaActivationOptions;
  onViewChange?: (view: PanoViewerState) => void;
  onPanoramaClick?: (event: PanoramaPointerEvent) => void;
  onPanoramaDoubleClick?: (event: PanoramaPointerEvent) => void;
  onPanoramaPointerMove?: (event: PanoramaPointerEvent) => void;
  /** Reports a drop on the panorama canvas. Use onDragOver to allow dropping. */
  onPanoramaDrop?: (event: PanoramaDropEvent) => void;
  /** Canvas pixel ratio. Omit for adaptive resolution with a budgeted target up to 3. */
  dpr?: number | [number, number];
  /**
   * Optional recorder for first-visible and sharp frame commits.
   * Sampling stays off unless a run has been started on the trace.
   */
  qualityTrace?: PanoQualityTrace | null;
  /**
   * Render-loop policy. `"always"` (default) renders every display frame.
   * `"demand"` renders only after input, animations, media, or other wakes —
   * better for battery when the view is idle. Forced back to `"always"` while
   * WebVR / XR, Spatial UI, or Compare is active.
   */
  frameloop?: "always" | "demand";
};

type ChannelMount<T> =
  | { mount: false }
  | { mount: true; props: T };

function resolveChannel<T extends { enabled?: boolean }>(
  value: boolean | T | undefined,
  defaults: T,
): ChannelMount<T> {
  if (value === false) {
    return { mount: false };
  }
  if (value === true || value === undefined) {
    return { mount: true, props: { ...defaults } };
  }
  return {
    mount: true,
    props: {
      ...defaults,
      ...value,
      enabled: value.enabled !== false,
    },
  };
}

function resolveContextMenuChannel(
  value: boolean | PanoContextMenuProps | undefined,
): ChannelMount<PanoContextMenuProps> {
  if (value === false) {
    return { mount: false };
  }
  if (value === true || value === undefined) {
    return { mount: true, props: {} };
  }
  return { mount: true, props: { ...value } };
}

function PanoCursorTree({
  cursors,
  children,
}: {
  cursors: ReturnType<typeof resolvePanoCursors>;
  children: ReactNode;
}) {
  if (!cursors) {
    return children;
  }
  return (
    <PanoCursorController cursors={cursors}>{children}</PanoCursorController>
  );
}

function DefaultControlChannels({
  userControlsEnabled,
  mouseChannel,
  touchChannel,
  keyboardChannel,
  fovSpeed,
}: {
  userControlsEnabled: boolean;
  mouseChannel: ChannelMount<MouseControlsOptions>;
  touchChannel: ChannelMount<TouchControlsOptions>;
  keyboardChannel: ChannelMount<KeyboardControlsProps>;
  fovSpeed: number | undefined;
}) {
  const claims = useContext(ControlClaimsContext);
  if (!claims) {
    return null;
  }

  return (
    <DefaultControlChannelContext.Provider value={true}>
      {userControlsEnabled && mouseChannel.mount && claims.mouse === 0 ? (
        <MouseControls {...mouseChannel.props} fovSpeed={fovSpeed} />
      ) : null}
      {userControlsEnabled && touchChannel.mount && claims.touch === 0 ? (
        <TouchControls {...touchChannel.props} />
      ) : null}
      {userControlsEnabled &&
      keyboardChannel.mount &&
      claims.keyboard === 0 ? (
        <KeyboardControls
          {...keyboardChannel.props}
          fovSpeed={keyboardChannel.props.fovSpeed ?? fovSpeed}
        />
      ) : null}
    </DefaultControlChannelContext.Provider>
  );
}

export const PanoViewer = forwardRef<PanoViewerHandle, PanoViewerProps>(
  function PanoViewer(
    {
      children,
      renderer = "auto",
      renderOverlay,
      initialView,
      littlePlanetIntro = false,
      navigation,
      viewLimits,
      viewProjection = "perspective",
      architectural = 1,
      fisheye = 1,
      containCoverage = false,
      resizeFov = "vertical",
      minFov = 30,
      maxFov = 100,
      controls = true,
      cursors,
      hotspotSizing,
      contextMenu = true,
      mediaActivation,
      onViewChange,
      onPanoramaClick,
      onPanoramaDoubleClick,
      onPanoramaPointerMove,
      onPanoramaDrop,
      dpr,
      qualityTrace = null,
      frameloop = "always",
      style,
      "aria-label": providedAriaLabel,
      ...divProps
    },
    ref,
  ) {
    const t = usePanoUiTranslation();
    const ariaLabel = providedAriaLabel ?? t("Panorama viewer");
    const rootRef = useRef<HTMLDivElement>(null);
    const controlsRef = useRef<PanoramaViewRuntimeHandle>(null);
    const spatialHost = useMemo(() => createSpatialHost(), []);
    const spatialRevision = useSyncExternalStore(spatialHost.subscribe, spatialHost.getSnapshot, () => 0);
    const spatialOpen = spatialHost.mode && spatialHost.surfaces.size > 0;
    void spatialRevision;
    const modalHost = useMemo(() => createPanoModalHost(), []);
    const annotationHost = useMemo(createAnnotationHost, []);
    const modalOpen = useSyncExternalStore(modalHost.subscribe, modalHost.getSnapshot, () => false);
    const setControlsRuntime = useCallback((runtime: PanoramaViewRuntimeHandle | null) => {
      controlsRef.current = runtime;
      modalHost.connect(runtime);
      annotationHost.interaction.connect(runtime && {
        acquireInteractionLock: () => runtime.acquireInteractionLock({ freezeView: true }),
      });
    }, [annotationHost, modalHost]);
    const eventBus = useMemo(() => createPanoEventBus(), []);
    const { controls: hotspotAccessibilityControls, registry } =
      useHotspotAccessibilityLayer();
    const hotspotTargetRegistry = useMemo(() => createHotspotTargetRegistry(), []);
    const { api: contextMenuOverlayApi, overlay: contextMenuOverlay } =
      usePanoContextMenuOverlay();
    const { api: chromeOverlayApi, setOverlayNode, overlayElement } =
      usePanoChromeOverlay();
    const videoHost = useMemo(() => createPanoVideoHost(), []);
    const filterHost = useMemo(() => createPanoFilterHost(), []);
    const webVRHost = useMemo(() => createWebVRHost(), []);
    useEffect(() => () => webVRHost.pendingXR?.finish(false), [webVRHost]);
    const vrMode = useSyncExternalStore(
      (listener) => subscribeWebVRHost(webVRHost, listener),
      () => webVRHost.snapshot.mode,
      () => null,
    );
    const vrActive = vrMode !== null;
    const automaticDpr = dpr === undefined;
    const dprRange = useMemo(() => dpr ?? ([1, 2] as [number, number]), [dpr]);
    const [resolution, setResolution] = useState<AdaptiveResolution | null>(null);
    const adaptResolution = automaticDpr && !vrActive;
    const automaticResolution = adaptResolution ? resolution : null;
    const canvasDpr = automaticResolution?.ratio ?? dprRange;
    useLayoutEffect(() => {
      if (!adaptResolution) setResolution(null);
    }, [adaptResolution]);
    const waitingForVRLandscape = useSyncExternalStore(
      (listener) => subscribeWebVRHost(webVRHost, listener),
      () => isMobileVRWaitingForLandscape(webVRHost.snapshot),
      () => false,
    );
    const scenesHost = useMemo(() => createScenesHost(), []);
    const sceneLoadProgress = useMemo(createSceneLoadProgressStore, []);
    const performanceHost = useMemo(createPanoPerformanceHost, []);
    const compareHost = useMemo(createCompareHost, []);
    const compareActive = useSyncExternalStore(
      compareHost.subscribe,
      () => compareHost.config !== null,
      () => false,
    );
    const introHost = useMemo(createLittlePlanetIntroHost, []);
    const projectionRefs = useMemo(createProjectionRefs, []);
    const resolvedResizeFov = resolveResizeFovMode(resizeFov);
    const projectionKey = `${viewProjection}:${architectural}:${fisheye}:${containCoverage}:${resolvedResizeFov}:${initialView?.fov ?? ""}`;
    const projectionKeyRef = useRef(projectionKey);
    if (projectionKeyRef.current !== projectionKey) {
      projectionKeyRef.current = projectionKey;
      projectionRefs.settings.current.revision += 1;
    }
    projectionRefs.settings.current = {
      ...projectionRefs.settings.current,
      mode: viewProjection,
      architectural: Math.min(1, Math.max(0, architectural)),
      fisheye: Math.min(1, Math.max(0, fisheye)),
      containCoverage,
      initialHorizontalFov: undefined,
      fovLocked: initialView?.fov !== undefined,
      resizeFov: resolvedResizeFov,
    };
    const introEnabled = littlePlanetIntro !== false;
    const annotationsBlocked = vrActive || modalOpen || compareActive;
    const annotationContext = useMemo(() => ({ host: annotationHost, blocked: annotationsBlocked }), [annotationHost, annotationsBlocked]);
    const isAnnotationProjectionSuspended = useCallback(() =>
      (introEnabled && introHost.isInputLocked()) || scenesHost.controller?.isTransitioning() === true,
    [introEnabled, introHost, scenesHost]);
    useLayoutEffect(() => {
      if (introEnabled) return;
      const consumeIfReady = ({ status }: ReturnType<typeof sceneLoadProgress.getSnapshot>) => {
        if (compareActive || status === "ready" || status === "error") introHost.finish();
      };
      consumeIfReady(sceneLoadProgress.getSnapshot());
      return sceneLoadProgress.subscribe(consumeIfReady);
    }, [compareActive, introEnabled, introHost, sceneLoadProgress]);
    const resumeView = useRef<PanoViewerState | null>(null);
    const mediaRecovery = useMemo(() => createMediaRecoveryRegistry(), []);
    const mediaLifecycle = useMemo(createMediaLifecycle, []);
    useLayoutEffect(() => {
      const doc = rootRef.current?.ownerDocument;
      if (doc) return mediaLifecycle.attach(doc);
    }, [mediaLifecycle]);
    const screenshot = useMemo(() => createScreenshotHost(rootRef), []);
    const preserveDisplayedScene = useCallback(() => {
      const runtime = controlsRef.current;
      if (runtime) resumeView.current = runtime.getView();
      const sceneId = scenesHost.controller?.getActiveSceneId();
      if (sceneId) scenesHost.recovery = { id: sceneId, project: scenesHost.project };
    }, [scenesHost]);
    useEffect(() => {
      scenesHost.prepareRecovery = preserveDisplayedScene;
      return () => {
        if (scenesHost.prepareRecovery === preserveDisplayedScene) scenesHost.prepareRecovery = null;
      };
    }, [preserveDisplayedScene, scenesHost]);
    const rendererRuntime = usePanoRenderer(renderer, () => {
      capturePanoVideoXRRecovery(videoHost);
      mediaRecovery.captureForReplacement();
      preserveDisplayedScene();
    }, () => {
      screenshot.cancel("The viewer changed rendering backends.");
      if (introHost.isPlaying()) introHost.finish();
      sceneLoadProgress.reset();
    });
    const getRendererBackend = rendererRuntime.getBackend;
    useEffect(() => {
      performanceHost.setBackend(rendererRuntime.backend);
      qualityTrace?.setBackend(rendererRuntime.backend);
    }, [performanceHost, qualityTrace, rendererRuntime.backend]);
    const isComparing = useCallback(() => compareHost.config !== null, [compareHost]);
    // VR / Spatial / Compare keep continuous frames; demand mode is opt-in elsewhere.
    const canvasFrameloop =
      !rendererRuntime.renderChildren
        ? "never"
        : frameloop === "demand" && !vrActive && !spatialOpen && !compareActive
          ? "demand"
          : "always";
    const captureScreenshot = useCallback((options?: PanoScreenshotOptions) => screenshot.capture(options, () => {
      if (webVRHost.snapshot.mode !== null) {
        throw new DOMException("Screenshots are unavailable in VR.", "NotSupportedError");
      }
      if (!getRendererBackend() || rootRef.current?.ownerDocument.hidden ||
          (!compareHost.config && sceneLoadProgress.getSnapshot().status !== "ready") ||
          scenesHost.controller?.isTransitioning()) {
        throw new DOMException("The viewer has no stable panorama frame yet.", "InvalidStateError");
      }
    }), [compareHost, getRendererBackend, sceneLoadProgress, scenesHost, screenshot, webVRHost]);
    const pointerEvents = useCallback((store: RootStore) => {
      const events = createPointerEvents(store);
      return {
        ...events,
        compute(event, state, previous) {
          const pane = aimComparePointer(
            compareHost, event, state.gl.domElement, state.camera,
            state.size, state.gl.getPixelRatio(), state.pointer,
          );
          if (pane) state.raycaster.setFromCamera(state.pointer, pane.camera);
          else events.compute?.(event, state, previous);
        },
      } satisfies typeof events;
    }, [compareHost]);
    const bgmHost = useMemo(() => createBackgroundAudioHost(), []);
    const mediaActivationHost = useMemo(() => createPanoMediaActivationHost(), []);
    const mediaActivationOptions = useMemo<PanoMediaActivationOptions | null>(
      () => (mediaActivation === false ? null : mediaActivation ?? {}),
      [mediaActivation],
    );
    const mediaActivationRevision = useSyncExternalStore(
      (onStoreChange) =>
        subscribePanoMediaActivation(mediaActivationHost, onStoreChange),
      () => getPanoMediaActivationRevision(mediaActivationHost),
      () => getPanoMediaActivationRevision(mediaActivationHost),
    );
    const [mediaActivated, setMediaActivated] = useState(false);
    const stereoView = useMemo(() => createWebVRStereoView(), []);
    const xrHeadView = useMemo(createWebXRHeadView, []);
    const xrAudioPose = useMemo(createXRAudioPose, []);
    const xrStore = useMemo(
      () =>
        createXRStore({
          anchors: false,
          controller: { grabPointer: false },
          hand: { grabPointer: false, touchPointer: false },
          bodyTracking: false,
          depthSensing: false,
          domOverlay: false,
          emulate: false,
          enterGrantedSession: false,
          frameRate: false,
          hitTest: false,
          layers: false,
          meshDetection: false,
          offerSession: false,
          planeDetection: false,
        }),
      [],
    );
    const vrRuntime = useMemo(
      () => ({ host: webVRHost, xrStore, mode: vrMode, stereoView, xrHeadView, xrAudioPose }),
      [webVRHost, xrStore, vrMode, stereoView, xrHeadView, xrAudioPose],
    );
    const mediaActivationControls = useMemo<PanoMediaActivationControls>(
      () => ({
        resumeAudio: () => resumePanoAudio(),
        playVideo: async ({ unmute = false } = {}) => {
          const controller = videoHost.controller;
          if (!controller) {
            return false;
          }
          if (unmute) {
            controller.setMuted(false);
          }
          await controller.play();
          return !controller.getSnapshot().blocked;
        },
        playBackgroundAudio: () => bgmHost.controller?.play() ?? false,
      }),
      [bgmHost, videoHost],
    );
    const runMediaActivation = useCallback(() => {
      const resume = mediaActivationControls.resumeAudio();
      mediaActivationOptions?.onActivate?.(mediaActivationControls);
      return resume;
    }, [mediaActivationControls, mediaActivationOptions]);
    const activateMedia = useCallback(() => {
      setMediaActivated(true);
      return runMediaActivation();
    }, [runMediaActivation]);
    const hasMediaActivationIntent =
      mediaActivationRevision >= 0 && hasPanoMediaActivationIntent(mediaActivationHost);
    const shouldActivateMedia =
      mediaActivationOptions !== null &&
      hasMediaActivationIntent &&
      !mediaActivated;

    useEffect(() => {
      if (!shouldActivateMedia) {
        return;
      }

      let cancelled = false;
      let activating = false;

      const removeListeners = () => {
        window.removeEventListener("pointerdown", handleGesture, true);
        window.removeEventListener("pointerup", handleGesture, true);
        window.removeEventListener("keydown", handleGesture, true);
      };

      const completeIfUnlocked = (requestedVideo: boolean, videoOk: boolean) => {
        if (cancelled || !isPanoAudioUnlocked()) {
          return;
        }
        if (requestedVideo && videoHost.controller && !videoOk) {
          return;
        }
        removeListeners();
        setMediaActivated(true);
      };

      const tryActivate = (gesture?: Event) => {
        if (activating || cancelled) {
          return;
        }
        activating = true;
        let videoPlay: Promise<boolean> | undefined;
        const controls: PanoMediaActivationControls = {
          resumeAudio: mediaActivationControls.resumeAudio,
          playVideo: (options) => {
            const controller = videoHost.controller;
            if (gesture instanceof PointerEvent && controller && !controller.getSnapshot().playing) {
              videoHost.activationPlayEvents.set(gesture, controller);
            }
            const result = mediaActivationControls.playVideo(options);
            videoPlay = result;
            return result;
          },
          playBackgroundAudio: mediaActivationControls.playBackgroundAudio,
        };
        try {
          const resume = controls.resumeAudio();
          mediaActivationOptions?.onActivate?.(controls);
          const requestedVideo = videoPlay !== undefined;
          void Promise.all([resume, videoPlay ?? Promise.resolve(true)]).then(
            ([, videoOk]) => {
              completeIfUnlocked(requestedVideo, videoOk);
            },
            () => {
              completeIfUnlocked(requestedVideo, false);
            },
          );
        } finally {
          activating = false;
        }
      };

      const handleGesture = (event: Event) => {
        if (!isMediaActivationEvent(event)) {
          return;
        }
        tryActivate(event);
      };

      window.addEventListener("pointerdown", handleGesture, { capture: true });
      window.addEventListener("pointerup", handleGesture, { capture: true });
      window.addEventListener("keydown", handleGesture, { capture: true });

      if (!needsMediaGesture()) {
        tryActivate();
      }

      return () => {
        cancelled = true;
        removeListeners();
      };
    }, [
      mediaActivationControls,
      mediaActivationOptions,
      shouldActivateMedia,
      videoHost,
    ]);
    const limitsKey = JSON.stringify(viewLimits);
    const parsedLimits = useMemo(() => parseViewLimits(viewLimits), [limitsKey]);
    const fallbackViewRef = useRef<PanoViewerState>(DEFAULT_VIEW);
    const normalizedMinFov = Math.max(1, Math.min(minFov, maxFov - 1));
    const normalizedMaxFov = Math.min(
      179,
      Math.max(maxFov, normalizedMinFov + 1),
    );
    const normalizedInitialView = useMemo<PanoViewerState>(
      () => ({
        yaw: initialView?.yaw ?? DEFAULT_VIEW.yaw,
        pitch: clampPanoPitch(initialView?.pitch ?? DEFAULT_VIEW.pitch),
        // The runtime applies the effective scene/viewer range, including FOVs
        // outside the legacy minFov/maxFov defaults.
        fov: initialView?.fov ?? DEFAULT_VIEW.fov,
      }),
      [
        initialView?.fov,
        initialView?.pitch,
        initialView?.yaw,
      ],
    );
    fallbackViewRef.current = normalizedInitialView;

    const controlClaims = useMemo(() => createControlClaims(), []);
    resetControlClaims(controlClaims);

    const controlsEnabled = controls !== false;
    const controlOptions = useMemo<PanoramaControlsOptions>(
      () => (typeof controls === "object" ? controls : {}),
      [controls],
    );
    const userControlsEnabled =
      controlsEnabled && controlOptions.enabled !== false;

    const allModeInvert = controlOptions.invert === true;
    const topRotateSpeed =
      controlOptions.rotateSpeed ?? DEFAULT_POINTER_ROTATE_SPEED;
    const topZoomSpeed = controlOptions.zoomSpeed ?? DEFAULT_MOUSE_ZOOM_SPEED;

    const mouseChannel = useMemo(
      () =>
        resolveChannel<MouseControlsOptions>(controlOptions.mouse, {
          enabled: true,
          rotateSpeed: topRotateSpeed,
          zoomSpeed: topZoomSpeed,
          wheel: true,
          invert: allModeInvert,
          buttons: ["left"],
        }),
      [
        allModeInvert,
        controlOptions.mouse,
        topRotateSpeed,
        topZoomSpeed,
      ],
    );
    const touchChannel = useMemo(
      () =>
        resolveChannel<TouchControlsOptions>(controlOptions.touch, {
          enabled: true,
          rotateSpeed: topRotateSpeed,
          invert: allModeInvert,
          pinchZoom: true,
        }),
      [allModeInvert, controlOptions.touch, topRotateSpeed],
    );
    const keyboardChannel = useMemo(
      () =>
        resolveChannel<KeyboardControlsProps>(controlOptions.keyboard, {
          enabled: true,
        }),
      [controlOptions.keyboard],
    );

    const enterFullscreen = useCallback(async () => {
      if (typeof document === "undefined") {
        return;
      }
      const root = rootRef.current;
      if (!root) {
        return;
      }
      if (getFullscreenElement() || isIphoneLandscapeFullscreenActive(root)) {
        return;
      }
      if (isFullscreenEnabled()) {
        await requestElementFullscreen(root);
        return;
      }
      if (supportsIphoneLandscapeFullscreen()) {
        acquireIphoneLandscapeFullscreen(root, "viewer");
      }
    }, []);

    const exitFullscreen = useCallback(async () => {
      if (typeof document === "undefined") {
        return;
      }
      const root = rootRef.current;
      if (root && isIphoneLandscapeFullscreenActive(root)) {
        releaseIphoneLandscapeFullscreen(root, "viewer");
      }
      if (getFullscreenElement()) {
        await exitElementFullscreen();
      }
    }, []);

    const toggleFullscreen = useCallback(async () => {
      if (typeof document === "undefined") {
        return;
      }
      const root = rootRef.current;
      if (!root) {
        return;
      }
      if (getFullscreenElement() || isIphoneLandscapeFullscreenActive(root)) {
        await exitFullscreen();
        return;
      }
      await enterFullscreen();
    }, [enterFullscreen, exitFullscreen]);

    const [isViewerFullscreen, setIsViewerFullscreen] = useState(false);
    const { context: overlayContext, setPortalContainer } = usePanoOverlayHost(isViewerFullscreen);
    const { sceneChildren, overlayElements } = useMemo(
      () => partitionPanoOverlay(children),
      [children],
    );
    useEffect(() => {
      if (modalOpen) contextMenuOverlayApi.setSession(null);
    }, [contextMenuOverlayApi, modalOpen]);

    useEffect(() => {
      if (typeof document === "undefined") {
        return;
      }

      const syncFullscreen = () => {
        const root = rootRef.current;
        if (root && isIphoneLandscapeFullscreenActive(root)) {
          setIsViewerFullscreen(true);
          return;
        }
        const fullscreenElement = getFullscreenElement();
        if (!fullscreenElement || !root) {
          setIsViewerFullscreen(false);
          return;
        }
        setIsViewerFullscreen(
          fullscreenElement === root ||
            fullscreenElement.contains(root) ||
            root.contains(fullscreenElement),
        );
      };

      syncFullscreen();
      const unsubscribeApi = subscribeFullscreenChange(syncFullscreen);
      const unsubscribeIphone = subscribeIphoneLandscapeFullscreen(syncFullscreen);
      return () => {
        unsubscribeApi();
        unsubscribeIphone();
      };
    }, []);

    useEffect(() => {
      const root = rootRef.current;
      return () => {
        if (root) {
          releaseIphoneLandscapeFullscreen(root, "viewer");
        }
      };
    }, []);

    useEffect(() => {
      const root = rootRef.current;
      if (!root) {
        return;
      }

      const suppressNativeContextMenu = (event: Event) => {
        event.preventDefault();
      };
      const suppressSelectStart = (event: Event) => {
        const target = event.target;
        if (!(target instanceof Element)) {
          event.preventDefault();
          return;
        }
        if (
          target.closest(
            "input, textarea, select, [contenteditable=''], [contenteditable='true']",
          )
        ) {
          return;
        }
        event.preventDefault();
      };

      root.addEventListener("contextmenu", suppressNativeContextMenu, true);
      root.addEventListener("selectstart", suppressSelectStart, true);
      return () => {
        root.removeEventListener("contextmenu", suppressNativeContextMenu, true);
        root.removeEventListener("selectstart", suppressSelectStart, true);
      };
    }, []);

    const wheelZoomEnabled = Boolean(
      userControlsEnabled
        && mouseChannel.mount
        && mouseChannel.props.enabled !== false
        && mouseChannel.props.wheel !== false,
    );

    useEffect(() => {
      const root = rootRef.current;
      if (!root || !wheelZoomEnabled) {
        return;
      }
      const onWheel = (event: WheelEvent) => {
        if (wheelTargetCanScroll(root, event)) return;
        preventWheelPageScroll(event);
      };
      root.addEventListener("wheel", onWheel, { passive: false, capture: true });
      return () => root.removeEventListener("wheel", onWheel, { capture: true });
    }, [wheelZoomEnabled]);

    const contextMenuActions = useMemo(
      () => ({
        reset: () => {
          controlsRef.current?.reset();
        },
        toggleFullscreen: () => {
          void toggleFullscreen();
        },
        isFullscreen: isViewerFullscreen,
      }),
      [isViewerFullscreen, toggleFullscreen],
    );

    const contextMenuChannel = useMemo(
      () => resolveContextMenuChannel(contextMenu),
      [contextMenu],
    );
    const resolvedCursors = useMemo(
      () => resolvePanoCursors(cursors),
      [cursors],
    );

    // Bridge deprecated controls.autoRotate / autoRotateSpeed without
    // surfacing @deprecated diagnostics on this compatibility path.
    const legacyAutoRotateOptions = controlOptions as {
      autoRotate?: boolean;
      autoRotateSpeed?: number;
    };
    const [legacyAutoRotate, setLegacyAutoRotate] = useState(
      legacyAutoRotateOptions.autoRotate ?? false,
    );

    useEffect(() => {
      setLegacyAutoRotate(legacyAutoRotateOptions.autoRotate ?? false);
    }, [legacyAutoRotateOptions.autoRotate]);

    const isFullscreenRef = useRef(false);
    isFullscreenRef.current = isViewerFullscreen;

    useImperativeHandle(
      ref,
      () => ({
        getRendererBackend,
        captureScreenshot,
        // -- View --
        getView: () =>
          controlsRef.current?.getView() ?? { ...fallbackViewRef.current },
        setView: (view, options) => {
          if (introHost.isPlaying()) return;
          controlsRef.current?.markUserInteraction();
          controlsRef.current?.setView(view, options);
        },
        reset: () => {
          controlsRef.current?.reset();
        },
        lookTo: (position, options) =>
          controlsRef.current?.lookTo(position, options) ??
          Promise.resolve({ status: "cancelled" }),
        moveTo: (position, options) =>
          controlsRef.current?.moveTo(position, options) ??
          Promise.resolve({ status: "cancelled" }),
        zoomTo: (fov, options) =>
          controlsRef.current?.zoomTo(fov, options) ??
          Promise.resolve({ status: "cancelled" }),
        getHotspotCorners: hotspotTargetRegistry.getCorners,
        lookToHotspot: (id, options) => {
          const position = hotspotTargetRegistry.getPosition(id);
          return position
            ? controlsRef.current?.lookTo(position, options) ??
              Promise.resolve({ status: "cancelled" })
            : Promise.resolve({ status: "not-found" });
        },
        activateMedia,

        // -- Fullscreen --
        enterFullscreen,
        exitFullscreen,
        toggleFullscreen,
        isFullscreen: () => isFullscreenRef.current,

        getSceneLoadProgress: sceneLoadProgress.getSnapshot,
        subscribeSceneLoadProgress: sceneLoadProgress.subscribe,

        // -- Scenes --
        setScene: (id) => scenesHost.controller?.setScene(id) ?? false,
        nextScene: () => scenesHost.controller?.nextScene() ?? false,
        previousScene: () => scenesHost.controller?.previousScene() ?? false,
        getActiveSceneId: () =>
          scenesHost.controller?.getActiveSceneId() ?? null,
        getSceneIds: () => scenesHost.controller?.getSceneIds() ?? [],
        isSceneTransitioning: () =>
          scenesHost.controller?.isTransitioning() ?? false,

        // -- WebVR --
        enterVR: () =>
          webVRHost.controller?.enterVR() ?? Promise.resolve(false),
        exitVR: () => {
          cancelPendingWebXRSession(webVRHost);
          return webVRHost.controller?.exitVR() ?? Promise.resolve();
        },
        toggleVR: () =>
          webVRHost.controller?.toggleVR() ?? Promise.resolve(false),
        isVRAvailable: () => webVRHost.snapshot.available,
        isVREnabled: () => webVRHost.snapshot.mode !== null,
        getVRMode: () => webVRHost.snapshot.mode,
        getVRState: () => webVRHost.state,
        getIframeSupport: () => getWebVRIframeSupport(webVRHost),
        subscribeVR: (onStoreChange) =>
          subscribeWebVRHost(webVRHost, onStoreChange),
        requestVRPermission: () =>
          webVRHost.controller?.requestPermission() ??
          Promise.resolve(false),

        // -- Video --
        getVideo: () => videoHost.controller,
        subscribeVideo: (onStoreChange) =>
          subscribePanoVideoStore(videoHost, onStoreChange),
        playVideo: () =>
          videoHost.controller?.play() ?? Promise.resolve(),
        pauseVideo: () => videoHost.controller?.pause(),
        toggleVideo: () => videoHost.controller?.togglePlay(),
        seekVideo: (time) => videoHost.controller?.seek(time),
        setVideoVolume: (vol) => videoHost.controller?.setVolume(vol),
        setVideoMuted: (m) => videoHost.controller?.setMuted(m),
        toggleVideoMuted: () => videoHost.controller?.toggleMuted(),

        // -- Background Audio --
        getBackgroundAudio: () => bgmHost.controller,
        subscribeBackgroundAudio: (onStoreChange) =>
          subscribeBackgroundAudioStore(bgmHost, onStoreChange),
        playBackgroundAudio: () => {
          bgmHost.controller?.play();
          return Promise.resolve();
        },
        pauseBackgroundAudio: () => bgmHost.controller?.pause(),
        toggleBackgroundAudio: () => bgmHost.controller?.togglePlay(),
        setBackgroundAudioVolume: (vol) =>
          bgmHost.controller?.setVolume(vol),
        setBackgroundAudioMuted: (m) => bgmHost.controller?.setMuted(m),
        toggleBackgroundAudioMuted: () =>
          bgmHost.controller?.toggleMuted(),

        // -- Deprecated --
        startAutoRotate: () => {
          setLegacyAutoRotate(true);
        },
        stopAutoRotate: () => {
          setLegacyAutoRotate(false);
        },
      }),
      [
        bgmHost,
        activateMedia,
        introHost,
        enterFullscreen,
        exitFullscreen,
        getRendererBackend,
        captureScreenshot,
        scenesHost,
        sceneLoadProgress,
        hotspotTargetRegistry,
        toggleFullscreen,
        videoHost,
        webVRHost,
      ],
    );

    const rootStyle = useMemo<CSSProperties>(
      () => ({
        // Keep hotspot HTML, dialogs, and chrome below host UI outside this viewer.
        isolation: "isolate",
        overflow: "hidden",
        position: "relative",
        ...style,
      }),
      [style],
    );

    return (
      <div
        {...divProps}
        className={cn("pano-viewer", divProps.className)}
        data-pano-viewer=""
        data-pano-vr-waiting-for-landscape={waitingForVRLandscape ? "" : undefined}
        data-pano-renderer={rendererRuntime.backend ?? undefined}
        data-pano-target-dpr={automaticResolution?.target}
        ref={rootRef}
        aria-label={ariaLabel}
        style={rootStyle}
      >
        <div data-pano-background="" inert={modalOpen} style={{ position: "absolute", inset: 0 }}>
        {rendererRuntime.mountCanvas && <Canvas
          key={rendererRuntime.key}
          ref={rendererRuntime.attachCanvas}
          onCreated={rendererRuntime.onCreated}
          frameloop={canvasFrameloop}
          // WebGPU tone mapping affects the whole frame, including panorama textures.
          flat={rendererRuntime.key === "webgpu"}
          aria-label={t("{viewer} canvas").replace("{viewer}", ariaLabel)}
          className="pano-render-surface"
          data-pano-screenshot-canvas=""
          events={pointerEvents}
          // Container-only resizes also use react-use-measure's scroll debounce.
          resize={{ debounce: 0 }}
          camera={{
            far: DEFAULT_PANORAMA_CAMERA_FAR,
            fov: normalizedInitialView.fov,
            near: DEFAULT_PANORAMA_CAMERA_NEAR,
            position: [0, 0, 0.01],
          }}
          dpr={canvasDpr}
          gl={rendererRuntime.gl}
          style={DEFAULT_CANVAS_STYLE}
        >
          {rendererRuntime.renderChildren && <WebGPURuntimeContext.Provider value={rendererRuntime.runtime}>
          {rendererRuntime.runtime && <WebGPUFrame passes={rendererRuntime.runtime.passes} />}
          <XR store={xrStore}>
          <WebVRRuntimeContext.Provider
            value={vrRuntime}
          >
          <SpatialHostContext.Provider value={spatialHost}>
          <PanoModalHostContext.Provider value={modalHost}>
          <PanoramaXROrigin headView={xrHeadView} audioPose={xrAudioPose} />
          <HotspotAccessibilityContext.Provider value={registry}>
            <HotspotTargetRegistryContext.Provider value={hotspotTargetRegistry}>
            <PanoEventBusContext.Provider value={eventBus}>
              <PanoCursorTree cursors={resolvedCursors}>
              <PanoramaViewContext.Provider value={controlsRef}>
                <StartupPresentation enabled={!introEnabled && !vrActive && !compareActive && !spatialOpen && viewProjection !== "fisheye"}>
                <PanoContextMenuOverlayContext.Provider
                  value={contextMenuOverlayApi}
                >
                  <PanoChromeOverlayContext.Provider value={chromeOverlayApi}>
                  <PanoVideoHostContext.Provider value={videoHost}>
                  <MediaLifecycleContext.Provider value={mediaLifecycle}>
                  <MediaRecoveryContext.Provider value={mediaRecovery}>
                  <PanoFilterHostContext.Provider value={filterHost}>
                  <PanoContextMenuActionsContext.Provider
                    value={contextMenuActions}
                  >
                  <ScenesHostContext.Provider value={scenesHost}>
                  <SceneLoadProgressContext.Provider value={sceneLoadProgress}>
                  <LittlePlanetIntroContext.Provider value={introEnabled ? introHost : null}>
                  <PanoramaProjectionContext.Provider value={projectionRefs}>
                  <BackgroundAudioHostContext.Provider value={bgmHost}>
                  <PanoMediaActivationHostContext.Provider value={mediaActivationHost}>
                  <CompareHostContext.Provider value={compareHost}>
                  <ScreenshotContext.Provider value={screenshot}>
                  <PanoramaViewRuntime
                    ref={setControlsRuntime}
                    eventBus={eventBus}
                    initialView={normalizedInitialView}
                    resumeView={resumeView}
                    viewLimits={parsedLimits}
                    maxFov={normalizedMaxFov}
                    minFov={normalizedMinFov}
                    navigation={navigation}
                    options={controlOptions}
                  />
                  <AnnotationCameraBridge host={annotationHost} isSuspended={isAnnotationProjectionSuspended} />
                  {(onViewChange ||
                    onPanoramaClick ||
                    onPanoramaDoubleClick ||
                    onPanoramaPointerMove) && (
                    <PanoEvents
                      onViewChange={onViewChange}
                      onClick={onPanoramaClick}
                      onDoubleClick={onPanoramaDoubleClick}
                      onPointerMove={onPanoramaPointerMove}
                    />
                  )}
                  <AutoRotate
                    enabled={legacyAutoRotate && !spatialOpen}
                    speed={legacyAutoRotateOptions.autoRotateSpeed}
                  />
                  <PanoramaEventSurface
                    videoInteractionsDisabled={vrActive || modalOpen}
                    onDrop={vrActive || modalOpen ? undefined : onPanoramaDrop}
                  />
                  {contextMenuChannel.mount ? (
                    <PanoContextMenu {...contextMenuChannel.props} />
                  ) : null}
                  <PanoQualityContext.Provider value={qualityTrace}>
                  <PanoramaDetailDpr.Provider value={automaticResolution?.target ?? null}>
                  <ControlClaimsContext.Provider value={controlClaims}>
                    <SpatialPanels />
                    {vrActive && <PanoVideoVR />}
                    <HotspotSizingProvider viewer={hotspotSizing}>
                      {sceneChildren}
                    </HotspotSizingProvider>
                    <DefaultControlChannels
                      fovSpeed={controlOptions.fovSpeed}
                      keyboardChannel={keyboardChannel}
                      mouseChannel={mouseChannel}
                      touchChannel={touchChannel}
                      userControlsEnabled={userControlsEnabled}
                    />
                    {introEnabled && <LittlePlanetIntro options={littlePlanetIntro} blocked={vrActive || modalOpen} />}
                    {viewProjection === "fisheye" && <FisheyePass />}
                  </ControlClaimsContext.Provider>
                  <ScreenshotFrame host={screenshot} gpuDraw={rendererRuntime.runtime?.passes.render} isComparing={isComparing} />
                  <PanoPerformanceCollector host={performanceHost} />
                  {adaptResolution ? (
                    <AdaptiveDpr multiPass={compareActive || Boolean(spatialOpen) || viewProjection === "fisheye"} onChange={setResolution} />
                  ) : null}
                  {qualityTrace ? <PanoQualityTraceBridge dpr={automaticResolution?.target ?? dprRange} trace={qualityTrace} /> : null}
                  </PanoramaDetailDpr.Provider>
                  </PanoQualityContext.Provider>
                  </ScreenshotContext.Provider>
                  </CompareHostContext.Provider>
                  </PanoMediaActivationHostContext.Provider>
                  </BackgroundAudioHostContext.Provider>
                  </PanoramaProjectionContext.Provider>
                  </LittlePlanetIntroContext.Provider>
                  </SceneLoadProgressContext.Provider>
                  </ScenesHostContext.Provider>
                  </PanoContextMenuActionsContext.Provider>
                  </PanoFilterHostContext.Provider>
                  </MediaRecoveryContext.Provider>
                  </MediaLifecycleContext.Provider>
                  </PanoVideoHostContext.Provider>
                  </PanoChromeOverlayContext.Provider>
                </PanoContextMenuOverlayContext.Provider>
                </StartupPresentation>
              </PanoramaViewContext.Provider>
              </PanoCursorTree>
            </PanoEventBusContext.Provider>
            </HotspotTargetRegistryContext.Provider>
          </HotspotAccessibilityContext.Provider>
          </PanoModalHostContext.Provider>
          </SpatialHostContext.Provider>
          </WebVRRuntimeContext.Provider>
          </XR>
          </WebGPURuntimeContext.Provider>}
        </Canvas>}
        <div
          className="pano-chrome-overlay"
          data-pano-chrome-overlay=""
          ref={setOverlayNode}
        >
          <div hidden={vrActive} inert={vrActive}>
          <CompareChrome host={compareHost} />
          <PanoFilterCompareChrome host={filterHost} hidden={vrActive || compareActive} />
          <PanoVideoChromeBridge
            fullscreen={contextMenuActions}
            host={videoHost}
            overlayElement={overlayElement}
            webVRHost={webVRHost}
          />
          </div>
          <WebVRChromeBridge host={webVRHost} />
          <IphoneLandscapeFullscreenChrome viewerRef={rootRef} webVRHost={webVRHost} />
        </div>
        <div hidden={vrActive} inert={vrActive}>
          {contextMenuOverlay}
          {hotspotAccessibilityControls}
        </div>
        </div>
        <MediaLifecycleContext.Provider value={mediaLifecycle}>
        <SpatialHostContext.Provider value={spatialHost}>
        <ScenesHostContext.Provider value={scenesHost}>
        <SceneLoadProgressContext.Provider value={sceneLoadProgress}>
        <PanoPerformanceHostContext.Provider value={performanceHost}>
        <PanoEventBusContext.Provider value={eventBus}>
          <PanoModalHostContext.Provider value={modalHost}>
            <PanoOverlayContext.Provider value={overlayContext}>
              <PanoOverlayOutletContext.Provider value={true}>
                <SpatialMediaControls />
                <div
                  data-pano-overlay=""
                  ref={setPortalContainer}
                  style={{ position: "absolute", inset: 0, zIndex: 30, pointerEvents: "none" }}
                >
                  {/* Keep the portal host measurable for spatial dialog capture. */}
                  <div data-pano-screen-overlay="" inert={vrActive} style={{ display: vrActive ? "none" : "contents" }}>
                    <AnnotationContext.Provider value={annotationContext}>
                      {renderOverlay?.(overlayContext)}
                      {overlayElements}
                    </AnnotationContext.Provider>
                  </div>
                </div>
              </PanoOverlayOutletContext.Provider>
            </PanoOverlayContext.Provider>
          </PanoModalHostContext.Provider>
        </PanoEventBusContext.Provider>
        </PanoPerformanceHostContext.Provider>
        </SceneLoadProgressContext.Provider>
        </ScenesHostContext.Provider>
        </SpatialHostContext.Provider>
        </MediaLifecycleContext.Provider>
      </div>
    );
  },
);
