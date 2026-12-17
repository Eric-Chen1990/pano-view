export type PanoColorAdjustments = Readonly<{
  /** Linear exposure in stops, from -2 to 2. */
  exposure?: number;
  /** Color saturation from -1 (grayscale) to 1 (boosted). */
  saturation?: number;
  /** Contrast around display-space middle gray, from -1 to 1. */
  contrast?: number;
  /** Local midtone contrast, from -1 (softer) to 1 (stronger). */
  clarity?: number;
}>;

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
} as const satisfies Required<PanoColorAdjustments>;

function normalize(value: number | undefined, limit: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(-limit, Math.min(limit, value))
    : 0;
}

export function resolvePanoColorAdjustments(
  adjustments?: PanoColorAdjustments,
): Required<PanoColorAdjustments> {
  return {
    exposure: normalize(adjustments?.exposure, 2),
    saturation: normalize(adjustments?.saturation, 1),
    contrast: normalize(adjustments?.contrast, 1),
    clarity: normalize(adjustments?.clarity, 1),
  };
}
