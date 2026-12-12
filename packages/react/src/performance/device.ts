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
