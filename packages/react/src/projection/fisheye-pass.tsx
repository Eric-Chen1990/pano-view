import { useFrame, useThree } from "@react-three/fiber";
import { useContext, useEffect, useRef } from "react";
import {
  CubeCamera,
  Euler,
  MathUtils,
  Matrix3,
  Matrix4,
  Group,
  Mesh,
  Scene,
  ShaderMaterial,
  WebGLCubeRenderTarget,
  type Camera,
  type CubeTexture,
  type Object3D,
  type PerspectiveCamera,
  type WebGLRenderer,
} from "three";
import { PanoramaViewContext } from "../panorama-view-runtime";
import { WebGPURuntimeContext } from "../pano-renderer";
import { getMaxTextureSize } from "../renderer-capabilities";
import { FULLSCREEN_PLANE, isPerspectiveCamera, OVERLAY_RENDER_ORDER } from "../scene-transitions/overlay-utils";
import { withWebGPUState, type WebGPUFramePasses, type WebGPUShaderModules } from "../webgpu-frame";
import { WebVRRuntimeContext } from "../webvr/host";
import { PanoramaProjectionContext } from "./host";

function createUniforms() {
  return {
    orientation: { value: new Matrix3() },
    aspect: { value: 1 },
    fov: { value: 75 },
    strength: { value: 1 },
  };
}

function webGLMaterial(cube: CubeTexture) {
  const uniforms = createUniforms();
  const material = new ShaderMaterial({
    uniforms: { ...uniforms, panoCube: { value: cube } },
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
      uniform float aspect, fov, strength;
      void main() {
        vec2 point = screenPoint * vec2(aspect, 1.0);
        float radius = length(point);
        float halfFov = radians(fov) * 0.5;
        float perspectiveAngle = atan(radius * tan(halfFov));
        float fisheyeAngle = 2.0 * atan(radius * tan(halfFov * 0.5));
        float angle = mix(perspectiveAngle, fisheyeAngle, strength);
        float sine = radius > 0.000001 ? sin(angle) / radius : 0.0;
        vec3 ray = vec3(point * sine, -cos(angle));
        gl_FragColor = vec4(textureCube(panoCube, orientation * ray).rgb, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  return { material, uniforms };
}

function webGPUMaterial(modules: WebGPUShaderModules, cube: CubeTexture) {
  const { atan, cos, cubeTexture, length, max, mix, positionGeometry, sin, tan, uniform, uv, vec2, vec3, vec4 } = modules.tsl;
  const orientation = uniform(new Matrix3());
  const aspect = uniform(1);
  const fov = uniform(75);
  const strength = uniform(1);
  const point = uv().mul(2).sub(1).mul(vec2(aspect, 1));
  const radius = length(point);
  const halfFov = fov.mul(Math.PI / 360);
  const angle = mix(
    atan(radius.mul(tan(halfFov))),
    atan(radius.mul(tan(halfFov.mul(0.5)))).mul(2),
    strength,
  );
  const ray = vec3(point.mul(sin(angle).div(max(radius, 0.000001))), cos(angle).negate());
  const material = new modules.three.NodeMaterial();
  material.setValues({ depthTest: false, depthWrite: false, toneMapped: false });
  material.vertexNode = vec4(positionGeometry.xy.mul(2), 0, 1);
  material.fragmentNode = vec4(cubeTexture(cube, orientation.mul(ray)).rgb, 1);
  return { material, uniforms: { orientation, aspect, fov, strength } };
}

function captureWebGL(renderer: WebGLRenderer, cube: CubeCamera, scene: Scene) {
  const target = renderer.getRenderTarget();
  const xr = renderer.xr.enabled;
  renderer.xr.enabled = false;
  try {
    cube.update(renderer, scene);
  } finally {
    renderer.setRenderTarget(target);
    renderer.xr.enabled = xr;
  }
}

function surfaceSignature(root: Object3D): string {
  const parts: string[] = [];
  root.traverseVisible((object) => {
    if (!(object instanceof Mesh)) return;
    const material = object.material;
    const map = !Array.isArray(material) && "map" in material ? material.map : null;
    const sample = map && "offset" in map && "repeat" in map ? map : null;
    parts.push(
      object.geometry.uuid,
      sample ? `${sample.uuid}:${sample.offset.x}:${sample.offset.y}:${sample.repeat.x}:${sample.repeat.y}` : "",
    );
  });
  return parts.join("|");
}

function applySurfaceStereo(root: Object3D, renderer: WebGLRenderer, scene: Scene, camera: Camera) {
  root.traverseVisible((object) => {
    if (!(object instanceof Mesh)) return;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    if (!material) return;
    object.onBeforeRender(
      renderer,
      scene,
      camera,
      object.geometry,
      material,
      object as unknown as Group,
    );
  });
}

type Surface = ReturnType<typeof webGLMaterial> | ReturnType<typeof webGPUMaterial>;

function updateSurface(surface: Surface, camera: PerspectiveCamera, yaw: number, pitch: number, strength: number, rotation: Matrix4, angles: Euler) {
  angles.set(MathUtils.degToRad(pitch), MathUtils.degToRad(-yaw), 0, "YXZ");
  surface.uniforms.orientation.value.setFromMatrix4(rotation.makeRotationFromEuler(angles));
  surface.uniforms.aspect.value = camera.aspect;
  surface.uniforms.fov.value = camera.fov;
  surface.uniforms.strength.value = strength;
}

/** Interactive fisheye view of the registered panorama surface. Device VR keeps its own projection. */
export function FisheyePass() {
  const projection = useContext(PanoramaProjectionContext);
  const controls = useContext(PanoramaViewContext);
  const gpu = useContext(WebGPURuntimeContext)?.passes;
  const vr = useContext(WebVRRuntimeContext);
  const gl = useThree((state) => state.gl);
  const held = useRef<{ signature: string; dispose: () => void; surface: Surface } | null>(null);
  const rotation = useRef(new Matrix4());
  const angles = useRef(new Euler());
  const release = () => {
    held.current?.dispose();
    held.current = null;
  };
  useEffect(() => () => {
    held.current?.dispose();
    held.current = null;
  }, []);

  useFrame(({ camera, scene, size, invalidate }) => {
    const settings = projection?.settings.current;
    const root = projection?.surface.current ?? null;
    const deviceProjection = gl.xr.isPresenting || vr?.mode != null;
    if (!projection || !settings || settings.mode !== "fisheye" || deviceProjection || !root || !isPerspectiveCamera(camera) || size.width <= 0) {
      release();
      return;
    }
    applySurfaceStereo(root, gl, scene, camera);
    const signature = surfaceSignature(root);
    if (!signature) {
      release();
      return;
    }
    if (held.current?.signature !== signature) {
      release();
      const capture = new Scene();
      root.updateWorldMatrix(true, true);
      root.traverseVisible((object) => {
        if (!(object instanceof Mesh)) return;
        const mesh = new Mesh(object.geometry, object.material);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(object.matrixWorld);
        mesh.renderOrder = object.renderOrder;
        capture.add(mesh);
      });
      if (!capture.children.length) return;
      const renderer = gpu?.renderer ?? gl;
      const resolution = Math.min(1024, getMaxTextureSize(renderer), Math.ceil(Math.min(size.width, size.height) * renderer.getPixelRatio()));
      const target = gpu ? new gpu.modules.three.CubeRenderTarget(resolution) : new WebGLCubeRenderTarget(resolution);
      const cube = new CubeCamera(camera.near, camera.far, target);
      camera.getWorldPosition(cube.position);
      try {
        if (gpu) withWebGPUState(gpu.renderer, () => cube.update(gpu.renderer, capture));
        else captureWebGL(gl, cube, capture);
      } catch {
        target.dispose();
        return;
      }
      const surface = gpu ? webGPUMaterial(gpu.modules, target.texture) : webGLMaterial(target.texture);
      const overlay = new Mesh(FULLSCREEN_PLANE, surface.material);
      overlay.name = "Fisheye view";
      overlay.frustumCulled = false;
      overlay.renderOrder = OVERLAY_RENDER_ORDER + 2;
      overlay.raycast = () => {};
      scene.add(overlay);
      let released = false;
      held.current = {
        signature,
        surface,
        dispose: () => {
          if (released) return;
          released = true;
          scene.remove(overlay);
          overlay.material.dispose();
          target.dispose();
        },
      };
    }
    const view = controls?.current?.getView();
    if (!view || !held.current) return;
    updateSurface(held.current.surface, camera, view.yaw, view.pitch, settings.fisheye, rotation.current, angles.current);
    invalidate();
  });

  return null;
}
