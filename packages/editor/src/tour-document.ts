import type {
  PanoProjectDefinition,
  PanoSceneKeyframe,
  PanoHotspotTimeRange,
} from "@ericchen1990/pano-view/data";

export function isVideoScene(scene: PanoProjectDefinition["scenes"][number] | undefined): boolean {
  return Boolean(scene && "type" in scene.source && scene.source.type === "video");
}

function tourStep(project: PanoProjectDefinition, sceneId: string) {
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene) return undefined;
  return isVideoScene(scene) ? { sceneId } : { sceneId, duration: 8 };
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
      const duration = scene.timeline?.duration;
      const last = keyframes[keyframes.length - 1]?.time ?? 0;
      return { ...scene, timeline: { ...(duration !== undefined && duration >= last ? { duration } : {}), keyframes } };
    }),
  };
}

export function removeSceneKeyframe(project: PanoProjectDefinition, sceneId: string, time: number): PanoProjectDefinition {
  return {
    ...project,
    scenes: project.scenes.map((scene) => {
      if (scene.id !== sceneId || !scene.timeline) return scene;
      const keyframes = scene.timeline.keyframes.filter((frame) => frame.time !== time);
      if (!keyframes.length) {
        const next = { ...scene };
        delete next.timeline;
        return next;
      }
      return { ...scene, timeline: { ...(scene.timeline.duration === undefined ? {} : { duration: scene.timeline.duration }), keyframes } };
    }),
  };
}

export function setHotspotTimeRange(
  project: PanoProjectDefinition,
  sceneId: string,
  hotspotId: string,
  timeRange: PanoHotspotTimeRange | undefined,
): PanoProjectDefinition {
  return {
    ...project,
    scenes: project.scenes.map((scene) => scene.id === sceneId ? {
      ...scene,
      hotspots: scene.hotspots?.map((hotspot) => {
        if (hotspot.id !== hotspotId) return hotspot;
        const next = { ...hotspot };
        if (timeRange) next.timeRange = timeRange;
        else delete next.timeRange;
        return next;
      }),
    } : scene),
  };
}

export function sceneStepLimit(project: PanoProjectDefinition, sceneId: string): number | undefined {
  const durations = project.tour?.steps.flatMap((step) => step.sceneId === sceneId && step.duration !== undefined ? [step.duration] : []) ?? [];
  return durations.length ? Math.min(...durations) : undefined;
}
