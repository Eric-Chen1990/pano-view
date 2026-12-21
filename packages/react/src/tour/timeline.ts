import { isRecord } from "../../../../shared/viewer-config";

export const SCENE_KEYFRAME_EASINGS = ["linear", "easeIn", "easeOut", "easeInOut", "hold"] as const;
export type PanoSceneKeyframeEasing = (typeof SCENE_KEYFRAME_EASINGS)[number];

export type PanoSceneKeyframe = {
  time: number;
  yaw: number;
  pitch: number;
  fov?: number;
  /** Transition from this keyframe to the next. The last keyframe ignores it. */
  easing?: PanoSceneKeyframeEasing;
};

export type PanoSceneTimeline = {
  /** Seconds. Static tour steps use their own duration when this is omitted. */
  duration?: number;
  keyframes: readonly PanoSceneKeyframe[];
};

export const HOTSPOT_TRANSITION_EFFECTS = ["none", "fade", "scale"] as const;
export type PanoHotspotTransitionEffect = (typeof HOTSPOT_TRANSITION_EFFECTS)[number];

export type PanoHotspotTransition = {
  effect: PanoHotspotTransitionEffect;
  /** Seconds. Playback may shorten this when enter and exit no longer fit. */
  duration: number;
};

export type PanoHotspotTimeRange = {
  /** Inclusive start, in seconds. */
  start: number;
  /** Exclusive end, in seconds. */
  end: number;
  enter?: PanoHotspotTransition;
  exit?: PanoHotspotTransition;
};

export type HotspotTimingSample = {
  active: boolean;
  opacity: number;
  scale: number;
  interactive: boolean;
};

export const DEFAULT_HOTSPOT_TRANSITION_DURATION = 0.3;
const SCALE_TRANSITION_FROM = 0.65;

export function hotspotAllowsScaleTransition(type: string | undefined): boolean {
  return type !== "polygon" && type !== "polyline";
}

export const TOUR_STEP_TRANSITIONS = ["none", "crossfade", "dissolve", "blackout", "zoom"] as const;
export type PanoTourStepTransition = (typeof TOUR_STEP_TRANSITIONS)[number];

export type PanoTourStep = {
  sceneId: string;
  /**
   * Seconds to stay on a static scene. A video scene plays until it ends when
   * this is omitted, or leaves early at this media time.
   */
  duration?: number;
  /** Overrides the scene camera for this visit. An empty array suppresses its keyframes. */
  camera?: readonly PanoSceneKeyframe[];
  hotspotTimes?: readonly { hotspotId: string; range: PanoHotspotTimeRange | null }[];
  transition?: PanoTourStepTransition;
};

export function tourHotspotRange(
  step: PanoTourStep | undefined,
  hotspotId: string,
  inherited: PanoHotspotTimeRange | undefined,
): PanoHotspotTimeRange | undefined {
  const override = step?.hotspotTimes?.find((item) => item.hotspotId === hotspotId);
  return override ? override.range ?? undefined : inherited;
}

export type PanoTourDefinition = {
  steps: readonly PanoTourStep[];
};

export type SampledSceneView = {
  yaw: number;
  pitch: number;
  fov?: number;
};

function finite(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${field}: expected a finite number`);
  }
  return value;
}

export function normalizeTourYaw(yaw: number): number {
  const wrapped = ((yaw % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

/** Shortest signed turn from `from` to `to`, in degrees, within (-180, 180]. */
export function shortestTourYawDelta(from: number, to: number): number {
  return normalizeTourYaw(to - from);
}

export function sampleSceneKeyframes(
  keyframes: readonly PanoSceneKeyframe[],
  time: number,
): SampledSceneView | undefined {
  if (!keyframes.length || !Number.isFinite(time)) return undefined;
  const first = keyframes[0]!;
  const view = (frame: PanoSceneKeyframe): SampledSceneView => ({
    yaw: frame.yaw,
    pitch: frame.pitch,
    ...(frame.fov === undefined ? {} : { fov: frame.fov }),
  });
  if (time <= first.time) return view(first);
  const last = keyframes[keyframes.length - 1]!;
  if (time >= last.time) return view(last);
  let index = 1;
  while (index < keyframes.length && keyframes[index]!.time < time) index += 1;
  const next = keyframes[index]!;
  const previous = keyframes[index - 1]!;
  const span = next.time - previous.time;
  const amount = span <= 0 ? 1 : cameraEase(previous.easing, (time - previous.time) / span);
  const yaw = normalizeTourYaw(previous.yaw + shortestTourYawDelta(previous.yaw, next.yaw) * amount);
  const pitch = previous.pitch + (next.pitch - previous.pitch) * amount;
  const fov = previous.fov !== undefined && next.fov !== undefined
    ? previous.fov + (next.fov - previous.fov) * amount
    : previous.fov ?? next.fov;
  return { yaw, pitch, ...(fov === undefined ? {} : { fov }) };
}

/** First sampled camera for a tour visit, using step overrides when present. */
export function tourStepStartView(
  step: PanoTourStep | undefined,
  sceneKeyframes: readonly PanoSceneKeyframe[] | undefined,
): SampledSceneView | undefined {
  return sampleSceneKeyframes(step?.camera ?? sceneKeyframes ?? [], 0);
}

/** Hotspots without a range stay available. The end time is exclusive. */
export function hotspotActiveAt(
  range: PanoHotspotTimeRange | undefined,
  time: number,
): boolean {
  if (!range) return true;
  return Number.isFinite(time) && time >= range.start && time < range.end;
}

function transitionDuration(transition: PanoHotspotTransition | undefined): number {
  if (!transition || transition.effect === "none") return 0;
  return Number.isFinite(transition.duration) && transition.duration > 0 ? transition.duration : 0;
}

/** Authored durations stay on the range. Playback shortens them only when they no longer fit. */
export function resolvedHotspotTransitions(range: PanoHotspotTimeRange): {
  enter: number;
  exit: number;
  shortened: boolean;
} {
  const span = Math.max(0, range.end - range.start);
  const enter = transitionDuration(range.enter);
  const exit = transitionDuration(range.exit);
  const total = enter + exit;
  if (total <= span || total === 0) return { enter, exit, shortened: false };
  const factor = span / total;
  return { enter: enter * factor, exit: exit * factor, shortened: true };
}

function transitionAmount(progress: number): number {
  return Math.max(0, Math.min(1, progress));
}

/**
 * Sample a hotspot at a local time. The result is a pure function of time, so
 * scrubbing backward restores the same opacity and scale.
 */
export function sampleHotspotTiming(
  range: PanoHotspotTimeRange | undefined,
  time: number,
  options?: { reducedMotion?: boolean; allowScale?: boolean },
): HotspotTimingSample {
  if (!range) return { active: true, opacity: 1, scale: 1, interactive: true };
  if (!hotspotActiveAt(range, time)) return { active: false, opacity: 0, scale: 1, interactive: false };
  const { enter, exit } = resolvedHotspotTransitions(range);
  const allowScale = options?.allowScale !== false && !options?.reducedMotion;
  let opacity = 1;
  let scale = 1;
  if (enter > 0 && time < range.start + enter) {
    const amount = transitionAmount((time - range.start) / enter);
    opacity = Math.min(opacity, amount);
    if (allowScale && range.enter?.effect === "scale") {
      scale = Math.min(scale, SCALE_TRANSITION_FROM + (1 - SCALE_TRANSITION_FROM) * amount);
    }
  }
  if (exit > 0 && time >= range.end - exit) {
    const amount = transitionAmount((range.end - time) / exit);
    opacity = Math.min(opacity, amount);
    if (allowScale && range.exit?.effect === "scale") {
      scale = Math.min(scale, SCALE_TRANSITION_FROM + (1 - SCALE_TRANSITION_FROM) * amount);
    }
  }
  return { active: true, opacity, scale, interactive: opacity > 0 };
}

/** Idle or free-browse clocks stay at 0. Keep a timed hotspot fully visible when that instant is inside its range. */
export function idleHotspotTiming(
  range: PanoHotspotTimeRange | undefined,
  time: number,
): HotspotTimingSample {
  const active = hotspotActiveAt(range, time);
  return { active, opacity: active ? 1 : 0, scale: 1, interactive: active };
}

/** Map a 0–1 segment progress through a keyframe easing. Missing easing stays linear. */
export function cameraEase(easing: PanoSceneKeyframeEasing | undefined, progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  const kind = easing ?? "linear";
  switch (kind) {
    case "linear":
      return t;
    case "easeIn":
      return t * t * t;
    case "easeOut":
      return 1 - (1 - t) ** 3;
    case "easeInOut":
      return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
    case "hold":
      return t >= 1 ? 1 : 0;
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export function parseSceneTimeline(value: unknown): PanoSceneTimeline | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("timeline: expected an object");
  if (!Array.isArray(value.keyframes)) {
    throw new Error("timeline.keyframes: expected an array");
  }
  const duration = value.duration === undefined ? undefined : finite(value.duration, "timeline.duration");
  if (duration !== undefined && duration <= 0) throw new Error("timeline.duration: expected a positive number");
  if (value.keyframes.length === 0 && duration === undefined) {
    throw new Error("timeline.keyframes: expected a nonempty array, or a positive duration");
  }
  const keyframes: PanoSceneKeyframe[] = value.keyframes.map((entry, index) => {
    const field = `timeline.keyframes[${index}]`;
    if (!isRecord(entry)) throw new Error(`${field}: expected an object`);
    const time = finite(entry.time, `${field}.time`);
    if (time < 0) throw new Error(`${field}.time: expected a nonnegative number`);
    const yaw = finite(entry.yaw, `${field}.yaw`);
    const pitch = finite(entry.pitch, `${field}.pitch`);
    if (pitch < -90 || pitch > 90) throw new Error(`${field}.pitch: expected a number from -90 to 90`);
    const fov = entry.fov === undefined ? undefined : finite(entry.fov, `${field}.fov`);
    if (fov !== undefined && (fov <= 0 || fov >= 180)) {
      throw new Error(`${field}.fov: expected a number between 0 and 180`);
    }
    const easing = entry.easing === undefined ? undefined : SCENE_KEYFRAME_EASINGS.find((item) => item === entry.easing);
    if (entry.easing !== undefined && !easing) {
      throw new Error(`${field}.easing: expected linear, easeIn, easeOut, easeInOut, or hold`);
    }
    return {
      time,
      yaw: normalizeTourYaw(yaw),
      pitch,
      ...(fov === undefined ? {} : { fov }),
      ...(easing === undefined || easing === "linear" ? {} : { easing }),
    };
  });
  for (let index = 1; index < keyframes.length; index += 1) {
    if (keyframes[index]!.time <= keyframes[index - 1]!.time) {
      throw new Error(`timeline.keyframes[${index}].time: expected a time after the previous keyframe`);
    }
  }
  const last = keyframes[keyframes.length - 1]?.time;
  if (duration !== undefined && last !== undefined && last > duration) {
    throw new Error("timeline.duration: expected a duration at or after the last keyframe");
  }
  return { ...(duration === undefined ? {} : { duration }), keyframes };
}

function parseHotspotTransition(value: unknown, field: string): PanoHotspotTransition | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error(`${field}: expected an object`);
  const effect = HOTSPOT_TRANSITION_EFFECTS.find((item) => item === value.effect);
  if (!effect) throw new Error(`${field}.effect: expected none, fade, or scale`);
  const duration = value.duration === undefined
    ? (effect === "none" ? 0 : DEFAULT_HOTSPOT_TRANSITION_DURATION)
    : finite(value.duration, `${field}.duration`);
  if (duration < 0) throw new Error(`${field}.duration: expected a nonnegative number`);
  return { effect, duration: effect === "none" ? 0 : duration };
}

export function parseHotspotTimeRange(value: unknown): PanoHotspotTimeRange | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("timeRange: expected an object");
  const start = finite(value.start, "timeRange.start");
  const end = finite(value.end, "timeRange.end");
  if (start < 0 || end < 0) throw new Error("timeRange: expected nonnegative times");
  if (end <= start) throw new Error("timeRange.end: expected a time after start");
  const enter = parseHotspotTransition(value.enter, "timeRange.enter");
  const exit = parseHotspotTransition(value.exit, "timeRange.exit");
  return {
    start,
    end,
    ...(enter && enter.effect !== "none" ? { enter } : {}),
    ...(exit && exit.effect !== "none" ? { exit } : {}),
  };
}

export function parsePanoTour(
  value: unknown,
  scenes: readonly { id: string; video: boolean }[],
): PanoTourDefinition | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !Array.isArray(value.steps) || value.steps.length === 0) {
    throw new Error("tour.steps: expected a nonempty array");
  }
  const known = new Map(scenes.map((scene) => [scene.id, scene.video]));
  const steps = value.steps.map((entry, index) => {
    const field = `tour.steps[${index}]`;
    if (!isRecord(entry)) throw new Error(`${field}: expected an object`);
    const sceneId = entry.sceneId;
    if (typeof sceneId !== "string" || !sceneId.trim()) throw new Error(`${field}.sceneId: expected a nonempty string`);
    if (!known.has(sceneId)) throw new Error(`${field}.sceneId: scene does not exist`);
    const duration = entry.duration === undefined ? undefined : finite(entry.duration, `${field}.duration`);
    if (duration !== undefined && duration <= 0) throw new Error(`${field}.duration: expected a positive number`);
    if (!known.get(sceneId) && duration === undefined) {
      throw new Error(`${field}.duration: a static scene requires a duration`);
    }
    let camera: readonly PanoSceneKeyframe[] | undefined;
    if (entry.camera !== undefined) {
      if (!Array.isArray(entry.camera)) throw new Error(`${field}.camera: expected an array`);
      camera = entry.camera.length ? parseSceneTimeline({ keyframes: entry.camera })?.keyframes : [];
    }
    let hotspotTimes: PanoTourStep["hotspotTimes"];
    if (entry.hotspotTimes !== undefined) {
      if (!Array.isArray(entry.hotspotTimes)) throw new Error(`${field}.hotspotTimes: expected an array`);
      const ids = new Set<string>();
      hotspotTimes = entry.hotspotTimes.map((item, hotspotIndex) => {
        const path = `${field}.hotspotTimes[${hotspotIndex}]`;
        if (!isRecord(item) || typeof item.hotspotId !== "string" || !item.hotspotId.trim() || ids.has(item.hotspotId)) {
          throw new Error(`${path}: expected a unique hotspot ID`);
        }
        ids.add(item.hotspotId);
        const range = item.range === null ? null : parseHotspotTimeRange(item.range);
        if (range === undefined) throw new Error(`${path}.range: expected a time range or null`);
        return { hotspotId: item.hotspotId, range };
      });
    }
    const transition = TOUR_STEP_TRANSITIONS.find((transition) => transition === entry.transition);
    if (entry.transition !== undefined && !transition) throw new Error(`${field}.transition: invalid transition`);
    return {
      sceneId, ...(duration === undefined ? {} : { duration }),
      ...(camera === undefined ? {} : { camera }),
      ...(hotspotTimes?.length ? { hotspotTimes } : {}),
      ...(transition ? { transition } : {}),
    };
  });
  return { steps };
}
