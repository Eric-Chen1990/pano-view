import {
  tourHotspotRange,
  type PanoProjectDefinition,
  type PanoSceneKeyframe,
  type PanoHotspotTimeRange,
  type PanoTourStep,
} from "@ericchen1990/pano-view/data";

export const DEFAULT_STATIC_STEP_DURATION = 8;
export const EMPTY_SCENE_RULER = 8;

export function isVideoScene(scene: PanoProjectDefinition["scenes"][number] | undefined): boolean {
  return Boolean(scene && "type" in scene.source && scene.source.type === "video");
}

export function sceneContentEnd(scene: PanoProjectDefinition["scenes"][number] | undefined): number {
  const frames = scene?.timeline?.keyframes.map((frame) => frame.time) ?? [];
  const ends = scene?.hotspots?.flatMap((hotspot) => hotspot.timeRange ? [hotspot.timeRange.end] : []) ?? [];
  return Math.max(0, ...frames, ...ends);
}

/** Authored or automatic playback length for a scene with no tour. Video uses media time. */
export function scenePlaybackEnd(
  scene: PanoProjectDefinition["scenes"][number] | undefined,
  mediaDuration?: number,
): number {
  if (!scene) return 0;
  if (isVideoScene(scene)) return mediaDuration && mediaDuration > 0 ? mediaDuration : 0;
  return scene.timeline?.duration ?? sceneContentEnd(scene);
}

export function inheritedStepDuration(scene: PanoProjectDefinition["scenes"][number] | undefined): number | undefined {
  if (!scene || isVideoScene(scene)) return undefined;
  const content = sceneContentEnd(scene);
  if (scene.timeline?.duration !== undefined) return Math.max(scene.timeline.duration, content);
  return Math.max(DEFAULT_STATIC_STEP_DURATION, content);
}

function withSceneTimeline(
  scene: PanoProjectDefinition["scenes"][number],
  duration: number | undefined,
  keyframes: readonly PanoSceneKeyframe[],
): PanoProjectDefinition["scenes"][number] {
  if (!keyframes.length && duration === undefined) {
    const next = { ...scene };
    delete next.timeline;
    return next;
  }
  return {
    ...scene,
    timeline: {
      ...(duration === undefined ? {} : { duration }),
      keyframes,
    },
  };
}

function coverDuration(duration: number | undefined, end: number): number | undefined {
  if (duration === undefined) return undefined;
  return end > duration ? end : duration;
}

export function setSceneDuration(
  project: PanoProjectDefinition,
  sceneId: string,
  duration: number | undefined,
): PanoProjectDefinition {
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene || isVideoScene(scene)) return project;
  if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0)) return project;
  const content = sceneContentEnd(scene);
  if (duration !== undefined && duration + 0.001 < content) return project;
  return {
    ...project,
    scenes: project.scenes.map((item) => item.id === sceneId
      ? withSceneTimeline(item, duration, item.timeline?.keyframes ?? [])
      : item),
  };
}

function tourStep(project: PanoProjectDefinition, sceneId: string) {
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene) return undefined;
  const duration = inheritedStepDuration(scene);
  return duration === undefined ? { sceneId } : { sceneId, duration };
}

function replaceStep(project: PanoProjectDefinition, index: number, step: PanoTourStep): PanoProjectDefinition {
  if (!project.tour) return project;
  return { ...project, tour: { steps: project.tour.steps.map((item, stepIndex) => stepIndex === index ? step : item) } };
}

export function sceneVisitCount(project: PanoProjectDefinition, sceneId: string): number {
  return project.tour?.steps.filter((step) => step.sceneId === sceneId).length ?? 0;
}

export function resolvedStepCamera(project: PanoProjectDefinition, stepIndex: number | undefined, sceneId: string): readonly PanoSceneKeyframe[] {
  const step = stepIndex === undefined ? undefined : project.tour?.steps[stepIndex];
  if (step?.sceneId === sceneId && step.camera !== undefined) return step.camera;
  return project.scenes.find((scene) => scene.id === sceneId)?.timeline?.keyframes ?? [];
}

export function resolvedStepHotspotRange(
  project: PanoProjectDefinition, stepIndex: number | undefined, sceneId: string, hotspotId: string,
) {
  const scene = project.scenes.find((item) => item.id === sceneId);
  const hotspot = scene?.hotspots?.find((item) => item.id === hotspotId);
  const step = stepIndex === undefined ? undefined : project.tour?.steps[stepIndex];
  return tourHotspotRange(step?.sceneId === sceneId ? step : undefined, hotspotId, hotspot?.timeRange);
}

function ownsStepCamera(project: PanoProjectDefinition, stepIndex: number): boolean {
  const step = project.tour?.steps[stepIndex];
  return Boolean(step && (step.camera !== undefined || sceneVisitCount(project, step.sceneId) > 1));
}

export function ownsStepHotspot(project: PanoProjectDefinition, stepIndex: number, hotspotId: string): boolean {
  const step = project.tour?.steps[stepIndex];
  return Boolean(step && (step.hotspotTimes?.some((item) => item.hotspotId === hotspotId) || sceneVisitCount(project, step.sceneId) > 1));
}

export function hotspotTimingScope(
  project: PanoProjectDefinition,
  stepIndex: number | undefined,
  hotspotId: string,
): "scene" | "step" {
  return stepIndex !== undefined && ownsStepHotspot(project, stepIndex, hotspotId) ? "step" : "scene";
}

export function addTourStep(project: PanoProjectDefinition, sceneId: string): PanoProjectDefinition {
  return insertTourStep(project, sceneId, project.tour?.steps.length ?? 0);
}

/** Insert a scene before `index`. The scene library order stays unchanged. */
export function insertTourStep(project: PanoProjectDefinition, sceneId: string, index: number): PanoProjectDefinition {
  const step = tourStep(project, sceneId);
  if (!step) return project;
  const steps = project.tour?.steps.slice() ?? [];
  steps.splice(Math.max(0, Math.min(index, steps.length)), 0, step);
  return { ...project, tour: { steps } };
}

/** Move a step to its index after removal. An unchanged position returns the same project. */
export function reorderTourStep(project: PanoProjectDefinition, from: number, to: number): PanoProjectDefinition {
  const steps = project.tour?.steps.slice() ?? [];
  const step = steps[from];
  if (!step || to === from) return project;
  const target = Math.max(0, Math.min(to, steps.length - 1));
  if (target === from) return project;
  steps.splice(from, 1);
  steps.splice(target, 0, step);
  return { ...project, tour: { steps } };
}

export function removeTourStep(project: PanoProjectDefinition, index: number): PanoProjectDefinition {
  const steps = project.tour?.steps.filter((_, stepIndex) => stepIndex !== index) ?? [];
  if (!project.tour || steps.length === project.tour.steps.length) return project;
  if (!steps.length) {
    const next = { ...project };
    delete next.tour;
    return next;
  }
  return { ...project, tour: { steps } };
}

export function moveTourStep(project: PanoProjectDefinition, index: number, direction: -1 | 1): PanoProjectDefinition {
  const steps = project.tour?.steps.slice() ?? [];
  const target = index + direction;
  const current = steps[index];
  const swap = steps[target];
  if (!current || !swap) return project;
  steps[index] = swap;
  steps[target] = current;
  return { ...project, tour: { steps } };
}

export function setTourStepDuration(
  project: PanoProjectDefinition,
  index: number,
  duration: number | undefined,
): PanoProjectDefinition {
  const steps = project.tour?.steps.map((step, stepIndex) => {
    if (stepIndex !== index) return step;
    if (duration === undefined) {
      const next = { ...step };
      delete next.duration;
      return next;
    }
    return { ...step, duration };
  });
  return steps ? { ...project, tour: { steps } } : project;
}

export function duplicateTourStep(project: PanoProjectDefinition, index: number): PanoProjectDefinition {
  const step = project.tour?.steps[index];
  if (!step || !project.tour) return project;
  const steps = project.tour.steps.slice();
  steps.splice(index + 1, 0, structuredClone(step));
  return { ...project, tour: { steps } };
}

export function resetTourStep(project: PanoProjectDefinition, index: number): PanoProjectDefinition {
  const step = project.tour?.steps[index];
  const scene = project.scenes.find((item) => item.id === step?.sceneId);
  if (!step) return project;
  const duration = inheritedStepDuration(scene);
  const next: PanoTourStep = { sceneId: step.sceneId, ...(duration === undefined ? {} : { duration }) };
  return replaceStep(project, index, next);
}

export function setTourKeyframe(
  project: PanoProjectDefinition,
  stepIndex: number | undefined,
  sceneId: string,
  frame: PanoSceneKeyframe,
  previousTime?: number,
): PanoProjectDefinition {
  if (stepIndex !== undefined && ownsStepCamera(project, stepIndex)) {
    const step = project.tour!.steps[stepIndex]!;
    const camera = resolvedStepCamera(project, stepIndex, sceneId)
      .filter((item) => item.time !== previousTime && item.time !== frame.time)
      .concat(frame)
      .sort((a, b) => a.time - b.time);
    return replaceStep(project, stepIndex, { ...step, camera });
  }
  return setSceneKeyframe(project, sceneId, frame, previousTime);
}

export function removeTourKeyframe(
  project: PanoProjectDefinition, stepIndex: number | undefined, sceneId: string, time: number,
): PanoProjectDefinition {
  if (stepIndex !== undefined && ownsStepCamera(project, stepIndex)) {
    const step = project.tour!.steps[stepIndex]!;
    return replaceStep(project, stepIndex, {
      ...step,
      camera: resolvedStepCamera(project, stepIndex, sceneId).filter((frame) => frame.time !== time),
    });
  }
  return removeSceneKeyframe(project, sceneId, time);
}

export function setTourHotspotTimeRange(
  project: PanoProjectDefinition,
  stepIndex: number | undefined,
  sceneId: string,
  hotspotId: string,
  timeRange: PanoHotspotTimeRange | undefined,
): PanoProjectDefinition {
  const hotspot = project.scenes.find((scene) => scene.id === sceneId)?.hotspots?.find((item) => item.id === hotspotId);
  if (!hotspot || hotspot.locked) return project;
  if (stepIndex !== undefined && ownsStepHotspot(project, stepIndex, hotspotId)) {
    const step = project.tour!.steps[stepIndex]!;
    const hotspotTimes = (step.hotspotTimes ?? []).filter((item) => item.hotspotId !== hotspotId);
    hotspotTimes.push({ hotspotId, range: timeRange ?? null });
    return replaceStep(project, stepIndex, { ...step, hotspotTimes });
  }
  return setHotspotTimeRange(project, sceneId, hotspotId, timeRange);
}

export function setSceneKeyframe(
  project: PanoProjectDefinition,
  sceneId: string,
  frame: PanoSceneKeyframe,
  previousTime?: number,
): PanoProjectDefinition {
  return {
    ...project,
    scenes: project.scenes.map((scene) => {
      if (scene.id !== sceneId) return scene;
      const keyframes = (scene.timeline?.keyframes ?? [])
        .filter((item) => item.time !== previousTime && item.time !== frame.time)
        .concat(frame)
        .sort((a, b) => a.time - b.time);
      const last = keyframes[keyframes.length - 1]?.time ?? 0;
      return withSceneTimeline(scene, coverDuration(scene.timeline?.duration, last), keyframes);
    }),
  };
}

export function removeSceneKeyframe(project: PanoProjectDefinition, sceneId: string, time: number): PanoProjectDefinition {
  return {
    ...project,
    scenes: project.scenes.map((scene) => {
      if (scene.id !== sceneId || !scene.timeline) return scene;
      const keyframes = scene.timeline.keyframes.filter((frame) => frame.time !== time);
      return withSceneTimeline(scene, scene.timeline.duration, keyframes);
    }),
  };
}

export function setHotspotTimeRange(
  project: PanoProjectDefinition,
  sceneId: string,
  hotspotId: string,
  timeRange: PanoHotspotTimeRange | undefined,
): PanoProjectDefinition {
  const hotspot = project.scenes.find((scene) => scene.id === sceneId)?.hotspots?.find((item) => item.id === hotspotId);
  if (!hotspot || hotspot.locked) return project;
  return {
    ...project,
    scenes: project.scenes.map((scene) => {
      if (scene.id !== sceneId) return scene;
      const next = {
        ...scene,
        hotspots: scene.hotspots?.map((item) => {
          if (item.id !== hotspotId) return item;
          const hotspotNext = { ...item };
          if (timeRange) hotspotNext.timeRange = timeRange;
          else delete hotspotNext.timeRange;
          return hotspotNext;
        }),
      };
      if (!timeRange) return next;
      return withSceneTimeline(next, coverDuration(next.timeline?.duration, timeRange.end), next.timeline?.keyframes ?? []);
    }),
  };
}

/** Drop timing overrides for one hotspot in every visit of that scene. Other scenes keep the same ID. */
export function removeHotspotTourTimes(
  project: PanoProjectDefinition,
  sceneId: string,
  hotspotId: string,
): PanoProjectDefinition {
  if (!project.tour) return project;
  let changed = false;
  const steps = project.tour.steps.map((step) => {
    if (step.sceneId !== sceneId || !step.hotspotTimes?.some((item) => item.hotspotId === hotspotId)) return step;
    changed = true;
    const hotspotTimes = step.hotspotTimes.filter((item) => item.hotspotId !== hotspotId);
    const next = { ...step };
    if (hotspotTimes.length) next.hotspotTimes = hotspotTimes;
    else delete next.hotspotTimes;
    return next;
  });
  return changed ? { ...project, tour: { steps } } : project;
}

export function sceneStepLimit(project: PanoProjectDefinition, sceneId: string): number | undefined {
  const durations = project.tour?.steps.flatMap((step) => step.sceneId === sceneId && step.duration !== undefined ? [step.duration] : []) ?? [];
  return durations.length ? Math.min(...durations) : undefined;
}

export function stepContentEnd(project: PanoProjectDefinition, stepIndex: number): number {
  const step = project.tour?.steps[stepIndex];
  const scene = project.scenes.find((item) => item.id === step?.sceneId);
  if (!step || !scene) return 0;
  const frames = resolvedStepCamera(project, stepIndex, scene.id).map((frame) => frame.time);
  const ends = (scene.hotspots ?? []).flatMap((hotspot) => {
    const range = resolvedStepHotspotRange(project, stepIndex, scene.id, hotspot.id);
    return range ? [range.end] : [];
  });
  return Math.max(0, ...frames, ...ends);
}
