import type { PanoTourStep } from "./timeline";

export type GuidedTourStatus = "idle" | "playing" | "paused" | "blocked" | "ended";

export type GuidedTourState = {
  status: GuidedTourStatus;
  stepIndex: number;
  time: number;
  generation: number;
  pendingSceneId: string | null;
  error: string | null;
};

export type GuidedTourEvent =
  | { type: "start" }
  | { type: "selectStep"; index: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "blocked" }
  | { type: "manual" }
  | { type: "fail"; message: string }
  | { type: "seek"; time: number }
  | { type: "arrived"; sceneId: string; generation: number }
  | { type: "tick"; time: number; generation: number; ended?: boolean };

export function createGuidedTourState(): GuidedTourState {
  return {
    status: "idle",
    stepIndex: 0,
    time: 0,
    generation: 0,
    pendingSceneId: null,
    error: null,
  };
}

function advance(state: GuidedTourState, steps: readonly PanoTourStep[], time: number): GuidedTourState {
  const next = state.stepIndex + 1;
  if (next >= steps.length) {
    return {
      ...state,
      status: "ended",
      time,
      pendingSceneId: null,
      error: null,
      generation: state.generation + 1,
    };
  }
  return {
    ...state,
    status: "playing",
    stepIndex: next,
    time: 0,
    pendingSceneId: steps[next]!.sceneId,
    error: null,
    generation: state.generation + 1,
  };
}

function stepComplete(step: PanoTourStep, time: number, ended: boolean | undefined): boolean {
  if (ended) return true;
  return step.duration !== undefined && time >= step.duration;
}

export function reduceGuidedTour(
  state: GuidedTourState,
  event: GuidedTourEvent,
  steps: readonly PanoTourStep[],
): GuidedTourState {
  switch (event.type) {
    case "start":
    case "selectStep": {
      const index = event.type === "start" ? 0 : event.index;
      const step = steps[index];
      if (!step) return state;
      return {
        status: event.type === "selectStep" && (state.status === "paused" || state.status === "blocked") ? "paused" : "playing",
        stepIndex: index,
        time: 0,
        generation: state.generation + 1,
        pendingSceneId: step.sceneId,
        error: null,
      };
    }
    case "pause":
      if (state.status !== "playing") return state;
      return { ...state, status: "paused" };
    case "resume":
      if (state.status !== "paused" && state.status !== "blocked") return state;
      return { ...state, status: "playing", error: null };
    case "stop":
    case "manual":
      if (state.status === "idle") return state;
      return { ...createGuidedTourState(), generation: state.generation + 1 };
    case "blocked":
      if (state.status !== "playing") return state;
      return { ...state, status: "blocked" };
    case "fail":
      if (state.status === "idle" || state.status === "ended") return state;
      return { ...state, status: "paused", error: event.message };
    case "seek": {
      if ((state.status !== "playing" && state.status !== "paused") || state.pendingSceneId) return state;
      const step = steps[state.stepIndex];
      if (!step || !Number.isFinite(event.time) || event.time < 0) return state;
      if (stepComplete(step, event.time, false)) return advance(state, steps, event.time);
      return { ...state, time: event.time };
    }
    case "arrived": {
      if (event.generation !== state.generation || state.pendingSceneId === null) return state;
      if (state.status === "idle" || state.status === "ended") return state;
      if (event.sceneId !== state.pendingSceneId) return state;
      return { ...state, pendingSceneId: null };
    }
    case "tick": {
      if (
        event.generation !== state.generation ||
        state.status !== "playing" ||
        state.pendingSceneId !== null
      ) return state;
      const step = steps[state.stepIndex];
      if (!step || !Number.isFinite(event.time)) return state;
      if (stepComplete(step, event.time, event.ended)) return advance(state, steps, event.time);
      if (event.time === state.time) return state;
      return { ...state, time: event.time };
    }
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}
