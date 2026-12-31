import {
  Camera, LinearSRGBColorSpace, Mesh, PlaneGeometry, Scene, ShaderMaterial,
  Vector2, WebGLRenderTarget, type RenderTarget, type Texture, type WebGLRenderer,
} from "three";
import { createWebGPUTarget, type WebGPUFramePasses } from "../webgpu-frame";

export const MAX_BLUR_SIGMA_CSS = 24;
const MAX_KERNEL_SIGMA = 8;
const MAX_KERNEL_PAIRS = MAX_KERNEL_SIGMA * 3 / 2;

export function panoBlurSigma(amount: number): number {
  return MAX_BLUR_SIGMA_CSS * amount * amount;
}

export function gaussianBufferScale(sigmaPixels: number): number {
  return sigmaPixels <= MAX_KERNEL_SIGMA ? 1
    : 2 ** Math.floor(Math.log2(MAX_KERNEL_SIGMA / sigmaPixels));
}

export function createGaussianKernel() {
  const pairs = Array.from({ length: MAX_KERNEL_PAIRS }, () => new Vector2());
  let previous = -1;
  let center = 1;
  let count = 0;
  return {
    pairs,
    get center() { return center; },
    get count() { return count; },
    update(sigma: number) {
      sigma = Math.max(0, Math.min(MAX_KERNEL_SIGMA, sigma));
      if (sigma === previous) return;
      previous = sigma;
      const radius = Math.ceil(3 * sigma);
      count = Math.ceil(radius / 2);
      let total = 1;
      // A linear texture sample combines two adjacent taps at their weighted position.
      for (let index = 0; index < count; index += 1) {
        const offset = 2 * index + 1;
        const first = Math.exp(-0.5 * (offset / sigma) ** 2);
        const second = offset < radius ? Math.exp(-0.5 * ((offset + 1) / sigma) ** 2) : 0;
        const weight = first + second;
        pairs[index]!.set(weight ? offset + second / weight : offset, weight);
        total += 2 * weight;
      }
      center = 1 / total;
      for (let index = 0; index < count; index += 1) pairs[index]!.y /= total;
    },
  };
}

function createGaussianPass<T extends RenderTarget>(
  createTarget: () => T,
  draw: (source: Texture, target: T, sigma: number, horizontal: boolean) => void,
  disposeMaterial: () => void,
) {
  const scratch = new Map<T, T>();
  return {
    render(target: T, sigmaX: number, sigmaY: number) {
      let intermediate = scratch.get(target);
      if (!intermediate) {
        intermediate = createTarget();
        scratch.set(target, intermediate);
      }
      intermediate.setSize(target.width, target.height);
      draw(target.texture, intermediate, sigmaX, true);
      draw(intermediate.texture, target, sigmaY, false);
    },
    release(target: T) {
      scratch.get(target)?.dispose();
      scratch.delete(target);
    },
    dispose() {
      for (const target of scratch.values()) target.dispose();
      scratch.clear();
      disposeMaterial();
    },
  };
}

export function createWebGLGaussianBlur(renderer: WebGLRenderer) {
  const kernel = createGaussianKernel();
  const material = new ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      sourceMap: { value: null as Texture | null },
      stepUv: { value: new Vector2() },
      centerWeight: { value: 1 },
      pairCount: { value: 0 },
      pairs: { value: kernel.pairs },
    },
    vertexShader: `
      varying vec2 panoUv;
      void main() {
        panoUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      varying vec2 panoUv;
      uniform sampler2D sourceMap;
      uniform vec2 stepUv;
      uniform float centerWeight;
      uniform int pairCount;
      uniform vec2 pairs[${MAX_KERNEL_PAIRS}];
      void main() {
        vec4 color = texture2D(sourceMap, panoUv) * centerWeight;
        for (int i = 0; i < ${MAX_KERNEL_PAIRS}; i++) {
          if (i >= pairCount) break;
          vec2 offset = stepUv * pairs[i].x;
          color += (texture2D(sourceMap, panoUv + offset) + texture2D(sourceMap, panoUv - offset)) * pairs[i].y;
        }
        gl_FragColor = color;
      }`,
  });
  const geometry = new PlaneGeometry(2, 2);
  const quad = new Mesh(geometry, material);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  const camera = new Camera();
  const { sourceMap, stepUv, centerWeight, pairCount } = material.uniforms;
  return createGaussianPass(
    () => new WebGLRenderTarget(1, 1, { depthBuffer: false, colorSpace: LinearSRGBColorSpace }),
    (source, target, sigma, horizontal) => {
      kernel.update(sigma);
      sourceMap!.value = source;
      stepUv!.value.set(horizontal ? 1 / target.width : 0, horizontal ? 0 : 1 / target.height);
      centerWeight!.value = kernel.center;
      pairCount!.value = kernel.count;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
    () => { geometry.dispose(); material.dispose(); },
  );
}

export function createWebGPUGaussianBlur({ renderer, modules }: WebGPUFramePasses) {
  const { NodeMaterial, QuadMesh } = modules.three;
  const { float, Fn, Loop, screenUV, texture, uniform, uniformArray } = modules.tsl;
  const kernel = createGaussianKernel();
  const centerWeight = uniform(1);
  const pairCount = uniform(0, "int");
  const pairs = uniformArray<"vec2">(kernel.pairs, "vec2");
  const stepUv = uniform(new Vector2());
  const sourceMap = texture();
  const material = new NodeMaterial();
  material.setValues({ depthTest: false, depthWrite: false, toneMapped: false });
  material.fragmentNode = Fn(() => {
    const level = float(0);
    const color = sourceMap.sample(screenUV).level(level).mul(centerWeight).toVar();
    Loop(pairCount, ({ i }) => {
      const tap = pairs.element(i);
      const offset = stepUv.mul(tap.x);
      color.addAssign(sourceMap.sample(screenUV.add(offset)).level(level)
        .add(sourceMap.sample(screenUV.sub(offset)).level(level)).mul(tap.y));
    });
    return color;
  })();
  const quad = new QuadMesh(material);
  return createGaussianPass(
    () => createWebGPUTarget(false),
    (source, target, sigma, horizontal) => {
      kernel.update(sigma);
      sourceMap.value = source;
      stepUv.value.set(horizontal ? 1 / target.width : 0, horizontal ? 0 : 1 / target.height);
      centerWeight.value = kernel.center;
      pairCount.value = kernel.count;
      renderer.setRenderTarget(target);
      quad.render(renderer);
    },
    () => material.dispose(),
  );
}
