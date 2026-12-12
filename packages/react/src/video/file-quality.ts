import { isHlsSource } from "./video-source";
import type { PanoVideoVariant } from "./types";

export function isFileVariant(variant: PanoVideoVariant): boolean {
  return variant.sources.some(({ src }) => src.trim() !== "") && !variant.sources.some(isHlsSource);
}

export function isFileQualitySizeAllowed(
  width: number,
  height: number,
  mobile: boolean,
  maxTextureSize: number,
): boolean {
  return width <= maxTextureSize && height <= maxTextureSize &&
    (!mobile || (width <= 2048 && height <= 1080));
}

export function fileQualityLadder(variants: readonly PanoVideoVariant[]) {
  return variants.flatMap((variant) => {
    const { width, height } = variant;
    return isFileVariant(variant) && width && height &&
      Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
      ? [{ variant, width, height }]
      : [];
  }).sort((a, b) => a.width * a.height - b.width * b.height);
}

export async function supportsHigherFileQuality(
  variant: PanoVideoVariant,
  video: Pick<HTMLVideoElement, "canPlayType">,
  mediaCapabilities: Pick<MediaCapabilities, "decodingInfo"> | undefined,
) {
  const { width, height, decoding, sources } = variant;
  if (!mediaCapabilities?.decodingInfo || !width || !height || !decoding) return false;
  const { bitrate, framerate } = decoding;
  if (!Number.isFinite(bitrate) || bitrate <= 0 || !Number.isFinite(framerate) || framerate <= 0) return false;
  // Match the browser's source order. An untyped source may play first.
  const source = sources.find(({ src, type }) => src.trim() && (!type || video.canPlayType(type)));
  if (!source?.type || !/;\s*codecs\s*=/i.test(source.type)) return false;
  try {
    const result = await mediaCapabilities.decodingInfo({
      type: "file", video: { contentType: source.type, width, height, bitrate, framerate },
    });
    return result.supported && result.smooth && result.powerEfficient;
  } catch {
    return false;
  }
}

export function contiguousVideoBuffer(video: Pick<HTMLVideoElement, "buffered">, time: number): number {
  for (let index = 0; index < video.buffered.length; index++) {
    if (video.buffered.start(index) <= time && video.buffered.end(index) >= time) {
      return video.buffered.end(index) - time;
    }
  }
  return 0;
}

export const FILE_QUALITY_UPGRADE_BUFFER = 2;
export const FILE_QUALITY_UPGRADE_COOLDOWN = 30_000;

export function getFileQualityDirection({
  now,
  stableSince,
  waitingSince,
  upgradeAfter,
  ahead,
  remaining,
}: {
  now: number;
  stableSince: number;
  waitingSince: number;
  upgradeAfter: number;
  ahead: number;
  remaining: number;
}): "up" | "down" | undefined {
  if (now - waitingSince >= 1_000) return "down";
  if (ahead >= 8 && remaining >= 8 && now - stableSince >= 8_000 && now >= upgradeAfter) return "up";
}
