import { useFrame, useThree } from "@react-three/fiber";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { isLazyPanoProject, type LoadedPanoProject, type LazyPanoProject } from "../data";
import { isAutoplayPolicyError } from "../media-activation-event";
import { usePanoEvents } from "../pano-events";
import { usePanoUiTranslation } from "../ui-translation";
import { PanoramaViewContext } from "../panorama-view-runtime";
import type { Scene } from "../scenes";
import {
  notifyScenesHost,
  ScenesHostContext,
  subscribeScenesHost,
  type GuidedTourController,
  type GuidedTourRecovery,
  type GuidedTourSnapshot,
} from "../scenes-host";
import { PanoVideoHostContext, readPanoVideoMediaTime } from "../video/host";
import { WebVRRuntimeContext, subscribeWebVRHost } from "../webvr/host";
import { createStepClock } from "./clock";
import {
  createGuidedTourState,
  reduceGuidedTour,
  type GuidedTourEvent,
  type GuidedTourState,
} from "./machine";
import { hotspotAllowsScaleTransition, idleHotspotTiming, sampleHotspotTiming, sampleSceneKeyframes, tourHotspotRange, tourStepStartView, type HotspotTimingSample, type PanoHotspotTimeRange, type PanoTourStep, type PanoTourStepTransition } from "./timeline";
import { HotspotTimingContext } from "../hotspot/timing-presentation";

const EMPTY_SNAPSHOT: GuidedTourSnapshot = {
  status: "idle",
  stepIndex: 0,
  stepCount: 0,
  sceneId: null,
  time: 0,
  error: null,
  canStart: false,
};

export const SceneClockContext = createContext<{ getTime: () => number; getStep?: (sceneId: string) => PanoTourStep | undefined }>({
  getTime: () => 0,
});

const EMPTY_TOUR_STEPS: readonly PanoTourStep[] = [];
const EMPTY_SCENE_IDS: readonly string[] = [];

function projectSteps(project: LoadedPanoProject | LazyPanoProject): readonly PanoTourStep[] {
  return project.tour?.steps ?? EMPTY_TOUR_STEPS;
}

function sameSceneIds(current: readonly string[], next: readonly string[]) {
  return current.length === next.length && current.every((id, index) => id === next[index]);
}

/** A tour step can start only when its scene is already in the loaded project. */
export function guidedTourSceneReady(
  project: LoadedPanoProject | LazyPanoProject,
  sceneId: string,
): boolean {
  return isLazyPanoProject(project)
    ? project.sceneIndex.some((scene) => scene.id === sceneId)
    : project.scenes.some((entry) => entry.scene.id === sceneId);
}

function sameSnapshot(current: GuidedTourSnapshot, next: GuidedTourSnapshot): boolean {
  return current.status === next.status &&
    current.stepIndex === next.stepIndex &&
    current.stepCount === next.stepCount &&
    current.sceneId === next.sceneId &&
    current.time === next.time &&
    current.error === next.error &&
    current.canStart === next.canStart;
}
function toSnapshot(state: GuidedTourState, steps: readonly PanoTourStep[]): GuidedTourSnapshot {
  return {
    status: state.status,
    stepIndex: state.stepIndex,
    stepCount: steps.length,
    sceneId: steps[state.stepIndex]?.sceneId ?? null,
    time: state.time,
    error: state.error,
    canStart: steps.length > 0,
  };
}

export type GuidedTourDriverProps = {
  project: LoadedPanoProject | LazyPanoProject;
  desiredSceneId: string;
  readySceneId: string | null;
  scene: Scene | undefined;
  navigate: (id: string, transition?: PanoTourStepTransition) => void;
  owned: MutableRefObject<boolean>;
  onPrefetch: (ids: readonly string[]) => void;
  /** Called by ProjectScenes when a transition has finished or a scene change fails. */
  bridgeRef: MutableRefObject<{
    settled: (sceneId: string) => void;
    failed: (message: string) => void;
  }>;
};

export function GuidedTourDriver({
  project,
  desiredSceneId,
  readySceneId,
  scene,
  navigate,
  owned,
  onPrefetch,
  bridgeRef,
  children,
}: GuidedTourDriverProps & { children?: ReactNode }) {
  const invalidate = useThree((state) => state.invalidate);
  const scenesHost = useContext(ScenesHostContext);
  const videoHost = useContext(PanoVideoHostContext);
  const controls = useContext(PanoramaViewContext);
  const vr = useContext(WebVRRuntimeContext);
  const vrMode = useSyncExternalStore(
    (listener) => vr?.host ? subscribeWebVRHost(vr.host, listener) : () => {},
    () => vr?.host?.snapshot.mode ?? null,
    () => null,
  );
  const steps = useMemo(() => projectSteps(project), [project]);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const prefetchRef = useRef<readonly string[]>([]);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const desiredRef = useRef(desiredSceneId);
  desiredRef.current = desiredSceneId;
  const readyRef = useRef(readySceneId);
  readyRef.current = readySceneId;
  const clock = useRef(createStepClock());
  const expectingPlay = useRef(false);
  const videoGeneration = useRef<number | undefined>(undefined);
  const listeners = useRef(new Set<() => void>());
  const timeRef = useRef(0);
  const [state, setState] = useState<GuidedTourState>(() => {
    const saved = scenesHost?.tourRecovery;
    if (!saved || saved.project !== project || !steps.some((step, index) => index === saved.stepIndex && step.sceneId === saved.sceneId)) {
      return createGuidedTourState();
    }
    if (scenesHost?.recovery && scenesHost.recovery.id !== saved.sceneId) return createGuidedTourState();
    clock.current.seek(saved.time);
    return {
      status: saved.status,
      stepIndex: saved.stepIndex,
      time: saved.time,
      generation: 1,
      pendingSceneId: null,
      error: null,
    };
  });
  const stateRef = useRef(state);
  const snapshotRef = useRef(toSnapshot(state, steps));
  stateRef.current = state;
  timeRef.current = state.time;

  const publish = (next: GuidedTourState, notify: boolean) => {
    stateRef.current = next;
    timeRef.current = next.time;
    const nextSnapshot = toSnapshot(next, stepsRef.current);
    if (!sameSnapshot(snapshotRef.current, nextSnapshot)) snapshotRef.current = nextSnapshot;
    if (scenesHost && next.status !== "idle" && next.status !== "ended") {
      const step = stepsRef.current[next.stepIndex];
      const recovery: GuidedTourRecovery = {
        project,
        sceneId: step?.sceneId ?? desiredRef.current,
        stepIndex: next.stepIndex,
        time: next.time,
        status: next.status,
      };
      scenesHost.tourRecovery = recovery;
    } else if (scenesHost?.tourRecovery?.project === project) {
      scenesHost.tourRecovery = null;
    }
    if (!notify) return;
    setState(next);
    listeners.current.forEach((listener) => listener());
  };

  const dispatch = (event: GuidedTourEvent) => {
    const current = stateRef.current;
    const next = reduceGuidedTour(current, event, stepsRef.current);
    if (next === current) return;
    const structural = next.status !== current.status || next.stepIndex !== current.stepIndex ||
      next.pendingSceneId !== current.pendingSceneId || next.generation !== current.generation ||
      next.error !== current.error;
    publish(next, structural || (next.time !== current.time && next.status !== "playing"));
  };

  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const projectRef = useRef(project);
  projectRef.current = project;
  const go = (id: string) => {
    if (!guidedTourSceneReady(projectRef.current, id)) {
      dispatch({ type: "fail", message: "This tour step is not ready yet." });
      return;
    }
    owned.current = true;
    navigateRef.current(id, stepsRef.current[stateRef.current.stepIndex]?.transition);
    owned.current = false;
  };

  const settleIfReady = (generation: number, sceneId: string) => {
    if (desiredRef.current !== sceneId || readyRef.current !== sceneId) return;
    if (scenesHost?.controller?.isTransitioning()) return;
    dispatch({ type: "arrived", sceneId, generation });
  };

  const controller = useRef<GuidedTourController | null>(null);
  if (!controller.current) {
    controller.current = {
      getSnapshot: () => snapshotRef.current,
      subscribe: (listener) => {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
      start: () => {},
      pause: () => {},
      resume: () => {},
      stop: () => {},
    };
  }
  const playOwnedVideo = () => {
    const current = stateRef.current;
    if (current.status !== "playing" || current.pendingSceneId || sceneRef.current?.type !== "video") return;
    const video = videoHost?.controller;
    if (!video) return;
    if (video.getSnapshot().ready && videoGeneration.current !== current.generation) {
      videoGeneration.current = current.generation;
      video.seek(current.time);
    }
    expectingPlay.current = true;
    const generation = current.generation;
    void video.play().then(() => {
      if (stateRef.current.generation !== generation) return;
      expectingPlay.current = false;
    }, (error: unknown) => {
      if (stateRef.current.generation !== generation) return;
      expectingPlay.current = false;
      if (isAutoplayPolicyError(error)) dispatch({ type: "blocked" });
    });
  };

  const visitStep = (event: Extract<GuidedTourEvent, { type: "start" | "selectStep" }>) => {
    dispatch(event);
    const next = stateRef.current;
    const sceneId = next.pendingSceneId;
    if (!sceneId) return;
    if (desiredRef.current === sceneId && readyRef.current === sceneId && !scenesHost?.controller?.isTransitioning()) {
      settleIfReady(next.generation, sceneId);
      playOwnedVideo();
      return;
    }
    go(sceneId);
  };
  controller.current.start = () => visitStep({ type: "start" });
  controller.current.selectStep = (index) => visitStep({ type: "selectStep", index });
  controller.current.pause = () => dispatch({ type: "pause" });
  controller.current.resume = () => {
    dispatch({ type: "resume" });
    const pending = stateRef.current.pendingSceneId;
    if (pending) {
      go(pending);
      return;
    }
    playOwnedVideo();
  };
  controller.current.stop = () => dispatch({ type: "stop" });
  bridgeRef.current = {
    settled: (sceneId) => dispatch({ type: "arrived", sceneId, generation: stateRef.current.generation }),
    failed: (message) => dispatch({ type: "fail", message }),
  };

  useLayoutEffect(() => {
    if (!scenesHost) return;
    const api = controller.current;
    const nextSnapshot = toSnapshot(stateRef.current, stepsRef.current);
    if (!sameSnapshot(snapshotRef.current, nextSnapshot)) {
      snapshotRef.current = nextSnapshot;
      listeners.current.forEach((listener) => listener());
    }
    scenesHost.tour = steps.length ? api : null;
    notifyScenesHost(scenesHost);
    return () => {
      if (scenesHost.tour === api) {
        scenesHost.tour = null;
        scenesHost.tourView = null;
        scenesHost.tourCamera = null;
        notifyScenesHost(scenesHost);
      }
    };
  }, [scenesHost, steps.length]);

  useEffect(() => {
    const pending = state.pendingSceneId;
    const next = steps[state.stepIndex + 1]?.sceneId;
    const prefetch = state.status === "idle" || state.status === "ended" || !next ? EMPTY_SCENE_IDS : [next];
    if (!sameSceneIds(prefetchRef.current, prefetch)) {
      prefetchRef.current = prefetch;
      onPrefetch(prefetch);
    }
    if (!pending || state.status === "idle" || state.status === "ended") return;
    if (desiredSceneId !== pending) {
      go(pending);
      return;
    }
    settleIfReady(state.generation, pending);
  }, [desiredSceneId, onPrefetch, readySceneId, state.generation, state.pendingSceneId, state.status, steps]);

  useLayoutEffect(() => {
    if (!scenesHost) return;
    const current = stateRef.current;
    if (current.status === "idle" || current.status === "ended") {
      scenesHost.tourView = null;
      scenesHost.tourCamera = null;
      return;
    }
    const step = stepsRef.current[current.stepIndex];
    if (!step) {
      scenesHost.tourView = null;
      scenesHost.tourCamera = null;
      return;
    }
    const sceneKeyframes = sceneRef.current?.id === step.sceneId ? sceneRef.current.timeline?.keyframes : undefined;
    scenesHost.tourCamera = { sceneId: step.sceneId, keyframes: step.camera };
    scenesHost.tourView = tourStepStartView(step, sceneKeyframes) ?? null;
  }, [scene?.id, scenesHost, state.generation, state.pendingSceneId, state.status, state.stepIndex]);

  useLayoutEffect(() => {
    const current = stateRef.current;
    if (!current.pendingSceneId || readySceneId !== current.pendingSceneId || vrMode === "webxr") return;
    const step = stepsRef.current[current.stepIndex];
    const active = sceneRef.current;
    if (!step || !active || active.id !== step.sceneId) return;
    const sample = tourStepStartView(step, active.timeline?.keyframes);
    if (sample) controls?.current?.setView(sample, { immediate: true });
  }, [controls, readySceneId, scene?.id, state.generation, state.pendingSceneId, vrMode]);

  useEffect(() => {
    const active = state.status === "playing" && state.pendingSceneId === null;
    if (active && scene?.type !== "video") {
      clock.current.seek(timeRef.current);
      clock.current.resume();
      invalidate();
    } else {
      clock.current.pause();
    }
    if (state.status === "idle" && state.generation === 0) return;
    const video = scene?.type === "video" ? videoHost?.controller : null;
    if (!video) return;
    if (state.pendingSceneId) {
      expectingPlay.current = false;
      video.pause();
      video.seek(0);
      return;
    }
    if (state.status === "playing") {
      playOwnedVideo();
      return;
    }
    if (state.status === "paused" || state.status === "blocked" || state.status === "ended" || state.status === "idle") {
      expectingPlay.current = false;
      video.pause();
    }
  }, [invalidate, scene?.id, scene?.type, state.generation, state.pendingSceneId, state.status, videoHost]);

  usePanoEvents({
    onViewInteractionStart: () => dispatch({ type: "pause" }),
    onWheel: () => dispatch({ type: "pause" }),
  });

  useFrame(() => {
    const current = stateRef.current;
    if (current.status !== "playing" || current.pendingSceneId) return;
    const active = sceneRef.current;
    if (!active || stepsRef.current[current.stepIndex]?.sceneId !== active.id) return;
    let time = 0;
    let ended = false;
    if (active.type === "video") {
      const snapshot = videoHost?.controller?.getSnapshot();
      if (!snapshot?.ready) return;
      if (expectingPlay.current) return;
      if (videoGeneration.current !== current.generation && !snapshot.blocked) {
        playOwnedVideo();
        return;
      }
      if (snapshot.blocked) {
        dispatch({ type: "blocked" });
        return;
      }
      if (!snapshot.playing && !snapshot.ended && !snapshot.qualitySwitch) {
        dispatch({ type: "pause" });
        return;
      }
      if (!snapshot.playing && !snapshot.ended) return;
      time = readPanoVideoMediaTime(videoHost) ?? snapshot.currentTime;
      ended = snapshot.ended;
    } else {
      time = clock.current.read();
    }
    dispatch({ type: "tick", time, generation: current.generation, ended });
    const after = stateRef.current;
    if (after.status !== "playing" || after.pendingSceneId || vrMode === "webxr") return;
    const sample = sampleSceneKeyframes(stepsRef.current[after.stepIndex]?.camera ?? active.timeline?.keyframes ?? [], after.time);
    if (sample) controls?.current?.setView(sample, { immediate: true });
    if (active.type !== "video") invalidate();
  });

  const clockApi = useMemo(() => ({
    getStep: (sceneId: string) => {
      const current = stateRef.current;
      if (current.pendingSceneId || current.status === "idle" || current.status === "ended") return undefined;
      const step = stepsRef.current[current.stepIndex];
      return step?.sceneId === sceneId ? step : undefined;
    },
    getTime: () => {
      const active = sceneRef.current;
      if (active?.type === "video") return readPanoVideoMediaTime(videoHost) ?? timeRef.current;
      const current = stateRef.current;
      return current.pendingSceneId || current.status === "idle" || current.status === "ended" ? 0 : timeRef.current;
    },
  }), [videoHost]);

  return <SceneClockContext.Provider value={clockApi}>{children}</SceneClockContext.Provider>;
}

export function useSceneClock(): { getTime: () => number } {
  return useContext(SceneClockContext);
}

function sameTiming(a: HotspotTimingSample, b: HotspotTimingSample): boolean {
  return a.active === b.active && a.opacity === b.opacity && a.scale === b.scale && a.interactive === b.interactive;
}

function subscribeReducedMotion(onStoreChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function reducedMotionSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function TimedHotspot({
  range, sceneId, hotspotId, hotspotType, children,
}: {
  range: PanoHotspotTimeRange | undefined;
  sceneId: string;
  hotspotId: string;
  hotspotType?: string;
  children: ReactNode;
}) {
  const clock = useContext(SceneClockContext);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, reducedMotionSnapshot, () => false);
  const read = () => {
    const step = clock.getStep?.(sceneId);
    const resolved = tourHotspotRange(step, hotspotId, range);
    const time = clock.getTime();
    if (!step) return idleHotspotTiming(resolved, time);
    return sampleHotspotTiming(resolved, time, {
      reducedMotion,
      allowScale: hotspotAllowsScaleTransition(hotspotType),
    });
  };
  const [sample, setSample] = useState(read);
  const latest = useRef(sample);
  useFrame(() => {
    const next = read();
    if (sameTiming(next, latest.current)) return;
    latest.current = next;
    setSample(next);
  });
  if (!sample.active) return null;
  return <HotspotTimingContext.Provider value={{ opacity: sample.opacity, scale: sample.scale }}>{children}</HotspotTimingContext.Provider>;
}

const EMPTY_CONTROLLER: GuidedTourController = {
  getSnapshot: () => EMPTY_SNAPSHOT,
  subscribe: () => () => {},
  start: () => {},
  pause: () => {},
  resume: () => {},
  stop: () => {},
};

export function useGuidedTourController(): GuidedTourController {
  const scenesHost = useContext(ScenesHostContext);
  return useSyncExternalStore(
    (listener) => scenesHost ? subscribeScenesHost(scenesHost, listener) : () => {},
    () => scenesHost?.tour ?? EMPTY_CONTROLLER,
    () => scenesHost?.tour ?? EMPTY_CONTROLLER,
  );
}

export function PanoTourControls({ className, anchor = "top", showProgress = true, showStepNavigation, showProgressBar }: {
  className?: string; anchor?: "top" | "bottom"; showProgress?: boolean; showStepNavigation?: boolean; showProgressBar?: boolean;
}) {
  const controller = useGuidedTourController();
  const t = usePanoUiTranslation();
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  if (!snapshot.canStart) return null;
  const failed = snapshot.error !== null;
  const label = failed
    ? "Retry step"
    : snapshot.status === "playing"
      ? "Pause tour"
      : snapshot.status === "paused" || snapshot.status === "blocked"
        ? "Continue tour"
        : snapshot.status === "ended"
          ? "Replay tour"
          : "Start tour";
  const action = failed || snapshot.status === "paused" || snapshot.status === "blocked"
    ? controller.resume
    : snapshot.status === "playing"
      ? controller.pause
      : controller.start;
  return (
    <div className={className ? `pano-tour-controls ${className}` : "pano-tour-controls"} data-anchor={anchor}>
      {showStepNavigation && controller.selectStep ? <button type="button" disabled={snapshot.stepIndex === 0}
        onClick={() => controller.selectStep?.(snapshot.stepIndex - 1)}>{t("Previous step")}</button> : null}
      <button type="button" onClick={action}>{t(label)}</button>
      {showStepNavigation && controller.selectStep ? <button type="button" disabled={snapshot.stepIndex + 1 >= snapshot.stepCount}
        onClick={() => controller.selectStep?.(snapshot.stepIndex + 1)}>{t("Next step")}</button> : null}
      {showProgress && snapshot.stepCount > 0 ? <span>{snapshot.stepIndex + 1} / {snapshot.stepCount}</span> : null}
      {showProgressBar ? <progress aria-label={t("Tour progress")}
        value={snapshot.status === "idle" ? 0 : snapshot.stepIndex + 1} max={snapshot.stepCount} /> : null}
      {snapshot.error ? <span role="alert">{t(snapshot.error)}</span> : null}
    </div>
  );
}
