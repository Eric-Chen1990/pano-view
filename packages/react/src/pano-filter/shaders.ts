import { creativePanoFilterBody, creativePanoFilterFunction } from "./creative-glsl";
import type { WebGLProgramParametersWithUniforms } from "three";
import type { AppliedPanoFilterPreset } from "./presets";
import { SHARPEN_DELTA_LIMIT } from "./adjustments";
import { CLARITY_DELTA_LIMIT, CLARITY_GAIN, CLARITY_SIGNAL_GLSL } from "./clarity-curve";

const GLSL_FILTER_COMMON = `
float panoHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float panoNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = panoHash(i);
  float b = panoHash(i + vec2(1.0, 0.0));
  float c = panoHash(i + vec2(0.0, 1.0));
  float d = panoHash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float panoFbm(vec2 p) {
  return 0.5 * panoNoise(p)
    + 0.25 * panoNoise(p * 2.13)
    + 0.125 * panoNoise(p * 4.17);
}

float panoLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 panoSaturate(vec3 c, float amount) {
  return mix(vec3(panoLuma(c)), c, amount);
}

vec2 panoWorldUv(vec3 p) {
  float len = max(length(p), 0.0001);
  return vec2(atan(p.x, p.z), asin(clamp(p.y / len, -1.0, 1.0)));
}

// Above the default, add fibers around the existing paper tone.
float panoPaperFactor(float amount, float grain, float toneRange, float fiberRange) {
  vec3 direction = normalize(vPanoWorldPos);
  vec2 uv = vec2(direction.x + direction.z * 0.63, direction.y - direction.z * 0.35);
  float fibers = panoNoise(uv * vec2(104.0, 218.0)) - 0.5;
  return 1.0 + (grain - 1.0) * min(amount, 0.5) * toneRange +
    fibers * max(0.0, 2.0 * amount - 1.0) * fiberRange;
}

float panoEdge(vec3 c) {
  float l = panoLuma(c);
  return length(vec2(dFdx(l), dFdy(l)));
}

vec3 panoQuantize(vec3 c, float steps) {
  return floor(c * steps + 0.5) / max(steps, 1.0);
}
`;

function applyPanoFilterFunction(body: string): string {
  return `vec3 applyPanoFilter(vec3 color) {
${body}
}`;
}

function panoFilterBody(preset: AppliedPanoFilterPreset): string | undefined {
  const style = "uPanoFilterStyle";
  switch (preset) {
    case "grayscale":
      return `  return vec3(panoLuma(color));`;
    case "sepia":
      return `  return vec3(
    dot(color, vec3(0.393, 0.769, 0.189)),
    dot(color, vec3(0.349, 0.686, 0.168)),
    dot(color, vec3(0.272, 0.534, 0.131))
  );`;
    case "vintage":
      return `  vec3 lifted = color * vec3(1.06, 0.96, 0.84) + vec3(0.045, 0.02, 0.0);
  lifted = panoSaturate(clamp(lifted, 0.0, 1.0), 0.68);
  float grain = (panoFbm(panoWorldUv(vPanoWorldPos) * 36.0) - 0.5) * (0.18 * ${style}.x);
  return clamp(lifted + grain, 0.0, 1.0);`;
    case "cool":
      return `  vec3 cooled = color * vec3(0.88, 1.02, 1.18);
  return panoSaturate(cooled, 1.08);`;
    case "warm":
      return `  vec3 warmed = color * vec3(1.2, 1.04, 0.82);
  return panoSaturate(warmed, 1.06);`;
    case "pencil":
      return `  float l = panoLuma(color);
  float line = 1.0 - smoothstep(0.008, 0.07, panoEdge(color) * (0.5 + ${style}.x));
  float paper = panoPaperFactor(${style}.y, panoFbm(panoWorldUv(vPanoWorldPos) * 28.0), 0.4, 0.65);
  float tone = mix(0.55, 1.0, l);
  return vec3(line * tone * paper);`;
    case "coloredPencil":
      return `  float line = 1.0 - smoothstep(0.006, 0.065, panoEdge(color) * (0.5 + ${style}.x));
  float paper = panoPaperFactor(${style}.y, panoFbm(panoWorldUv(vPanoWorldPos) * 24.0), 0.28, 0.78);
  vec3 tinted = panoSaturate(color, 1.2) * line;
  return mix(vec3(paper), tinted * paper, 0.9);`;
    case "crayon":
      return `  vec3 wax = panoQuantize(panoSaturate(color, 1.38), ${style}.y);
  vec2 uv = panoWorldUv(vPanoWorldPos);
  float stroke = panoFbm(uv * 16.0 + vec2(panoLuma(color) * 5.0, 0.0));
  wax *= mix(1.0, mix(0.78, 1.16, stroke), 2.0 * ${style}.x);
  wax *= 1.0 - smoothstep(0.03, 0.11, panoEdge(color)) * 0.28;
  return clamp(wax, 0.0, 1.0);`;
    case "watercolor":
      return `  vec3 wash = mix(color, panoQuantize(color, 6.0), mix(0.24, 1.0, ${style}.x));
  wash = panoSaturate(wash, 0.86);
  float paper = panoPaperFactor(${style}.y, panoFbm(panoWorldUv(vPanoWorldPos) * 11.0), 0.24, 0.95);
  wash *= paper;
  wash *= 1.0 - smoothstep(0.015, 0.09, panoEdge(color)) * 0.38;
  return clamp(wash, 0.0, 1.0);`;
    case "cartoon":
      return `  float l = max(panoLuma(color), 0.001);
  float bands = floor(l * ${style}.x + 0.5) / ${style}.x;
  vec3 cel = color * (bands / l);
  float outline = 1.0 - smoothstep(0.018, 0.055, panoEdge(color)) * (2.0 * ${style}.y);
  return cel * max(0.0, outline);`;
    case "crosshatch":
      return `  float l = panoLuma(color);
  vec2 uv = panoWorldUv(vPanoWorldPos) * mix(18.0, 66.0, ${style}.x);
  float h1 = abs(sin((uv.x + uv.y) * 3.14159265));
  float h2 = abs(sin((uv.x - uv.y) * 3.14159265));
  float hatch = 1.0;
  hatch *= mix(1.0, smoothstep(0.12, 0.58, h1), 1.0 - smoothstep(0.55, 0.85, l));
  hatch *= mix(1.0, smoothstep(0.12, 0.58, h2), 1.0 - smoothstep(0.32, 0.62, l));
  hatch *= mix(1.0, smoothstep(0.08, 0.42, h1 * h2), 1.0 - smoothstep(0.12, 0.34, l));
  float outline = 1.0 - smoothstep(0.025, 0.08, panoEdge(color) * (0.5 + ${style}.y));
  return vec3(hatch * outline);`;
    default:
      return creativePanoFilterBody(preset);
  }
}

export function injectPanoFilterShader(
  shader: WebGLProgramParametersWithUniforms,
  preset: AppliedPanoFilterPreset,
): void {
  const body = panoFilterBody(preset);
  if (!body) throw new Error(`Missing WebGL panorama filter: ${preset}`);

  shader.uniforms.uPanoFilterIntensity = shader.uniforms
    .uPanoFilterIntensity ?? {
    value: 1,
  };

  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
varying vec3 vPanoWorldPos;`,
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
vPanoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
uniform float uPanoFilterIntensity;
uniform vec3 uPanoFilterStyle;
varying vec3 vPanoWorldPos;
${GLSL_FILTER_COMMON}
${creativePanoFilterFunction(preset)}
${applyPanoFilterFunction(body)}`,
    )
    .replace(
      "#include <map_fragment>",
      `#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, applyPanoFilter(diffuseColor.rgb), clamp(uPanoFilterIntensity, 0.0, 1.0));`,
    );
}

/**
 * Apply accessibility matrices in display (sRGB) space, then encode to the
 * current output color space. Screen targets and LinearSRGB offscreen
 * snapshots therefore share the same matrix math.
 */
export function injectPanoColorMatrixShader(
  shader: WebGLProgramParametersWithUniforms,
): void {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
  uniform mat4 uPanoColorMatrix;
  uniform vec4 uPanoColorOffset;
  uniform float uPanoColorMatrixIntensity;`,
    )
    .replace(
      "#include <colorspace_fragment>",
      `vec4 panoDisplayColor = sRGBTransferOETF(gl_FragColor);
  panoDisplayColor = mix(
    panoDisplayColor,
    clamp(uPanoColorMatrix * panoDisplayColor + uPanoColorOffset, 0.0, 1.0),
    uPanoColorMatrixIntensity
  );
  gl_FragColor = linearToOutputTexel(sRGBTransferEOTF(panoDisplayColor));`,
    );
}

// Insert after the texture decode and before any artistic preset.
export function injectPanoColorAdjustmentsShader(
  shader: WebGLProgramParametersWithUniforms,
): void {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
uniform vec4 uPanoAdjustments;
uniform sampler2D uPanoClarityMap;
uniform vec4 uPanoClarityViewport;
uniform vec2 uPanoClarityTexel;
uniform float uPanoSharpen;
uniform float uPanoBlur;
uniform sampler2D uPanoDetailMap;
uniform vec4 uPanoDetailViewport;
uniform vec2 uPanoDetailTexel;

vec3 panoApplyLumaDelta(vec3 color, float delta) {
  float linearLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float adjusted = clamp(linearLuma + delta, 0.0, 1.0);
  vec3 scaled = linearLuma > 0.0001 ? color * (adjusted / linearLuma) : vec3(adjusted);
  float peak = max(scaled.r, max(scaled.g, scaled.b));
  return peak > 1.0 ? mix(vec3(adjusted), scaled, (1.0 - adjusted) / max(peak - adjusted, 0.0001)) : scaled;
}

${CLARITY_SIGNAL_GLSL}

vec3 panoApplyClarity(vec3 color, vec2 center, vec2 neighbors) {
  if (center.y < 0.999) return color;
  float delta = clamp(0.25 * (center.x * neighbors.y - neighbors.x), -${CLARITY_DELTA_LIMIT}, ${CLARITY_DELTA_LIMIT});
  return delta == 0.0 ? color : panoApplyLumaDelta(color, uPanoAdjustments.w * ${CLARITY_GAIN} * delta);
}

vec2 panoClarityFromColor(vec4 sampleColor) {
  float luma = dot(sampleColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(sampleColor.a, 0.001);
  return vec2(panoClaritySignal(luma) * sampleColor.a, sampleColor.a);
}

vec3 applyPanoAdjustments(vec3 color) {
  if (uPanoAdjustments.w != 0.0 && uPanoClarityViewport.z > 0.0) {
    vec2 uv = (gl_FragCoord.xy - uPanoClarityViewport.xy) / uPanoClarityViewport.zw;
    vec2 stepUv = 2.0 * uPanoClarityTexel;
    vec4 center = texture2D(uPanoClarityMap, uv);
    vec4 neighbors =
      texture2D(uPanoClarityMap, uv + vec2(-stepUv.x, -stepUv.y)) +
      texture2D(uPanoClarityMap, uv + vec2( stepUv.x, -stepUv.y)) +
      texture2D(uPanoClarityMap, uv + vec2(-stepUv.x,  stepUv.y)) +
      texture2D(uPanoClarityMap, uv + vec2( stepUv.x,  stepUv.y));
    color = panoApplyClarity(color, center.ra, neighbors.ra);
  }
  if ((uPanoSharpen > 0.0 || uPanoBlur > 0.0) && uPanoDetailViewport.z > 0.0) {
    vec2 uv = (gl_FragCoord.xy - uPanoDetailViewport.xy) / uPanoDetailViewport.zw;
    vec4 center = texture2D(uPanoDetailMap, uv);
    if (uPanoBlur > 0.0 && center.a > 0.001) {
      color = mix(color, center.rgb / center.a, uPanoBlur);
      if (uPanoAdjustments.w != 0.0) {
        vec2 stepUv = max(2.0 * uPanoDetailTexel, 4.0 / uPanoDetailViewport.zw);
        vec2 neighbors =
          panoClarityFromColor(texture2D(uPanoDetailMap, uv + vec2(-stepUv.x, -stepUv.y))) +
          panoClarityFromColor(texture2D(uPanoDetailMap, uv + vec2( stepUv.x, -stepUv.y))) +
          panoClarityFromColor(texture2D(uPanoDetailMap, uv + vec2(-stepUv.x,  stepUv.y))) +
          panoClarityFromColor(texture2D(uPanoDetailMap, uv + vec2( stepUv.x,  stepUv.y)));
        color = panoApplyClarity(color, panoClarityFromColor(center), neighbors);
      }
    }

    if (uPanoSharpen > 0.0 && center.a >= 0.999) {
      vec2 texel = uPanoDetailTexel;
      vec4 neighbors =
        texture2D(uPanoDetailMap, uv - vec2(texel.x, 0.0)) +
        texture2D(uPanoDetailMap, uv + vec2(texel.x, 0.0)) +
        texture2D(uPanoDetailMap, uv - vec2(0.0, texel.y)) +
        texture2D(uPanoDetailMap, uv + vec2(0.0, texel.y));
      vec3 weights = vec3(0.2126, 0.7152, 0.0722);
      float linearLuma = dot(color, weights);
      if (neighbors.a >= 3.999 && linearLuma > 0.0001) {
        vec3 luma = sRGBTransferOETF(vec4(linearLuma, dot(center.rgb, weights), 0.25 * dot(neighbors.rgb, weights), 1.0)).rgb;
        float detail = clamp(luma.g - luma.b, -${SHARPEN_DELTA_LIMIT}, ${SHARPEN_DELTA_LIMIT});
        float adjusted = clamp(luma.r + uPanoSharpen * detail, 0.0, 1.0);
        color *= sRGBTransferEOTF(vec4(vec3(adjusted), 1.0)).r / linearLuma;
      }
    }
  }
  color *= exp2(uPanoAdjustments.x);
  if (uPanoAdjustments.y != 0.0 || uPanoAdjustments.z != 0.0) {
    vec3 display = sRGBTransferOETF(vec4(color, 1.0)).rgb;
    float luma = dot(display, vec3(0.2126, 0.7152, 0.0722));
    display = mix(vec3(luma), display, 1.0 + uPanoAdjustments.y);
    display = mix(vec3(0.5), display, 1.0 + uPanoAdjustments.z);
    return sRGBTransferEOTF(vec4(clamp(display, 0.0, 1.0), 1.0)).rgb;
  }
  return clamp(color, 0.0, 1.0);
}`,
    )
    .replace(
      "#include <map_fragment>",
      `#include <map_fragment>
if (uPanoAdjustments.x != 0.0 || uPanoAdjustments.y != 0.0 ||
    uPanoAdjustments.z != 0.0 ||
    (uPanoAdjustments.w != 0.0 && uPanoClarityViewport.z > 0.0) ||
    ((uPanoSharpen > 0.0 || uPanoBlur > 0.0) && uPanoDetailViewport.z > 0.0)) {
  diffuseColor.rgb = applyPanoAdjustments(diffuseColor.rgb);
}`,
    );
}

/** Capture the decoded source before adjustments and restore it after the final matrix. */
export function injectPanoFilterCompareShader(shader: WebGLProgramParametersWithUniforms): void {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uPanoFilterCompareEdge;")
    .replace("#include <map_fragment>", "#include <map_fragment>\nvec4 panoOriginal = diffuseColor;")
    .replace("#include <dithering_fragment>", `#include <dithering_fragment>
if (gl_FragCoord.x < uPanoFilterCompareEdge) {
  gl_FragColor = linearToOutputTexel(panoOriginal);
}`);
}
