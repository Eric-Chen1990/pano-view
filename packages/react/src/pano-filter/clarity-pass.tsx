import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import {
  ArrayCamera,
  Camera,
  Color,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  Scene,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { SPATIAL_UI_MASK } from "../spatial/render-layer";
import type { PanoFilterHost } from "./host";
import { CLARITY_SIGNAL_GLSL } from "./clarity-curve";
import { createWebGLGaussianBlur, gaussianBufferScale, panoBlurSigma } from "./gaussian-blur";

const panoramaMaterials = new WeakSet<MeshBasicMaterial>();

export type PanoDetailSettings = { clarity: boolean; detail: boolean; blur: boolean };

export function markPanoClaritySource(material: MeshBasicMaterial | null): void {
  if (material) panoramaMaterials.add(material);
}

export function clarityBufferSize(width: number, height: number): [number, number] {
  return detailBufferSize(width, height, 0.5, 524_288);
}

export function fineDetailBufferSize(width: number, height: number, maxScale = 1): [number, number] {
  return detailBufferSize(width, height, maxScale, 2_097_152);
}

function detailBufferSize(width: number, height: number, maxScale: number, maxPixels: number): [number, number] {
  const scale = Math.min(maxScale, Math.sqrt(maxPixels / (width * height)));
  const bufferWidth = Math.min(maxPixels, Math.max(1, Math.floor(width * scale)));
  return [
    bufferWidth,
    Math.max(1, Math.min(
      Math.floor(height * scale),
      Math.floor(maxPixels / bufferWidth),
    )),
  ];
}

export type PanoClarityView = {
  target: WebGLRenderTarget;
  viewport: Vector4;
  texel: Vector2;
  output: ReturnType<WebGLRenderer["getRenderTarget"]>;
  complete?: boolean;
};

function createDetailSource(source: Mesh, luminanceOnly: boolean): Mesh<Mesh["geometry"], MeshBasicMaterial> {
  const material = new MeshBasicMaterial({ toneMapped: false });
  material.customProgramCacheKey = () => luminanceOnly ? "pano-detail-luminance" : "pano-detail-color";
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${CLARITY_SIGNAL_GLSL}`)
      .replace("#include <colorspace_fragment>", luminanceOnly
        ? `float luma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
           gl_FragColor = vec4(panoClaritySignal(luma), 0.0, 0.0, 1.0);`
        : "gl_FragColor.a = 1.0;");
  };
  const mesh = new Mesh(source.geometry, material);
  mesh.matrixAutoUpdate = false;
  mesh.matrixWorldAutoUpdate = false;
  // Video and sphere tiles select their stereo texture region in this hook.
  mesh.onBeforeRender = (...args) => source.onBeforeRender(...args);
  return mesh;
}

export function PanoClarityPass({ host, clarity, detail, blur }: { host: PanoFilterHost } & PanoDetailSettings) {
  const scene = useThree((state) => state.scene);
  const canvas = useThree((state) => state.gl.domElement);

  useLayoutEffect(() => {
    // The MobileVR render wrapper treats perspective cameras as stereo entry
    // points. This camera uses the final per-eye matrices without re-entering it.
    const cameraCopy = new Camera();
    cameraCopy.matrixWorldAutoUpdate = false;
    const passes = [
      ...(clarity ? [{ views: host.clarityViews, getSize: clarityBufferSize, luminanceOnly: true }] : []),
      ...(detail ? [{ views: host.detailViews, getSize: fineDetailBufferSize, luminanceOnly: false }] : []),
    ].map((pass) => ({
      ...pass, scene: new Scene(), proxies: new Map<Mesh, ReturnType<typeof createDetailSource>>(),
      buffers: [] as PanoClarityView[],
    }));
    const viewport = new Vector4();
    const logicalViewport = new Vector4();
    const logicalScissor = new Vector4();
    const clearColor = new Color();
    const previous = scene.onBeforeRender;
    let gaussian: ReturnType<typeof createWebGLGaussianBlur> | undefined;

    const prepare: Scene["onBeforeRender"] = function (renderer, _root, camera) {
      // Three's Scene hook receives the render target as its fourth argument.
      // Forward the call as-is because its shared Object3D type describes meshes.
      Reflect.apply(previous, scene, arguments);
      for (const { views } of passes) views.clear();
      if (renderer.getContext().isContextLost()) return;
      const cameras = camera instanceof ArrayCamera ? camera.cameras : [camera];
      if (cameras.every((view) => view.layers.mask === SPATIAL_UI_MASK)) return;

      // Proxies share source geometry and textures, including whichever preview
      // and detail tiles are visible in this frame. The pass never draws overlays.
      scene.traverseVisible((source) => {
        if (!(source instanceof Mesh) || !(source.material instanceof MeshBasicMaterial)) return;
        const original = source.material;
        if (!panoramaMaterials.has(original) || !original.map || !original.visible ||
            !cameras.some((view) => source.layers.test(view.layers))) return;

        for (const { scene: detailScene, proxies, luminanceOnly } of passes) {
          let proxy = proxies.get(source);
          if (!proxy) {
            proxy = createDetailSource(source, luminanceOnly);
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
      for (const { proxies } of passes) {
        for (const [source, proxy] of proxies) {
          if (!proxy.parent) {
            proxy.material.dispose();
            proxies.delete(source);
          }
        }
      }
      if (!passes.some(({ scene }) => scene.children.length)) return;

      const savedTarget = renderer.getRenderTarget();
      const savedFace = renderer.getActiveCubeFace();
      const savedMipLevel = renderer.getActiveMipmapLevel();
      const savedAlpha = renderer.getClearAlpha();
      const savedAutoClear = renderer.autoClear;
      const savedXR = renderer.xr.enabled;
      renderer.getClearColor(clearColor);
      renderer.getCurrentViewport(viewport);
      if (!savedTarget) {
        renderer.getViewport(logicalViewport);
        renderer.getScissor(logicalScissor);
      }
      try {
        renderer.xr.enabled = false;
        renderer.autoClear = false;
        renderer.setClearColor(0, 0);
        for (const { views, getSize, buffers, scene: detailScene, luminanceOnly } of passes) {
          while (buffers.length > cameras.length) {
            const { target } = buffers.pop()!;
            gaussian?.release(target);
            target.dispose();
          }
          const sigma = blur && !luminanceOnly
            ? panoBlurSigma(host.snapshot.adjustments?.blur ?? 0) * renderer.getPixelRatio() : 0;
          cameras.forEach((viewCamera, index) => {
            const viewRect = viewCamera.viewport ?? viewport;
            if (viewRect.z <= 0 || viewRect.w <= 0) return;
            const [width, height] = getSize(viewRect.z, viewRect.w, gaussianBufferScale(sigma));
            const view = buffers[index] ??= {
              target: new WebGLRenderTarget(1, 1, { colorSpace: LinearSRGBColorSpace }),
              viewport: new Vector4(),
              texel: new Vector2(),
              output: savedTarget,
            };
            const resized = view.target.width !== width || view.target.height !== height;
            if (resized) view.target.setSize(width, height);
            if (!resized && view.complete === false) return;
            renderer.setRenderTarget(view.target);
            const context = renderer.getContext();
            if (resized || view.complete === undefined) {
              view.complete = context.checkFramebufferStatus(context.FRAMEBUFFER) === context.FRAMEBUFFER_COMPLETE;
            }
            if (!view.complete) return;

            cameraCopy.layers.mask = viewCamera.layers.mask;
            cameraCopy.userData.panoStereoEye = viewCamera.userData.panoStereoEye ?? (cameras.length === 2 ? index : undefined);
            cameraCopy.matrixWorld.copy(viewCamera.matrixWorld);
            cameraCopy.matrixWorldInverse.copy(viewCamera.matrixWorldInverse);
            cameraCopy.projectionMatrix.copy(viewCamera.projectionMatrix);
            cameraCopy.projectionMatrixInverse.copy(viewCamera.projectionMatrixInverse);
            renderer.clear();
            renderer.render(detailScene, cameraCopy);
            if (sigma > 0) {
              gaussian ??= createWebGLGaussianBlur(renderer);
              gaussian.render(view.target, sigma * width / viewRect.z, sigma * height / viewRect.w);
            }

            view.viewport.copy(viewRect);
            view.texel.set(1 / width, 1 / height);
            view.output = savedTarget;
            views.set(viewCamera, view);
          });
        }
      } finally {
        for (const { scene } of passes) scene.clear();
        renderer.setRenderTarget(savedTarget, savedFace, savedMipLevel);
        // setRenderTarget(null) floors fractional DPR coordinates, while
        // setViewport rounds them. Restore the caller's screen viewport.
        if (!savedTarget) {
          renderer.setViewport(logicalViewport);
          if (renderer.getScissorTest()) renderer.setScissor(logicalScissor);
        }
        renderer.setClearColor(clearColor, savedAlpha);
        renderer.autoClear = savedAutoClear;
        renderer.xr.enabled = savedXR;
      }
    };
    const resetBufferStatus = () => {
      for (const { buffers } of passes) for (const view of buffers) view.complete = undefined;
    };
    canvas.addEventListener("webglcontextrestored", resetBufferStatus);
    scene.onBeforeRender = prepare;
    return () => {
      if (scene.onBeforeRender === prepare) scene.onBeforeRender = previous;
      canvas.removeEventListener("webglcontextrestored", resetBufferStatus);
      gaussian?.dispose();
      for (const { views, buffers, proxies } of passes) {
        views.clear();
        for (const { target } of buffers) target.dispose();
        for (const { material } of proxies.values()) material.dispose();
      }
    };
  }, [canvas, scene, host, clarity, detail, blur]);

  return null;
}
