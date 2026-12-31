import assert from "node:assert/strict";
import { test } from "node:test";
import {
  recordResizeFovState,
  resolveResizeFov,
  strategyFovFromVertical,
  verticalFovFromStrategy,
  type ResizeFovState,
} from "../src/resize-fov";

const limits = { min: 30, max: 100 };
const openLimits = { min: 1, max: 179 };

function apply(
  mode: "vertical" | "horizontal" | "long-edge",
  width: number,
  height: number,
  verticalFov: number,
  state: ResizeFovState | null,
  fovLimits = limits,
) {
  return resolveResizeFov({
    mode,
    width,
    height,
    verticalFov,
    limits: fovLimits,
    state,
    enabled: true,
  });
}

test("default vertical mode leaves the camera FOV unchanged across resizes", () => {
  const first = apply("vertical", 1600, 900, 75, null);
  assert.equal(first.fov, 75);
  assert.equal(first.state, null);
  const resized = apply("vertical", 900, 1600, 75, first.state);
  assert.equal(resized.fov, 75);
  assert.equal(resized.changed, false);
});

test("horizontal mode keeps the left-right span through a landscape-portrait roundtrip", () => {
  const recorded = apply("horizontal", 1600, 900, 75, null, openLimits);
  const portrait = apply("horizontal", 900, 1600, recorded.fov, recorded.state, openLimits);
  const restored = apply("horizontal", 1600, 900, portrait.fov, portrait.state, openLimits);
  const landscapeHorizontal = strategyFovFromVertical("horizontal", 75, 1600, 900);
  assert.ok(Math.abs(strategyFovFromVertical("horizontal", portrait.fov, 900, 1600) - landscapeHorizontal) < 1e-6);
  assert.ok(Math.abs(restored.fov - 75) < 1e-6);
  assert.ok(portrait.fov > 75);
});

test("long-edge mode keeps the longer side through square and orientation changes", () => {
  const landscapeFov = verticalFovFromStrategy("long-edge", 90, 1600, 900);
  const recorded = apply("long-edge", 1600, 900, landscapeFov, null);
  assert.ok(Math.abs(strategyFovFromVertical("long-edge", recorded.fov, 1600, 900) - 90) < 1e-6);

  const square = apply("long-edge", 1000, 1000, recorded.fov, recorded.state);
  assert.ok(Math.abs(square.fov - 90) < 1e-6);

  const portrait = apply("long-edge", 900, 1600, square.fov, square.state);
  assert.ok(Math.abs(portrait.fov - 90) < 1e-6);

  const back = apply("long-edge", 1600, 900, portrait.fov, portrait.state);
  assert.ok(Math.abs(back.fov - landscapeFov) < 1e-6);
});

test("uniform scale and zero sizes do not change the stored framing", () => {
  const recorded = apply("horizontal", 1600, 900, 75, null);
  const scaled = apply("horizontal", 800, 450, recorded.fov, recorded.state);
  assert.equal(scaled.fov, 75);
  assert.equal(scaled.changed, false);
  assert.equal(scaled.state?.width, 800);

  const empty = apply("horizontal", 0, 450, 75, scaled.state);
  assert.equal(empty.fov, 75);
  assert.equal(empty.state, null);
});

test("user zoom after recording becomes the new baseline for later resizes", () => {
  const recorded = apply("horizontal", 1600, 900, 75, null, openLimits);
  const zoomed = apply("horizontal", 1600, 900, 50, recorded.state, openLimits);
  const portrait = apply("horizontal", 900, 1600, zoomed.fov, zoomed.state, openLimits);
  const expected = verticalFovFromStrategy(
    "horizontal",
    strategyFovFromVertical("horizontal", 50, 1600, 900),
    900,
    1600,
  );
  assert.ok(Math.abs(portrait.fov - expected) < 1e-6);
  const restored = apply("horizontal", 1600, 900, portrait.fov, portrait.state, openLimits);
  assert.ok(Math.abs(restored.fov - 50) < 1e-6);
});

test("temporary FOV limits restore the previous framing when the original size returns", () => {
  const recorded = apply("horizontal", 1600, 900, 75, null);
  const portrait = apply("horizontal", 900, 1600, recorded.fov, recorded.state);
  assert.equal(portrait.fov, 100);
  assert.ok((portrait.state?.referenceFov ?? 0) > 100);
  const restored = apply("horizontal", 1600, 900, portrait.fov, portrait.state);
  assert.ok(Math.abs(restored.fov - 75) < 1e-6);
});

test("recording after navigation uses the new vertical FOV as the baseline", () => {
  const recorded = recordResizeFovState("horizontal", 1600, 900, 75);
  const navigated = recordResizeFovState("horizontal", 1600, 900, 40);
  const portrait = apply("horizontal", 900, 1600, 40, navigated, openLimits);
  const expected = verticalFovFromStrategy(
    "horizontal",
    strategyFovFromVertical("horizontal", 40, 1600, 900),
    900,
    1600,
  );
  assert.ok(recorded);
  assert.ok(Math.abs(portrait.fov - expected) < 1e-6);
});
