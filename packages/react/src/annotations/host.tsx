import { SceneLoadProgressContext } from "../scene-load-progress";
import { useFrame, useThree } from "@react-three/fiber";
import { createContext, useContext, useLayoutEffect } from "react";
import { PerspectiveCamera } from "three";
import { createPanoModalHost } from "../overlay/modal-host";
import { HOTSPOT_CONTENT_FRAME_PRIORITY } from "../frame-priority";

export function createAnnotationHost() {
  const interaction = createPanoModalHost();
  const listeners = new Set<() => void>();
  let frame: PerspectiveCamera | null = null;
  let wake: (() => void) | null = null;
  let inputSurface: HTMLCanvasElement | null = null;

  return {
    interaction,
    getCamera: () => frame,
    getInputSurface: () => inputSurface,
    subscribe(listener: () => void) {
      listeners.add(listener);
      wake?.();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) frame = null;
      };
    },
    bind(invalidate: () => void, canvas: HTMLCanvasElement) {
      wake = invalidate;
      inputSurface = canvas;
      if (listeners.size > 0) invalidate();
      return () => {
        wake = null;
        inputSurface = null;
        frame = null;
        for (const listener of listeners) listener();
      };
    },
    publish(camera: PerspectiveCamera | null) {
      if (!listeners.size || (!camera && !frame)) return;
      frame = camera;
      for (const listener of listeners) listener();
    },
  };
}

type AnnotationHost = ReturnType<typeof createAnnotationHost>;
export const AnnotationContext = createContext<{ host: AnnotationHost; blocked: boolean } | null>(null);

export function AnnotationCameraBridge({ host, isSuspended }: {
  host: AnnotationHost;
  isSuspended: () => boolean;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  useLayoutEffect(() => host.bind(invalidate, canvas), [canvas, host, invalidate]);
  useFrame(({ camera }) => {
    host.publish(camera instanceof PerspectiveCamera && !isSuspended() ? camera : null);
  }, HOTSPOT_CONTENT_FRAME_PRIORITY);
  return null;
}

/** @internal Shared with the separately bundled panorama drawing extension. */
export function usePanoDrawingSurface() {
  const context = useContext(AnnotationContext);
  const progress = useContext(SceneLoadProgressContext);
  if (!context || !progress) throw new Error("PanoBlurEditor must be mounted inside a PanoViewer overlay.");
  return { ...context, progress };
}
