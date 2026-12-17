import assert from "node:assert/strict";
import { test } from "node:test";
import { ShaderLib, type WebGLProgramParametersWithUniforms } from "three";
import { FILTER_CATEGORIES, getFilterStyleParameters } from "../src/pano-filter/catalog";
import { createPanoFilterHost, setPanoFilterSnapshot } from "../src/pano-filter/host";
import { clarityBufferSize } from "../src/pano-filter/clarity-pass";
import {
  isPanoFilterActive,
  PANO_FILTER_PRESETS,
  resolvePanoFilterSnapshot,
} from "../src/pano-filter/presets";
import {
  injectPanoColorAdjustmentsShader,
  injectPanoColorMatrixShader,
  injectPanoFilterShader,
  injectPanoFilterCompareShader,
} from "../src/pano-filter/shaders";

test("adjustments default to neutral and normalize each finite value independently", () => {
  assert.equal(resolvePanoFilterSnapshot({}).adjustments, null);
  assert.equal(isPanoFilterActive(resolvePanoFilterSnapshot({ adjustments: {} })), false);
  const snapshot = resolvePanoFilterSnapshot({
    adjustments: { exposure: 12, saturation: -2, contrast: NaN, clarity: 0.35 },
    intensity: 0,
  });
  assert.deepEqual(snapshot.adjustments, {
    exposure: 2, saturation: -1, contrast: 0, clarity: 0.35,
  });
  assert.equal(isPanoFilterActive(snapshot), true);
  assert.equal(isPanoFilterActive({ ...snapshot, enabled: false }), false);
  assert.equal(resolvePanoFilterSnapshot({ adjustments: { exposure: Infinity } }).adjustments?.exposure, 0);
});

test("adjustments run after texture decode and before the legacy preset and matrix", () => {
  const shader = { ...ShaderLib.basic, uniforms: {} } as WebGLProgramParametersWithUniforms;
  injectPanoFilterShader(shader, "pencil");
  injectPanoColorAdjustmentsShader(shader);
  injectPanoColorMatrixShader(shader);
  const stages = [
    "#include <map_fragment>",
    "diffuseColor.rgb = applyPanoAdjustments",
    "diffuseColor.rgb = mix",
    "vec4 panoDisplayColor = sRGBTransferOETF(gl_FragColor)",
    "uPanoColorMatrix * panoDisplayColor",
    "linearToOutputTexel(sRGBTransferEOTF(panoDisplayColor))",
  ];
  let previous = -1;
  for (const stage of stages) {
    const position = shader.fragmentShader.indexOf(stage);
    assert.ok(position > previous, stage);
    previous = position;
  }
});

test("color matrices stay in display space for both screen and linear offscreen targets", () => {
  const shader = { ...ShaderLib.basic, uniforms: {} } as WebGLProgramParametersWithUniforms;
  injectPanoColorMatrixShader(shader);
  assert.equal(shader.fragmentShader.includes("#include <colorspace_fragment>"), false);
  assert.match(shader.fragmentShader, /sRGBTransferOETF\(gl_FragColor\)/);
  assert.match(shader.fragmentShader, /linearToOutputTexel\(sRGBTransferEOTF\(panoDisplayColor\)\)/);
});

test("clarity buffers are half-size and bounded per view", () => {
  assert.deepEqual(clarityBufferSize(1280, 720), [640, 360]);
  assert.deepEqual(clarityBufferSize(1, 1), [1, 1]);
  const [width, height] = clarityBufferSize(4096, 2160);
  assert.ok(width * height <= 524_288);
  assert.ok(Math.abs(width / height - 4096 / 2160) < 0.01);
});

test("every named look belongs to one category and has a WebGL implementation", () => {
  const categories = FILTER_CATEGORIES.flatMap(({ presets }) => [...presets]);
  const presets = PANO_FILTER_PRESETS.filter((name) => name !== "none");
  assert.deepEqual(categories.sort(), [...presets].sort());
  for (const preset of presets) {
    const shader = { ...ShaderLib.basic, uniforms: {} } as WebGLProgramParametersWithUniforms;
    injectPanoFilterShader(shader, preset);
    assert.match(shader.fragmentShader, /vec3 applyPanoFilter/);
    const parameters = getFilterStyleParameters(preset);
    assert.ok(parameters.length <= 3);
    assert.deepEqual(resolvePanoFilterSnapshot({ preset }).styleValues.slice(0, parameters.length),
      parameters.map(({ initial }) => initial));
  }
});

test("creative parameters use per-style defaults and clamp or round supplied values", () => {
  assert.deepEqual(resolvePanoFilterSnapshot({
    preset: "oilPainting",
    styleParams: { brushSize: -3, thickness: NaN, canvasTexture: 1.2, colorLevels: 10 },
  }).styleValues, [0, 0.5, 1]);
  assert.deepEqual(resolvePanoFilterSnapshot({
    preset: "paperCut", styleParams: { colorLevels: 7.6 },
  }).styleValues, [8, 0.5, 0]);
});

test("comparison captures the original before filter stages and restores it after the matrix", () => {
  const shader = { ...ShaderLib.basic, uniforms: {} } as WebGLProgramParametersWithUniforms;
  injectPanoFilterShader(shader, "oilPainting");
  injectPanoColorAdjustmentsShader(shader);
  injectPanoFilterCompareShader(shader);
  injectPanoColorMatrixShader(shader);
  const source = shader.fragmentShader;
  assert.ok(source.indexOf("vec4 panoOriginal = diffuseColor") < source.indexOf("diffuseColor.rgb = applyPanoAdjustments"));
  assert.ok(source.indexOf("panoDisplayColor = mix") < source.indexOf("linearToOutputTexel(panoOriginal)"));

  const host = createPanoFilterHost();
  setPanoFilterSnapshot(host, resolvePanoFilterSnapshot({ compare: true }));
  host.split.change(0.72);
  setPanoFilterSnapshot(host, resolvePanoFilterSnapshot({ compare: true, enabled: false }));
  assert.equal(host.split.get(), 0.72);
  setPanoFilterSnapshot(host, resolvePanoFilterSnapshot({ compare: false }));
  assert.equal(host.split.get(), 0.5);
});
