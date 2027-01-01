import { useThree } from "@react-three/fiber";
import { creativePanoFilter } from "./creative-tsl";
import { webGPUChromaKeyAlpha } from "./chroma-key-shader";
import type { Node } from "three/webgpu";
import { useContext, useLayoutEffect, useMemo } from "react";
import { ArrayCamera, DataTexture, Matrix4, Vector2, Vector3, Vector4, type Camera } from "three";
import type { WebGPUShaderModules } from "../webgpu-frame";
import { createWebGPUShaderNoise } from "../webgpu-noise";
import { SHARPEN_DELTA_LIMIT } from "./adjustments";
import { CLARITY_DELTA_LIMIT, CLARITY_GAIN, claritySignal } from "./clarity-curve";
import { panoBlurSigma } from "./gaussian-blur";
import { PanoFilterHostContext, usePanoFilterCompare, usePanoFilterSnapshot, type PanoWebGPUDetailView } from "./host";
import type { PanoBasicMaterialProps } from "./pano-basic-material";
import type { AppliedPanoFilterPreset, PanoColorMatrix } from "./presets";

const EMPTY = new DataTexture(new Uint8Array(4), 1, 1);
EMPTY.needsUpdate = true;

type RGB = Node<"vec3">;

function look(preset: AppliedPanoFilterPreset, color: RGB, style: RGB, tsl: WebGPUShaderModules["tsl"]) {
  const { asin, atan, clamp, dFdx, dFdy, dot, floor, length, max, min, mix, normalize,
    positionWorld, sin, smoothstep, vec2, vec3 } = tsl;
  const { shaderFbm, shaderNoise } = createWebGPUShaderNoise(tsl);
  const weights = vec3(0.2126, 0.7152, 0.0722);
  const luma = dot(color, weights);
  const saturation = (c: RGB, amount: number) => mix(vec3(dot(c, weights)), c, amount);
  const quantize = (c: RGB, steps: number | Node<"float">) => floor(c.mul(steps).add(0.5)).div(steps);
  const uv = vec2(atan(positionWorld.x, positionWorld.z),
    asin(clamp(positionWorld.y.div(max(length(positionWorld), 0.0001)), -1, 1)));
  const edge = length(vec2(dFdx(luma), dFdy(luma)));
  function paperFactor(scale: number, toneRange: number, fiberRange: number) {
    const direction = normalize(positionWorld);
    const fiberUv = vec2(direction.x.add(direction.z.mul(0.63)), direction.y.sub(direction.z.mul(0.35)));
    const fibers = shaderNoise(fiberUv.mul(vec2(104, 218))).sub(0.5);
    const tone = shaderFbm(uv.mul(scale)).sub(1).mul(min(style.y, 0.5), toneRange);
    return tone.add(1, fibers.mul(max(0, style.y.mul(2).sub(1)), fiberRange));
  }

  switch (preset) {
    case "grayscale":
      return vec3(luma);
    case "sepia":
      return vec3(dot(color, vec3(0.393, 0.769, 0.189)),
        dot(color, vec3(0.349, 0.686, 0.168)), dot(color, vec3(0.272, 0.534, 0.131)));
    case "vintage":
      return clamp(saturation(clamp(color.mul(vec3(1.06, 0.96, 0.84)).add(vec3(0.045, 0.02, 0)), 0, 1), 0.68)
        .add(shaderFbm(uv.mul(36)).sub(0.5).mul(style.x, 0.18)), 0, 1);
    case "cool":
      return saturation(color.mul(vec3(0.88, 1.02, 1.18)), 1.08);
    case "warm":
      return saturation(color.mul(vec3(1.2, 1.04, 0.82)), 1.06);
    case "pencil":
      return vec3(smoothstep(0.008, 0.07, edge.mul(style.x.add(0.5))).oneMinus()
        .mul(mix(0.55, 1, luma), paperFactor(28, 0.4, 0.65)));
    case "coloredPencil": {
      const paper = paperFactor(24, 0.28, 0.78);
      return mix(vec3(paper), saturation(color, 1.2).mul(smoothstep(0.006, 0.065, edge.mul(style.x.add(0.5))).oneMinus(), paper), 0.9);
    }
    case "crayon": {
      const stroke = shaderFbm(uv.mul(16).add(vec2(luma.mul(5), 0)));
      return clamp(quantize(saturation(color, 1.38), style.y).mul(mix(1, mix(0.78, 1.16, stroke), style.x.mul(2)),
        smoothstep(0.03, 0.11, edge).mul(0.28).oneMinus()), 0, 1);
    }
    case "watercolor":
      return clamp(saturation(mix(color, quantize(color, 6), mix(0.24, 1, style.x)), 0.86)
        .mul(paperFactor(11, 0.24, 0.95), smoothstep(0.015, 0.09, edge).mul(0.38).oneMinus()), 0, 1);
    case "cartoon": {
      const l = max(luma, 0.001);
      return color.mul(floor(l.mul(style.x).add(0.5)).div(style.x).div(l), max(0, smoothstep(0.018, 0.055, edge).mul(style.y, 2).oneMinus()));
    }
    case "crosshatch": {
      const h1 = sin(uv.x.add(uv.y).mul(mix(18, 66, style.x).mul(Math.PI))).abs();
      const h2 = sin(uv.x.sub(uv.y).mul(mix(18, 66, style.x).mul(Math.PI))).abs();
      return vec3(mix(1, smoothstep(0.12, 0.58, h1), smoothstep(0.55, 0.85, luma).oneMinus())
        .mul(mix(1, smoothstep(0.12, 0.62, h2), smoothstep(0.32, 0.62, luma).oneMinus()),
          mix(1, smoothstep(0.08, 0.42, h1.mul(h2)), smoothstep(0.12, 0.34, luma).oneMinus()),
          smoothstep(0.025, 0.08, edge.mul(style.y.add(0.5))).oneMinus()));
    }
    default:
      return creativePanoFilter(preset, color, style, tsl);
  }
}

function matrixValues(matrix: PanoColorMatrix, out: Matrix4, offset: Vector4) {
  out.set(
    matrix[0], matrix[1], matrix[2], matrix[3],
    matrix[5], matrix[6], matrix[7], matrix[8],
    matrix[10], matrix[11], matrix[12], matrix[13],
    matrix[15], matrix[16], matrix[17], matrix[18],
  );
  offset.set(matrix[4], matrix[9], matrix[14], matrix[19]);
}

export function WebGPUPanoBasicMaterial({ target, modules, chromaKey, ...props }: PanoBasicMaterialProps & {
  modules: WebGPUShaderModules;
}) {
  const host = useContext(PanoFilterHostContext);
  const invalidate = useThree((state) => state.invalidate);
  const snapshot = usePanoFilterSnapshot();
  const { enabled, preset, intensity, adjustments, colorMatrix, colorMatrixScope, styleValues } = snapshot;
  const panorama = target === "panorama";
  const compare = usePanoFilterCompare(snapshot) && panorama;
  const artistic = enabled && panorama ? preset : "none";
  const adjust = enabled && panorama ? adjustments : null;
  const matrix = enabled && (panorama || colorMatrixScope === "all") ? colorMatrix : null;
  const hasMatrix = Boolean(matrix);
  const hasAdjustments = Boolean(adjust);
  const hasChromaKey = Boolean(chromaKey);
  const hasClarity = Boolean(adjust?.clarity);
  const hasSharpen = Boolean(adjust?.sharpen);
  const hasBlur = Boolean(adjust?.blur);

  const material = useMemo(() => {
    const { Fn, If, cameraIndex, clamp, dot, exp2, float, max, mix, output, screenCoordinate,
      sRGBTransferEOTF, sRGBTransferOETF, texture, uniform, vec2, vec3, vec4, viewportUV } = modules.tsl;
    const lumaWeights = vec3(0.2126, 0.7152, 0.0722);
    const material = new modules.three.MeshBasicNodeMaterial({ toneMapped: false });
    const strength = uniform(1);
    const style = uniform(new Vector3());
    const values = uniform(new Vector4());
    const sharpen = uniform(0);
    const blur = uniform(0);
    const transform = uniform(new Matrix4());
    const offset = uniform(new Vector4());
    // A mapped materialColor includes texture alpha at runtime in r185.
    const rgba = (modules.tsl.materialColor as unknown as Node<"vec4">).toVar();
    let color = rgba.rgb;

    function sampleDetail(
      views: Map<Camera, PanoWebGPUDetailView> | undefined,
      read: (sample: (x: number, y: number) => Node<"vec4">) => Node<"vec4">,
      minScreenStep = 0,
    ) {
      const eyeSamples = [0, 1].map((index) => {
        const lumaMap = texture(EMPTY);
        const texel = uniform(new Vector2());
        const viewport = uniform(new Vector4(0, 0, 1, 1)).onObjectUpdate(({ camera }) => {
          const rendered = camera as Camera | null;
          const eye = rendered instanceof ArrayCamera ? rendered.cameras[index] : rendered;
          const view = eye && views?.get(eye);
          lumaMap.value = view?.target.texture ?? EMPTY;
          if (view) texel.value.copy(view.texel);
          return view?.viewport;
        });
        const uv = screenCoordinate.sub(viewport.xy).div(viewport.zw);
        const step = minScreenStep ? max(texel, vec2(minScreenStep).div(viewport.zw)) : texel;
        return () => read((x, y) => lumaMap.sample(uv.add(step.mul(vec2(x, y)))).level(float(0)));
      });
      return Fn(() => {
        const samples = vec4(0).toVar();
        If(cameraIndex.equal(1), () => { samples.assign(eyeSamples[1]()); })
          .Else(() => { samples.assign(eyeSamples[0]()); });
        return samples;
      })() as Node<"vec4">;
    }

    if (hasBlur) {
      const softened = sampleDetail(host?.webgpuDetailViews, (sample) => sample(0, 0));
      color = softened.a.greaterThan(0.001)
        .select(mix(color, softened.rgb.div(max(softened.a, 0.001)), blur), color);
    }

    if (hasClarity) {
      const clarityViews = hasBlur ? host?.webgpuDetailViews : host?.webgpuClarityViews;
      const signal = sampleDetail(clarityViews, (sample) => {
        const sampleSignal = (x: number, y: number) => {
          const pixel = sample(x, y).toVar();
          if (!hasBlur) return pixel.ra;
          const luma = dot(pixel.rgb, lumaWeights).div(max(pixel.a, 0.001));
          return vec2(claritySignal(luma).mul(pixel.a), pixel.a);
        };
        const center = sampleSignal(0, 0).toVar();
        const neighbors = sampleSignal(-2, -2)
          .add(sampleSignal(2, -2), sampleSignal(-2, 2), sampleSignal(2, 2));
        return vec4(center, neighbors);
      }, hasBlur ? 2 : 0);
      const linear = dot(color, lumaWeights);
      const delta = clamp(signal.x.mul(signal.w).sub(signal.z).mul(0.25), -CLARITY_DELTA_LIMIT, CLARITY_DELTA_LIMIT);
      const adjusted = clamp(linear.add(values.w.mul(CLARITY_GAIN, delta)), 0, 1);
      const scaled = linear.greaterThan(0.0001)
        .select(color.mul(adjusted.div(max(linear, 0.0001))), vec3(adjusted));
      const peak = max(scaled.r, max(scaled.g, scaled.b));
      const corrected = peak.greaterThan(1).select(
        mix(vec3(adjusted), scaled, adjusted.oneMinus().div(max(peak.sub(adjusted), 0.0001))), scaled,
      );
      color = signal.y.greaterThanEqual(0.999).and(delta.notEqual(0)).select(corrected, color);
    }

    if (hasSharpen) {
      const detail = sampleDetail(host?.webgpuDetailViews, (sample) => {
        const center = sample(0, 0).toVar();
        const neighbors = sample(-1, 0).add(sample(1, 0), sample(0, -1), sample(0, 1)).toVar();
        return vec4(dot(center.rgb, lumaWeights), center.a, dot(neighbors.rgb, lumaWeights).mul(0.25), neighbors.a);
      });
      const linear = dot(color, lumaWeights);
      const luma = sRGBTransferOETF(vec4(linear, detail.x, detail.z, 1)) as Node<"vec4">;
      const delta = clamp(luma.g.sub(luma.b), -SHARPEN_DELTA_LIMIT, SHARPEN_DELTA_LIMIT);
      const adjusted = clamp(luma.r.add(delta.mul(sharpen)), 0, 1);
      const ratio = (sRGBTransferEOTF(vec4(vec3(adjusted), 1)) as Node<"vec4">).r.div(max(linear, 0.0001));
      const covered = detail.y.greaterThanEqual(0.999).and(detail.w.greaterThanEqual(3.999));
      color = color.mul(covered.and(linear.greaterThan(0.0001)).select(ratio, 1));
    }

    if (hasAdjustments) {
      const exposed = color.mul(exp2(values.x));
      const display = (sRGBTransferOETF(vec4(exposed, 1)) as Node<"vec4">).rgb;
      const saturated = mix(vec3(dot(display, lumaWeights)), display, values.y.add(1));
      const contrast = clamp(mix(vec3(0.5), saturated, values.z.add(1)), 0, 1);
      color = values.y.notEqual(0).or(values.z.notEqual(0))
        .select((sRGBTransferEOTF(vec4(contrast, 1)) as Node<"vec4">).rgb, clamp(exposed, 0, 1));
    }
    if (artistic !== "none") color = mix(color, look(artistic, color, style, modules.tsl), strength);
    const key = hasChromaKey ? uniform(new Vector4()) : null;
    const alpha = key ? rgba.a.mul(webGPUChromaKeyAlpha(modules.tsl, rgba, key)) : rgba.a;
    if (artistic !== "none" || hasAdjustments || key) {
      material.colorNode = Fn(() => {
        // Sample before per-pixel branches so implicit mip derivatives stay valid
        // even when adjacent fragments disagree on the clarity correction.
        rgba.toStack();
        return vec4(color, alpha);
      })();
    }
    let filteredOutput = output as Node<"vec4">;
    if (hasMatrix) {
      const display = sRGBTransferOETF(output) as Node<"vec4">;
      filteredOutput = sRGBTransferEOTF(mix(display, clamp(transform.mul(display).add(offset), 0, 1), strength)) as Node<"vec4">;
    }
    if (compare && host) {
      const split = uniform(host.split.get()).onRenderUpdate(() => host.split.get());
      filteredOutput = viewportUV.x.lessThan(split).select(vec4(rgba.rgb, output.a), filteredOutput);
    }
    if (compare || hasMatrix) material.outputNode = filteredOutput;
    return { material, strength, style, values, sharpen, blur, transform, offset, key };
  }, [artistic, compare, hasChromaKey, hasAdjustments, hasBlur, hasClarity, hasSharpen, hasMatrix, host, modules]);

  useLayoutEffect(() => {
    // The node pipeline uses a different binding for an absent map, a poster, and a video texture.
    material.material.needsUpdate = true;
  }, [material, props.map]);

  useLayoutEffect(() => {
    if (chromaKey) material.key?.value.set(chromaKey.cb, chromaKey.cr, chromaKey.threshold, chromaKey.smoothing);
    material.strength.value = intensity;
    material.style.value.set(...styleValues);
    if (adjust) {
      material.values.value.set(adjust.exposure, adjust.saturation, adjust.contrast, adjust.clarity);
      material.sharpen.value = adjust.sharpen;
      material.blur.value = Math.min(1, panoBlurSigma(adjust.blur));
    }
    if (matrix) matrixValues(matrix, material.transform.value, material.offset.value);
    invalidate();
  }, [adjust, chromaKey, intensity, invalidate, material, matrix, styleValues]);

  useLayoutEffect(() => {
    if (panorama) host?.webgpuClaritySources.add(material.material);
    return () => {
      host?.webgpuClaritySources.delete(material.material);
      material.material.dispose();
    };
  }, [host, material, panorama]);

  return <primitive object={material.material} attach="material" toneMapped={false} {...props} />;
}
