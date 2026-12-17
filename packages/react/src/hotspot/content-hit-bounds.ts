/** How ImageHotspot maps pointer hits onto the texture. */
export type HotspotHitArea = "alpha" | "content";

/** Inclusive-exclusive pixel rectangle in ImageData space. */
export type ContentHitBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
};

export const HOTSPOT_ALPHA_CUTOFF = 0.05;
const DEFAULT_MIN_PAD_PX = 8;
const DEFAULT_PAD_FRACTION = 0.08;

type AlphaImageData = {
  data: ArrayLike<number>;
  width: number;
  height: number;
};

export type ContentHitBoundsOptions = {
  alphaCutoff?: number;
  minPadPx?: number;
  padFraction?: number;
  /** Resolve final alpha in 0–1 from a texel. Defaults to the stored alpha channel. */
  resolveAlpha?: (
    r: number,
    g: number,
    b: number,
    a: number,
  ) => number;
};

/**
 * Bounding box of opaque texels, padded and clamped to the image.
 * Returns null when every texel is below the cutoff.
 */
export function computeContentHitBounds(
  image: AlphaImageData,
  options: ContentHitBoundsOptions = {},
): ContentHitBounds | null {
  const {
    alphaCutoff = HOTSPOT_ALPHA_CUTOFF,
    minPadPx = DEFAULT_MIN_PAD_PX,
    padFraction = DEFAULT_PAD_FRACTION,
    resolveAlpha,
  } = options;
  const { data, width, height } = image;
  if (width <= 0 || height <= 0) {
    return null;
  }

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const r = data[offset]! / 255;
      const g = data[offset + 1]! / 255;
      const b = data[offset + 2]! / 255;
      const a = data[offset + 3]! / 255;
      const alpha = resolveAlpha ? resolveAlpha(r, g, b, a) : a;
      if (alpha < alphaCutoff) {
        continue;
      }
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }

  // Expand to exclusive edges before padding.
  maxX += 1;
  maxY += 1;
  const boxWidth = maxX - minX;
  const boxHeight = maxY - minY;
  const padX = Math.max(minPadPx, Math.ceil(boxWidth * padFraction));
  const padY = Math.max(minPadPx, Math.ceil(boxHeight * padFraction));

  return {
    minX: Math.max(0, minX - padX),
    maxX: Math.min(width, maxX + padX),
    minY: Math.max(0, minY - padY),
    maxY: Math.min(height, maxY + padY),
    width,
    height,
  };
}

/** True when the ImageData pixel lies inside the padded content rectangle. */
export function pixelInsideContentHitBounds(
  pixelX: number,
  pixelY: number,
  bounds: ContentHitBounds,
): boolean {
  return (
    pixelX >= bounds.minX &&
    pixelX < bounds.maxX &&
    pixelY >= bounds.minY &&
    pixelY < bounds.maxY
  );
}
