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
import { PanoVideoHostContext } from "../video/host";
import { WebVRRuntimeContext, subscribeWebVRHost } from "../webvr/host";
import { createStepClock } from "./clock";
import {
  createGuidedTourState,
  reduceGuidedTour,
  type GuidedTourEvent,
  type GuidedTourState,
} from "./machine";
import { hotspotActiveAt, sampleSceneKeyframes, type PanoHotspotTimeRange, type PanoTourStep } from "./timeline";

const EMPTY_SNAPSHOT: GuidedTourSnapshot = {
  status: "idle",
  stepIndex: 0,
  stepCount: 0,
  sceneId: null,
  time: 0,
  error: null,
  canStart: false,
};

export const SceneClockContext = createContext<{ getTime: () => number }>({
  getTime: () => 0,
});

function projectSteps(project: LoadedPanoProject | LazyPanoProject): readonly PanoTourStep[] {
  return project.tour?.steps ?? [];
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
  navigate: (id: string) => void;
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
  const steps = projectSteps(project);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const desiredRef = useRef(desiredSceneId);
  desiredRef.current = desiredSceneId;
  const readyRef = useRef(readySceneId);
  readyRef.current = readySceneId;
  const clock = useRef(createStepClock());
  const expectingPlay = useRef(false);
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
    publish(next, structural || next.time !== current.time && next.status !== "playing");
    if (!structural && next.status === "playing") publish(next, false);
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
    navigateRef.current(id);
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
    expectingPlay.current = true;
    void video.play().then(() => {
      expectingPlay.current = false;
    }, (error: unknown) => {
      expectingPlay.current = false;
      if (isAutoplayPolicyError(error)) dispatch({ type: "blocked" });
    });
  };

  controller.current.start = () => {
    dispatch({ type: "start" });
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
        notifyScenesHost(scenesHost);
      }
    };
  }, [scenesHost, steps.length]);

  useEffect(() => {
    const pending = state.pendingSceneId;
    const next = steps[state.stepIndex + 1]?.sceneId;
    onPrefetch(state.status === "idle" || state.status === "ended" || !next ? [] : [next]);
    if (!pending || state.status === "idle" || state.status === "ended") return;
    if (desiredSceneId !== pending) {
      go(pending);
      return;
    }
    settleIfReady(state.generation, pending);
  }, [desiredSceneId, onPrefetch, readySceneId, state.generation, state.pendingSceneId, state.status, steps]);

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
    if (state.status === "playing" && state.pendingSceneId === null) {
      expectingPlay.current = true;
      void video.play().then(() => {
        expectingPlay.current = false;
      }, (error: unknown) => {
        expectingPlay.current = false;
        if (isAutoplayPolicyError(error)) dispatch({ type: "blocked" });
      });
      return;
    }
    if (state.status === "paused" || state.status === "blocked" || state.status === "ended" || state.status === "idle") {
      expectingPlay.current = false;
      video.pause();
    }
  }, [invalidate, scene?.id, scene?.type, state.generation, state.pendingSceneId, state.status, state.time, videoHost]);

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
      if (snapshot.blocked) {
        dispatch({ type: "blocked" });
        return;
      }
      if (!snapshot.playing && !snapshot.ended && !snapshot.qualitySwitch) {
        dispatch({ type: "pause" });
        return;
      }
      if (!snapshot.playing && !snapshot.ended) return;
      time = snapshot.currentTime;
      ended = snapshot.ended;
    } else {
      time = clock.current.read();
    }
    dispatch({ type: "tick", time, generation: current.generation, ended });
    const after = stateRef.current;
    if (after.status !== "playing" || after.pendingSceneId || vrMode === "webxr") return;
    const sample = sampleSceneKeyframes(active.timeline?.keyframes ?? [], after.time);
    if (sample) controls?.current?.setView(sample, { immediate: true });
    if (active.type !== "video") invalidate();
  });

  const clockApi = useMemo(() => ({
    getTime: () => {
      const active = sceneRef.current;
      if (active?.type === "video") return videoHost?.controller?.getSnapshot().currentTime ?? timeRef.current;
      const current = stateRef.current;
      return current.pendingSceneId || current.status === "idle" || current.status === "ended" ? 0 : timeRef.current;
    },
  }), [videoHost]);

  return <SceneClockContext.Provider value={clockApi}>{children}</SceneClockContext.Provider>;
}

export function useSceneClock(): { getTime: () => number } {
  return useContext(SceneClockContext);
}

export function TimedHotspot({
  range,
  children,
}: {
  range: PanoHotspotTimeRange | undefined;
  children: ReactNode;
}) {
  const clock = useContext(SceneClockContext);
  const [active, setActive] = useState(() => hotspotActiveAt(range, clock.getTime()));
  useFrame(() => {
    if (!range) return;
    const next = hotspotActiveAt(range, clock.getTime());
    setActive((current) => current === next ? current : next);
  });
  if (!range || active) return <>{children}</>;
  return null;
}

const EMPTY_CONTROLLER: GuidedTourController = {
  getSnapshot: () => EMPTY_SNAPSHOT,
  subscribe: () => () => {},
  start: () => {},
  pause: () => {},
  resume: () => {},
  stop: () => {},
};

export function PanoTourControls({ className, anchor = "top" }: { className?: string; anchor?: "top" | "bottom" }) {
  const scenesHost = useContext(ScenesHostContext);
  const controller = useSyncExternalStore(
    (listener) => scenesHost ? subscribeScenesHost(scenesHost, listener) : () => {},
    () => scenesHost?.tour ?? EMPTY_CONTROLLER,
    () => scenesHost?.tour ?? EMPTY_CONTROLLER,
  );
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
      <button type="button" onClick={action}>{t(label)}</button>
      <span>
        {snapshot.stepCount ? `${snapshot.stepIndex + 1} / ${snapshot.stepCount}` : ""}
      </span>
      {snapshot.error ? <span role="alert">{t(snapshot.error)}</span> : null}
    </div>
  );
}
