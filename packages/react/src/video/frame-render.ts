import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import type { VideoTexture } from "three";
import type { createMediaLifecycle } from "../media-lifecycle";

/** Three.js owns texture updates. In demand mode we wake the canvas. */
export function useVideoFrameRender(
  video: HTMLVideoElement | null, texture: VideoTexture | null, visible: boolean,
  lifecycle?: ReturnType<typeof createMediaLifecycle> | null,
) {
  const frameloop = useThree((state) => state.frameloop);
  const invalidate = useThree((state) => state.invalidate);
  const active = Boolean(visible && texture && video);
  const hasFrameCallback = typeof video?.requestVideoFrameCallback === "function";
  useLayoutEffect(() => {
    if (!video || !texture || !active) return;
    const wake = () => {
      if (frameloop === "demand") invalidate();
    };
    const seeked = () => {
      texture.needsUpdate = true;
      wake();
    };
    video.addEventListener("seeked", seeked);
    video.addEventListener("playing", wake);
    video.addEventListener("loadeddata", wake);
    let callback: number | undefined;
    if (frameloop === "demand" && hasFrameCallback) {
      const renderFrame: VideoFrameRequestCallback = () => {
        invalidate();
        callback = video.requestVideoFrameCallback(renderFrame);
      };
      callback = video.requestVideoFrameCallback(renderFrame);
    }
    wake();
    const dispose = () => {
      if (callback !== undefined) {
        video.cancelVideoFrameCallback(callback);
        callback = undefined;
      }
      video.removeEventListener("seeked", seeked);
      video.removeEventListener("playing", wake);
      video.removeEventListener("loadeddata", wake);
    };
    const unregister = lifecycle?.register({ dispose });
    return () => {
      unregister?.();
      dispose();
    };
  }, [active, frameloop, hasFrameCallback, invalidate, lifecycle, texture, video]);

  useFrame((state) => {
    if (state.frameloop === "demand" && active && !hasFrameCallback && video &&
        !video.paused && !video.ended && video.readyState >= video.HAVE_CURRENT_DATA) {
      state.invalidate();
    }
  });
}
