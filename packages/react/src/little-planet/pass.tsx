import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useContext, useLayoutEffect, useRef } from "react";
import {
  CubeCamera, Euler, MathUtils, Matrix3, Matrix4, Mesh, Scene, ShaderMaterial, Vector4,
  WebGLCubeRenderTarget, type CubeTexture, type Object3D, type PerspectiveCamera, type WebGLRenderer,
} from "three";
import { PanoramaViewContext } from "../panorama-view-runtime";
import { WebGPURuntimeContext } from "../pano-renderer";
import { getMaxTextureSize } from "../renderer-capabilities";
import { SceneLoadProgressContext } from "../scene-load-progress";
import { FULLSCREEN_PLANE, isPerspectiveCamera, OVERLAY_RENDER_ORDER } from "../scene-transitions/overlay-utils";
import type { PanoViewerState } from "../types";
import { withWebGPUState, type WebGPUFramePasses, type WebGPUShaderModules } from "../webgpu-frame";
import { LittlePlanetIntroContext, type LittlePlanetSource } from "./host";
import { resolveLittlePlanetIntro, sampleLittlePlanetIntro, type PanoLittlePlanetIntroOptions } from "./options";

const COMPARE_DETAIL_WAIT_MS = 2500;

function createUniforms() {
  return {
    orientation: { value: new Matrix3() },
    aspect: { value: 1 },
    planet: { value: 1 },
    perspective: { value: 0 },
    slope: { value: 1 },
    opacity: { value: 1 },
  };
}

function webGLMaterial(cube: CubeTexture) {
  const uniforms = createUniforms();
  // Inverse stereographic and perspective projection express the same ray as
  // an angle from the view axis. Interpolating that angle keeps the image continuous.
  const material = new ShaderMaterial({
    uniforms: { ...uniforms, panoCube: { value: cube } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 screenPoint;
      void main() {
        screenPoint = position.xy * 2.0;
        gl_Position = vec4(screenPoint, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 screenPoint;
      uniform samplerCube panoCube;
      uniform mat3 orientation;
      uniform float aspect, planet, perspective, slope, opacity;
      void main() {
        vec2 point = screenPoint * vec2(aspect, 1.0);
        float radius = length(point);
        float angle = mix(2.0 * atan(radius * planet), atan(radius * slope), perspective);
        vec3 ray = vec3(point * sin(angle) / max(radius, 0.000001), -cos(angle));
        gl_FragColor = vec4(textureCube(panoCube, orientation * ray).rgb, opacity);
        #include <colorspace_fragment>
      }
    `,
  });
  return { material, uniforms };
}

function webGPUMaterial(modules: WebGPUShaderModules, cube: CubeTexture) {
  const { atan, cos, cubeTexture, length, max, mix, positionGeometry, sin, uniform, uv, vec2, vec3, vec4 } = modules.tsl;
  const orientation = uniform(new Matrix3());
  const aspect = uniform(1);
  const planet = uniform(1);
  const perspective = uniform(0);
  const slope = uniform(1);
  const opacity = uniform(1);
  const point = uv().mul(2).sub(1).mul(vec2(aspect, 1));
  const radius = length(point);
  const angle = mix(atan(radius.mul(planet)).mul(2), atan(radius.mul(slope)), perspective);
  const ray = vec3(point.mul(sin(angle).div(max(radius, 0.000001))), cos(angle).negate());
  const material = new modules.three.NodeMaterial();
  material.setValues({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  material.vertexNode = vec4(positionGeometry.xy.mul(2), 0, 1);
  material.fragmentNode = vec4(cubeTexture(cube, orientation.mul(ray)).rgb, opacity);
  return { material, uniforms: { orientation, aspect, planet, perspective, slope, opacity } };
}

function captureWebGL(renderer: WebGLRenderer, cube: CubeCamera, scene: Scene) {
  const target = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const mip = renderer.getActiveMipmapLevel();
  const viewport = renderer.getViewport(new Vector4());
  const scissor = renderer.getScissor(new Vector4());
  const scissorTest = renderer.getScissorTest();
  const autoClear = renderer.autoClear;
  const xr = renderer.xr.enabled;
  try {
    renderer.autoClear = true;
    renderer.setScissorTest(false);
    cube.update(renderer, scene);
  } finally {
    renderer.setRenderTarget(target, face, mip);
    if (!target) {
      renderer.setViewport(viewport);
      renderer.setScissor(scissor);
    }
    renderer.setScissorTest(scissorTest);
    renderer.autoClear = autoClear;
    renderer.xr.enabled = xr;
  }
}

function captureSurface(
  roots: readonly Object3D[],
  camera: PerspectiveCamera,
  gl: WebGLRenderer,
  gpu: WebGPUFramePasses | undefined,
  resolution: number,
) {
  const capture = new Scene();
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverseVisible((object) => {
      if (!(object instanceof Mesh)) return;
      const mesh = new Mesh(object.geometry, object.material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(object.matrixWorld);
      mesh.renderOrder = object.renderOrder;
      capture.add(mesh);
    });
  }
  if (!capture.children.length) return null;

  const target = gpu ? new gpu.modules.three.CubeRenderTarget(resolution) : new WebGLCubeRenderTarget(resolution);
  const cube = new CubeCamera(camera.near, camera.far, target);
  camera.getWorldPosition(cube.position);
  try {
    if (gpu) {
      withWebGPUState(gpu.renderer, () => {
        gpu.renderer.setScissorTest(false);
        gpu.renderer.autoClear = true;
        cube.update(gpu.renderer, capture);
      });
    } else {
      captureWebGL(gl, cube, capture);
    }
    const surface = gpu ? webGPUMaterial(gpu.modules, target.texture) : webGLMaterial(target.texture);
    return { surface, target };
  } catch {
    target.dispose();
    return null;
  }
}

type IntroSurface = NonNullable<ReturnType<typeof captureSurface>>["surface"];
type IntroFrame = NonNullable<ReturnType<typeof sampleLittlePlanetIntro>>;
type IntroPlayback = {
  source: LittlePlanetSource;
  frame: IntroFrame;
  startedAt: number | null;
  options: ReturnType<typeof resolveLittlePlanetIntro>;
  landing: PanoViewerState;
};

function updateSurface(
  surface: IntroSurface,
  camera: PerspectiveCamera,
  frame: IntroFrame,
  planetScale: number,
  rotation: Matrix4,
  angles: Euler,
) {
  const { uniforms } = surface;
  angles.set(MathUtils.degToRad(frame.pitch), MathUtils.degToRad(-frame.yaw), 0, "YXZ");
  uniforms.orientation.value.setFromMatrix4(rotation.makeRotationFromEuler(angles));
  uniforms.aspect.value = camera.aspect;
  // At the nadir the horizon is a circle. Size it relative to the shorter side.
  uniforms.planet.value = 1 / (0.45 * Math.min(camera.aspect, 1) * planetScale);
  uniforms.slope.value = 1 / camera.projectionMatrix.elements[5]!;
  uniforms.perspective.value = frame.perspective;
  uniforms.opacity.value = frame.opacity;
}

export function LittlePlanetIntro({
  options,
  blocked,
}: {
  options: true | PanoLittlePlanetIntroOptions;
  blocked: boolean;
}) {
  const host = useContext(LittlePlanetIntroContext);
  const progress = useContext(SceneLoadProgressContext);
  const controls = useContext(PanoramaViewContext);
  const gpu = useContext(WebGPURuntimeContext)?.passes;
  const canvas = useThree((state) => state.gl.domElement);
  const previousOpacity = useRef<string | null>(null);
  const active = useRef<IntroPlayback | null>(null);
  const detailWait = useRef<{ source: LittlePlanetSource; until: number } | null>(null);
  const angles = useRef(new Euler());
  const rotation = useRef(new Matrix4());
  const revealCanvas = useCallback(() => {
    if (previousOpacity.current === null) return;
    canvas.style.opacity = previousOpacity.current;
    previousOpacity.current = null;
  }, [canvas]);
  useLayoutEffect(() => revealCanvas, [revealCanvas]);

  useLayoutEffect(() => {
    if (blocked) host?.finish();
  }, [blocked, host]);

  useLayoutEffect(() => {
    if (!host) return;
    const media = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    const motionChanged = () => { if (media?.matches) host.finish(); };
    const contextLost = () => { if (host.isPlaying()) host.finish(); };
    media?.addEventListener("change", motionChanged);
    canvas.addEventListener("webglcontextlost", contextLost);
    motionChanged();
    return () => {
      media?.removeEventListener("change", motionChanged);
      canvas.removeEventListener("webglcontextlost", contextLost);
      if (host.isPlaying()) host.finish();
    };
  }, [canvas, host]);

  useFrame(({ camera, gl, scene, size, invalidate }) => {
    const running = active.current;
    if (!host || (!running && host.isConsumed())) {
      detailWait.current = null;
      revealCanvas();
      return;
    }
    invalidate();
    const source = running?.source ?? (host.sources.size === 1 ? host.sources.values().next().value : undefined);
    const pair = source && "pair" in source ? source.pair : undefined;
    const status = pair ? "ready" : progress?.getSnapshot().status;
    const view = controls?.current;
    const canStart = !blocked && !view?.isUserInteracting();
    let waitingForDetail = false;
    if (!running && pair && source && canStart && !pair.isDetailReady()) {
      if (detailWait.current?.source !== source) {
        detailWait.current = { source, until: performance.now() + COMPARE_DETAIL_WAIT_MS };
      }
      waitingForDetail = performance.now() < detailWait.current.until;
    }
    // Source meshes can be committed before scene readiness applies the landing
    // view. Keep those frames offscreen so the first visible panorama is the intro.
    if ((!running && source && status === "loading") || waitingForDetail) {
      if (previousOpacity.current === null) {
        previousOpacity.current = canvas.style.opacity;
        canvas.style.opacity = "0";
      }
      return;
    }
    detailWait.current = null;
    revealCanvas();
    if (!view || !isPerspectiveCamera(camera)) return;
    if (running) {
      const elapsed = running.startedAt === null ? 0 : performance.now() - running.startedAt;
      const frame = sampleLittlePlanetIntro(elapsed, running.options, running.landing);
      if (!frame || status !== "ready" || !host.sources.has(running.source)) {
        host.finish();
      } else {
        running.frame = frame;
      }
      return;
    }
    if (status === "error") {
      host.finish();
      return;
    }
    if (status !== "ready" || size.width <= 0 || size.height <= 0) return;
    const root = source && "root" in source ? source.root() : null;
    if (!source || (!root && !pair) || !canStart) {
      host.finish();
      return;
    }

    const settings = resolveLittlePlanetIntro(options);
    const landing = view.getView();
    const first = sampleLittlePlanetIntro(0, settings, landing);
    if (!first) {
      host.finish();
      return;
    }

    const renderer = gpu?.renderer ?? gl;
    const edge = Math.min(size.width, size.height) * renderer.getPixelRatio();
    // The comparison's detail textures should stay sharp as the projection zooms in.
    const resolution = Math.min(1024, getMaxTextureSize(renderer), Math.ceil(edge * (pair ? 2 : 1)));
    const playback: IntroPlayback = { source, frame: first, options: settings, landing, startedAt: null };
    // Comparison toggles each group's visibility per pass. Capture its visible
    // descendants even when the group itself is hidden between passes.
    const layers = pair
      ? [pair.before, pair.after].map((parent) => ({ parent, roots: parent.children }))
      : [{ parent: scene, roots: root ? [root] : [] }];
    const disposeLayers: (() => void)[] = [];
    for (const { parent, roots } of layers) {
      const capture = captureSurface(roots, camera, gl, gpu, resolution);
      if (!capture) {
        for (const dispose of disposeLayers) dispose();
        host.finish();
        return;
      }
      const { surface, target } = capture;
      const overlay = new Mesh(FULLSCREEN_PLANE, surface.material);
      overlay.name = "Little Planet Intro";
      overlay.frustumCulled = false;
      overlay.renderOrder = OVERLAY_RENDER_ORDER + 1;
      overlay.onBeforeRender = (_renderer, _scene, renderCamera) => {
        if (isPerspectiveCamera(renderCamera)) {
          updateSurface(surface, renderCamera, playback.frame, settings.planetScale, rotation.current, angles.current);
        }
      };
      overlay.onAfterRender = () => { playback.startedAt ??= performance.now(); };
      parent.add(overlay);
      disposeLayers.push(() => {
        parent.remove(overlay);
        overlay.material.dispose();
        target.dispose();
      });
    }
    active.current = playback;
    host.start(() => {
      active.current = null;
      for (const dispose of disposeLayers) dispose();
    });
  });

  return null;
}
