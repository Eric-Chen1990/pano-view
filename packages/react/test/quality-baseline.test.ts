import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  SRGBColorSpace,
  Texture,
} from "three";
import { configureMipmappedTexture, mipmappedTextureBytes } from "../src/tile/texture-manager";
import { createWebGPUTarget } from "../src/webgpu-frame";
import { NATURAL_PANO_LOOK, resolvePanoColorAdjustments } from "../src/pano-filter/adjustments";
import { devicePerformance } from "../src/performance/device";

test("mipmapped panorama tiles stay in sRGB with anisotropic filtering", () => {
  const texture = new Texture();
  configureMipmappedTexture(texture, 8);
  assert.equal(texture.colorSpace, SRGBColorSpace);
  assert.equal(texture.magFilter, LinearFilter);
  assert.equal(texture.minFilter, LinearMipmapLinearFilter);
  assert.equal(texture.generateMipmaps, true);
  assert.equal(texture.anisotropy, 8);
  assert.equal(mipmappedTextureBytes(512, 512), Math.ceil(512 * 512 * 4 * 4 / 3));
  texture.dispose();
});

test("WebGPU offscreen targets use the linear working color space", () => {
  const target = createWebGPUTarget(false);
  assert.equal(target.texture.colorSpace, LinearSRGBColorSpace);
  assert.equal(target.texture.generateMipmaps, false);
  assert.equal(target.texture.minFilter, LinearFilter);
  assert.equal(target.texture.magFilter, LinearFilter);
  target.dispose();
});

test("device texture budgets remain the mobile-safe defaults", () => {
  const constrained = devicePerformance({
    hardwareConcurrency: 4,
    deviceMemory: 4,
  });
  const standard = devicePerformance({
    hardwareConcurrency: 6,
    deviceMemory: 8,
  });
  const strong = devicePerformance({
    hardwareConcurrency: 8,
    deviceMemory: 8,
  });
  assert.equal(constrained.tileBytes, 96 * 1024 * 1024);
  assert.equal(standard.tileBytes, 128 * 1024 * 1024);
  assert.equal(strong.tileBytes, 256 * 1024 * 1024);
});

test("natural look resolves without changing exposure, saturation, or contrast", () => {
  assert.deepEqual(resolvePanoColorAdjustments(NATURAL_PANO_LOOK), { ...NATURAL_PANO_LOOK, sharpen: 0, blur: 0 });
  assert.equal(NATURAL_PANO_LOOK.clarity > 0 && NATURAL_PANO_LOOK.clarity <= 0.1, true);
});
