import { ConverterError } from "./errors";
import { loadSharp, type JobContext } from "./runtime";

export type EnhanceAmounts = {
  sharpen: number;
  clarity: number;
};

const SHARPEN_RADIUS = 1;
const CLARITY_RADIUS = 8;
const SHARPEN_DELTA_LIMIT = 0.08;
const CLARITY_DELTA_LIMIT = 0.15;
const LUMA_CHANGE_LIMIT = 0.16;
const LUMA_EPSILON = 1 / 255;

export function resolveEnhanceAmounts(
  sharpen: number | undefined,
  clarity: number | undefined,
): EnhanceAmounts {
  return {
    sharpen: unitAmount(sharpen, "sharpen"),
    clarity: unitAmount(clarity, "clarity"),
  };
}

function unitAmount(value: number | undefined, label: string): number {
  if (value === undefined) return 0;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    throw new ConverterError(
      "INVALID_OPTIONS",
      `${label} must be a finite number from 0 to 1.`,
    );
  }
  return value;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function wrapIndex(index: number, size: number, wrap: boolean): number {
  if (wrap) {
    const wrapped = index % size;
    return wrapped < 0 ? wrapped + size : wrapped;
  }
  if (index < 0) return 0;
  if (index >= size) return size - 1;
  return index;
}

function pixelLuma(data: Buffer, offset: number): number {
  return (
    (0.2126 * data[offset]! +
      0.7152 * data[offset + 1]! +
      0.0722 * data[offset + 2]!) /
    255
  );
}

class RowBlur {
  private readonly ringSize: number;
  private readonly ringLuma: Float32Array[];
  private readonly ringWeight: Float32Array[];
  private readonly filled: Int32Array;

  constructor(
    private readonly source: Buffer,
    private readonly width: number,
    private readonly height: number,
    private readonly radius: number,
    private readonly wrapX: boolean,
  ) {
    this.ringSize = radius * 2 + 1;
    this.ringLuma = Array.from(
      { length: this.ringSize },
      () => new Float32Array(width),
    );
    this.ringWeight = Array.from(
      { length: this.ringSize },
      () => new Float32Array(width),
    );
    this.filled = new Int32Array(this.ringSize).fill(-1);
  }

  sample(y: number, x: number, fallback: number): number {
    let sumLuma = 0;
    let sumWeight = 0;
    for (let dy = -this.radius; dy <= this.radius; dy++) {
      const slot = this.loadRow(wrapIndex(y + dy, this.height, false));
      sumLuma += this.ringLuma[slot]![x]!;
      sumWeight += this.ringWeight[slot]![x]!;
    }
    return sumWeight > 1e-6 ? sumLuma / sumWeight : fallback;
  }

  private loadRow(y: number): number {
    const slot = ((y % this.ringSize) + this.ringSize) % this.ringSize;
    if (this.filled[slot] === y) return slot;
    const lumaRow = this.ringLuma[slot]!;
    const weightRow = this.ringWeight[slot]!;
    for (let x = 0; x < this.width; x++) {
      let sumLuma = 0;
      let sumWeight = 0;
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const sampleX = wrapIndex(x + dx, this.width, this.wrapX);
        const offset = (y * this.width + sampleX) * 4;
        const alpha = this.source[offset + 3]! / 255;
        if (alpha === 0) continue;
        sumLuma += pixelLuma(this.source, offset) * alpha;
        sumWeight += alpha;
      }
      lumaRow[x] = sumLuma;
      weightRow[x] = sumWeight;
    }
    this.filled[slot] = y;
    return slot;
  }
}

function enhancePixel(
  source: Buffer,
  output: Buffer,
  offset: number,
  luma: number,
  sharpenBlur: number | undefined,
  clarityBlur: number | undefined,
  amounts: EnhanceAmounts,
): void {
  const alpha = source[offset + 3]!;
  output[offset + 3] = alpha;
  if (alpha === 0) {
    output[offset] = source[offset]!;
    output[offset + 1] = source[offset + 1]!;
    output[offset + 2] = source[offset + 2]!;
    return;
  }
  let next = luma;
  if (clarityBlur !== undefined && amounts.clarity > 0) {
    const delta = clamp(
      luma - clarityBlur,
      -CLARITY_DELTA_LIMIT,
      CLARITY_DELTA_LIMIT,
    );
    next += amounts.clarity * 4 * luma * (1 - luma) * delta;
  }
  if (sharpenBlur !== undefined && amounts.sharpen > 0) {
    const detail = clamp(
      luma - sharpenBlur,
      -SHARPEN_DELTA_LIMIT,
      SHARPEN_DELTA_LIMIT,
    );
    next += amounts.sharpen * detail;
  }
  next = clamp(next, 0, 1);
  next = clamp(next, luma - LUMA_CHANGE_LIMIT, luma + LUMA_CHANGE_LIMIT);
  if (luma <= LUMA_EPSILON) {
    const value = Math.round(next * 255);
    output[offset] = value;
    output[offset + 1] = value;
    output[offset + 2] = value;
    return;
  }
  const scale = next / luma;
  output[offset] = clamp(Math.round(source[offset]! * scale), 0, 255);
  output[offset + 1] = clamp(Math.round(source[offset + 1]! * scale), 0, 255);
  output[offset + 2] = clamp(Math.round(source[offset + 2]! * scale), 0, 255);
}

/** Bake optional sharpening and midtone clarity into a normalized sRGB PNG. */
export async function enhanceNormalized(
  path: string,
  amounts: EnhanceAmounts,
  wrapX: boolean,
  context: JobContext,
): Promise<void> {
  if (amounts.sharpen === 0 && amounts.clarity === 0) return;
  const sharp = await loadSharp();
  const decoded = await context
    .native(
      sharp(path, { limitInputPixels: context.pixelLimit })
        .toColourspace("srgb")
        .ensureAlpha()
        .raw(),
    )
    .toBuffer({ resolveWithObject: true });
  const { width, height } = decoded.info;
  const sharpenBlur =
    amounts.sharpen > 0
      ? new RowBlur(decoded.data, width, height, SHARPEN_RADIUS, wrapX)
      : undefined;
  const clarityBlur =
    amounts.clarity > 0
      ? new RowBlur(decoded.data, width, height, CLARITY_RADIUS, wrapX)
      : undefined;
  const output = Buffer.allocUnsafe(decoded.data.length);
  for (let y = 0; y < height; y++) {
    if (y % 32 === 0) context.check();
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const luma = pixelLuma(decoded.data, offset);
      enhancePixel(
        decoded.data,
        output,
        offset,
        luma,
        sharpenBlur?.sample(y, x, luma),
        clarityBlur?.sample(y, x, luma),
        amounts,
      );
    }
  }
  await context
    .native(
      sharp(output, { raw: { width, height, channels: 4 } }).png({
        compressionLevel: 0,
      }),
    )
    .toFile(path);
}
