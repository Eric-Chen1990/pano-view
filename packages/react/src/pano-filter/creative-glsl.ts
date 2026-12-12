import type { AppliedPanoFilterPreset } from "./presets";

export const CREATIVE_GLSL = `
float panoDotMask(vec2 p, float radius, float jitter) {
  vec2 cell = floor(p);
  vec2 shift = vec2(panoHash(cell), panoHash(cell + 29.0)) - 0.5;
  float distanceToDot = length(fract(p) - 0.5 - shift * jitter);
  float aa = min(length(fwidth(p)) * 0.45, 0.23);
  return 1.0 - smoothstep(radius - aa - 0.015, radius + aa + 0.015, distanceToDot);
}

float panoDots(vec3 direction, float density, float radius, float jitter) {
  vec3 weights = abs(direction);
  weights *= weights;
  weights *= weights;
  vec3 p = direction * density;
  return dot(weights, vec3(
    panoDotMask(p.yz, radius, jitter),
    panoDotMask(p.zx, radius, jitter),
    panoDotMask(p.xy, radius, jitter)
  )) / max(dot(weights, vec3(1.0)), 0.0001);
}
`;

const creative: Partial<Record<AppliedPanoFilterPreset, string>> = {
  oilPainting: `
  vec3 p = direction * mix(170.0, 32.0, settings.x);
  float brush = panoNoise(vec2(p.x + 0.4 * p.z, p.y * 2.8 - 0.5 * p.z));
  float ridges = sin(5.0 * p.y + p.x + p.z + brush * 5.0);
  float canvas = sin(direction.x * 720.0 + direction.z * 450.0) *
    sin(direction.y * 690.0 - direction.z * 560.0);
  // Fade the coarse weave before it becomes too fine for the current view.
  vec2 threadPhase = vec2(direction.x * 310.0 + direction.z * 190.0,
    direction.y * 370.0 - direction.z * 230.0);
  vec2 threadFade = vec2(1.0) - smoothstep(0.85, 2.5, fwidth(threadPhase));
  float weave = sin(threadPhase.x) * sin(threadPhase.y) * threadFade.x * threadFade.y;
  float canvasRelief = canvas * settings.z * 0.045 +
    weave * max(0.0, 2.0 * settings.z - 1.0) * 0.18;
  vec3 pigment = panoQuantize(panoSaturate(display, 1.2), mix(11.0, 4.0, settings.y));
  return mix(display, pigment, 0.78) + (brush - 0.5) * 0.21 +
    ridges * settings.y * 0.065 + canvasRelief;`,
  inkWash: `
  float fiber = panoNoise(vec2(direction.x + direction.z * 0.63, direction.y) * 85.0);
  float tone = smoothstep(0.58 - settings.z * 0.34, 0.94, luma + (fiber - 0.5) * settings.y * 0.5);
  float ink = clamp((1.0 - tone) * mix(0.55, 1.32, settings.x) +
    smoothstep(0.012, 0.15, edge) * (0.11 + settings.y * 0.3), 0.0, 1.0);
  return mix(vec3(0.95, 0.925, 0.854) + (fiber - 0.5) * 0.09,
    vec3(0.065, 0.075, 0.071) + fiber * 0.13, ink);`,
  pointillism: `
  float dots = panoDots(direction, mix(48.0, 180.0, settings.y),
    mix(0.16, 0.53, settings.x), 0.46);
  vec3 pigment = panoQuantize(panoSaturate(display, 1.55), 9.0) * 0.77;
  vec3 ground = mix(vec3(0.96, 0.925, 0.82), display, 0.46);
  return mix(ground, pigment, dots);`,
  woodcut: `
  vec3 p = direction * mix(90.0, 420.0, settings.y);
  float carve = abs(sin(p.x + p.y * 0.62 + p.z * 0.8 + panoNoise(p.yz * 0.15) * 2.4));
  float cut = smoothstep(0.09, 0.31, carve);
  float threshold = mix(0.31, 0.78, settings.x);
  float tone = smoothstep(threshold - 0.09, threshold + 0.06, luma);
  float line = smoothstep(0.03, 0.16, edge);
  float paper = clamp(max(tone * (1.0 - line), (1.0 - cut) * 0.67), 0.0, 1.0);
  return mix(vec3(0.075, 0.056, 0.045), vec3(0.98, 0.90, 0.75), paper);`,
  halftone: `
  float dots = panoDots(direction, mix(155.0, 52.0, settings.x), mix(0.09, 0.59, 1.0 - luma), 0.0);
  vec3 printColor = mix(panoQuantize(panoSaturate(display, 1.5), 5.0), vec3(1.0, 0.95, 0.82), 0.22);
  float outline = smoothstep(0.016, 0.11, edge) * settings.y;
  return mix(printColor, vec3(0.10, 0.055, 0.105), clamp(dots * 0.62 + outline, 0.0, 1.0));`,
  cyanotype: `
  float grain = panoNoise(vec2(direction.x + direction.z * 0.77, direction.y - direction.z * 0.19) * 460.0);
  float tone = pow(smoothstep(0.06, 0.98, luma), mix(0.65, 2.1, settings.x));
  return mix(vec3(0.025, 0.12, 0.29), vec3(0.9, 0.96, 0.95), tone) +
    (grain - 0.5) * settings.y * 0.19;`,
  paperCut: `
  vec3 layers = panoQuantize(panoSaturate(display, 1.15), settings.x);
  vec2 gradient = vec2(dFdx(luma), dFdy(luma));
  float shadow = smoothstep(0.006, 0.09, dot(gradient, vec2(0.67, -0.74)));
  float grain = panoNoise(vec2(direction.x + direction.z * 0.61, direction.y) * 310.0);
  return mix(layers, vec3(0.95, 0.84, 0.71), 0.08) *
    (1.0 - shadow * settings.y * 0.7) + (grain - 0.5) * 0.09;`,
  neon: `
  float width = mix(1.45, 0.31, settings.y);
  float outline = smoothstep(0.019, 0.12, edge / width);
  float halo = smoothstep(0.002, 0.055, edge / width);
  vec3 tint = 0.53 + 0.47 * cos(6.2831853 * (settings.z + luma * 0.67 + vec3(0.0, 0.67, 0.33)));
  vec3 background = vec3(0.022, 0.019, 0.06) + display * 0.10;
  return background + tint * (outline * 0.83 + halo * settings.x * 0.59) + outline * outline * 0.19;`,
};

export function creativePanoFilterBody(preset: AppliedPanoFilterPreset): string | undefined {
  const body = creative[preset];
  if (!body) return undefined;
  return `  vec3 display = sRGBTransferOETF(vec4(clamp(color, 0.0, 1.0), 1.0)).rgb;
  float luma = panoLuma(display);
  float edge = panoEdge(display);
  vec3 direction = normalize(vPanoWorldPos);
  vec3 settings = uPanoFilterStyle;
  return sRGBTransferEOTF(vec4(clamp(panoCreative(display, luma, edge, direction, settings), 0.0, 1.0), 1.0)).rgb;`;
}

export function creativePanoFilterFunction(preset: AppliedPanoFilterPreset): string {
  const body = creative[preset];
  return body ? `${CREATIVE_GLSL}
vec3 panoCreative(vec3 display, float luma, float edge, vec3 direction, vec3 settings) {${body}
}` : "";
}
