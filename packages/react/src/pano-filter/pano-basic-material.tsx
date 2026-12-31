import { useThree } from "@react-three/fiber";
import type { ResolvedChromaKey } from "../../../../shared/chroma-key";
import { injectChromaKey } from "./chroma-key-shader";
import { WebGPUPanoBasicMaterial } from "./webgpu-material";
import { WebGPURuntimeContext } from "../pano-renderer";
import { useContext, useLayoutEffect, useMemo } from "react";
import {
  Matrix4,
  Vector2,
  Vector3,
  Vector4,
  type MeshBasicMaterial,
  type Side,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { markPanoClaritySource, type PanoClarityView } from "./clarity-pass";
import { PanoFilterHostContext, usePanoFilterCompare, usePanoFilterSnapshot } from "./host";
import {
  injectPanoColorAdjustmentsShader,
  injectPanoColorMatrixShader,
  injectPanoFilterShader,
  injectPanoFilterCompareShader,
} from "./shaders";
import type { PanoColorMatrix } from "./presets";
import { panoBlurSigma } from "./gaussian-blur";

export type PanoBasicMaterialProps = {
  map?: Texture | null;
  chromaKey?: ResolvedChromaKey;
  side?: Side;
  depthTest?: boolean;
  depthWrite?: boolean;
  toneMapped?: boolean;
  target?: "panorama" | "hotspot";
  alphaTest?: number;
  alphaToCoverage?: boolean;
  opacity?: number;
  transparent?: boolean;
};

const EMPTY_VIEWPORT = new Vector4(0, 0, 0, 0);
const EMPTY_TEXEL = new Vector2();

function matrixUniforms(matrix: PanoColorMatrix) {
  return {
    matrix: new Matrix4().set(
      matrix[0],
      matrix[1],
      matrix[2],
      matrix[3],
      matrix[5],
      matrix[6],
      matrix[7],
      matrix[8],
      matrix[10],
      matrix[11],
      matrix[12],
      matrix[13],
      matrix[15],
      matrix[16],
      matrix[17],
      matrix[18],
    ),
    offset: new Vector4(matrix[4], matrix[9], matrix[14], matrix[19]),
  };
}

/** Artistic presets affect panoramas; display-space matrices can also affect hotspot textures. */
export function PanoBasicMaterial({
  target = "panorama",
  ...props
}: PanoBasicMaterialProps) {
  const gpu = useContext(WebGPURuntimeContext);
  return gpu
    ? <WebGPUPanoBasicMaterial modules={gpu.passes.modules} target={target} {...props} />
    : <WebGLPanoBasicMaterial target={target} {...props} />;
}

function WebGLPanoBasicMaterial({
  target,
  chromaKey,
  ...props
}: PanoBasicMaterialProps) {
  const host = useContext(PanoFilterHostContext);
  const invalidate = useThree((state) => state.invalidate);
  const snapshot = usePanoFilterSnapshot();
  const compare = usePanoFilterCompare(snapshot) && target === "panorama";
  const preset =
    snapshot.enabled && target === "panorama" ? snapshot.preset : "none";
  const matrix =
    snapshot.enabled &&
    (target === "panorama" || snapshot.colorMatrixScope === "all")
      ? snapshot.colorMatrix
      : null;
  const hasMatrix = matrix !== null;
  const adjustments = snapshot.enabled && target === "panorama"
    ? snapshot.adjustments
    : null;
  const hasAdjustments = adjustments !== null;
  const hasChromaKey = Boolean(chromaKey);
  const keyUniform = useMemo(() => ({ value: new Vector4() }), []);
  const styleUniform = useMemo(() => ({ value: new Vector3() }), []);
  const compareUniform = useMemo(() => ({ value: 0 }), []);
  const intensityUniform = useMemo(() => ({ value: 1 }), []);
  const matrixUniform = useMemo(() => ({ value: new Matrix4() }), []);
  const offsetUniform = useMemo(() => ({ value: new Vector4() }), []);
  const adjustmentUniforms = useMemo(() => hasAdjustments ? {
    uPanoAdjustments: { value: new Vector4(0, 0, 0, 0) },
    uPanoClarityMap: { value: null as Texture | null },
    uPanoClarityViewport: { value: EMPTY_VIEWPORT },
    uPanoClarityTexel: { value: EMPTY_TEXEL },
    uPanoSharpen: { value: 0 },
    uPanoBlur: { value: 0 },
    uPanoDetailMap: { value: null as Texture | null },
    uPanoDetailViewport: { value: EMPTY_VIEWPORT },
    uPanoDetailTexel: { value: EMPTY_TEXEL },
  } : null, [hasAdjustments]);
  const onBeforeCompile = useMemo(() => {
    const compile = (shader: WebGLProgramParametersWithUniforms) => {
      if (hasChromaKey) injectChromaKey(shader, keyUniform);
      if (preset !== "none") {
        injectPanoFilterShader(shader, preset);
        shader.uniforms.uPanoFilterIntensity = intensityUniform;
        shader.uniforms.uPanoFilterStyle = styleUniform;
      }
      if (adjustmentUniforms) {
        injectPanoColorAdjustmentsShader(shader);
        Object.assign(shader.uniforms, adjustmentUniforms);
      }
      if (compare) {
        injectPanoFilterCompareShader(shader);
        shader.uniforms.uPanoFilterCompareEdge = compareUniform;
      }
      if (hasMatrix) {
        injectPanoColorMatrixShader(shader);
        shader.uniforms.uPanoColorMatrix = matrixUniform;
        shader.uniforms.uPanoColorOffset = offsetUniform;
        shader.uniforms.uPanoColorMatrixIntensity = intensityUniform;
      }
    };
    compile.toString = () => `pano-filter:${preset}:matrix:${hasMatrix}:adjustments:${hasAdjustments}:chromaKey:${hasChromaKey}:compare:${compare}`;
    return compile;
  }, [compare, compareUniform, styleUniform, hasChromaKey, keyUniform, preset, hasMatrix, hasAdjustments, intensityUniform, matrixUniform, offsetUniform, adjustmentUniforms]);
  useLayoutEffect(() => {
    if (chromaKey) keyUniform.value.set(chromaKey.cb, chromaKey.cr, chromaKey.threshold, chromaKey.smoothing);
    intensityUniform.value = snapshot.intensity;
    styleUniform.value.set(...snapshot.styleValues);
    if (matrix) {
      const values = matrixUniforms(matrix);
      matrixUniform.value = values.matrix;
      offsetUniform.value = values.offset;
    }
    if (adjustments && adjustmentUniforms) {
      adjustmentUniforms.uPanoAdjustments.value.set(
        adjustments.exposure, adjustments.saturation, adjustments.contrast, adjustments.clarity,
      );
      adjustmentUniforms.uPanoSharpen.value = adjustments.sharpen;
      adjustmentUniforms.uPanoBlur.value = Math.min(1, panoBlurSigma(adjustments.blur));
    }
    invalidate();
  }, [chromaKey, keyUniform, matrix, invalidate, snapshot.intensity, snapshot.styleValues, styleUniform, adjustments, intensityUniform, matrixUniform, offsetUniform, adjustmentUniforms]);
  const bindView = useMemo<MeshBasicMaterial["onBeforeRender"] | undefined>(() => {
    if ((!adjustmentUniforms && !compare) || !host) return undefined;
    const viewport = new Vector4();
    const matches = (view: PanoClarityView | undefined, output: PanoClarityView["output"]) =>
      view && view.output === output && view.viewport.equals(viewport) ? view : undefined;
    return (renderer, _scene, camera) => {
      renderer.getCurrentViewport(viewport);
      if (compare) compareUniform.value = viewport.x + viewport.z * host.split.get();
      if (!adjustmentUniforms) return;
      const output = renderer.getRenderTarget();
      const clarity = matches(host.clarityViews.get(camera), output);
      const detail = matches(host.detailViews.get(camera), output);
      adjustmentUniforms.uPanoClarityMap.value = clarity?.target.texture ?? null;
      adjustmentUniforms.uPanoClarityViewport.value = clarity?.viewport ?? EMPTY_VIEWPORT;
      adjustmentUniforms.uPanoClarityTexel.value = clarity?.texel ?? EMPTY_TEXEL;
      adjustmentUniforms.uPanoDetailMap.value = detail?.target.texture ?? null;
      adjustmentUniforms.uPanoDetailViewport.value = detail?.viewport ?? EMPTY_VIEWPORT;
      adjustmentUniforms.uPanoDetailTexel.value = detail?.texel ?? EMPTY_TEXEL;
    };
  }, [host, adjustmentUniforms, compare, compareUniform]);
  return (
    <meshBasicMaterial
      key={`${preset}:${hasMatrix}:${hasAdjustments}:${hasChromaKey}:compare:${compare}`}
      toneMapped={false}
      {...props}
      ref={target === "panorama" ? markPanoClaritySource : undefined}
      onBeforeCompile={onBeforeCompile}
      onBeforeRender={bindView}
    />
  );
}
