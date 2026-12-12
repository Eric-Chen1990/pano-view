import type { Node } from "three/webgpu";
import type { WebGPUShaderModules } from "../webgpu-frame";
import { createWebGPUShaderNoise } from "../webgpu-noise";
import type { AppliedPanoFilterPreset } from "./presets";

type RGB = Node<"vec3">;

export function creativePanoFilter(
  preset: AppliedPanoFilterPreset,
  color: RGB,
  settings: RGB,
  tsl: WebGPUShaderModules["tsl"],
): RGB {
  const { abs, clamp, cos, dFdx, dFdy, dot, floor, fract, fwidth, length, max, min, mix,
    normalize, positionWorld, pow, sin, smoothstep, sRGBTransferEOTF, sRGBTransferOETF,
    vec2, vec3, vec4 } = tsl;
  const { shaderHash, shaderNoise } = createWebGPUShaderNoise(tsl);
  const display = (sRGBTransferOETF(vec4(clamp(color, 0, 1), 1)) as Node<"vec4">).rgb.toVar();
  const weights = vec3(0.2126, 0.7152, 0.0722);
  const luma = dot(display, weights).toVar();
  const gradient = vec2(dFdx(luma), dFdy(luma));
  const direction = normalize(positionWorld).toVar();
  const edge = length(gradient);
  const [x, y, z] = [settings.x, settings.y, settings.z];

  const saturate = (c: RGB, amount: number) => mix(vec3(dot(c, weights)), c, amount);
  const quantize = (c: RGB, steps: number | Node<"float">) => floor(c.mul(steps).add(0.5)).div(steps);
  const encode = (c: RGB): RGB => (sRGBTransferEOTF(vec4(clamp(c, 0, 1), 1)) as Node<"vec4">).rgb;

  function dots(density: Node<"float">, radius: Node<"float">, jitter: number) {
    const p = direction.mul(density).toVar();
    const squared = direction.mul(direction);
    const weights = squared.mul(squared).toVar();
    const mask = (uv: Node<"vec2">) => {
      const cell = floor(uv);
      const offset = jitter ? vec2(shaderHash(cell), shaderHash(cell.add(29))).sub(0.5).mul(jitter) : vec2(0);
      const distance = length(fract(uv).sub(0.5).sub(offset));
      const aa = min(length(fwidth(uv)).mul(0.45), 0.23).add(0.015);
      return smoothstep(radius.sub(aa), radius.add(aa), distance).oneMinus();
    };
    return dot(weights, vec3(mask(p.yz), mask(p.zx), mask(p.xy))).div(max(dot(weights, vec3(1)), 0.0001));
  }

  switch (preset) {
    case "oilPainting": {
      const p = direction.mul(mix(170, 32, x)).toVar();
      const brush = shaderNoise(vec2(p.x.add(p.z.mul(0.4)), p.y.mul(2.8).sub(p.z.mul(0.5)))).toVar();
      const ridges = sin(p.y.mul(5).add(p.x, p.z, brush.mul(5)));
      const canvas = sin(direction.x.mul(720).add(direction.z.mul(450)))
        .mul(sin(direction.y.mul(690).sub(direction.z.mul(560))));
      // Fade out the coarse weave as the screen footprint approaches a thread width.
      const threadPhase = vec2(direction.x.mul(310).add(direction.z.mul(190)),
        direction.y.mul(370).sub(direction.z.mul(230))).toVar();
      const threadFade = smoothstep(vec2(0.85), vec2(2.5), fwidth(threadPhase)).oneMinus();
      const weave = sin(threadPhase.x).mul(sin(threadPhase.y), threadFade.x, threadFade.y);
      const canvasRelief = canvas.mul(z, 0.045).add(weave.mul(max(0, z.mul(2).sub(1)), 0.18));
      const pigment = quantize(saturate(display, 1.2), mix(11, 4, y));
      return encode(mix(display, pigment, 0.78).add(brush.sub(0.5).mul(0.21), ridges.mul(y, 0.065), canvasRelief));
    }
    case "inkWash": {
      const fiber = shaderNoise(vec2(direction.x.add(direction.z.mul(0.63)), direction.y).mul(85)).toVar();
      const tone = smoothstep(z.mul(-0.34).add(0.58), 0.94, luma.add(fiber.sub(0.5).mul(y, 0.5)));
      const ink = clamp(tone.oneMinus().mul(mix(0.55, 1.32, x)).add(smoothstep(0.012, 0.15, edge).mul(y.mul(0.3).add(0.11))), 0, 1);
      return encode(mix(vec3(0.95, 0.925, 0.854).add(fiber.sub(0.5).mul(0.09)), vec3(0.065, 0.075, 0.071).add(fiber.mul(0.13)), ink));
    }
    case "pointillism": {
      const dotMask = dots(mix(48, 180, y), mix(0.16, 0.53, x), 0.46);
      const pigment = quantize(saturate(display, 1.55), 9).mul(0.77);
      return encode(mix(mix(vec3(0.96, 0.925, 0.82), display, 0.46), pigment, dotMask));
    }
    case "woodcut": {
      const p = direction.mul(mix(90, 420, y)).toVar();
      const carve = abs(sin(p.x.add(p.y.mul(0.62), p.z.mul(0.8), shaderNoise(p.yz.mul(0.15)).mul(2.4))));
      const cut = smoothstep(0.09, 0.31, carve);
      const threshold = mix(0.31, 0.78, x);
      const tone = smoothstep(threshold.sub(0.09), threshold.add(0.06), luma);
      const line = smoothstep(0.03, 0.16, edge);
      const paper = clamp(max(tone.mul(line.oneMinus()), cut.oneMinus().mul(0.67)), 0, 1);
      return encode(mix(vec3(0.075, 0.056, 0.045), vec3(0.98, 0.90, 0.75), paper));
    }
    case "halftone": {
      const dotMask = dots(mix(155, 52, x), mix(0.09, 0.59, luma.oneMinus()), 0);
      const print = mix(quantize(saturate(display, 1.5), 5), vec3(1, 0.95, 0.82), 0.22);
      const outline = smoothstep(0.016, 0.11, edge).mul(y);
      return encode(mix(print, vec3(0.1, 0.055, 0.105), clamp(dotMask.mul(0.62).add(outline), 0, 1)));
    }
    case "cyanotype": {
      const grain = shaderNoise(vec2(direction.x.add(direction.z.mul(0.77)), direction.y.sub(direction.z.mul(0.19))).mul(460));
      const tone = pow(smoothstep(0.06, 0.98, luma), mix(0.65, 2.1, x));
      return encode(mix(vec3(0.025, 0.12, 0.29), vec3(0.9, 0.96, 0.95), tone).add(grain.sub(0.5).mul(y, 0.19)));
    }
    case "paperCut": {
      const layers = quantize(saturate(display, 1.15), x);
      // WebGPU screen Y increases downward; GLSL window Y increases upward.
      const shadow = smoothstep(0.006, 0.09, dot(gradient, vec2(0.67, 0.74)));
      const grain = shaderNoise(vec2(direction.x.add(direction.z.mul(0.61)), direction.y).mul(310));
      return encode(mix(layers, vec3(0.95, 0.84, 0.71), 0.08).mul(shadow.mul(y, 0.7).oneMinus()).add(grain.sub(0.5).mul(0.09)));
    }
    case "neon": {
      const scaledEdge = edge.div(mix(1.45, 0.31, y)).toVar();
      const outline = smoothstep(0.019, 0.12, scaledEdge);
      const halo = smoothstep(0.002, 0.055, scaledEdge);
      const tint = cos(vec3(0, 0.67, 0.33).add(z, luma.mul(0.67)).mul(2 * Math.PI)).mul(0.47).add(0.53);
      return encode(vec3(0.022, 0.019, 0.06).add(display.mul(0.1), tint.mul(outline.mul(0.83).add(halo.mul(x, 0.59))), outline.mul(outline, 0.19)));
    }
    default:
      throw new Error(`Missing WebGPU panorama filter: ${preset}`);
  }
}
