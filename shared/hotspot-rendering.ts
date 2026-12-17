/** Effective rules shared by the viewer and authoring interfaces. */
export function hotspotScaleMode(
  mode: "billboard" | "surface" = "billboard",
  scaleMode?: "fixed" | "fov",
): "fixed" | "fov" {
  return mode === "surface" ? "fov" : (scaleMode ?? "fixed");
}

export function tooltipScaleMode(
  mode: "billboard" | "surface",
  scaleMode: "inherit" | "fixed" | "fov" | undefined,
  hotspotScale: "fixed" | "fov",
): "fixed" | "fov" {
  return mode === "surface"
    ? "fov"
    : !scaleMode || scaleMode === "inherit"
      ? hotspotScale
      : scaleMode;
}

/** Author options for cross-device floating hotspot size compensation. */
export type HotspotSizingOptions = {
  /** Target CSS pixels for the projected short side. Defaults to 44. */
  targetSizePx?: number;
  /** Maximum multiplicative boost. Defaults to 2; values below 1 clamp to 1. */
  maxScale?: number;
};

/**
 * Cross-device floating hotspot sizing.
 * `false` disables compensation. An object enables it (re-enabling over a parent `false`).
 */
export type HotspotSizing = false | HotspotSizingOptions;

export const DEFAULT_HOTSPOT_SIZING = {
  targetSizePx: 44,
  maxScale: 2,
} as const;

/** Fine-pointer containers: full boost at or below `full`, none at or above `none`. */
export const HOTSPOT_SIZING_BLEND_SHORT_SIDE = {
  full: 480,
  none: 768,
} as const;

export type ResolvedHotspotSizing = {
  targetSizePx: number;
  maxScale: number;
};

/**
 * Resolve the first concrete layer. `undefined` inherits the next layer.
 * When every layer is omitted, the built-in default (enabled) is used.
 */
export function resolveHotspotSizing(
  ...layers: ReadonlyArray<HotspotSizing | undefined>
): false | ResolvedHotspotSizing {
  for (const layer of layers) {
    if (layer === undefined) continue;
    if (layer === false) return false;
    const targetSizePx =
      typeof layer.targetSizePx === "number" &&
      Number.isFinite(layer.targetSizePx) &&
      layer.targetSizePx > 0
        ? layer.targetSizePx
        : DEFAULT_HOTSPOT_SIZING.targetSizePx;
    const maxScaleRaw =
      typeof layer.maxScale === "number" && Number.isFinite(layer.maxScale)
        ? layer.maxScale
        : DEFAULT_HOTSPOT_SIZING.maxScale;
    return {
      targetSizePx,
      maxScale: Math.max(1, maxScaleRaw),
    };
  }
  return {
    targetSizePx: DEFAULT_HOTSPOT_SIZING.targetSizePx,
    maxScale: DEFAULT_HOTSPOT_SIZING.maxScale,
  };
}

/** Angular extent → CSS pixels using the same vertical-FOV mapping as `scaleMode="fixed"`. */
export function projectedHotspotPixels(
  angleDeg: number,
  referenceFov: number,
  viewportHeight: number,
): number {
  if (!(viewportHeight > 0)) return 0;
  const fov = Math.min(
    179,
    Math.max(1, Number.isFinite(referenceFov) ? referenceFov : 75),
  );
  const angle = Math.min(
    179,
    Math.max(0.01, Math.abs(Number.isFinite(angleDeg) ? angleDeg : 0.01)),
  );
  return (
    (Math.tan((angle * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360)) *
    viewportHeight
  );
}

/**
 * How strongly to apply compensation.
 * Coarse pointers (touch) always get full strength; fine pointers fade out on larger containers.
 */
export function hotspotSizingDeviceBlend(
  viewportWidth: number,
  viewportHeight: number,
  coarsePointer: boolean,
): number {
  if (coarsePointer) return 1;
  const shortSide = Math.min(viewportWidth, viewportHeight);
  if (!(shortSide > 0)) return 0;
  if (shortSide <= HOTSPOT_SIZING_BLEND_SHORT_SIDE.full) return 1;
  if (shortSide >= HOTSPOT_SIZING_BLEND_SHORT_SIDE.none) return 0;
  return (
    (HOTSPOT_SIZING_BLEND_SHORT_SIDE.none - shortSide) /
    (HOTSPOT_SIZING_BLEND_SHORT_SIDE.none - HOTSPOT_SIZING_BLEND_SHORT_SIDE.full)
  );
}

/** Multiplier for floating billboard world width/height. Always ≥ 1 when enabled. */
export function hotspotSizingScaleFactor(input: {
  widthDeg: number;
  heightDeg: number;
  referenceFov: number;
  viewportWidth: number;
  viewportHeight: number;
  coarsePointer: boolean;
  sizing: false | ResolvedHotspotSizing;
}): number {
  if (input.sizing === false) return 1;
  if (!(input.viewportHeight > 0) || !(input.viewportWidth > 0)) return 1;
  const blend = hotspotSizingDeviceBlend(
    input.viewportWidth,
    input.viewportHeight,
    input.coarsePointer,
  );
  if (blend <= 0) return 1;

  const widthPx = projectedHotspotPixels(
    input.widthDeg,
    input.referenceFov,
    input.viewportHeight,
  );
  const heightPx = projectedHotspotPixels(
    input.heightDeg,
    input.referenceFov,
    input.viewportHeight,
  );
  const shortPx = Math.min(widthPx, heightPx);
  if (!(shortPx > 0)) return 1;

  let targetScale = Math.min(
    input.sizing.maxScale,
    Math.max(1, input.sizing.targetSizePx / shortPx),
  );

  const longPx = Math.max(widthPx, heightPx);
  const available =
    widthPx >= heightPx ? input.viewportWidth : input.viewportHeight;
  if (longPx > 0 && longPx * targetScale > available) {
    targetScale = Math.max(1, available / longPx);
  }

  return 1 + (targetScale - 1) * blend;
}
