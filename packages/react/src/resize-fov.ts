/** Which field of view stays stable when the viewer aspect ratio changes. */
export type PanoResizeFov = "vertical" | "horizontal" | "long-edge";

export type ResizeFovState = {
  mode: PanoResizeFov;
  width: number;
  height: number;
  /** Unclamped strategy FOV in degrees, kept across temporary limit hits. */
  referenceFov: number;
  appliedVerticalFov: number;
};

const ASPECT_EPSILON = 1e-6;
const FOV_EPSILON = 1e-4;

export function resolveResizeFovMode(value: unknown): PanoResizeFov {
  return value === "horizontal" || value === "long-edge" ? value : "vertical";
}

function clampVerticalFov(fov: number): number {
  return Math.min(179, Math.max(1, fov));
}

function horizontalFromVertical(verticalFov: number, aspect: number): number {
  const verticalRad = (clampVerticalFov(verticalFov) * Math.PI) / 180;
  return (2 * Math.atan(Math.tan(verticalRad / 2) * aspect) * 180) / Math.PI;
}

function verticalFromHorizontal(horizontalFov: number, aspect: number): number {
  const horizontal = Math.min(179.999, Math.max(0.001, horizontalFov));
  const vertical = (2 * Math.atan(Math.tan((horizontal * Math.PI) / 360) / aspect) * 180) / Math.PI;
  return clampVerticalFov(vertical);
}

function usesHorizontalLongEdge(width: number, height: number): boolean {
  return width >= height;
}

/** Convert the camera's vertical FOV into the FOV kept by `mode`. */
export function strategyFovFromVertical(
  mode: PanoResizeFov,
  verticalFov: number,
  width: number,
  height: number,
): number {
  const aspect = width / height;
  switch (mode) {
    case "vertical":
      return verticalFov;
    case "horizontal":
      return horizontalFromVertical(verticalFov, aspect);
    case "long-edge":
      return usesHorizontalLongEdge(width, height)
        ? horizontalFromVertical(verticalFov, aspect)
        : verticalFov;
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

/** Convert a stored strategy FOV back into the camera's vertical FOV. */
export function verticalFovFromStrategy(
  mode: PanoResizeFov,
  strategyFov: number,
  width: number,
  height: number,
): number {
  const aspect = width / height;
  switch (mode) {
    case "vertical":
      return clampVerticalFov(strategyFov);
    case "horizontal":
      return verticalFromHorizontal(strategyFov, aspect);
    case "long-edge":
      return usesHorizontalLongEdge(width, height)
        ? verticalFromHorizontal(strategyFov, aspect)
        : clampVerticalFov(strategyFov);
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function sameAspect(state: ResizeFovState, width: number, height: number): boolean {
  return Math.abs(width / height / (state.width / state.height) - 1) < ASPECT_EPSILON;
}

function recordState(
  mode: PanoResizeFov,
  width: number,
  height: number,
  verticalFov: number,
): ResizeFovState {
  return {
    mode,
    width,
    height,
    referenceFov: strategyFovFromVertical(mode, verticalFov, width, height),
    appliedVerticalFov: verticalFov,
  };
}

/** Capture the current framing so later aspect changes can restore it. */
export function recordResizeFovState(
  mode: PanoResizeFov,
  width: number,
  height: number,
  verticalFov: number,
): ResizeFovState | null {
  if (mode === "vertical" || !(width > 0) || !(height > 0)) return null;
  return recordState(mode, width, height, verticalFov);
}

/**
 * Keep the chosen field of view across container aspect changes.
 * Uniform scale, DPR-only changes, and zero sizes leave the camera FOV alone.
 */
export function resolveResizeFov(options: {
  mode: PanoResizeFov;
  width: number;
  height: number;
  verticalFov: number;
  limits: { min: number; max: number };
  state: ResizeFovState | null;
  enabled: boolean;
}): { fov: number; state: ResizeFovState | null; changed: boolean } {
  const { mode, width, height, verticalFov, limits, enabled } = options;
  if (!enabled || mode === "vertical" || !(width > 0) || !(height > 0)) {
    return { fov: verticalFov, state: null, changed: false };
  }

  const previous = options.state;
  if (!previous || previous.mode !== mode) {
    return {
      fov: verticalFov,
      state: recordState(mode, width, height, verticalFov),
      changed: false,
    };
  }

  let referenceFov = previous.referenceFov;
  if (Math.abs(verticalFov - previous.appliedVerticalFov) > FOV_EPSILON) {
    referenceFov = strategyFovFromVertical(mode, verticalFov, previous.width, previous.height);
  }

  if (sameAspect(previous, width, height)) {
    return {
      fov: verticalFov,
      state: {
        mode,
        width,
        height,
        referenceFov,
        appliedVerticalFov: verticalFov,
      },
      changed: false,
    };
  }

  const desired = verticalFovFromStrategy(mode, referenceFov, width, height);
  const fov = Math.min(limits.max, Math.max(limits.min, desired));
  return {
    fov,
    state: {
      mode,
      width,
      height,
      referenceFov,
      appliedVerticalFov: fov,
    },
    changed: Math.abs(fov - verticalFov) > 1e-6,
  };
}
