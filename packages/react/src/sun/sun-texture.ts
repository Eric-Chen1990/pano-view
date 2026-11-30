import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils } from "three";
import type { PanoSunLightStyle } from "./sun-settings";

const RAYS = [
  [0.14, 0.91, 0.022, 0.78],
  [0.65, 0.61, 0.032, 0.47],
  [1.37, 0.73, 0.023, 0.66],
  [1.94, 0.55, 0.026, 0.46],
  [2.64, 0.94, 0.019, 0.88],
  [3.28, 0.68, 0.031, 0.58],
  [4.03, 0.84, 0.021, 0.64],
  [4.58, 0.57, 0.028, 0.45],
  [5.32, 0.95, 0.024, 0.84],
  [5.86, 0.64, 0.036, 0.51],
].map(([angle, length, width, strength]) => ({
  x: Math.cos(angle), y: Math.sin(angle), length, width, strength,
}));

const STAR_RAYS = Array.from({ length: 6 }, (_, index) => {
  const angle = index * Math.PI / 3;
  return { x: Math.cos(angle), y: Math.sin(angle), length: 0.98, width: 0.014, strength: 1 };
});

export type SunFlareTexture = "flare" | "clipped" | "crescent" | "veil" | "streak" | "spot";
type SunTexture = "disc" | "glow" | "rays" | SunFlareTexture;

function apertureRadius(x: number, y: number) {
  return Math.max(Math.abs(x), 0.5 * Math.abs(x) + Math.sqrt(3) / 2 * Math.abs(y));
}

function pupilClip(x: number, y: number) {
  // An off-axis reflection can be partially blocked by another pupil.
  return 1 - MathUtils.smoothstep(Math.hypot(x - 0.37, y * 0.92), 0.65, 0.81);
}

function alphaAt(layer: SunTexture, style: PanoSunLightStyle, x: number, y: number) {
  const radius = Math.hypot(x, y);
  if (layer === "disc") return 1 - MathUtils.smoothstep(radius, 0.78, 1);
  if (layer === "glow") {
    if (style === "soft") {
      return Math.exp(-2.2 * radius * radius) * (1 - MathUtils.smoothstep(radius, 0.35, 1));
    }
    if (style === "starburst") {
      return Math.exp(-7 * radius) * (1 - MathUtils.smoothstep(radius, 0.3, 1));
    }
    // A hot inner halo falls into a much broader, faint haze.
    const haze = 0.7 * Math.exp(-6 * radius) + 0.3 * Math.exp(-3 * radius * radius);
    return haze * (1 - MathUtils.smoothstep(radius, 0.36, 1));
  }
  if (layer === "flare") {
    const edge = 1 - MathUtils.smoothstep(radius, 0.62, 1);
    return edge * (0.34 + 0.28 * MathUtils.smoothstep(radius, 0.3, 0.79));
  }
  if (layer === "clipped") {
    const hexRadius = apertureRadius(x, y);
    const rim = MathUtils.smoothstep(hexRadius, 0.55, 0.77);
    return (0.28 + 0.65 * rim) * (1 - MathUtils.smoothstep(hexRadius, 0.77, 0.85)) * pupilClip(x, y);
  }
  if (layer === "crescent") {
    const arc = Math.exp(-(((Math.hypot(x + 0.1, y) - 0.7) / 0.1) ** 2));
    return arc * MathUtils.smoothstep(x, -0.2, 0.36) * (1 - MathUtils.smoothstep(Math.abs(y), 0.46, 0.75));
  }
  if (layer === "veil") {
    return Math.exp(-4.5 * radius * radius) * (1 - MathUtils.smoothstep(radius, 0.6, 1));
  }
  if (layer === "streak") {
    return Math.exp(-8 * Math.abs(y)) * (1 - MathUtils.smoothstep(Math.abs(x), 0, 1))
      * (1 - MathUtils.smoothstep(Math.abs(y), 0.3, 1));
  }
  if (layer === "spot") {
    return Math.exp(-4 * radius * radius) * (1 - MathUtils.smoothstep(radius, 0.55, 1));
  }

  let alpha = 0;
  const softened = style === "soft";
  for (const ray of style === "starburst" ? STAR_RAYS : RAYS) {
    const along = x * ray.x + y * ray.y;
    if (along <= 0 || along >= ray.length) continue;
    const across = Math.abs(y * ray.x - x * ray.y);
    const width = ray.width * (0.36 + along) * (softened ? 2.6 : 1);
    const taper = (1 - MathUtils.smoothstep(along, 0.12, ray.length));
    const start = MathUtils.smoothstep(along, 0.025, 0.1);
    alpha += ray.strength * start * taper * (1 - MathUtils.smoothstep(across, width * 0.1, width));
  }
  return Math.min(1, alpha * (softened ? 0.45 : 1));
}

export function createSunTexture(layer: SunTexture, style: PanoSunLightStyle = "classic") {
  const size = layer === "rays" ? 256 : layer === "glow" || layer === "clipped" ? 128 : 64;
  return createTexture(size, (pixels, index, x, y) => {
    pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
    pixels[index + 3] = Math.round(255 * alphaAt(layer, style, x, y));
  });
}

const FLARE_BANDS: Record<SunFlareTexture, readonly [number, number, number]> = {
  flare: [0.83, 0.93, 1],
  clipped: [0.57, 0.88, 1],
  crescent: [1, 0.81, 0.91],
  veil: [1, 0.84, 0.61],
  streak: [0.4, 0.78, 1],
  spot: [0.83, 0.78, 1],
};

function flareBand(layer: SunFlareTexture, x: number, y: number, dispersion: number, weight: number) {
  const sampleX = x * (1 + dispersion) + dispersion * 0.35;
  const sampleY = y * (1 + dispersion);
  const base = alphaAt(layer, "classic", sampleX, sampleY);
  if (layer === "streak") {
    // A broad blue streak and a tighter, nearly neutral core.
    return 0.56 * weight * base + 0.4 * alphaAt(layer, "classic", x, y * 2.8);
  }
  if (layer === "crescent" || layer === "veil") return weight * base;
  const radius = layer === "clipped" ? apertureRadius(sampleX, sampleY) : Math.hypot(sampleX, sampleY);
  const edge = layer === "spot" ? 0.62 : 0.76;
  const pupil = layer === "clipped" ? pupilClip(sampleX, sampleY) : 1;
  const fringe = Math.exp(-(((radius - edge) / 0.036) ** 2)) * pupil;
  return weight * (base * 0.64 + fringe * (layer === "spot" ? 0.12 : 0.35));
}

export function createSpectralFlareTexture(layer: SunFlareTexture) {
  const [redWeight, greenWeight, blueWeight] = FLARE_BANDS[layer];
  return createTexture(128, (pixels, index, x, y) => {
    // The three wavelength bands see slightly different ghost sizes and contours.
    // Encode peak radiance in alpha so additive blending retains the band ratios.
    const red = flareBand(layer, x, y, -0.085, redWeight);
    const green = flareBand(layer, x, y, 0, greenWeight);
    const blue = flareBand(layer, x, y, 0.085, blueWeight);
    const peak = Math.max(red, green, blue);
    if (peak < 0.5 / 255) return;
    pixels[index] = Math.round(255 * red / peak);
    pixels[index + 1] = Math.round(255 * green / peak);
    pixels[index + 2] = Math.round(255 * blue / peak);
    const borderFade = 1 - MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(y)), 0.92, 1);
    pixels[index + 3] = Math.round(255 * peak * borderFade);
  });
}

function createTexture(size: number, writePixel: (pixels: Uint8Array, index: number, x: number, y: number) => void) {
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    const y = (2 * row) / (size - 1) - 1;
    for (let column = 0; column < size; column++) {
      const x = (2 * column) / (size - 1) - 1;
      writePixel(pixels, (row * size + column) * 4, x, y);
    }
  }
  const texture = new DataTexture(pixels, size, size);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
