/** Built-in looped motion for single-point image hotspots. */
export type ImageHotspotAnimationPreset =
  | "breathe"
  | "swing"
  | "pulse"
  | "shake";

export type ImageHotspotAnimation = {
  preset: ImageHotspotAnimationPreset;
  /**
   * Full cycle including any rest, in milliseconds.
   * Defaults: breathe 2400, swing 3000, pulse 3000, shake 4000.
   */
  periodMs?: number;
  /** Strength from 0 to 1. Defaults to 0.5. */
  intensity?: number;
};

export type HotspotAnimationSample = {
  /** Multiplier applied after device sizing. Always derived from the base size. */
  animationScale: number;
  /** Degrees added to the authored `rotation`. */
  rotationOffset: number;
};

export const IMAGE_HOTSPOT_ANIMATION_PRESETS = [
  "breathe",
  "swing",
  "pulse",
  "shake",
] as const satisfies readonly ImageHotspotAnimationPreset[];

const DEFAULT_PERIOD_MS: Record<ImageHotspotAnimationPreset, number> = {
  breathe: 2400,
  swing: 3000,
  pulse: 3000,
  shake: 4000,
};

const DEFAULT_INTENSITY = 0.5;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_INTENSITY;
  }
  return Math.min(1, Math.max(0, value));
}

function resolvePeriodMs(
  preset: ImageHotspotAnimationPreset,
  periodMs: number | undefined,
): number {
  if (Number.isFinite(periodMs) && periodMs! > 0) {
    return periodMs!;
  }
  return DEFAULT_PERIOD_MS[preset];
}

export function resolveImageHotspotAnimation(
  animation: ImageHotspotAnimation | undefined,
): {
  preset: ImageHotspotAnimationPreset;
  periodMs: number;
  intensity: number;
} | null {
  if (!animation) {
    return null;
  }
  const { preset } = animation;
  switch (preset) {
    case "breathe":
    case "swing":
    case "pulse":
    case "shake":
      return {
        preset,
        periodMs: resolvePeriodMs(preset, animation.periodMs),
        intensity: clamp01(animation.intensity ?? DEFAULT_INTENSITY),
      };
    default: {
      const exhaustive: never = preset;
      return exhaustive;
    }
  }
}

function bump(progress: number, start: number, end: number): number {
  if (progress <= start || progress >= end) {
    return 0;
  }
  return Math.sin(Math.PI * ((progress - start) / (end - start)));
}

/**
 * Sample image hotspot motion at elapsed time.
 * Values are absolute for the current frame — never multiply prior samples.
 */
export function sampleImageHotspotAnimation(
  animation: ImageHotspotAnimation | undefined,
  elapsedMs: number,
  reducedMotion = false,
): HotspotAnimationSample {
  const resolved = resolveImageHotspotAnimation(animation);
  if (!resolved || reducedMotion || resolved.intensity <= 0) {
    return { animationScale: 1, rotationOffset: 0 };
  }
  const { preset, periodMs, intensity } = resolved;
  const time = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const phase = (time % periodMs) / periodMs;

  switch (preset) {
    case "breathe": {
      // ±20% at full intensity, sinusoidal around the authored size.
      const amplitude = intensity * 0.2;
      return {
        animationScale: 1 + amplitude * Math.sin(phase * Math.PI * 2),
        rotationOffset: 0,
      };
    }
    case "swing": {
      // ±12° at full intensity.
      const amplitude = intensity * 12;
      return {
        animationScale: 1,
        rotationOffset: amplitude * Math.sin(phase * Math.PI * 2),
      };
    }
    case "pulse": {
      // Two scale bumps, then rest for the remainder of the period.
      const active = 0.55;
      if (phase >= active) {
        return { animationScale: 1, rotationOffset: 0 };
      }
      const local = phase / active;
      const first = bump(local, 0, 0.38);
      const second = bump(local, 0.42, 0.82) * 0.7;
      const amplitude = intensity * 0.22;
      return {
        animationScale: 1 + amplitude * Math.max(first, second),
        rotationOffset: 0,
      };
    }
    case "shake": {
      // Short decaying wiggle, then rest.
      const active = 0.32;
      if (phase >= active) {
        return { animationScale: 1, rotationOffset: 0 };
      }
      const local = phase / active;
      const decay = Math.exp(-3.2 * local);
      const amplitude = intensity * 10;
      return {
        animationScale: 1,
        rotationOffset: amplitude * Math.sin(local * Math.PI * 10) * decay,
      };
    }
    default: {
      const exhaustive: never = preset;
      return exhaustive;
    }
  }
}
