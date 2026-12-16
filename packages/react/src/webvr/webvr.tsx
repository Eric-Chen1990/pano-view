import { WebGPURuntimeContext } from "../pano-renderer";
import { cancelPendingWebXRSession, connectWebGPUXR, endWebXRSession, handOffWebXRSession, releaseWebVRCanvas, requestWebVRSession } from "./webgpu-xr";
import { WebVRInputBridge } from "./input-bridge";
import { bindEmulatedXRViewport } from "./emulated-viewport";
import { useStore, useThree } from "@react-three/fiber";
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
import { WebVRGyro } from "../gyro";
import type { GyroHandle } from "../gyro";
import { PanoEventBusContext } from "../pano-event-bus";
import { PanoramaViewContext } from "../panorama-view-runtime";
import { detectWebVRCapabilities } from "./detect";
import { createVREnterGate, shouldForwardGyroDenied } from "./enter-gate";
import type { WebVRCapabilities } from "./detect";
import {
  resolveScreensizeFromDpdb,
  normalizeDatabaseUrl,
} from "./dpdb";
import {
  WebVRRuntimeContext,
  getWebVRState,
  isMobileVRWaitingForLandscape,
  subscribeWebVRHost,
  updateWebVRHost,
  type WebVRController,
} from "./host";
import {
  clearWebVRSettings,
  loadWebVRSettings,
  resolveInitialWebVRSettings,
  resolveWebVRProfile,
  saveWebVRSettings,
} from "./profiles";
import {
  enterWebVRPresentation,
  leaveWebVRPresentation,
  subscribeWebVRPresentationExit,
} from "./presentation";
import { DEFAULT_WEBVR_CURSOR_DWELL_MS, MOBILE_VR_RETICLE_SCALE, WebVRReticle } from "./reticle";
import { observeMobileVROrientation } from "./orientation";
import { WebVRStereoRenderer } from "./stereo";
import { clampWebVROversampling } from "./stereo-layout";
import type {
  WebVRHandle,
  WebVRMode,
  WebVRProps,
  WebVRSettings,
} from "./types";
import {
  exitWebVRPointerLock,
  requestWebVRPointerLock,
  useWebVRPointerLock,
} from "./pointerlock";
import {
  acquireWebVRWakeLock,
  releaseWebVRWakeLock,
  useWebVRWakeLock,
} from "./wakelock";
import {
  applyWebVRFrameRate,
  clampWebVRFoveation,
} from "./xr-quality";

function initializeSettings(
  screensize: WebVRProps["screensize"],
  profile: WebVRProps["profile"],
  mode: "fake" | "mobilevr" = "fake",
): WebVRSettings {
  return resolveInitialWebVRSettings(screensize, profile, loadWebVRSettings(mode));
}

function getViewerElement(canvas: HTMLCanvasElement): Element {
  return canvas.closest("[data-pano-viewer]") ?? canvas.parentElement ?? canvas;
}

export const WebVR = forwardRef<WebVRHandle, WebVRProps>(function WebVR(
  {
    interactionMode = "auto",
    chrome = true,
    mobileVr = true,
    desktopSupport = false,
    fakeSupport = true,
    screensize,
    databaseUrl,
    profile,
    absolute = false,
    north = 0,
    friction = 0,
    touchSupport,
    oversampling = 1,
    foveation,
    frameRate,
    cursor = true,
    cursorDwellMs = DEFAULT_WEBVR_CURSOR_DWELL_MS,
    wakelock = true,
    mousePointerLock = true,
    onAvailable,
    onUnavailable,
    onEnterVR,
    onExitVR,
    onDenied,
    onUnknownDevice,
  },
  ref,
) {
  const runtime = useContext(WebVRRuntimeContext);
  const gpu = useContext(WebGPURuntimeContext);
  const store = useStore();
  const mounted = useRef(false);
  const enterGateRef = useRef(createVREnterGate());
  const enterRequestRef = useRef(0);
  const enterOwnsPermissionRef = useRef(false);
  const presentationHeldRef = useRef(false);
  const controllerRef = useRef<WebVRController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const controlsRef = useContext(PanoramaViewContext);
  const eventBus = useContext(PanoEventBusContext);
  const gl = useThree((state) => state.gl);
  const gyroRef = useRef<GyroHandle>(null);
  const capabilitiesRef = useRef<WebVRCapabilities>({
    mobile: false,
    sensor: false,
    webxr: false,
  });
  const availableRef = useRef(false);
  const modeRef = useRef<WebVRMode | null>(null);
  const mobileEntryYawRef = useRef<number | undefined>(undefined);
  const webXRSessionRef = useRef<XRSession | null>(null);
  const dpdbRequestIdRef = useRef(0);
  const databaseUrlRef = useRef(databaseUrl);
  databaseUrlRef.current = databaseUrl;
  const oversamplingRef = useRef(clampWebVROversampling(oversampling));
  oversamplingRef.current = clampWebVROversampling(oversampling);
  const screensizePropRef = useRef(screensize);
  screensizePropRef.current = screensize;
  const profilePropRef = useRef(profile);
  profilePropRef.current = profile;
  const [mode, setMode] = useState<WebVRMode | null>(null);
  const [storedSettings, setSettings] = useState(() =>
    initializeSettings(screensize, profile),
  );
  const settings = {
    ...storedSettings,
    screensize: screensize ?? storedSettings.screensize,
    profileId: typeof profile === "string" ? profile : storedSettings.profileId,
  };
  const [detectedScreensize, setDetectedScreensize] = useState<number | null>(
    null,
  );
  const callbacksRef = useRef({
    onAvailable,
    onDenied,
    onEnterVR,
    onExitVR,
    onUnavailable,
    onUnknownDevice,
  });
  callbacksRef.current = {
    onAvailable,
    onDenied,
    onEnterVR,
    onExitVR,
    onUnavailable,
    onUnknownDevice,
  };

  if (!runtime || !controlsRef || !eventBus) {
    throw new Error("<WebVR> must be rendered inside <PanoViewer>.");
  }

  const { host, xrStore } = runtime;
  const hostRef = useRef(host);
  hostRef.current = host;
  const setupOpen = useSyncExternalStore(
    (listener) => subscribeWebVRHost(host, listener),
    () => host.snapshot.setupOpen,
    () => false,
  );
  const subscribeHost = useCallback(
    (listener: () => void) => subscribeWebVRHost(host, listener),
    [host],
  );
  const handheldSession = useSyncExternalStore(
    subscribeHost,
    () => host.snapshot.mobileOrientation !== null,
    () => false,
  );
  const waitingForLandscape = useSyncExternalStore(
    subscribeHost,
    () => isMobileVRWaitingForLandscape(host.snapshot),
    () => false,
  );
  const simulatedPointerLock = mousePointerLock && !handheldSession;
  useLayoutEffect(() => {
    if (!handheldSession || (mode !== "mobilevr" && mode !== "fake")) return;
    const viewer = getViewerElement(gl.domElement);
    if (!(viewer instanceof HTMLElement)) return;
    return observeMobileVROrientation(viewer, (mobileOrientation) => {
      if (host.snapshot.mode === mode && host.snapshot.mobileOrientation !== mobileOrientation) {
        updateWebVRHost(host, { mobileOrientation });
      }
    });
  }, [gl.domElement, handheldSession, host, mode]);
  const resolvedProfile = useMemo(
    () => resolveWebVRProfile(profile, settings.profileId),
    [profile, settings.profileId],
  );
  const effectiveScreensize =
    settings.screensize === "auto"
      ? (detectedScreensize ?? "auto")
      : settings.screensize;
  const resolvedOversampling = clampWebVROversampling(oversampling);

  const reportDenied = useCallback(
    (error?: unknown) => {
      eventBus.emit("vrdenied", { error });
      callbacksRef.current.onDenied?.(error);
    },
    [eventBus],
  );

  const reportUnknownDevice = useCallback(() => {
    eventBus.emit("vrunknowndevice", undefined);
    callbacksRef.current.onUnknownDevice?.();
  }, [eventBus]);

  const clearDetectedScreensize = useCallback(() => {
    dpdbRequestIdRef.current += 1;
    setDetectedScreensize(null);
    updateWebVRHost(host, { detectedScreensize: null, screensizeStatus: "idle" });
  }, [host]);

  const resolveAutoScreensize = useCallback(() => {
    const requestId = ++dpdbRequestIdRef.current;
    const url = normalizeDatabaseUrl(databaseUrlRef.current);
    updateWebVRHost(host, { detectedScreensize: null, screensizeStatus: "loading" });
    setDetectedScreensize(null);
    if (!url) {
      updateWebVRHost(host, { screensizeStatus: "unknown" });
      reportUnknownDevice();
      return;
    }
    void resolveScreensizeFromDpdb(url).then((inches) => {
      if (requestId !== dpdbRequestIdRef.current) {
        return;
      }
      if (inches === null) {
        updateWebVRHost(host, { screensizeStatus: "unknown" });
        reportUnknownDevice();
        return;
      }
      setDetectedScreensize(inches);
      updateWebVRHost(host, { detectedScreensize: inches, screensizeStatus: "detected" });
    });
  }, [host, reportUnknownDevice]);

  useEffect(() => {
    if (mode === "mobilevr" && settings.screensize === "auto") resolveAutoScreensize();
    else clearDetectedScreensize();
  }, [screensize, databaseUrl, clearDetectedScreensize, resolveAutoScreensize]);

  const activate = useCallback(
    (nextMode: WebVRMode, handheld = false) => {
      if (modeRef.current === nextMode) {
        return;
      }
      if (nextMode !== "webxr") {
        setSettings(initializeSettings(screensizePropRef.current, profilePropRef.current, nextMode));
      }
      const controls = controlsRef.current;
      if (nextMode === "mobilevr") mobileEntryYawRef.current = controls?.getView().yaw;
      controls?.cancelGyroReturn();
      modeRef.current = nextMode;
      setMode(nextMode);
      updateWebVRHost(host, { mode: nextMode, mobileOrientation: handheld ? "transitioning" : null });
      if (nextMode === "fake") {
        controls?.setGyroActive(true, "vr");
      }
      eventBus.emit("vrenter", { mode: nextMode });
      callbacksRef.current.onEnterVR?.(nextMode);
    },
    [controlsRef, eventBus, host],
  );

  const deactivate = useCallback(
    (expectedMode?: WebVRMode) => {
      const previousMode = modeRef.current;
      if (!previousMode || (expectedMode && previousMode !== expectedMode)) {
        return;
      }
      modeRef.current = null;
      setMode(null);
      clearDetectedScreensize();
      updateWebVRHost(host, { mode: null, mobileOrientation: null, setupOpen: false, pointerLocked: false });
      if (previousMode === "fake") {
        controlsRef.current?.setGyroActive(false, "vr");
      }
      exitWebVRPointerLock(gl.domElement);
      eventBus.emit("vrexit", { mode: previousMode });
      callbacksRef.current.onExitVR?.(previousMode);
    },
    [clearDetectedScreensize, controlsRef, eventBus, gl.domElement, host],
  );

  const requestPermission = useCallback(async (): Promise<boolean> => {
    return (await gyroRef.current?.requestPermission()) ?? false;
  }, []);

  const activateXR = useCallback((session: XRSession) => {
    if (!mounted.current || xrStore.getState().session !== session || !gl.xr.isPresenting) {
      throw new Error("The WebXR session did not start.");
    }
    webXRSessionRef.current = session;
    session.addEventListener("end", () => {
      webXRSessionRef.current = null;
      deactivate("webxr");
    }, { once: true });
    activate("webxr");
  }, [activate, deactivate, gl.xr, xrStore]);

  useEffect(() => {
    const pending = host.pendingXR;
    if (gpu || !pending || pending.connecting) return;
    pending.connecting = true;
    void (async () => {
      try {
        gl.xr.setFramebufferScaleFactor(oversamplingRef.current);
        await gl.xr.setSession(pending.session);
        if (host.pendingXR !== pending) {
          if (gl.xr.getSession() === pending.session) {
            await endWebXRSession(pending.session).catch(() => {});
          }
          return;
        }
        activateXR(pending.session);
        pending.finish(true);
      } catch (error) {
        const cancelled = host.pendingXR !== pending;
        pending.finish(false);
        if (!cancelled && mounted.current) reportDenied(error);
      }
    })();
  }, [activateXR, gl.xr, gpu, host, reportDenied]);

  const releaseFallbackSession = useCallback(() => {
    releaseWebVRWakeLock();
    exitWebVRPointerLock(gl.domElement);
    leaveWebVRPresentation();
  }, [gl.domElement]);

  const startVR = useCallback(async (): Promise<boolean> => {
    const requestId = enterGateRef.current.begin();
    enterRequestRef.current = requestId;
    const finish = (granted: boolean) =>
      enterGateRef.current.outcome(requestId, granted, mounted.current);
    const abandonSession = async (session: XRSession | null) => {
      if (!session || host.pendingXR?.session === session) return;
      await endWebXRSession(session).catch(() => {});
    };
    const capabilities = capabilitiesRef.current;
    host.hotspotReferenceHeight = Math.max(1, store.getState().size.height);
    if (capabilities.webxr) {
      let session: XRSession | null = null;
      try {
        if (!gpu) {
          gl.xr.setFramebufferScaleFactor(oversamplingRef.current);
          session = (await xrStore.enterVR()) ?? null;
        } else {
          session = await requestWebVRSession(gpu.nativeXR);
          if (finish(true) !== "enter") {
            await abandonSession(session);
            return false;
          }
          if (!gpu.nativeXR) return await handOffWebXRSession(host, session, gpu.fallback);
          await connectWebGPUXR(gpu.passes.renderer, session, store.getState);
        }
        if (finish(Boolean(session)) !== "enter") {
          await abandonSession(session);
          return false;
        }
        if (!session) throw new Error("The WebXR session did not start.");
        activateXR(session);
        return true;
      } catch (error) {
        const installed = gl.xr.getSession();
        if (installed && (!session || installed === session)) await endWebXRSession(installed).catch(() => {});
        if (finish(false) !== "deny") return false;
        if (gpu?.nativeXR && (session || (error instanceof DOMException && error.name === "NotSupportedError"))) {
          reportDenied(Object.assign(new Error("WebGPU XR could not start. Select Enter VR again to use WebGL."), { cause: error }));
          gpu.fallback();
        } else reportDenied(error);
        return false;
      }
    }

    const canUseMobileVR =
      mobileVr &&
      capabilities.sensor &&
      (capabilities.mobile || desktopSupport);
    if (canUseMobileVR) {
      if (wakelock) {
        void acquireWebVRWakeLock();
      }
      const viewer = getViewerElement(gl.domElement);
      // Ask while the activation gesture is still available, before fullscreen can consume it.
      enterOwnsPermissionRef.current = true;
      presentationHeldRef.current = true;
      let granted = false;
      try {
        const permission = requestPermission();
        await enterWebVRPresentation(viewer, capabilities.mobile);
        granted = await permission;
      } finally {
        enterOwnsPermissionRef.current = false;
      }
      const outcome = finish(granted);
      if (outcome !== "enter") {
        presentationHeldRef.current = false;
        releaseFallbackSession();
        if (outcome === "deny") reportDenied();
        return false;
      }
      activate("mobilevr", capabilities.mobile);
      if (initializeSettings(screensizePropRef.current, profilePropRef.current, "mobilevr").screensize === "auto") {
        resolveAutoScreensize();
      }
      return true;
    }

    if (fakeSupport) {
      if (wakelock) {
        void acquireWebVRWakeLock();
      }
      if (mousePointerLock && !capabilities.mobile) {
        void requestWebVRPointerLock(gl.domElement);
      }
      presentationHeldRef.current = true;
      await enterWebVRPresentation(getViewerElement(gl.domElement), capabilities.mobile);
      if (finish(true) !== "enter") {
        presentationHeldRef.current = false;
        releaseFallbackSession();
        return false;
      }
      activate("fake", capabilities.mobile);
      return true;
    }

    callbacksRef.current.onUnavailable?.();
    eventBus.emit("vrunavailable", undefined);
    return false;
  }, [
    activate,
    activateXR,
    desktopSupport,
    eventBus,
    fakeSupport,
    gl.domElement,
    gl.xr,
    gpu,
    host,
    mobileVr,
    mousePointerLock,
    releaseFallbackSession,
    reportDenied,
    requestPermission,
    resolveAutoScreensize,
    store,
    wakelock,
    xrStore,
  ]);

  const enterVR = useCallback(async (): Promise<boolean> => {
    if (modeRef.current) return true;
    if (host.snapshot.entering || host.pendingXR) return false;
    updateWebVRHost(host, { entering: true });
    try {
      return await startVR();
    } catch (error) {
      presentationHeldRef.current = false;
      releaseFallbackSession();
      if (enterGateRef.current.outcome(enterRequestRef.current, false, mounted.current) === "deny") {
        reportDenied(error);
      }
      return false;
    } finally {
      updateWebVRHost(host, { entering: false });
    }
  }, [host, releaseFallbackSession, reportDenied, startVR]);

  const exitVR = useCallback(async (): Promise<void> => {
    enterGateRef.current.invalidate();
    enterOwnsPermissionRef.current = false;
    cancelPendingWebXRSession(host);
    if (modeRef.current === "webxr") {
      const session =
        webXRSessionRef.current ?? xrStore.getState().session ?? null;
      if (session) {
        await endWebXRSession(session);
      } else {
        deactivate("webxr");
      }
      return;
    }
    deactivate();
    presentationHeldRef.current = false;
    releaseFallbackSession();
  }, [deactivate, host, releaseFallbackSession, xrStore]);

  const toggleVR = useCallback(async (): Promise<boolean> => {
    if (modeRef.current) {
      await exitVR();
      return false;
    }
    return enterVR();
  }, [enterVR, exitVR]);

  const updateSettings = useCallback(
    (next: WebVRSettings) => {
      const normalized: WebVRSettings = {
        profileId: typeof profilePropRef.current === "string" ? profilePropRef.current : next.profileId,
        screensize:
          screensizePropRef.current ?? (next.screensize === "auto"
            ? "auto"
            : Math.round(Math.max(3, Math.min(20, next.screensize)) * 10) / 10),
      };
      setSettings(normalized);
      saveWebVRSettings(normalized, modeRef.current === "mobilevr" ? "mobilevr" : "fake");
      if (normalized.screensize === "auto") {
        if (modeRef.current === "mobilevr") {
          setDetectedScreensize(null);
          updateWebVRHost(host, { detectedScreensize: null, screensizeStatus: "idle" });
          resolveAutoScreensize();
        }
      } else {
        clearDetectedScreensize();
      }
    },
    [clearDetectedScreensize, host, resolveAutoScreensize],
  );

  const resetSettings = useCallback(() => {
    clearWebVRSettings(modeRef.current === "fake" || modeRef.current === "mobilevr" ? modeRef.current : undefined);
    const next = resolveInitialWebVRSettings(
      screensizePropRef.current,
      profilePropRef.current,
    );
    setSettings(next);
    if (next.screensize === "auto") {
      if (modeRef.current === "mobilevr") {
        setDetectedScreensize(null);
        updateWebVRHost(host, { detectedScreensize: null, screensizeStatus: "idle" });
        resolveAutoScreensize();
      } else {
        clearDetectedScreensize();
      }
    } else {
      clearDetectedScreensize();
    }
  }, [clearDetectedScreensize, host, resolveAutoScreensize]);

  const controller = useMemo<WebVRController>(
    () => ({
      closeSetup: () => updateWebVRHost(host, { setupOpen: false }),
      enterVR,
      exitVR,
      openSetup: () => {
        if (modeRef.current === "fake") exitWebVRPointerLock(gl.domElement);
        updateWebVRHost(host, { setupOpen: true });
      },
      requestPermission,
      resetSettings,
      toggleVR,
      updateSettings,
    }),
    [
      enterVR,
      exitVR,
      gl.domElement,
      host,
      requestPermission,
      resetSettings,
      toggleVR,
      updateSettings,
    ],
  );

  useImperativeHandle(
    ref,
    () => ({
      enterVR,
      exitVR,
      getMode: () => modeRef.current,
      getState: () => getWebVRState(host),
      isAvailable: () => availableRef.current,
      isEnabled: () => modeRef.current !== null,
      requestPermission,
      resetSettings,
      subscribe: (onStoreChange) => subscribeWebVRHost(host, onStoreChange),
      toggleVR,
    }),
    [enterVR, exitVR, host, requestPermission, resetSettings, toggleVR],
  );

  useEffect(() => {
    let active = true;
    void detectWebVRCapabilities().then((capabilities) => {
      if (!active) {
        return;
      }
      capabilitiesRef.current = capabilities;
      const available =
        capabilities.webxr ||
        (mobileVr &&
          capabilities.sensor &&
          (capabilities.mobile || desktopSupport)) ||
        fakeSupport;
      availableRef.current = available;
      updateWebVRHost(host, { available });
      if (available) {
        eventBus.emit("vravailable", undefined);
        callbacksRef.current.onAvailable?.();
      } else {
        eventBus.emit("vrunavailable", undefined);
        callbacksRef.current.onUnavailable?.();
      }
    });
    return () => {
      active = false;
    };
  }, [desktopSupport, eventBus, fakeSupport, host, mobileVr]);

  controllerRef.current = controller;
  useEffect(() => {
    host.controller = controller;
    return () => {
      if (host.controller === controller) host.controller = null;
    };
  }, [controller, host]);

  useEffect(() => () => {
    releaseWebVRCanvas(host, controllerRef.current);
    dpdbRequestIdRef.current += 1;
    if (host.controller === null) {
      updateWebVRHost(host, { available: false, detectedScreensize: null, screensizeStatus: "idle", pointerLocked: false, mode: null, mobileOrientation: null, setupOpen: false });
    }
  }, [host]);

  useEffect(() => {
    updateWebVRHost(host, {
      chrome,
      detectedScreensize,
      settings,
      screensizeManaged: screensize !== undefined,
      profileManaged: profile !== undefined,
      profileLabel: resolvedProfile.label ?? resolvedProfile.id ?? "Custom lens profile",
    });
  }, [chrome, detectedScreensize, host, settings.screensize, settings.profileId, screensize, profile, resolvedProfile]);

  useEffect(() => {
    if (mode !== "fake" || setupOpen || waitingForLandscape) {
      return;
    }
    const onMouseMove = (event: MouseEvent) => {
      if (
        simulatedPointerLock &&
        document.pointerLockElement !== gl.domElement
      ) {
        return;
      }
      if (event.movementX === 0 && event.movementY === 0) {
        return;
      }
      controlsRef.current?.applyViewDelta(
        {
          pitch: -event.movementY * 0.1,
          yaw: event.movementX * 0.1,
        },
        { source: "mouse" },
      );
    };
    document.addEventListener("mousemove", onMouseMove);
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
    };
  }, [controlsRef, gl.domElement, mode, simulatedPointerLock, setupOpen, waitingForLandscape]);

  useEffect(
    () => () => {
      enterGateRef.current.invalidate();
      enterOwnsPermissionRef.current = false;
      releaseWebVRWakeLock();
      const session = webXRSessionRef.current;
      if (session && hostRef.current.pendingXR?.session !== session) {
        void endWebXRSession(session).catch(() => {});
      }
      if (modeRef.current === "fake") {
        controlsRef.current?.setGyroActive(false, "vr");
      }
      if (
        presentationHeldRef.current ||
        modeRef.current === "mobilevr" ||
        modeRef.current === "fake"
      ) {
        presentationHeldRef.current = false;
        leaveWebVRPresentation();
      }
    },
    [controlsRef],
  );

  useEffect(() => {
    if (mode !== "mobilevr" && mode !== "fake") {
      return;
    }
    const viewer = getViewerElement(gl.domElement);
    return subscribeWebVRPresentationExit(viewer, () => {
      void exitVR();
    });
  }, [exitVR, gl.domElement, mode]);

  useEffect(() => {
    if (mode === "webxr") return bindEmulatedXRViewport(gl.domElement);
  }, [gl.domElement, mode]);

  useEffect(() => {
    if (mode !== "mobilevr" && mode !== "fake") return;
    const controls = controlsRef.current;
    const touchMode = mode === "mobilevr"
      ? ((touchSupport ?? capabilitiesRef.current.mobile) ? "full" : "off")
      : (touchSupport ? "horizontaloffset" : "off");
    controls?.setWebVRTouchMode(waitingForLandscape ? "off" : touchMode);
    return () => controls?.setWebVRTouchMode(null);
  }, [controlsRef, mode, touchSupport, waitingForLandscape]);

  useEffect(() => {
    const session = webXRSessionRef.current;
    if (mode === "webxr" && session && gl.xr.getSession() === session) {
      void applyWebVRFrameRate(session, frameRate);
    }
  }, [frameRate, gl.xr, mode]);

  useEffect(() => {
    const nextFoveation = clampWebVRFoveation(foveation);
    if (mode === "webxr" && nextFoveation !== undefined && typeof gl.xr.setFoveation === "function") {
      gl.xr.setFoveation(nextFoveation);
    }
  }, [foveation, gl.xr, mode]);

  const pointerLocked = useWebVRPointerLock(
    simulatedPointerLock && mode === "fake" && !setupOpen,
    gl.domElement,
  );
  useEffect(() => {
    updateWebVRHost(host, { pointerLocked });
  }, [host, pointerLocked]);
  useWebVRWakeLock(
    wakelock && (mode === "mobilevr" || mode === "fake"),
  );

  return (
    <>
      <WebVRGyro
        ref={gyroRef}
        absolute={absolute}
        desktopSupport={desktopSupport}
        enabled={mode === "mobilevr"}
        friction={friction}
        north={north}
        vrEntryYaw={mobileEntryYawRef.current}
        onDenied={() => {
          if (!mounted.current) return;
          if (!shouldForwardGyroDenied(
            enterOwnsPermissionRef.current,
            modeRef.current === "mobilevr",
          )) return;
          reportDenied();
          deactivate("mobilevr");
        }}
        softstart={0}
      />
      <WebVRStereoRenderer
        mode={waitingForLandscape ? null : mode}
        oversampling={resolvedOversampling}
        profile={resolvedProfile}
        screensize={effectiveScreensize}
      />
      <WebVRInputBridge mode={mode} policy={interactionMode} chrome={chrome} gazeEnabled={cursor && cursorDwellMs > 0} />
      <WebVRReticle
        dwellMs={cursorDwellMs}
        scale={mode === "mobilevr" ? MOBILE_VR_RETICLE_SCALE : mode === "fake" ? 0.6 : 1}
        visible={cursor && !setupOpen && !waitingForLandscape && mode !== null && (mode !== "fake" || !simulatedPointerLock || pointerLocked)}
      />
    </>
  );
});
