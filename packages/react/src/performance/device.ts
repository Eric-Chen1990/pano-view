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

/** Cap high-density drawing buffers while retaining the ordinary DPR 1–2 baseline. */
export function automaticPixelRatio(device: number, width: number, height: number, maxDimension: number, multiPass: boolean) {
  const baseline = configuredPixelRatio([1, 2], device);
  if (!(width > 0 && height > 0)) return baseline;
  const pixelBudget = 3_000_000;
  const extraDetail = Math.min(3, device, Math.sqrt(pixelBudget / (width * height)));
  const target = multiPass || !Number.isFinite(extraDetail) ? baseline : Math.max(baseline, extraDetail);
  return Math.min(target, maxDimension / Math.max(width, height));
}

export const DPR_SETTLE_MS = 350;
const LARGE_DRAWING_BUFFER_PIXELS = 3840 * 2160;

export function canReduceLargeDrawingBuffer(width: number, height: number, target: number) {
  return target >= 1 && width * height * target ** 2 >= LARGE_DRAWING_BUFFER_PIXELS;
}

/**
 * Reduce resolution only during camera motion. Keep a trial reduction if it
 * improves frame pacing, since scheduling and display caps can also cause slow frames.
 */
export function createDprAdaptor(ceiling: number, floor = 1) {
  const low = Math.min(ceiling, floor);
  let ratio = ceiling;
  let windowStart = 0;
  let count = 0;
  let slow = 0;
  let total = 0;
  let trial: { ratio: number; average: number } | null = null;
  let blocked = false;
  let nextTrialAt = 0;

  function clearWindow(now: number) {
    windowStart = now;
    count = slow = total = 0;
  }

  function reset(now: number) {
    ratio = ceiling;
    trial = null;
    blocked = false;
    nextTrialAt = 0;
    clearWindow(now);
    return ratio;
  }

  return {
    get ratio() { return ratio; },
    reset,
    sample(now: number, intervalMs: number, moving: boolean, allowSubUnity = false) {
      if (!allowSubUnity && ratio < low) return reset(now);
      const minimum = allowSubUnity ? Math.min(low, 0.75) : low;
      if (!moving || !Number.isFinite(intervalMs) || intervalMs <= 0 || intervalMs >= 250) {
        clearWindow(now);
        return ratio;
      }
      if (blocked || now < nextTrialAt) return ratio;
      if (count === 0) windowStart = now;
      count++;
      total += intervalMs;
      if (intervalMs > 1000 / 30) slow++;
      if (now - windowStart < 900 || count < 12) return ratio;
      const average = total / count;
      const slowShare = slow / count;
      clearWindow(now);
      if (trial) {
        if (average > trial.average * 0.9) {
          ratio = trial.ratio;
          blocked = true;
        }
        trial = null;
        if (blocked) return ratio;
      }
      if (slowShare >= 0.25 && ratio > minimum + 0.01) {
        trial = { ratio, average };
        const step = allowSubUnity && ratio <= 1 ? 0.125 : 0.25;
        const nextFloor = allowSubUnity && ratio > 1 ? Math.max(1, minimum) : minimum;
        ratio = Math.max(nextFloor, ratio - step);
        nextTrialAt = now + 350;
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
