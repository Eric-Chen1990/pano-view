import { useContext, useEffect, useMemo } from "react";
import { Color, DoubleSide, ShaderMaterial, type Texture } from "three";
import type { Node } from "three/webgpu";
import { WebGPURuntimeContext } from "../pano-renderer";
import type { EquirectCoverage } from "../../../../shared/equirect-coverage";
import { previewAtlasVRange } from "../tile/face-layout";
import type { CubeFaceCode } from "../tile/types";
import type { WebGPUShaderModules } from "../webgpu-frame";
import { compileBlurGeometry } from "./geometry";
import { PANO_BLUR_STRENGTHS, type PanoBlurRegion } from "./regions";

const TAU = Math.PI * 2;
const TAPS = Array.from({ length: 8 }, (_, index) => [
  Math.cos(index * TAU / 8), Math.sin(index * TAU / 8),
] as const);

const WEBGL_VERTEX = `
attribute float blurSpread;
varying vec3 vBlurRay;
varying float vBlurSpread;
void main() {
  vBlurRay = position;
  vBlurSpread = blurSpread;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

function coverageUniform(coverage: EquirectCoverage | undefined): [number, number, number, number] {
  if (!coverage) return [0, 0, 1, 1];
  return [
    coverage.x / coverage.fullWidth,
    coverage.y / coverage.fullHeight,
    coverage.width / coverage.fullWidth,
    coverage.height / coverage.fullHeight,
  ];
}

function webglSample(faceOrder: readonly CubeFaceCode[] | undefined, partial: boolean) {
  if (!faceOrder) return partial ? `
    vec2 sphereUv = vec2(fract(atan(ray.x, -ray.z) / ${TAU} + 0.5),
      asin(clamp(ray.y, -1.0, 1.0)) / ${Math.PI} + 0.5);
    vec2 imageUv = vec2(sphereUv.x, 1.0 - sphereUv.y);
    vec2 cropped = (imageUv - uCoverage.xy) / uCoverage.zw;
    if (cropped.x < 0.0 || cropped.y < 0.0 || cropped.x > 1.0 || cropped.y > 1.0) return vec3(0.0);
    vec2 coord = vec2(cropped.x, 1.0 - cropped.y);` : `
    vec2 coord = vec2(fract(atan(ray.x, -ray.z) / ${TAU} + 0.5),
      asin(clamp(ray.y, -1.0, 1.0)) / ${Math.PI} + 0.5);`;
  const offset = (face: CubeFaceCode) => previewAtlasVRange(face, faceOrder).offset.toFixed(12);
  return `
    vec3 a = abs(ray);
    vec2 uv;
    float offset;
    if (a.x >= a.y && a.x >= a.z) {
      uv = vec2(ray.x > 0.0 ? ray.z : -ray.z, ray.y) / a.x;
      offset = ray.x > 0.0 ? ${offset("r")} : ${offset("l")};
    } else if (a.y >= a.z) {
      uv = vec2(ray.x, ray.y > 0.0 ? ray.z : -ray.z) / a.y;
      offset = ray.y > 0.0 ? ${offset("u")} : ${offset("d")};
    } else {
      uv = vec2(ray.z < 0.0 ? ray.x : -ray.x, ray.y) / a.z;
      offset = ray.z < 0.0 ? ${offset("f")} : ${offset("b")};
    }
    uv = 0.5 + 0.5 * uv;
    vec2 coord = vec2(clamp(uv.x, uInset.x, 1.0 - uInset.x),
      offset + uInset.y + uv.y * (1.0 / 6.0 - 2.0 * uInset.y));`;
}

function createWebGLBlur(preview: Texture, faceOrder: readonly CubeFaceCode[] | undefined, coverage?: EquirectCoverage) {
  const { width, height } = preview.image as { width: number; height: number };
  const partial = Boolean(coverage);
  return new ShaderMaterial({
    side: DoubleSide, toneMapped: false, depthWrite: false,
    uniforms: {
      uPreview: { value: preview },
      uInset: { value: [0.5 / width, 0.5 / height] },
      uCoverage: { value: coverageUniform(coverage) },
    },
    vertexShader: WEBGL_VERTEX,
    fragmentShader: `
uniform sampler2D uPreview;
uniform vec2 uInset;
uniform vec4 uCoverage;
varying vec3 vBlurRay;
varying float vBlurSpread;
vec3 sampleBlur(vec3 ray) {
  ${webglSample(faceOrder, partial)}
  return textureLod(uPreview, coord, 0.0).rgb;
}
void main() {
  vec3 ray = normalize(vBlurRay);
  vec3 ax = abs(ray.y) < 0.8 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 right = normalize(cross(ax, ray));
  vec3 up = cross(ray, right);
  vec3 color = sampleBlur(ray) * 2.0;
  ${TAPS.map(([x, y]) => `
  color += sampleBlur(normalize(ray + vBlurSpread * (${x.toFixed(8)} * right + ${y.toFixed(8)} * up)));
  color += sampleBlur(normalize(ray + vBlurSpread * 0.48 * (${x.toFixed(8)} * right + ${y.toFixed(8)} * up))) * 2.0;`).join("")}
  gl_FragColor = vec4(color / 26.0, 1.0);
  #include <colorspace_fragment>
}`,
  });
}

function createWebGPUBlur(modules: WebGPUShaderModules, preview: Texture, faceOrder: readonly CubeFaceCode[] | undefined, coverage?: EquirectCoverage) {
  const { abs, asin, atan, attribute, clamp, cross, float, fract, normalize, positionGeometry,
    texture, varying, vec2, vec3, vec4 } = modules.tsl;
  const material = new modules.three.NodeMaterial();
  material.setValues({ side: DoubleSide, toneMapped: false, depthWrite: false });
  const previewSample = texture(preview, vec2(0));
  const spread = varying(attribute<"float">("blurSpread", "float"));
  const offset = (face: CubeFaceCode) => previewAtlasVRange(face, faceOrder).offset;
  const { width, height } = preview.image as { width: number; height: number };
  function sample(ray: Node<"vec3">) {
    if (!faceOrder) {
      const sphereU = fract(atan(ray.x, ray.z.negate()).div(TAU).add(0.5));
      const sphereV = asin(clamp(ray.y, -1, 1)).div(Math.PI).add(0.5);
      if (!coverage) return previewSample.sample(vec2(sphereU, sphereV)).level(float(0)).rgb;
      const [left, top, spanU, spanV] = coverageUniform(coverage);
      const croppedU = sphereU.sub(left).div(spanU);
      const croppedV = float(1).sub(sphereV).sub(top).div(spanV);
      const inside = croppedU.greaterThanEqual(0).and(croppedU.lessThanEqual(1))
        .and(croppedV.greaterThanEqual(0)).and(croppedV.lessThanEqual(1));
      return inside.select(
        previewSample.sample(vec2(croppedU, float(1).sub(croppedV))).level(float(0)).rgb,
        vec3(0),
      );
    }
    const a = abs(ray);
    const xPositive = ray.x.greaterThan(0);
    const yPositive = ray.y.greaterThan(0);
    const zNegative = ray.z.lessThan(0);
    const xMajor = a.x.greaterThanEqual(a.y).and(a.x.greaterThanEqual(a.z));
    const yMajor = a.y.greaterThanEqual(a.z);
    const xUv = vec2(xPositive.select(ray.z, ray.z.negate()), ray.y).div(a.x.max(0.00001));
    const yUv = vec2(ray.x, yPositive.select(ray.z, ray.z.negate())).div(a.y.max(0.00001));
    const zUv = vec2(zNegative.select(ray.x, ray.x.negate()), ray.y).div(a.z.max(0.00001));
    const uv = xMajor.select(xUv, yMajor.select(yUv, zUv)).mul(0.5).add(0.5);
    const faceOffset = xMajor.select(xPositive.select(offset("r"), offset("l")),
      yMajor.select(yPositive.select(offset("u"), offset("d")), zNegative.select(offset("f"), offset("b"))));
    return previewSample.sample(vec2(
      clamp(uv.x, 0.5 / width, 1 - 0.5 / width),
      faceOffset.add(0.5 / height).add(uv.y.mul(1 / 6 - 1 / height)),
    )).level(float(0)).rgb;
  }
  material.fragmentNode = modules.tsl.Fn(() => {
    const ray = normalize(varying(positionGeometry)).toVar();
    const axis = abs(ray.y).lessThan(0.8).select(vec3(0, 1, 0), vec3(1, 0, 0));
    const right = normalize(cross(axis, ray)).toVar();
    const up = cross(ray, right).toVar();
    const color = sample(ray).mul(2).toVar();
    for (const [x, y] of TAPS) {
      const delta = right.mul(x).add(up.mul(y)).mul(spread).toVar();
      color.addAssign(sample(normalize(ray.add(delta))));
      color.addAssign(sample(normalize(ray.add(delta.mul(0.48)))).mul(2));
    }
    return vec4(color.div(26), 1);
  })();
  return material;
}

export function PanoBlurLayer({ regions, preview, cubeFaces, yawOffset = 0, coverage }: {
  regions: readonly PanoBlurRegion[];
  preview: Texture | null;
  /** The stored vertical atlas order. Omit for an equirectangular preview. */
  cubeFaces?: readonly CubeFaceCode[];
  yawOffset?: number;
  coverage?: EquirectCoverage;
}) {
  const gpu = useContext(WebGPURuntimeContext)?.passes;
  const cube = Boolean(cubeFaces);
  const geometry = useMemo(() => PANO_BLUR_STRENGTHS.flatMap((strength, index) => {
    const items = regions.filter((region) => region.strength === strength);
    return items.length ? [{ index, geometry: compileBlurGeometry(items, cube) }] : [];
  }), [regions, cube]);
  const material = useMemo(() => preview
    ? gpu ? createWebGPUBlur(gpu.modules, preview, cubeFaces, coverage) : createWebGLBlur(preview, cubeFaces, coverage)
    : null, [coverage, gpu, preview, cubeFaces]);
  useEffect(() => () => material?.dispose(), [material]);
  return (
    <group rotation-y={-yawOffset * Math.PI / 180}>
      {geometry.map(({ index, geometry: regionGeometry }) => (
        // Keep each WebGPU render object tied to the geometry it owns during disposal.
        <mesh key={regionGeometry.uuid} renderOrder={-3 + index} raycast={() => {}}>
          <bufferGeometry attributes={regionGeometry.attributes} />
          {material ? <primitive object={material} attach="material" /> :
            <meshBasicMaterial color={new Color("#53565c")} side={DoubleSide} toneMapped={false} depthWrite={false} />}
        </mesh>
      ))}
    </group>
  );
}
