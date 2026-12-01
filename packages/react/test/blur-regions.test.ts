import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPanoProject, parsePanoProject } from "../src/data";
import { blurRegionAt, compileBlurGeometry, direction, leveledBlurPosition, shapeRay, sourceBlurPosition } from "../src/blur/geometry";
import type { PanoBlurRegion } from "../src/blur/regions";

const rectangle = {
  id: "license", type: "rectangle", strength: "high",
  center: { yaw: 179, pitch: 2 }, width: 12, height: 6, rotation: 10,
} satisfies PanoBlurRegion;
const brush = {
  id: "stroke", type: "brush", strength: "medium",
  path: [{ yaw: -179, pitch: 5 }, { yaw: 179, pitch: 5 }], radius: 1,
} satisfies PanoBlurRegion;
const definition = {
  schemaVersion: 1,
  scenes: [{ id: "room", source: { viewerConfig: {
    type: "tile", multires: { tileSize: 512, levels: [512] },
    urlTemplate: "tiles/%s/l%l/%v_%h.webp", previewUrl: "preview.webp",
    previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
  } }, blurRegions: [rectangle, brush] }],
};

test("saved blur regions round-trip through the project loader", async () => {
  const parsed = parsePanoProject(JSON.parse(JSON.stringify(definition)));
  assert.deepEqual(parsed.scenes[0]!.blurRegions, [rectangle, brush]);
  const loaded = await loadPanoProject(parsed, { baseUrl: "https://example.test/" });
  assert.deepEqual(loaded.scenes[0]!.scene.blurRegions, [rectangle, brush]);
  assert.throws(() => parsePanoProject({ ...definition, scenes: [
    { ...definition.scenes[0], blurRegions: [rectangle, rectangle] },
  ] }), /duplicate blur region ID/);
  assert.throws(() => parsePanoProject({ ...definition, scenes: [
    { ...definition.scenes[0], blurRegions: [{ ...brush, path: [] }] },
  ] }), /expected at least one point/);
});

test("direction transforms preserve a region through horizon correction and yaw offset", () => {
  const correction = { pitch: 18, roll: -12 };
  const original = rectangle.center;
  const viewer = leveledBlurPosition(original, correction, 37);
  assert.ok(direction(sourceBlurPosition(viewer, correction, 37)).distanceTo(direction(original)) < 1e-9);
  assert.ok(Math.abs(direction(original).angleTo(shapeRay(rectangle, 1, 0)) * 180 / Math.PI - 6) < 1e-9);
});

test("cubemap mask geometry stays on both faces of a seam", () => {
  const mask = compileBlurGeometry([{ ...rectangle, center: { yaw: 45, pitch: 0 } }], true);
  const xyz = mask.getAttribute("position");
  const faces = new Set();
  assert.ok(xyz.count > 0);
  for (let i = 0; i < xyz.count; i += 3) {
    const onRight = [i, i + 1, i + 2].every((j) => Math.abs(xyz.getX(j) - 999) < 0.001);
    const onFront = [i, i + 1, i + 2].every((j) => Math.abs(xyz.getZ(j) + 999) < 0.001);
    assert.ok(onRight || onFront);
    if (onRight) faces.add("right");
    if (onFront) faces.add("front");
  }
  assert.equal(faces.size, 2);
  mask.dispose();
});

test("brush uses the short arc across the longitude seam", () => {
  const mask = compileBlurGeometry([brush], false);
  const xyz = mask.getAttribute("position");
  assert.ok(xyz.count > 0);
  for (let i = 0; i < xyz.count; i++) assert.ok(xyz.getZ(i) > 980);
  mask.dispose();
});

test("context hit testing follows curved brush strokes and gives priority to the visible region", () => {
  assert.equal(blurRegionAt([brush], { yaw: -180, pitch: 5 })?.id, brush.id);
  assert.equal(blurRegionAt([brush], { yaw: -180, pitch: 7 }), undefined);
  assert.equal(blurRegionAt([rectangle, brush], { yaw: -180, pitch: 4.5 })?.id, rectangle.id);
  const ellipse = { ...rectangle, id: "face", type: "ellipse", rotation: 0 } as const;
  assert.equal(blurRegionAt([ellipse], ellipse.center)?.id, ellipse.id);
  assert.equal(blurRegionAt([ellipse], { yaw: -175.1, pitch: 4.9 }), undefined);
});
