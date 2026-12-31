import { createContext, useContext, useLayoutEffect, type RefObject } from "react";
import type { EquirectCoverage } from "../../../../shared/equirect-coverage";
import type { ViewProjectionMode } from "../../../../shared/view-projection";
import type { Object3D } from "three";
import type { PanoResizeFov } from "../resize-fov";

export type ProjectionSettings = {
  mode: ViewProjectionMode;
  architectural: number;
  fisheye: number;
  containCoverage: boolean;
  /** Changes when the viewer projection controls change, so a still camera refreshes. */
  revision: number;
  /** Set when the viewer initial view did not choose a vertical FOV. */
  initialHorizontalFov?: number;
  fovLocked: boolean;
  /** Defaults to vertical, which keeps the camera FOV across resizes. */
  resizeFov: PanoResizeFov;
};

export type PanoramaProjectionRefs = {
  coverage: { current: EquirectCoverage | null };
  settings: { current: ProjectionSettings };
  sceneContain: { current: boolean | undefined };
  sceneHorizontalFov: { current: number | undefined };
  surface: { current: Object3D | null };
};

export const PanoramaProjectionContext = createContext<PanoramaProjectionRefs | null>(null);

export function createProjectionRefs(): PanoramaProjectionRefs {
  return {
    coverage: { current: null },
    settings: {
      current: {
        mode: "perspective",
        architectural: 1,
        fisheye: 1,
        containCoverage: false,
        revision: 0,
        fovLocked: false,
        resizeFov: "vertical",
      },
    },
    sceneContain: { current: undefined },
    sceneHorizontalFov: { current: undefined },
    surface: { current: null },
  };
}

export function useRegisterCoverage(coverage: EquirectCoverage | undefined, visible: boolean) {
  const refs = useContext(PanoramaProjectionContext);
  useLayoutEffect(() => {
    if (!refs || !visible) return;
    const next = coverage ?? null;
    refs.coverage.current = next;
    return () => {
      if (refs.coverage.current === next) refs.coverage.current = null;
    };
  }, [coverage, refs, visible]);
}

export function useRegisterSurface(surface: RefObject<Object3D | null>, visible: boolean) {
  const refs = useContext(PanoramaProjectionContext);
  useLayoutEffect(() => {
    if (!refs || !visible) return;
    refs.surface.current = surface.current;
    return () => {
      if (refs.surface.current === surface.current) refs.surface.current = null;
    };
  });
}
