export type PanoColorAdjustments = Readonly<{
  /** Linear exposure in stops, from -2 to 2. */
  exposure?: number;
  /** Color saturation from -1 (grayscale) to 1 (boosted). */
  saturation?: number;
  /** Contrast around display-space middle gray, from -1 to 1. */
  contrast?: number;
  /** Local midtone contrast, from -1 (softer) to 1 (stronger). */
  clarity?: number;
  /** Fine-edge sharpening, from 0 (off) to 1. */
  sharpen?: number;
  /** Screen-space Gaussian blur, from 0 (off) to 1 (strong background blur). */
  blur?: number;
}>;

export const PANO_ADJUSTMENT_RANGES = {
  exposure: [-2, 2],
  saturation: [-1, 1],
  contrast: [-1, 1],
  clarity: [-1, 1],
  sharpen: [0, 1],
  blur: [0, 1],
} as const satisfies Record<keyof PanoColorAdjustments, readonly [number, number]>;

export const SHARPEN_DELTA_LIMIT = 0.08;

/**
 * Optional midtone clarity for a slightly clearer look without shifting color.
 * Not applied by default: hosts should A/B against the source and skip it when
 * the extra clarity pass regresses mobile frame time.
 */
export const NATURAL_PANO_LOOK = {
  exposure: 0,
  saturation: 0,
  contrast: 0,
  clarity: 0.08,
} as const satisfies PanoColorAdjustments;

function normalize(value: number | undefined, [min, max]: readonly [number, number]): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : 0;
}

export function resolvePanoColorAdjustments(
  adjustments?: PanoColorAdjustments,
): Required<PanoColorAdjustments> {
  return {
    exposure: normalize(adjustments?.exposure, PANO_ADJUSTMENT_RANGES.exposure),
    saturation: normalize(adjustments?.saturation, PANO_ADJUSTMENT_RANGES.saturation),
    contrast: normalize(adjustments?.contrast, PANO_ADJUSTMENT_RANGES.contrast),
    clarity: normalize(adjustments?.clarity, PANO_ADJUSTMENT_RANGES.clarity),
    sharpen: normalize(adjustments?.sharpen, PANO_ADJUSTMENT_RANGES.sharpen),
    blur: normalize(adjustments?.blur, PANO_ADJUSTMENT_RANGES.blur),
  };
}
