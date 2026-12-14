import assert from "node:assert/strict";
import { test } from "node:test";
import { MathUtils, PerspectiveCamera, Vector2, WebGPUCoordinateSystem } from "three";
import { syncStereoCameras } from "../src/webvr/stereo";
import { computeStereoCalibration } from "../src/webvr/lens-center";
import { WEBVR_PROFILES } from "../src/webvr/profiles";
import { createWebVRStereoView } from "../src/webvr/stereo-view";

function renderer(width: number, height: number, pixelRatio = 1) {
  return {
    getSize: (target: Vector2) => target.set(width, height),
    getPixelRatio: () => pixelRatio,
  };
}

function verticalFov(camera: PerspectiveCamera): number {
  return MathUtils.radToDeg(2 * Math.atan(1 / camera.projectionMatrix.elements[5]!));
}

test("fallback stereo keeps the calibrated field of view on both eyes", () => {
  const camera = new PerspectiveCamera(50, 2, 0.25, 480);
  const view = createWebVRStereoView();
  syncStereoCameras(view, camera, WEBVR_PROFILES.none, "auto", 1, new Vector2(), renderer(1000, 500));
  for (const eye of [view.stereo.cameraL, view.stereo.cameraR]) {
    assert.ok(Math.abs(verticalFov(eye) - 80) < 0.05, `expected 80°, got ${verticalFov(eye)}`);
    assert.equal(eye.projectionMatrix.elements[10], camera.projectionMatrix.elements[10]);
    assert.equal(eye.projectionMatrix.elements[14], camera.projectionMatrix.elements[14]);
  }

  const cardboard = new PerspectiveCamera(50, 2, 0.1, 2000);
  const cardboardView = createWebVRStereoView();
  syncStereoCameras(
    cardboardView, cardboard, WEBVR_PROFILES["cardboard-v2"], "auto", 1, new Vector2(), renderer(1000, 500),
  );
  assert.ok(Math.abs(verticalFov(cardboardView.stereo.cameraL) - 90) < 0.05);

  const sized = new PerspectiveCamera(50, 2, 0.1, 2000);
  const sizedView = createWebVRStereoView();
  const expected = computeStereoCalibration(WEBVR_PROFILES["cardboard-v2"], 6.5, 2);
  syncStereoCameras(sizedView, sized, WEBVR_PROFILES["cardboard-v2"], 6.5, 1, new Vector2(), renderer(1000, 500));
  assert.notEqual(expected.fov, 50);
  assert.ok(Math.abs(verticalFov(sizedView.stereo.cameraL) - expected.fov) < 0.05);
  assert.ok(Math.abs(verticalFov(sizedView.stereo.cameraR) - expected.fov) < 0.05);
});

test("lens center offset moves the optical axis toward the lens and keeps eye separation", () => {
  const profile = { ...WEBVR_PROFILES["cardboard-v1"], k1: 0, k2: 0 };
  const { centers } = computeStereoCalibration(profile, 5.5, 2);
  assert.ok(centers.left.y > 0);
  assert.ok(centers.left.x > 0);
  const camera = new PerspectiveCamera(75, 2, 0.1, 2000);
  const view = createWebVRStereoView();
  syncStereoCameras(view, camera, profile, 5.5, 1, new Vector2(), renderer(1000, 500));
  const left = view.stereo.cameraL.projectionMatrix.elements;
  const right = view.stereo.cameraR.projectionMatrix.elements;
  assert.ok(Math.abs(-left[9]! - centers.left.y) < 1e-6);
  assert.ok(Math.abs(-right[9]! - centers.right.y) < 1e-6);
  const leftStereo = -left[8]! - centers.left.x;
  const rightStereo = -right[8]! - centers.right.x;
  assert.ok(Math.abs(leftStereo + rightStereo) < 1e-6);
  assert.ok(Math.abs(leftStereo) > 1e-4);
});

test("stereo projection is stable across repeated syncs and both renderer coordinate systems", () => {
  const profile = WEBVR_PROFILES["cardboard-v1"];
  const camera = new PerspectiveCamera(60, 2, 0.1, 2000);
  const view = createWebVRStereoView();
  const gl = renderer(800, 400);
  const first = syncStereoCameras(view, camera, profile, 5.5, 1, new Vector2(), gl);
  const shift = view.stereo.cameraL.projectionMatrix.elements[9];
  const second = syncStereoCameras(view, camera, profile, 5.5, 1, new Vector2(), gl);
  assert.equal(first.layout, second.layout);
  assert.equal(first.centers, second.centers);
  assert.equal(view.stereo.cameraL.projectionMatrix.elements[9], shift);

  camera.rotateY(0.4);
  camera.updateMatrixWorld();
  const moved = syncStereoCameras(view, camera, profile, 5.5, 1, new Vector2(), gl);
  assert.notEqual(moved.layout, second.layout);
  assert.equal(view.stereo.cameraL.projectionMatrix.elements[9], shift);

  const gpuCamera = new PerspectiveCamera(60, 2, 0.2, 300);
  gpuCamera.coordinateSystem = WebGPUCoordinateSystem;
  const gpuView = createWebVRStereoView();
  syncStereoCameras(gpuView, gpuCamera, WEBVR_PROFILES.none, "auto", 1, new Vector2(), gl);
  const eye = gpuView.stereo.cameraL;
  assert.ok(Math.abs(verticalFov(eye) - 80) < 0.05);
  assert.equal(eye.projectionMatrix.elements[10], gpuCamera.projectionMatrix.elements[10]);
  assert.equal(eye.coordinateSystem, WebGPUCoordinateSystem);
});
