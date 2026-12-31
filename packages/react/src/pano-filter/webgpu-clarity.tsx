import { useLayoutEffect } from "react";
import { Camera, Mesh, Scene, Vector2, Vector4, type Material, type Texture } from "three";
import { clarityBufferSize, fineDetailBufferSize, type PanoDetailSettings } from "./clarity-pass";
import type { PanoFilterHost, PanoWebGPUDetailView } from "./host";
import { SPATIAL_UI_MASK } from "../spatial/render-layer";
import { claritySignal } from "./clarity-curve";
import { createWebGPUGaussianBlur, gaussianBufferScale, panoBlurSigma } from "./gaussian-blur";
import { createWebGPUTarget, withWebGPUState, type WebGPUFramePasses, type WebGPUShaderModules } from "../webgpu-frame";

function createDetailProxy(source: Mesh, modules: WebGPUShaderModules, luminanceOnly: boolean) {
  const { dot, materialColor, vec3, vec4 } = modules.tsl;
  const material = new modules.three.MeshBasicNodeMaterial({ toneMapped: false });
  const luma = dot(materialColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  material.outputNode = luminanceOnly ? vec4(claritySignal(luma), 0, 0, 1) : vec4(materialColor.rgb, 1);
  const mesh = new Mesh(source.geometry, material);
  mesh.matrixAutoUpdate = false;
  mesh.matrixWorldAutoUpdate = false;
  mesh.onBeforeRender = (...args) => source.onBeforeRender(...args);
  return mesh;
}

export function WebGPUClarityPass({ host, passes, clarity, detail, blur }: {
  host: PanoFilterHost;
  passes: WebGPUFramePasses;
} & PanoDetailSettings) {
  useLayoutEffect(() => {
    const renderer = passes.renderer;
    const detailPasses = [
      ...(clarity ? [{ views: host.webgpuClarityViews, getSize: clarityBufferSize, luminanceOnly: true }] : []),
      ...(detail ? [{ views: host.webgpuDetailViews, getSize: fineDetailBufferSize, luminanceOnly: false }] : []),
    ].map((pass) => ({
      ...pass, scene: new Scene(), proxies: new Map<Mesh, ReturnType<typeof createDetailProxy>>(),
      buffers: [] as PanoWebGPUDetailView[],
    }));
    const copy = new Camera();
    copy.matrixWorldAutoUpdate = false;
    const gaussian = blur ? createWebGPUGaussianBlur(passes) : undefined;
    const prepare: NonNullable<WebGPUFramePasses["clarity"]> = (scene, camera, viewport) => {
      for (const { views } of detailPasses) views.clear();
      const cameras = "isArrayCamera" in camera && camera.isArrayCamera && "cameras" in camera
        ? (camera as import("three").ArrayCamera).cameras : [camera];
      if (cameras.every((eye) => eye.layers.mask === SPATIAL_UI_MASK)) return;
      scene.traverseVisible((source) => {
        if (!(source instanceof Mesh)) return;
        const original = source.material as Material & { map?: Texture | null };
        if (!host.webgpuClaritySources.has(original) || !original.map || !original.visible ||
            !cameras.some((eye) => eye.layers.test(source.layers))) return;

        for (const { scene: detailScene, proxies, luminanceOnly } of detailPasses) {
          let proxy = proxies.get(source);
          if (!proxy) {
            proxy = createDetailProxy(source, passes.modules, luminanceOnly);
            proxies.set(source, proxy);
          }
          proxy.geometry = source.geometry;
          proxy.matrixWorld.copy(source.matrixWorld);
          proxy.layers.mask = source.layers.mask;
          proxy.renderOrder = source.renderOrder;
          proxy.frustumCulled = source.frustumCulled;
          proxy.material.depthTest = original.depthTest;
          proxy.material.depthWrite = original.depthWrite;
          proxy.material.side = original.side;
          proxy.material.alphaTest = original.alphaTest;
          if (proxy.material.map !== original.map) {
            proxy.material.map = original.map;
            proxy.material.needsUpdate = true;
          }
          detailScene.add(proxy);
        }
      });
      for (const { proxies } of detailPasses) {
        for (const [source, proxy] of proxies) {
          if (!proxy.parent) {
            proxy.material.dispose();
            proxies.delete(source);
          }
        }
      }
      if (!detailPasses.some(({ scene }) => scene.children.length)) return;

      try {
        withWebGPUState(renderer, () => {
          renderer.xr.enabled = false;
          renderer.setScissorTest(false);
          renderer.autoClear = true;
          renderer.setClearColor(0, 0);
          for (const { views, getSize, buffers, scene: detailScene, luminanceOnly } of detailPasses) {
            while (buffers.length > cameras.length) {
              const { target } = buffers.pop()!;
              gaussian?.release(target);
              target.dispose();
            }
            const sigma = gaussian && !luminanceOnly
              ? panoBlurSigma(host.snapshot.adjustments?.blur ?? 0) * renderer.getPixelRatio() : 0;
            cameras.forEach((eye, index) => {
              const rect = ("viewport" in eye ? eye.viewport as Vector4 : undefined) ?? viewport;
              if (rect.z <= 0 || rect.w <= 0) return;
              const [width, height] = getSize(rect.z, rect.w, gaussianBufferScale(sigma));
              const view = buffers[index] ??= {
                target: createWebGPUTarget(), viewport: new Vector4(), texel: new Vector2(),
              };
              view.target.setSize(width, height);
              view.viewport.copy(rect);
              view.texel.set(1 / width, 1 / height);
              copy.coordinateSystem = renderer.coordinateSystem;
              copy.layers.mask = eye.layers.mask;
              copy.userData.panoStereoEye = eye.userData.panoStereoEye ?? (cameras.length === 2 ? index : undefined);
              copy.matrixWorld.copy(eye.matrixWorld);
              copy.matrixWorldInverse.copy(eye.matrixWorldInverse);
              copy.projectionMatrix.copy(eye.projectionMatrix);
              copy.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
              renderer.setRenderTarget(view.target);
              renderer.render(detailScene, copy);
              if (sigma > 0) gaussian?.render(view.target, sigma * width / rect.z, sigma * height / rect.w);
              views.set(eye, view);
            });
          }
        });
      } finally {
        for (const { scene } of detailPasses) scene.clear();
      }
    };
    passes.clarity = prepare;
    return () => {
      if (passes.clarity === prepare) delete passes.clarity;
      gaussian?.dispose();
      for (const { views, buffers, proxies } of detailPasses) {
        views.clear();
        for (const { target } of buffers) target.dispose();
        for (const { material } of proxies.values()) material.dispose();
      }
    };
  }, [host, passes, clarity, detail, blur]);
  return null;
}
