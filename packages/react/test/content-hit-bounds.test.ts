import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeContentHitBounds,
  HOTSPOT_ALPHA_CUTOFF,
  pixelInsideContentHitBounds,
} from "../src/hotspot/content-hit-bounds";

function imageData(
  width: number,
  height: number,
  paint: (set: (x: number, y: number, a: number) => void) => void,
) {
  const data = new Uint8ClampedArray(width * height * 4);
  const set = (x: number, y: number, a: number) => {
    const offset = (y * width + x) * 4;
    data[offset] = 255;
    data[offset + 1] = 255;
    data[offset + 2] = 255;
    data[offset + 3] = Math.round(a * 255);
  };
  paint(set);
  return { data, width, height };
}

test("computeContentHitBounds returns null for fully transparent images", () => {
  const image = imageData(16, 12, () => {});
  assert.equal(computeContentHitBounds(image), null);
});

test("content hit area covers transparent gaps inside the opaque bounding box", () => {
  // Two opaque islands with a transparent gap between them.
  const image = imageData(40, 20, (set) => {
    set(4, 4, 1);
    set(5, 4, 1);
    set(30, 12, 1);
    set(31, 12, 1);
  });
  const bounds = computeContentHitBounds(image, {
    minPadPx: 2,
    padFraction: 0,
  });
  assert.ok(bounds);
  // Gap between the islands is transparent under alpha mode, but inside content bounds.
  assert.equal(pixelInsideContentHitBounds(18, 8, bounds), true);
  // Outside the padded box stays cold.
  assert.equal(pixelInsideContentHitBounds(0, 0, bounds), false);
  assert.equal(pixelInsideContentHitBounds(39, 19, bounds), false);
});

test("content padding is at least eight pixels or eight percent of the box", () => {
  const image = imageData(100, 100, (set) => {
    for (let y = 40; y < 60; y += 1) {
      for (let x = 40; x < 60; x += 1) {
        set(x, y, 1);
      }
    }
  });
  const bounds = computeContentHitBounds(image);
  assert.ok(bounds);
  // 20px box → 8% is 2, so min pad 8 wins: 40-8 .. 60+8
  assert.equal(bounds.minX, 32);
  assert.equal(bounds.maxX, 68);
  assert.equal(bounds.minY, 32);
  assert.equal(bounds.maxY, 68);

  const wide = imageData(200, 40, (set) => {
    for (let y = 10; y < 30; y += 1) {
      for (let x = 20; x < 180; x += 1) {
        set(x, y, 1);
      }
    }
  });
  const wideBounds = computeContentHitBounds(wide);
  assert.ok(wideBounds);
  // 160px wide → 8% is 13, larger than 8.
  assert.equal(wideBounds.minX, 20 - 13);
  assert.equal(wideBounds.maxX, 180 + 13);
});

test("content bounds clamp to the image edges", () => {
  const image = imageData(20, 16, (set) => {
    set(0, 0, 1);
    set(19, 15, 1);
  });
  const bounds = computeContentHitBounds(image, { minPadPx: 8, padFraction: 0 });
  assert.ok(bounds);
  assert.equal(bounds.minX, 0);
  assert.equal(bounds.minY, 0);
  assert.equal(bounds.maxX, 20);
  assert.equal(bounds.maxY, 16);
});

test("alpha cutoff ignores faint texels when building content bounds", () => {
  const image = imageData(16, 16, (set) => {
    set(2, 2, HOTSPOT_ALPHA_CUTOFF - 0.01);
    set(8, 8, 1);
  });
  const bounds = computeContentHitBounds(image, {
    minPadPx: 0,
    padFraction: 0,
  });
  assert.ok(bounds);
  assert.equal(bounds.minX, 8);
  assert.equal(bounds.maxX, 9);
  assert.equal(bounds.minY, 8);
  assert.equal(bounds.maxY, 9);
});

test("resolveAlpha can treat chroma-keyed texels as empty", () => {
  const image = imageData(12, 12, (set) => {
    set(3, 3, 1);
    set(9, 9, 1);
  });
  const bounds = computeContentHitBounds(image, {
    minPadPx: 0,
    padFraction: 0,
    resolveAlpha: (_r, _g, _b, a) => (a > 0.5 ? 0 : a),
  });
  assert.equal(bounds, null);
});
