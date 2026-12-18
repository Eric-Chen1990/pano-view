import { basename, join } from "node:path";
import { ConverterError } from "./errors";
import { checkProjectionDimensions, runFfmpeg } from "./ffmpeg";
import { loadSharp, type JobContext } from "./runtime";
import type { EquirectCoverage, FisheyeLens, ImageSize } from "./types";

function even(value: number): number {
  const next = Math.max(2, Math.round(value));
  return next % 2 === 0 ? next : next + 1;
}

function finiteAngle(value: number | undefined, fallback: number, label: string, limit: number): number {
  const angle = value ?? fallback;
  if (!Number.isFinite(angle) || Math.abs(angle) > limit)
    throw new ConverterError("INVALID_OPTIONS", `${label} must be a finite number from ${-limit} to ${limit}.`);
  return angle;
}

function lensFov(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0 || value > 360)
    throw new ConverterError("INVALID_OPTIONS", `${label} must be from 0 to 360 degrees.`);
  return value;
}

function coverageFor(width: number, height: number, fov: number, yaw: number): EquirectCoverage {
  const fullWidth = Math.max(width, even(Math.round(width * 360 / fov)));
  const fullHeight = Math.max(height, Math.round(fullWidth / 2));
  let x = Math.round((fullWidth - width) / 2 + (yaw / 360) * fullWidth);
  x = ((x % fullWidth) + fullWidth) % fullWidth;
  const y = Math.max(0, Math.round((fullHeight - height) / 2));
  return { fullWidth, fullHeight, width, height, x, y };
}

async function square(
  source: string,
  output: string,
  image: ImageSize,
  region: { left: number; top: number; edge: number },
  context: JobContext,
): Promise<void> {
  if (region.left < 0 || region.top < 0 || region.left + region.edge > image.width || region.top + region.edge > image.height)
    throw new ConverterError("INVALID_OPTIONS", "The fisheye circle must lie inside the image.");
  const factory = await loadSharp();
  await context.native(factory(source).extract({
    left: region.left,
    top: region.top,
    width: region.edge,
    height: region.edge,
  }).png()).toFile(output);
}

function regionFor(image: ImageSize, center?: { x: number; y: number }, radius?: number, leftHalf = false, dual = false) {
  if (center || radius) {
    if (!center || !radius) throw new ConverterError("INVALID_OPTIONS", "A fisheye circle needs both center and radius.");
    const edge = even(radius * 2);
    return { left: Math.round(center.x - edge / 2), top: Math.round(center.y - edge / 2), edge };
  }
  if (!dual) {
    const edge = even(Math.min(image.width, image.height));
    return {
      left: Math.floor((image.width - edge) / 2),
      top: Math.floor((image.height - edge) / 2),
      edge,
    };
  }
  const half = Math.floor(image.width / 2);
  const edge = even(Math.min(half, image.height));
  return {
    left: (leftHalf ? 0 : half) + Math.floor((half - edge) / 2),
    top: Math.floor((image.height - edge) / 2),
    edge,
  };
}

async function unfold(
  source: string,
  output: string,
  edge: number,
  fov: number,
  yaw: number,
  pitch: number,
  roll: number,
  context: JobContext,
): Promise<ImageSize> {
  const width = even(edge);
  const height = even(edge * fov / Math.max(fov, 1));
  checkProjectionDimensions(width, height);
  const filter = [
    "v360=input=fisheye:output=equirect",
    `ih_fov=${fov}`,
    `iv_fov=${fov}`,
    `h_fov=${fov}`,
    `v_fov=${fov}`,
    `w=${width}`,
    `h=${height}`,
    `yaw=${yaw}`,
    `pitch=${pitch}`,
    `roll=${roll}`,
  ].join(":");
  await runFfmpeg(source, output, filter, context);
  return { width, height };
}

/** Unfold a calibrated fisheye into an equirectangular image. Dual fisheye covers the full sphere. */
export async function projectLens(
  source: string,
  workDir: string,
  image: ImageSize,
  lens: FisheyeLens,
  context: JobContext,
): Promise<{ path: string; size: ImageSize; coverage?: EquirectCoverage }> {
  const fov = lensFov(lens.fov, "lens.fov");
  const yaw = finiteAngle(lens.yaw, 0, "lens.yaw", 360);
  const pitch = finiteAngle(lens.pitch, 0, "lens.pitch", 90);
  const roll = finiteAngle(lens.roll, 0, "lens.roll", 180);
  if (lens.model === "fisheye") {
    const region = regionFor(image, lens.center, lens.radius);
    const cropped = join(workDir, "lens.png");
    await square(source, cropped, image, region, context);
    const output = join(workDir, "lens-equirect.png");
    const size = await unfold(cropped, output, region.edge, fov, yaw, pitch, roll, context);
    const coverage = fov >= 359 ? undefined : coverageFor(size.width, size.height, fov, yaw);
    return { path: output, size, coverage };
  }
  if (lens.model !== "dual-fisheye")
    throw new ConverterError("INVALID_OPTIONS", "lens.model must be fisheye or dual-fisheye.");
  const secondaryFov = lensFov(lens.secondaryFov ?? fov, "lens.secondaryFov");
  const secondaryYaw = finiteAngle(lens.secondaryYaw, 180, "lens.secondaryYaw", 360);
  const firstRegion = regionFor(image, lens.center, lens.radius, true, true);
  const secondRegion = regionFor(image, lens.secondaryCenter, lens.secondaryRadius, false, true);
  const first = join(workDir, "lens-a.png");
  const second = join(workDir, "lens-b.png");
  await square(source, first, image, firstRegion, context);
  await square(source, second, image, secondRegion, context);
  const firstOut = join(workDir, "lens-a-equirect.png");
  const secondOut = join(workDir, "lens-b-equirect.png");
  const firstSize = await unfold(first, firstOut, firstRegion.edge, fov, 0, pitch, roll, context);
  const secondSize = await unfold(second, secondOut, secondRegion.edge, secondaryFov, 0, pitch, roll, context);
  const firstCoverage = coverageFor(firstSize.width, firstSize.height, fov, yaw);
  const secondCoverage = coverageFor(secondSize.width, secondSize.height, secondaryFov, yaw + secondaryYaw);
  const fullWidth = Math.max(firstCoverage.fullWidth, secondCoverage.fullWidth);
  const fullHeight = Math.round(fullWidth / 2);
  const factory = await loadSharp();
  const placed = async (file: string, coverage: EquirectCoverage, sourceSize: ImageSize) => {
    const left = Math.round(coverage.x * fullWidth / coverage.fullWidth);
    const top = Math.round(coverage.y * fullHeight / coverage.fullHeight);
    const resized = join(workDir, `${basename(file)}.placed.png`);
    await context.native(factory(file).resize(
      Math.round(coverage.width * fullWidth / coverage.fullWidth),
      Math.round(coverage.height * fullHeight / coverage.fullHeight),
      { fit: "fill" },
    ).png()).toFile(resized);
    return { input: resized, left, top, sourceSize };
  };
  const layers = [await placed(firstOut, firstCoverage, firstSize), await placed(secondOut, secondCoverage, secondSize)];
  const composites = layers.flatMap((layer) => {
    const width = Math.round(layer.sourceSize.width * fullWidth / (layer.sourceSize.width * 360 / fov));
    void width;
    const overlays = [{ input: layer.input, left: layer.left, top: layer.top }];
    if (layer.left > 0) overlays.push({ input: layer.input, left: layer.left - fullWidth, top: layer.top });
    return overlays;
  });
  const output = join(workDir, "lens-equirect.png");
  await context.native(factory({
    create: { width: fullWidth, height: fullHeight, channels: 3, background: "#000000" },
  }).composite(composites).png()).toFile(output);
  return { path: output, size: { width: fullWidth, height: fullHeight } };
}
