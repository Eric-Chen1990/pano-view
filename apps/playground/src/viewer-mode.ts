import { useEffect } from "react";
import type { UsePanoViewerResult } from "@ericchen1990/pano-view";

/** Lets a desktop check request explicit WebGL or demand rendering without a second control set. */
export function playgroundRenderMode(): {
  renderer: "auto" | "webgl";
  frameloop: "always" | "demand";
} {
  const params = new URLSearchParams(window.location.search);
  return {
    renderer: params.get("renderer") === "webgl" ? "webgl" : "auto",
    frameloop: params.get("frameloop") === "demand" ? "demand" : "always",
  };
}

export function useReportedRendererBackend(viewer: UsePanoViewerResult): void {
  useEffect(() => {
    const publish = () => {
      const backend = viewer.getRendererBackend();
      if (backend) document.documentElement.dataset.rendererBackend = backend;
    };
    publish();
    const id = window.setInterval(publish, 200);
    return () => window.clearInterval(id);
  }, [viewer]);
}
