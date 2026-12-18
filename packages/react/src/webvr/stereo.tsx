import { WebGPURuntimeContext } from "../pano-renderer";
import { WebGPUStereo } from "./webgpu-stereo";
import type { WebGPURenderer } from "three/webgpu";
import { stereoLensMappingGlsl, stereoLensMaskFragmentShader } from "./lens-mask";
import { renderSpatialEye } from "../spatial/render-layer";
import { useFrame, useThree } from "@react-three/fiber";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  MathUtils,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  StereoCamera,
  Vector2,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { WebVRRuntimeContext } from "./host";
import { STEREO_CAMERA_FRAME_PRIORITY } from "../frame-priority";
import {
  computeStereoLensCenters,
  computeStereoCalibration,
  type StereoLensCenter,
} from "./lens-center";
import {
  panoramaStereoHalfAngle,
  panoramaStereoToeInYaw,
} from "./stereo-disparity";
import {
  clampWebVROversampling,
  computeStereoLayout,
  type StereoLayout,
} from "./stereo-layout";
import { createTileEye, createWebVRStereoView, isFallbackStereoMode, setWebVRHotspotProjection, type WebVRStereoView } from "./stereo-view";
import type { WebVRMode, WebVRProfile } from "./types";

const TOE_IN = new Matrix4();

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = `
uniform sampler2D sourceTexture;
uniform vec2 distortion;
uniform vec2 lensCenter;
varying vec2 vUv;
${stereoLensMappingGlsl}
void main() {
  vec2 sourceUv = stereoLensSourceUv(vUv, distortion, lensCenter);
  if (sourceUv.x < 0.0 || sourceUv.x > 1.0 || sourceUv.y < 0.0 || sourceUv.y > 1.0) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  } else {
    gl_FragColor = texture2D(sourceTexture, sourceUv);
  }
}
`;

type DistortionResources = {
  camera: OrthographicCamera;
  geometry: PlaneGeometry;
  material: ShaderMaterial;
  mesh: Mesh;
  scene: Scene;
  maskScene: Scene;
  maskMaterial: ShaderMaterial;
  target: WebGLRenderTarget;
};

function createDistortionResources(samples: number): DistortionResources {
  const target = new WebGLRenderTarget(1, 1, {
    depthBuffer: true,
    stencilBuffer: false,
    samples,
  });
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    fragmentShader,
    uniforms: {
      distortion: { value: new Vector2() },
      lensCenter: { value: new Vector2() },
      sourceTexture: { value: target.texture },
    },
    vertexShader,
  });
  const mesh = new Mesh(geometry, material);
  const scene = new Scene();
  scene.add(mesh);
  const maskMaterial = new ShaderMaterial({
    vertexShader, fragmentShader: stereoLensMaskFragmentShader,
    uniforms: material.uniforms, depthTest: false, depthWrite: false,
  });
  const maskScene = new Scene();
  maskScene.add(new Mesh(geometry, maskMaterial));
  return {
    maskScene, maskMaterial,
    camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1),
    geometry,
    material,
    mesh,
    scene,
    target,
  };
}

type StereoSyncResult = {
  layout: StereoLayout;
  centers: ReturnType<typeof computeStereoLensCenters>;
};

const stereoSyncCache = new WeakMap<WebVRStereoView, { key: string; result: StereoSyncResult }>();

function stereoSyncKey(
  camera: PerspectiveCamera,
  profile: WebVRProfile,
  screensize: number | "auto",
  oversampling: number,
  size: Vector2,
  pixelRatio: number,
): string {
  return [
    size.x,
    size.y,
    pixelRatio,
    oversampling,
    screensize,
    profile.id ?? "",
    profile.fov,
    profile.ipdMm,
    profile.screenToLensMm ?? "",
    profile.trayDistanceMm ?? "",
    profile.k1,
    profile.k2,
    camera.aspect,
    camera.near,
    camera.far,
    camera.zoom,
    camera.focus,
    camera.coordinateSystem,
    (camera as PerspectiveCamera & { reversedDepth?: boolean }).reversedDepth ? 1 : 0,
    camera.matrixWorld.elements.join(","),
  ].join("|");
}

/**
 * Shift the principal point onto the lens center without rebuilding the
 * frustum. setViewOffset() would replace the stereo projection with the eye
 * camera's default 50° frustum and point the axis the wrong way.
 */
function writeStereoEyeProjection(
  eye: PerspectiveCamera,
  camera: PerspectiveCamera,
  xmin: number,
  xmax: number,
  center: StereoLensCenter,
  aspect: number,
): void {
  if (eye.view) eye.view.enabled = false;
  eye.fov = camera.fov;
  eye.zoom = camera.zoom;
  eye.near = camera.near;
  eye.far = camera.far;
  eye.focus = camera.focus;
  eye.aspect = aspect;
  eye.projectionMatrix.copy(camera.projectionMatrix);
  const width = xmax - xmin;
  const elements = eye.projectionMatrix.elements;
  elements[0] = (2 * camera.near) / width;
  // Positive lens-center axes point right and up. Subtracting them moves the
  // optical axis toward that edge while keeping the off-axis stereo term.
  elements[8] = (xmax + xmin) / width - center.x;
  elements[9] -= center.y;
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
}

function writeStereoEyeProjections(
  stereo: StereoCamera,
  camera: PerspectiveCamera,
  left: StereoLensCenter,
  right: StereoLensCenter,
): void {
  const near = camera.near;
  const ymax = (near * Math.tan(MathUtils.DEG2RAD * camera.fov * 0.5)) / camera.zoom;
  const eyeSepOnProjection = (stereo.eyeSep / 2) * near / camera.focus;
  const aspect = camera.aspect * stereo.aspect;
  writeStereoEyeProjection(
    stereo.cameraL,
    camera,
    -ymax * aspect + eyeSepOnProjection,
    ymax * aspect + eyeSepOnProjection,
    left,
    aspect,
  );
  writeStereoEyeProjection(
    stereo.cameraR,
    camera,
    -ymax * aspect - eyeSepOnProjection,
    ymax * aspect - eyeSepOnProjection,
    right,
    aspect,
  );
}

export function syncStereoCameras(
  stereoView: WebVRStereoView,
  camera: PerspectiveCamera,
  profile: WebVRProfile,
  screensize: number | "auto",
  oversampling: number,
  size: Vector2,
  gl: Pick<WebGLRenderer | WebGPURenderer, "getSize" | "getPixelRatio">,
): StereoSyncResult {
  gl.getSize(size);
  const pixelRatio = gl.getPixelRatio();
  const layout = computeStereoLayout(
    size.x,
    size.y,
    pixelRatio,
    oversampling,
  );
  const displayAspect = layout.fullWidth / layout.fullHeight;
  const { fov, centers } = computeStereoCalibration(profile, screensize, displayAspect);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const key = stereoSyncKey(camera, profile, screensize, oversampling, size, pixelRatio);
  const cached = stereoSyncCache.get(stereoView);
  if (cached?.key === key) return cached.result;
  const { stereo } = stereoView;
  stereo.aspect = layout.stereoAspect;
  // Toe-in applies to the whole view. Eye separation adds distance-dependent
  // disparity for nearby objects while barely shifting the panorama shell.
  stereo.eyeSep = profile.ipdMm / 1000;
  stereo.cameraL.coordinateSystem = camera.coordinateSystem;
  stereo.cameraR.coordinateSystem = camera.coordinateSystem;
  stereo.update(camera);
  const halfAngle = panoramaStereoHalfAngle(profile.ipdMm);
  TOE_IN.makeRotationY(panoramaStereoToeInYaw("left", halfAngle));
  stereo.cameraL.matrix.multiply(TOE_IN);
  stereo.cameraL.matrixWorldNeedsUpdate = true;
  TOE_IN.makeRotationY(panoramaStereoToeInYaw("right", halfAngle));
  stereo.cameraR.matrix.multiply(TOE_IN);
  stereo.cameraR.matrixWorldNeedsUpdate = true;

  writeStereoEyeProjections(stereo, camera, centers.left, centers.right);
  stereo.cameraL.userData.panoStereoEye = 0;
  stereo.cameraR.userData.panoStereoEye = 1;
  const { hotspotView } = stereoView;
  if (setWebVRHotspotProjection(hotspotView, camera, [
    stereo.cameraL.projectionMatrix, stereo.cameraR.projectionMatrix,
  ])) {
    const displayHeight = layout.fullHeight * pixelRatio;
    hotspotView.renderHeight = profile.k1 || profile.k2
      ? Math.max(displayHeight, layout.renderTargetHeight)
      : displayHeight;
    // The source camera can be parented. Keep the layout camera in world space.
    const layoutCamera = hotspotView.camera;
    camera.matrixWorld.decompose(
      layoutCamera.position, layoutCamera.quaternion, layoutCamera.scale,
    );
    layoutCamera.updateMatrixWorld();
  }
  stereo.cameraL.updateMatrixWorld(true);
  stereo.cameraR.updateMatrixWorld(true);
  const distorted = Boolean(profile.k1 || profile.k2);
  for (const [i, eye] of [stereo.cameraL, stereo.cameraR].entries()) {
    const sample = hotspotView.tileEyes[i] ??= createTileEye();
    sample.projection.copy(eye.projectionMatrix);
    sample.world.copy(eye.matrixWorld);
    sample.width = distorted ? layout.renderTargetWidth : (i === 0 ? layout.left.width : layout.right.width) * pixelRatio;
    sample.height = distorted ? layout.renderTargetHeight : layout.fullHeight * pixelRatio;
  }
  const result = { layout, centers };
  stereoSyncCache.set(stereoView, { key, result });
  return result;
}

type StereoProps = {
  mode: WebVRMode | null;
  oversampling?: number;
  profile: WebVRProfile;
  screensize: number | "auto";
};

export function WebVRStereoRenderer(props: StereoProps) {
  const gpu = useContext(WebGPURuntimeContext)?.passes;
  const runtime = useContext(WebVRRuntimeContext);
  const camera = useThree((state) => state.camera);
  const active = Boolean(gpu && runtime && isFallbackStereoMode(props.mode));
  const options = useRef({ profile: props.profile, screensize: props.screensize, oversampling: props.oversampling ?? 1 });
  options.current = { profile: props.profile, screensize: props.screensize, oversampling: props.oversampling ?? 1 };
  const size = useRef(new Vector2());
  useLayoutEffect(() => {
    if (!active || !runtime || !(camera instanceof PerspectiveCamera)) return;
    const fov = camera.fov;
    runtime.stereoView.active = true;
    return () => {
      runtime.stereoView.active = false;
      runtime.stereoView.hotspotView.projectionScaleY = null;
      runtime.stereoView.hotspotView.poseValid = false;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    };
  }, [active, camera, runtime]);
  useFrame(() => {
    if (!active || !gpu || !runtime || !(camera instanceof PerspectiveCamera)) return;
    syncStereoCameras(runtime.stereoView, camera, options.current.profile, options.current.screensize,
      options.current.oversampling, size.current, gpu.renderer);
  }, STEREO_CAMERA_FRAME_PRIORITY);
  if (!gpu) return <WebGLStereo {...props} />;
  return active && runtime ? <WebGPUStereo passes={gpu} stereoView={runtime.stereoView} options={options} /> : null;
}

function WebGLStereo({
  mode,
  oversampling = 1,
  profile,
  screensize,
}: {
  mode: WebVRMode | null;
  oversampling?: number;
  profile: WebVRProfile;
  screensize: number | "auto";
}) {
  const { camera, gl } = useThree();
  const runtime = useContext(WebVRRuntimeContext);
  const fallbackView = useMemo(createWebVRStereoView, []);
  const stereoView = runtime?.stereoView ?? fallbackView;
  const stereoViewRef = useRef(stereoView);
  stereoViewRef.current = stereoView;
  const resources = useMemo(() => createDistortionResources(
    gl.getContextAttributes()?.antialias ? Math.min(4, gl.capabilities.maxSamples) : 0,
  ), [gl]);
  const sizeRef = useRef(new Vector2());
  const viewportRef = useRef(new Vector4());
  const scissorRef = useRef(new Vector4());
  const originalFovRef = useRef<number | null>(null);
  const stereoActiveRef = useRef(false);
  const profileRef = useRef(profile);
  const screensizeRef = useRef(screensize);
  const oversamplingRef = useRef(clampWebVROversampling(oversampling));
  profileRef.current = profile;
  screensizeRef.current = screensize;
  oversamplingRef.current = clampWebVROversampling(oversampling);

  useEffect(
    () => () => {
      resources.geometry.dispose();
      resources.material.dispose();
      resources.maskMaterial.dispose();
      resources.target.dispose();
    },
    [resources],
  );

  useEffect(() => {
    const originalRender = gl.render.bind(gl);
    gl.render = (sceneToRender, cameraToRender) => {
      if (
        !stereoActiveRef.current ||
        !(cameraToRender instanceof PerspectiveCamera)
      ) {
        originalRender(sceneToRender, cameraToRender);
        return;
      }

      const currentProfile = profileRef.current;
      const currentScreensize = screensizeRef.current;
      if (originalFovRef.current === null) {
        originalFovRef.current = cameraToRender.fov;
      }
      const view = stereoViewRef.current;
      const { layout, centers } = syncStereoCameras(
        view,
        cameraToRender,
        currentProfile,
        currentScreensize,
        oversamplingRef.current,
        sizeRef.current,
        gl,
      );

      const hasDistortion =
        currentProfile.k1 !== 0 || currentProfile.k2 !== 0;
      const previousTarget = gl.getRenderTarget();
      const previousAutoClear = gl.autoClear;
      const previousScissorTest = gl.getScissorTest();
      gl.getViewport(viewportRef.current);
      gl.getScissor(scissorRef.current);
      gl.autoClear = true;
      gl.setScissorTest(true);

      const renderEye = (
        eyeCamera: StereoCamera["cameraL"],
        eye: StereoLayout["left"],
        center: StereoLensCenter,
      ) => {
        renderSpatialEye(gl, eyeCamera, () => {
        if (hasDistortion) {
          if (
            resources.target.width !== layout.renderTargetWidth ||
            resources.target.height !== layout.renderTargetHeight
          ) {
            resources.target.setSize(
              layout.renderTargetWidth,
              layout.renderTargetHeight,
            );
          }
          // setRenderTarget already applies the target's physical viewport;
          // do not call setViewport with physical sizes (pixelRatio would
          // multiply again).
          gl.setRenderTarget(resources.target);
          originalRender(sceneToRender, eyeCamera);

          gl.setRenderTarget(null);
          gl.setViewport(eye.offsetX, 0, eye.width, eye.height);
          gl.setScissor(eye.offsetX, 0, eye.width, eye.height);
          resources.material.uniforms.distortion?.value.set(
            currentProfile.k1,
            currentProfile.k2,
          );
          resources.material.uniforms.lensCenter?.value.set(center.x, center.y);
          originalRender(resources.scene, resources.camera);
        } else {
          gl.setRenderTarget(null);
          gl.setViewport(eye.offsetX, 0, eye.width, eye.height);
          gl.setScissor(eye.offsetX, 0, eye.width, eye.height);
          originalRender(sceneToRender, eyeCamera);
        }
        }, () => originalRender(sceneToRender, eyeCamera), () => {
          if (hasDistortion) originalRender(resources.maskScene, resources.camera);
        });
      };

      renderEye(view.stereo.cameraL, layout.left, centers.left);
      renderEye(view.stereo.cameraR, layout.right, centers.right);

      gl.setRenderTarget(previousTarget);
      gl.setViewport(viewportRef.current);
      gl.setScissor(scissorRef.current);
      gl.setScissorTest(previousScissorTest);
      gl.autoClear = previousAutoClear;
    };
    return () => {
      gl.render = originalRender;
    };
  }, [gl, resources]);

  useEffect(
    () => () => {
      if (runtime) {
        runtime.stereoView.active = false;
      }
    },
    [runtime],
  );

  useFrame(() => {
    const fallback = isFallbackStereoMode(mode);
    stereoActiveRef.current = fallback;
    if (runtime) {
      runtime.stereoView.active = fallback;
      if (!fallback) {
        runtime.stereoView.hotspotView.projectionScaleY = null;
        runtime.stereoView.hotspotView.poseValid = false;
      }
    }
    if (fallback && camera instanceof PerspectiveCamera) {
      originalFovRef.current ??= camera.fov;
      syncStereoCameras(
        stereoViewRef.current,
        camera,
        profileRef.current,
        screensizeRef.current,
        oversamplingRef.current,
        sizeRef.current,
        gl,
      );
      return;
    }
    if (
      originalFovRef.current !== null &&
      camera instanceof PerspectiveCamera
    ) {
      camera.fov = originalFovRef.current;
      camera.updateProjectionMatrix();
      originalFovRef.current = null;
    }
  }, STEREO_CAMERA_FRAME_PRIORITY);

  return null;
}
