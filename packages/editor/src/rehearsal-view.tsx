import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  sampleSceneKeyframes,
  type PanoSceneKeyframe,
  type PanoTourStep,
  type PanoViewerHandle,
} from "@ericchen1990/pano-view";
import type { RehearsalFrame } from "./tour-schedule";

/** Apply the current rehearsal camera once the requested scene is ready. */
export function applyRehearsalView(
  viewer: PanoViewerHandle | null,
  frame: RehearsalFrame | null,
  keyframes: readonly PanoSceneKeyframe[],
): boolean {
  if (!viewer || !frame?.enabled || !frame.sceneId) return false;
  if (viewer.getActiveSceneId() !== frame.sceneId || viewer.isSceneTransitioning()) return false;
  const current = viewer.getView();
  const view = sampleSceneKeyframes(keyframes, frame.localTime);
  if (view && current) {
    viewer.setView({
      yaw: view.yaw,
      pitch: view.pitch,
      fov: view.fov ?? current.fov,
    }, { immediate: true });
  }
  if (frame.video && !frame.playing) viewer.seekVideo(frame.localTime);
  return true;
}

export function RehearsalView({
  rehearsal,
  sceneId,
  keyframes,
  steps,
  viewerRef,
}: {
  rehearsal: RefObject<RehearsalFrame | null>;
  sceneId?: string;
  keyframes: readonly PanoSceneKeyframe[];
  steps?: readonly PanoTourStep[];
  viewerRef: RefObject<PanoViewerHandle | null>;
}) {
  const applied = useRef(-1);
  useFrame(() => {
    const frame = rehearsal.current;
    if (!frame?.enabled || frame.sceneId !== sceneId) return;
    const due = frame.playing || frame.applyView || applied.current !== frame.generation;
    if (!due) return;
    const overrides = frame.stepIndex === undefined ? undefined : steps?.[frame.stepIndex]?.camera;
    if (!applyRehearsalView(viewerRef.current, frame, overrides ?? keyframes)) return;
    if (!frame.playing && !frame.applyView) applied.current = frame.generation;
  });
  return null;
}
