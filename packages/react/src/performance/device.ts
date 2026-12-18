const MIB = 1024 * 1024;

type DeviceHints = {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
};

export function devicePerformance(hints: DeviceHints = typeof navigator === "undefined"
  ? {} : navigator as Navigator & DeviceHints) {
  const { hardwareConcurrency = 0, deviceMemory, connection } = hints;
  const constrained = (deviceMemory !== undefined && deviceMemory <= 4) ||
    (hardwareConcurrency > 0 && hardwareConcurrency <= 4);
  const strong = !constrained && hardwareConcurrency >= 8 && (deviceMemory ?? 0) >= 8;
  const slowNetwork = !!connection?.saveData ||
    /^(slow-)?[23]g$/.test(connection?.effectiveType ?? "");
  return {
    constrained,
    strong,
    slowNetwork,
    fastNetwork: !slowNetwork && (connection?.downlink === undefined
      ? connection?.effectiveType === "4g" : connection.downlink >= 5),
    tileBytes: (constrained ? 96 : strong ? 256 : 128) * MIB,
    planarBytes: (constrained ? 48 : strong ? 128 : 64) * MIB,
    planarCanvasPixels: (strong ? 8 : 4) * MIB,
  };
}

/** Pixel ratio R3F applies for a numeric cap or a `[min, max]` range. */
export function configuredPixelRatio(
  dpr: number | [number, number],
  devicePixelRatio: number,
): number {
  const device = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const range = Array.isArray(dpr) ? dpr : [dpr, dpr];
  const low = Number.isFinite(range[0]) ? range[0] : device;
  const high = Number.isFinite(range[1]) ? range[1] : device;
  const min = Math.min(low, high);
  const max = Math.max(low, high);
  return Math.min(max, Math.max(min, device));
}

export const CONSTRAINED_DECODE_PIXELS = 1024 * 1024;
export const CONSTRAINED_UPLOAD_BYTES = 6 * 1024 * 1024;

/** Allow the first decode even when it is larger than the in-flight cap. */
export function canStartTextureDecode(
  inflightPixels: number,
  pixels: number,
  activeLoads: number,
  budget: number,
): boolean {
  if (!Number.isFinite(budget) || activeLoads <= 0) return true;
  return inflightPixels + pixels <= budget;
}

/** The first texture in a frame always commits. Later ones wait for the next frame. */
export function canCommitTextureUpload(usedBytes: number, bytes: number, budget: number): boolean {
  if (!Number.isFinite(budget) || usedBytes <= 0) return true;
  return usedBytes + bytes <= budget;
}

/**
 * Lower an automatic pixel ratio only after a sustained run of slow frames.
 * Gaps of 250 ms or more are ignored so a hidden tab cannot drop the ratio.
 */
export function createDprAdaptor(ceiling: number, floor = 1) {
  const high = Number.isFinite(ceiling) && ceiling > 0 ? ceiling : 1;
  const low = Math.min(high, Number.isFinite(floor) && floor > 0 ? floor : 1);
  let ratio = high;
  let frames = 0;
  let slow = 0;
  let windowStart = -Infinity;
  let cooldownUntil = -Infinity;
  return {
    get ratio() { return ratio; },
    sample(now: number, intervalMs: number, interacting: boolean) {
      if (!Number.isFinite(intervalMs) || intervalMs <= 0 || intervalMs >= 250) {
        frames = slow = 0;
        windowStart = now;
        return ratio;
      }
      if (windowStart === -Infinity) windowStart = now;
      frames += 1;
      if (intervalMs > 1000 / 30) slow += 1;
      if (now - windowStart < 1000 || frames < 12) return ratio;
      const slowRatio = slow / frames;
      frames = slow = 0;
      windowStart = now;
      if (now < cooldownUntil) return ratio;
      const step = 0.25;
      if (slowRatio >= 0.25 && ratio - low > 0.01) {
        ratio = Math.max(low, Math.round((ratio - step) * 4) / 4);
        cooldownUntil = now + 3000;
      } else if (!interacting && slowRatio <= 0.05 && high - ratio > 0.01) {
        ratio = Math.min(high, Math.round((ratio + step) * 4) / 4);
        cooldownUntil = now + 3000;
      }
      return ratio;
    },
  };
}

/** Adjust speculative work slowly. A long idle gap is not a slow frame. */
export function createLoadTuning(base: number, ceiling: number, floor: number) {
  let limit = base;
  let last = -Infinity;
  let windowStart = -Infinity;
  let frames = 0;
  let slow = 0;
  let adjustAfter = -Infinity;
  return {
    get limit() { return limit; },
    sample(now: number, busy: boolean, fastNetwork: boolean, frameBudget = 1000 / 60) {
      const delta = now - last;
      last = now;
      if (delta <= 0 || delta >= 250 || !busy) {
        frames = slow = 0;
        windowStart = now;
        return false;
      }
      frames++;
      if (delta > frameBudget * 1.6) slow++;
      if (now - windowStart < 1500 || frames < 12) return false;
      const ratio = slow / frames;
      frames = slow = 0;
      windowStart = now;
      if (now < adjustAfter) return false;
      const next = ratio >= 0.25 ? Math.max(floor, limit - 1)
        : ratio <= 0.05 && fastNetwork ? Math.min(ceiling, limit + 1) : limit;
      if (next === limit) return false;
      limit = next;
      adjustAfter = now + (ratio >= 0.25 ? 5000 : 3000);
      return true;
    },
  };
}
