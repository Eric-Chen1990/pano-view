import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { applyArchitecturalProjection, commitViewProjection } from "../src/projection/architectural";
import { fisheyeDirection, fisheyeNdc } from "../../../shared/view-projection";
import {
  equirectStereoTransform,
  sphereTileStereoTransform,
} from "../../../shared/stereo-frame";
import {
  applyEquirectStereo,
  applySphereTileStereo,
} from "../src/projection/stereo-texture";
import { Texture, Vector2 } from "three";

test("architectural projection keeps the view center and vertical lines", () => {
  const camera = new PerspectiveCamera(70, 1.5, 0.1, 2000);
  applyArchitecturalProjection(camera, { yaw: 25, pitch: 32, fov: 70 }, 0, 1);
  const center = new Vector3(0, 0, -1).unproject(camera).normalize();
  const pitch = Math.asin(center.y) * 180 / Math.PI;
  const yaw = Math.atan2(center.x, -center.z) * 180 / Math.PI;
  assert.ok(Math.abs(pitch - 32) < 0.05, `pitch ${pitch}`);
  assert.ok(Math.abs(yaw - 25) < 0.05, `yaw ${yaw}`);
  const high = new Vector3(4, 8, -20).project(camera);
  const low = new Vector3(4, -8, -20).project(camera);
  assert.ok(Math.abs(high.x - low.x) < 1e-4);
  applyArchitecturalProjection(camera, { yaw: 0, pitch: 0, fov: 70 }, 0, 0);
  assert.equal(camera.projectionMatrix.elements[9], 0);
});

test("returning to perspective clears the architectural offset when fov does not change", () => {
  const camera = new PerspectiveCamera(70, 1.5, 0.1, 2000);
  const view = { yaw: 25, pitch: 32, fov: 70 };
  commitViewProjection(camera, view, 0, 1);
  assert.notEqual(camera.projectionMatrix.elements[9], 0);
  commitViewProjection(camera, view, 0, 0);
  assert.equal(camera.projectionMatrix.elements[9], 0);
  const center = new Vector3(0, 0, -1).unproject(camera).normalize();
  const pitch = Math.asin(center.y) * 180 / Math.PI;
  const yaw = Math.atan2(center.x, -center.z) * 180 / Math.PI;
  assert.ok(Math.abs(pitch - 32) < 0.05, `pitch ${pitch}`);
  assert.ok(Math.abs(yaw - 25) < 0.05, `yaw ${yaw}`);
});

test("fisheye projection is reversible around the view center", () => {
  for (const ndc of [{ x: 0, y: 0 }, { x: 0.4, y: -0.2 }, { x: -0.7, y: 0.5 }]) {
    const direction = fisheyeDirection(ndc.x, ndc.y, 1.6, 80, 0.75);
    const back = fisheyeNdc(direction, 1.6, 80, 0.75);
    assert.ok(back);
    assert.ok(Math.abs(back.x - ndc.x) < 1e-4);
    assert.ok(Math.abs(back.y - ndc.y) < 1e-4);
  }
  assert.ok(fisheyeDirection(0, 0, 1, 80, 1).z < 0);
});

test("packed stereo eyes sample separate halves and keep the equirectangular mirror", () => {
  const left = equirectStereoTransform({ packing: "sbs", firstEye: "left" }, 0);
  const right = equirectStereoTransform({ packing: "sbs", firstEye: "left" }, 1);
  assert.equal(left.offsetX + left.repeatX, 0);
  assert.equal(right.offsetX + right.repeatX, 0.5);
  assert.notEqual(left.offsetX, right.offsetX);
  const top = equirectStereoTransform({ packing: "tb", firstEye: "left" }, 0);
  const bottom = equirectStereoTransform({ packing: "tb", firstEye: "left" }, 1);
  assert.equal(top.offsetY, 0.5);
  assert.equal(bottom.offsetY, 0);
  assert.equal(top.repeatX, -1);
});

test("sphere tile stereo keeps packed eyes without mirroring each tile", () => {
  const left = sphereTileStereoTransform({ packing: "sbs", firstEye: "left" }, 0);
  const right = sphereTileStereoTransform({ packing: "sbs", firstEye: "left" }, 1);
  assert.equal(left.offsetX, 0);
  assert.equal(left.repeatX, 0.5);
  assert.equal(right.offsetX, 0.5);
  assert.equal(right.repeatX, 0.5);
  const top = sphereTileStereoTransform({ packing: "tb", firstEye: "left" }, 0);
  const bottom = sphereTileStereoTransform({ packing: "tb", firstEye: "left" }, 1);
  assert.equal(top.offsetY, 0.5);
  assert.equal(bottom.offsetY, 0);
  assert.equal(top.repeatX, 1);

  const texture = new Texture();
  applySphereTileStereo(texture, { packing: "sbs", firstEye: "left" }, 0);
  const leftInner = new Vector2(1, 0.5).applyMatrix3(texture.matrix);
  applySphereTileStereo(texture, { packing: "sbs", firstEye: "left" }, 1);
  const rightInner = new Vector2(0, 0.5).applyMatrix3(texture.matrix);
  assert.ok(Math.abs(leftInner.x - 0.5) < 1e-6);
  assert.ok(Math.abs(rightInner.x - 0.5) < 1e-6);

  applySphereTileStereo(texture, undefined, 0);
  const restored = new Vector2(0.25, 0.5).applyMatrix3(texture.matrix);
  assert.ok(Math.abs(restored.x - 0.25) < 1e-6);
  assert.equal(texture.repeat.x, 1);
  assert.equal(texture.offset.x, 0);

  const sphere = new Texture();
  applyEquirectStereo(sphere, undefined, 0);
  const mirrored = new Vector2(0.25, 0.5).applyMatrix3(sphere.matrix);
  assert.ok(Math.abs(mirrored.x - 0.75) < 1e-6);
  texture.dispose();
  sphere.dispose();
});
