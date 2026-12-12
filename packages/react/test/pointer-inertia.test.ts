import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fovToZoom, recentMotionVelocity, rememberMotion, rotationBrakeDuration, rotationBrakeTravel,
  stepCoast, wheelZoomDelta, wheelZoomPrecision,
  zoomToFov, type MotionSample,
} from "../src/panorama-motion";

test("release momentum tapers after a pause and a stopped gesture has no inertia", () => {
  const samples = [{ x: 0, y: 0, at: 0 }, { x: 20, y: 0, at: 30 }];
  assert.equal(recentMotionVelocity(samples, 30, 1).x, recentMotionVelocity(samples, 46, 1).x);
  assert.ok(recentMotionVelocity(samples, 75, 1).x < recentMotionVelocity(samples, 55, 1).x);
  assert.ok(recentMotionVelocity(samples, 75, 1).x > 0);
  assert.equal(recentMotionVelocity(samples, 94, 1).x, 0);
  assert.equal(recentMotionVelocity(samples, 150, 1).x, 0);
  assert.equal(recentMotionVelocity([], 30, 1).x, 0);
});

test("mouse regrab decelerates over at most 45ms and travels at most 1.5 degrees", () => {
  for (const speed of [25, 87, 134, 540]) {
    const duration = rotationBrakeDuration(speed);
    assert.ok(duration > 0 && duration <= 0.045);
    for (const fps of [30, 60, 120, 144]) {
      let total = 0;
      let previous = Infinity;
      for (let frame = 0; frame / fps < duration; frame++) {
        const travel = speed * rotationBrakeTravel(duration, frame / fps, (frame + 1) / fps);
        assert.ok(travel > 0 && travel < previous);
        total += travel;
        previous = travel;
      }
      assert.ok(Math.abs(total - Math.min(1.5, speed * 0.045 / 3)) < 1e-10);
    }
    assert.equal(rotationBrakeTravel(duration, duration, duration + 1), 0);
  }
});

test("samples with the same event time cannot spike pinch velocity", () => {
  const samples: MotionSample[] = [];
  rememberMotion(samples, { x: 0, y: 0 }, 20);
  rememberMotion(samples, { x: 100, y: 0 }, 20);
  assert.equal(recentMotionVelocity(samples, 20, 1).x, 0);
  rememberMotion(samples, { x: 110, y: 0 }, 30);
  assert.equal(recentMotionVelocity(samples, 30, 1).x, 1000);
});

test("coasting reaches its exact stop distance at every supported refresh rate", () => {
  for (const [initial, damping, threshold] of [[100, 8, 0.8], [-2.5, 6, 0.008], [1.1, 12, 0.008]]) {
    const expected = (initial! - Math.sign(initial!) * threshold!) / damping!;
    for (const fps of [30, 60, 90, 120, 144]) {
      let total = 0;
      let speed = initial!;
      for (let i = 0; speed && i < fps * 2; i++) {
        const next = stepCoast(speed, damping!, threshold!, 1 / fps);
        total += next.travel;
        speed = next.velocity;
      }
      assert.equal(speed, 0);
      assert.ok(Math.abs(total - expected) < 1e-10, `${fps}Hz traveled ${total}, expected ${expected}`);
    }
  }
});

test("wheel and pinch change magnification by a consistent ratio across FOVs", () => {
  const delta = wheelZoomDelta(-100, 0, 900, 0.08);
  assert.equal(wheelZoomDelta(-3, 1, 900, 0.08), wheelZoomDelta(-48, 0, 900, 0.08));
  assert.equal(wheelZoomDelta(-1, 2, 900, 0.08), wheelZoomDelta(-240, 0, 900, 0.08));
  assert.ok(Math.abs(zoomToFov(fovToZoom(75) + delta) - 67) < 0.25);
  for (const start of [30, 75, 100]) {
    for (const step of [delta, -delta, Math.log(1.2)]) {
      const zoom = fovToZoom(start);
      const next = zoomToFov(zoom + step);
      assert.ok(Math.abs(Math.exp(fovToZoom(next) - zoom) - Math.exp(step)) < 1e-10);
    }
  }
});

test("continuous wheel input is treated as precise without penalizing discrete wheel steps", () => {
  const event = { deltaY: 5, deltaMode: 0, ctrlKey: false };
  let precision = wheelZoomPrecision(event, Infinity, 0);
  assert.ok(precision > 0.5);
  for (let i = 0; i < 10; i++) precision = wheelZoomPrecision(event, 10, precision);
  assert.ok(precision > 0.95);
  assert.equal(wheelZoomPrecision({ ...event, deltaMode: 1 }, 10, precision), 0);
  assert.equal(wheelZoomPrecision({ ...event, deltaY: 100 }, Infinity, precision), 0);
  assert.equal(wheelZoomPrecision({ ...event, ctrlKey: true }, Infinity, 0), 1);
});
