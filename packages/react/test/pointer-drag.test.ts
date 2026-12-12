import assert from "node:assert/strict";
import { test } from "node:test";
import { Euler, MathUtils, PerspectiveCamera, Vector3 } from "three";
import { PointerDragAnchor, createPointerDrag, pointerReleaseVelocity } from "../src/pointer-drag";
import { stepCoast } from "../src/panorama-motion";
import { applyLimitedYawDelta } from "../src/view-limits";
import type { PanoramaViewRuntimeHandle } from "../src/panorama-view-runtime";
import type { PanoViewerState } from "../src/types";

function cameraFor(view: PanoViewerState, width: number, height: number) {
  const camera = new PerspectiveCamera(view.fov, width / height, 0.1, 1000);
  camera.quaternion.setFromEuler(new Euler(MathUtils.degToRad(view.pitch), MathUtils.degToRad(-view.yaw), 0, "YXZ"));
  camera.updateMatrixWorld();
  return camera;
}

for (const [width, height] of [[1600, 900], [600, 900], [800, 800]]) {
  for (const fov of [30, 75, 100]) {
    test(`grab point tracks pointer and returns without drift at ${width}x${height}, FOV ${fov}`, () => {
      for (const yaw of [0, 179, -179]) {
        const view = { yaw, pitch: 20, fov };
        const rect = { left: 41, top: 83, width: width!, height: height! };
        const camera = cameraFor(view, width!, height!);
        const start = { x: rect.left + width! * 0.4, y: rect.top + height! * 0.35 };
        const anchor = new PointerDragAnchor(start, view, rect, camera);
        const world = new Vector3(-0.2, 0.3, 0.5).unproject(camera).normalize().multiplyScalar(100);
        for (const [dx, dy] of [[80, 0], [0, 70], [80, 70], [-70, -50], [0, 0]]) {
          const point = { x: start.x + dx!, y: start.y + dy! };
          const delta = anchor.solve(point);
          const next = cameraFor({ ...view, yaw: view.yaw + delta.yaw, pitch: view.pitch + delta.pitch }, width!, height!);
          const projected = world.clone().project(next);
          const error = Math.hypot(rect.left + (projected.x + 1) * width! / 2 - point.x, rect.top + (1 - projected.y) * height! / 2 - point.y);
          assert.ok(error < 1e-6, `projection error: ${error}px`);
        }
      }
    });
  }
}

test("passing the pointer across a pole does not spin the view", () => {
  for (const pitch of [75, -75]) {
    const view = { yaw: 0, pitch, fov: 75 };
    const width = 1600;
    const height = 900;
    const camera = cameraFor(view, width, height);
    const pole = new Vector3(0, Math.sign(pitch), 0).project(camera);
    const polePoint = { x: (pole.x + 1) * width / 2, y: (1 - pole.y) * height / 2 };
    const start = { x: polePoint.x - 40, y: polePoint.y };
    const anchor = new PointerDragAnchor(start, view, { left: 0, top: 0, width, height }, camera);
    let previous = camera;
    for (let x = start.x; x <= polePoint.x + 40; x += 2) {
      const delta = anchor.solve({ x, y: polePoint.y });
      const next = cameraFor({
        yaw: view.yaw + delta.yaw,
        pitch: view.pitch + delta.pitch,
        fov: view.fov,
      }, width, height);
      const turn = previous.quaternion.angleTo(next.quaternion) * 180 / Math.PI;
      assert.ok(turn < 5, `pitch ${pitch} spun ${turn.toFixed(2)}° while crossing the pole`);
      assert.ok(Math.abs(view.pitch + delta.pitch) <= 90);
      previous = next;
    }
  }
});

test("dragging through a pole does not hitch the view", () => {
  for (const pitch of [85, -85, 89, -89]) {
    const view = { yaw: 15, pitch, fov: 75 };
    const width = 1600;
    const height = 900;
    const camera = cameraFor(view, width, height);
    const pole = new Vector3(0, Math.sign(pitch), 0).project(camera);
    const polePoint = { x: (pole.x + 1) * width / 2, y: (1 - pole.y) * height / 2 };
    for (const axis of ["x", "y"] as const) {
      const span = 50;
      const start = {
        x: polePoint.x - (axis === "x" ? span : 0),
        y: polePoint.y - (axis === "y" ? span : 0),
      };
      const anchor = new PointerDragAnchor(start, view, { left: 0, top: 0, width, height }, camera);
      const grabbed = new Vector3(
        (start.x / width) * 2 - 1,
        1 - (start.y / height) * 2,
        0.5,
      ).unproject(camera).normalize().multiplyScalar(100);
      let previous = camera;
      let previousGrab = { x: start.x, y: start.y };
      for (let step = 0; step <= span * 2; step += 1) {
        const point = {
          x: start.x + (axis === "x" ? step : 0),
          y: start.y + (axis === "y" ? step : 0),
        };
        const delta = anchor.solve(point);
        const nextView = {
          yaw: view.yaw + delta.yaw,
          pitch: view.pitch + delta.pitch,
          fov: view.fov,
        };
        const next = cameraFor(nextView, width, height);
        const turn = previous.quaternion.angleTo(next.quaternion) * 180 / Math.PI;
        const projected = grabbed.clone().project(next);
        const grab = { x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2 };
        assert.ok(turn < 0.25, `pitch ${pitch} ${axis} step ${step} turned ${turn.toFixed(2)}°`);
        if (step > 0) {
          const grabStep = Math.hypot(grab.x - previousGrab.x, grab.y - previousGrab.y);
          assert.ok(grabStep < 2, `pitch ${pitch} ${axis} step ${step} moved the grabbed point ${grabStep.toFixed(1)}px`);
        }
        previous = next;
        previousGrab = grab;
      }
    }
  }
});

test("pressing past a pole keeps the current view", () => {
  for (const pitch of [85, -85, 89, -89]) {
    const view = { yaw: 15, pitch, fov: 75 };
    const width = 1600;
    const height = 900;
    for (const y of [160, 240, 660, 740]) {
      for (const x of [400, 800, 1200]) {
        const start = { x, y };
        const camera = cameraFor(view, width, height);
        const anchor = new PointerDragAnchor(start, view, { left: 0, top: 0, width, height }, camera);
        const resting = anchor.solve(start);
        const rested = cameraFor({
          yaw: view.yaw + resting.yaw,
          pitch: view.pitch + resting.pitch,
          fov: view.fov,
        }, width, height);
        const pressTurn = camera.quaternion.angleTo(rested.quaternion) * 180 / Math.PI;
        assert.ok(pressTurn < 0.05, `press ${x},${y} at pitch ${pitch} turned ${pressTurn.toFixed(2)}°`);
        for (const [dx, dy] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) {
          const delta = anchor.solve({ x: start.x + dx!, y: start.y + dy! });
          const next = cameraFor({
            yaw: view.yaw + delta.yaw,
            pitch: view.pitch + delta.pitch,
            fov: view.fov,
          }, width, height);
          const turn = rested.quaternion.angleTo(next.quaternion) * 180 / Math.PI;
          assert.ok(turn < 12, `pitch ${pitch} at ${x},${y} moved ${dx},${dy} turned ${turn.toFixed(2)}°`);
        }
      }
    }
  }
});

test("dragging across a pole does not flip the view", () => {
  for (const pitch of [70, -70, 40, -40]) {
    const view = { yaw: 30, pitch, fov: 75 };
    const anchor = new PointerDragAnchor(
      { x: 800, y: 450 },
      view,
      { left: 0, top: 0, width: 1600, height: 900 },
      cameraFor(view, 1600, 900),
    );
    for (const direction of [1, -1]) {
      let previous = cameraFor(view, 1600, 900);
      for (let step = 1; step <= 80; step += 1) {
        const delta = anchor.solve({
          x: 800 + direction * step * 4,
          y: 450 - direction * step * 6,
        });
        const next = cameraFor({
          yaw: view.yaw + delta.yaw,
          pitch: view.pitch + delta.pitch,
          fov: view.fov,
        }, 1600, 900);
        const turn = previous.quaternion.angleTo(next.quaternion) * 180 / Math.PI;
        assert.ok(turn < 20, `pitch ${pitch} turned ${turn}° across one pole step`);
        assert.ok(Math.abs(view.pitch + delta.pitch) <= 90);
        previous = next;
      }
    }
  }
});

test("speed, invert, invalid values and pole inputs remain deterministic", () => {
  const view = { yaw: 0, pitch: 0, fov: 75 };
  const anchor = new PointerDragAnchor({ x: 800, y: 450 }, view, { left: 0, top: 0, width: 1600, height: 900 }, cameraFor(view, 1600, 900));
  assert.deepEqual(anchor.solve({ x: 900, y: 450 }, 0), { yaw: 0, pitch: 0 });
  assert.deepEqual(anchor.solve({ x: 900, y: 450 }, 0.7), anchor.solve({ x: 1000, y: 450 }));
  assert.deepEqual(anchor.solve({ x: 900, y: 450 }, 0.35, true), anchor.solve({ x: 700, y: 450 }));
  assert.deepEqual(anchor.solve({ x: 900, y: 450 }, NaN), anchor.solve({ x: 900, y: 450 }));
  for (const pitch of [-90, -89, 89, 90]) {
    const pose = { ...view, pitch };
    const polar = new PointerDragAnchor({ x: 800, y: 450 }, pose, { left: 0, top: 0, width: 1600, height: 900 }, cameraFor(pose, 1600, 900));
    const delta = polar.solve({ x: 10000, y: -10000 });
    assert.ok(Number.isFinite(delta.yaw) && Number.isFinite(delta.pitch));
    assert.ok(Math.abs(pitch + delta.pitch) <= 90);
  }
});

test("controller keeps its original anchor across clipping and rebases after projection changes", () => {
  let view = { yaw: 0, pitch: 0, fov: 75 };
  let revision = 0;
  const camera = cameraFor(view, 1600, 900);
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  const element = { getBoundingClientRect: () => rect } as HTMLCanvasElement;
  const handle = {
    getView: () => view,
    getPointerDragState: () => ({ revision, anchored: true }),
    isInteractionLocked: () => false,
    applyViewDelta: (delta, options) => {
      assert.ok(options?.pointerOrigin);
      const origin = options!.pointerOrigin!;
      view = { ...view, yaw: applyLimitedYawDelta(origin.yaw, delta.yaw!, { min: -5, max: 5 }), pitch: MathUtils.clamp(origin.pitch + delta.pitch!, -10, 10) };
    },
  } satisfies Partial<PanoramaViewRuntimeHandle>;
  const drag = createPointerDrag(camera, element, () => handle as PanoramaViewRuntimeHandle, "touch");
  const start = { x: 800, y: 450 };
  drag.start(start);
  drag.move({ x: 1100, y: 750 }, start, 0.35, false);
  drag.flush();
  assert.equal(Math.abs(view.yaw), 5);
  assert.equal(Math.abs(view.pitch), 10);
  drag.move(start, { x: 1100, y: 750 }, 0.35, false);
  drag.flush(1 / 60, true);
  assert.deepEqual(view, { yaw: 0, pitch: 0, fov: 75 });
  camera.fov = 50; camera.updateProjectionMatrix();
  drag.move(start, start, 0.35, false);
  drag.flush(1 / 60, true);
  assert.ok(Math.abs(view.yaw) < 1e-9 && Math.abs(view.pitch) < 1e-9);
  revision++;
  assert.equal(drag.valid(), false);
  drag.start(start);
  assert.equal(drag.valid(), true);
  drag.clear();
  assert.equal(drag.valid(), false);
});

test("frame batching smooths the latest input without overwriting flick samples", () => {
  const view = { yaw: 0, pitch: 0, fov: 75 };
  const camera = cameraFor(view, 1600, 900);
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  let calls = 0;
  let velocity: number | undefined;
  let lastError = Infinity;
  const handle = {
    getView: () => view,
    getPointerDragState: () => ({ revision: 1, anchored: true }),
    isInteractionLocked: () => false,
    applyViewDelta: (delta, options) => {
      calls++;
      if (options?.velocity) {
        velocity = options.velocity.yaw;
        return;
      }
      const next = cameraFor({ ...view, yaw: delta.yaw!, pitch: delta.pitch! }, 1600, 900);
      const point = new Vector3(0, 0, -100).project(next);
      const error = Math.hypot((point.x + 1) * 800 - 950, (1 - point.y) * 450 - 500);
      assert.ok(error > 0 && error < lastError, `following gap must decrease: ${error}px`);
      lastError = error;
    },
  } satisfies Partial<PanoramaViewRuntimeHandle>;
  const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement, () => handle as PanoramaViewRuntimeHandle, "mouse");
  const start = { x: 800, y: 450 };
  drag.start(start, 0);
  drag.move({ x: 900, y: 450 }, start, 0.35, false, 20);
  drag.move({ x: 950, y: 500 }, { x: 900, y: 450 }, 0.35, false, 40);
  assert.equal(calls, 0);
  drag.flush(1 / 120);
  assert.equal(calls, 1);
  assert.equal(velocity, undefined);
  drag.flush(1 / 120);
  assert.equal(velocity, undefined);
  drag.release(55);
  assert.ok(Number(velocity) < 0, "frame smoothing must preserve the raw release samples");
  drag.flush();
  assert.equal(calls, 3);
});

test("fast dragging has a short, consistent following delay across refresh rates", () => {
  for (const fps of [30, 60, 120, 144]) {
    const view = { yaw: 0, pitch: 0, fov: 75 };
    const camera = cameraFor(view, 1600, 900);
    const rect = { left: 0, top: 0, width: 1600, height: 900 };
    let renderedX = 800;
    const handle = {
      getView: () => view,
      getPointerDragState: () => ({ revision: 1, anchored: true }),
      isInteractionLocked: () => false,
      applyViewDelta: (delta) => {
        const next = cameraFor({ ...view, yaw: delta.yaw!, pitch: delta.pitch! }, 1600, 900);
        renderedX = (new Vector3(0, 0, -100).project(next).x + 1) * 800;
      },
    } satisfies Partial<PanoramaViewRuntimeHandle>;
    const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement, () => handle as PanoramaViewRuntimeHandle, "mouse");
    let previous = { x: 800, y: 450 };
    drag.start(previous);
    const speed = 1500;
    for (let frame = 1; frame <= fps; frame++) {
      const point = { x: 800 + speed * frame / fps, y: 450 };
      drag.move(point, previous, 0.35, false);
      drag.flush(1 / fps);
      previous = point;
    }
    const delayMs = (previous.x - renderedX) / speed * 1000;
    assert.ok(delayMs >= 8 && delayMs <= 12, `${fps}Hz following delay: ${delayMs}ms`);
    // Stopping converges to the original world anchor, without accumulating drift.
    for (let frame = 0; frame < fps; frame++) drag.flush(1 / fps);
    assert.ok(Math.abs(previous.x - renderedX) < 0.01);
  }
});

test("a reversal inside the following gap does not pull the view farther in the old direction", () => {
  const view = { yaw: 0, pitch: 0, fov: 75 };
  const camera = cameraFor(view, 1600, 900);
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  let yaw = 0;
  const handle = {
    getView: () => view,
    getPointerDragState: () => ({ revision: 1, anchored: true }),
    isInteractionLocked: () => false,
    applyViewDelta: (delta) => { yaw = delta.yaw!; },
  } satisfies Partial<PanoramaViewRuntimeHandle>;
  const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement,
    () => handle as PanoramaViewRuntimeHandle, "mouse");
  const start = { x: 800, y: 450 };
  const turn = { x: 900, y: 450 };
  const reverse = { x: 890, y: 450 };
  drag.start(start, 0);
  drag.move(turn, start, 0.35, false, 10);
  drag.flush(1 / 120);
  const beforeReversal = yaw;
  drag.move(reverse, turn, 0.35, false, 18);
  drag.flush(1 / 120);
  assert.equal(yaw, beforeReversal);
  drag.move(start, reverse, 0.35, false, 26);
  drag.flush(1 / 120);
  assert.ok(yaw > beforeReversal);
});

test("projection rebasing preserves the pending drag until it settles", () => {
  let view = { yaw: 0, pitch: 0, fov: 75 };
  const camera = cameraFor(view, 1600, 900);
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  const handle = {
    getView: () => view,
    getPointerDragState: () => ({ revision: 1, anchored: true }),
    isInteractionLocked: () => false,
    applyViewDelta: (delta, options) => {
      const origin = options!.pointerOrigin!;
      view = { ...view, yaw: origin.yaw + delta.yaw!, pitch: origin.pitch + delta.pitch! };
    },
  } satisfies Partial<PanoramaViewRuntimeHandle>;
  const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement, () => handle as PanoramaViewRuntimeHandle, "touch");
  const start = { x: 800, y: 450 };
  drag.start(start);
  view.fov = 50;
  camera.fov = 50;
  camera.updateProjectionMatrix();
  drag.move({ x: 1000, y: 500 }, start, 0.35, false);
  for (let frame = 0; frame < 20; frame++) drag.flush(1 / 60);
  const point = new Vector3(0, 0, -100).project(cameraFor(view, 1600, 900));
  const error = Math.hypot((point.x + 1) * 800 - 1000, (1 - point.y) * 450 - 500);
  assert.ok(error < 0.01, `rebased drag must finish following: ${error}px`);
});

test("release velocity follows recent pointer motion and drops an earlier flick after a pause", () => {
  const solve = (point: { x: number; y: number }) => ({ yaw: -point.x, pitch: point.y / 2 });
  const paused = pointerReleaseVelocity(
    [{ x: 0, y: 0, at: 0 }, { x: 80, y: 40, at: 20 }],
    200,
    solve,
  );
  assert.deepEqual(paused, { yaw: 0, pitch: 0, stopSpeed: 0 });

  const flick = pointerReleaseVelocity(
    [{ x: 0, y: 0, at: 1000 }, { x: 80, y: 40, at: 1050 }],
    1060,
    solve,
  );
  assert.ok(flick.yaw < -1000);
  assert.ok(Math.abs(flick.pitch / flick.yaw + 0.25) < 1e-6);

  const later = pointerReleaseVelocity(
    [
      { x: 0, y: 0, at: 0 },
      { x: 400, y: 0, at: 30 },
      { x: 400, y: 0, at: 800 },
      { x: 430, y: 0, at: 830 },
    ],
    840,
    solve,
  );
  assert.ok(Math.abs(later.yaw - (-30 / 0.03 * 0.78)) < 1e-6, `earlier flick leaked: ${later.yaw}`);
});

test("release uses the final stroke after a reversal without treating jitter as a flick", () => {
  const solve = (point: { x: number; y: number }) => ({ yaw: point.x / 10, pitch: point.y / 10 });
  for (const end of [60, 0]) {
    const samples = [{ x: 0, y: 0, at: 0 }, { x: 100, y: 0, at: 25 }, { x: end, y: 0, at: 40 }];
    assert.ok(pointerReleaseVelocity(samples, 45, solve).yaw < 0);
  }
  const jitter = [{ x: 0, y: 0, at: 0 }, { x: 0.5, y: -0.5, at: 10 }, { x: -0.25, y: 0, at: 20 }];
  assert.equal(pointerReleaseVelocity(jitter, 25, solve).yaw, 0);
  assert.equal(pointerReleaseVelocity([{ x: 0, y: 0, at: 0 }, { x: 1.6, y: 0, at: 50 }], 50, solve).yaw, 0);
});

test("the same centered flick travels a similar screen distance across FOVs and viewport sizes", () => {
  const distances: number[] = [];
  for (const [width, height] of [[1600, 900], [600, 900], [420, 560]] as const) {
    for (const fov of [30, 75, 100]) {
      const view = { yaw: 179, pitch: 0, fov };
      const start = { x: width / 2 - 36, y: height / 2, at: 0 };
      const end = { x: width / 2, y: height / 2, at: 40 };
      const camera = cameraFor(view, width, height);
      const anchor = new PointerDragAnchor(start, view, { left: 0, top: 0, width, height }, camera);
      const speed = pointerReleaseVelocity([start, end], end.at, point => anchor.solve(point));
      const release = anchor.solve(end);
      const coast = stepCoast(speed.yaw, 8, speed.stopSpeed, 1).travel;
      const releaseCamera = cameraFor({ ...view, yaw: view.yaw + release.yaw }, width, height);
      const coastCamera = cameraFor({ ...view, yaw: view.yaw + release.yaw + coast }, width, height);
      const world = new Vector3(0, 0, 0.5).unproject(releaseCamera);
      distances.push(Math.abs(world.project(coastCamera).x * width / 2));
    }
  }
  assert.ok(Math.max(...distances) / Math.min(...distances) < 1.10, distances.join(", "));
});

test("consecutive drags each finish on the pointer", () => {
  let view = { yaw: 0, pitch: 0, fov: 75 };
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  const camera = cameraFor(view, 1600, 900);
  let velocity = { yaw: Number.NaN, pitch: Number.NaN };
  const handle = {
    getView: () => view,
    getPointerDragState: () => ({ revision: 1, anchored: true }),
    isInteractionLocked: () => false,
    applyViewDelta: (delta: { yaw?: number; pitch?: number }, options?: { pointerOrigin?: { yaw: number; pitch: number }; velocity?: { yaw: number; pitch: number } }) => {
      if (options?.pointerOrigin && delta.yaw !== undefined && delta.pitch !== undefined) {
        view = { ...view, yaw: options.pointerOrigin.yaw + delta.yaw, pitch: options.pointerOrigin.pitch + delta.pitch };
      }
      if (options?.velocity) velocity = options.velocity;
    },
  } satisfies Partial<PanoramaViewRuntimeHandle>;
  const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement, () => handle as PanoramaViewRuntimeHandle, "mouse");
  const strokes = [
    [{ x: 640, y: 360 }, { x: 980, y: 560 }],
    [{ x: 980, y: 560 }, { x: 700, y: 300 }],
    [{ x: 700, y: 300 }, { x: 1120, y: 640 }],
  ];
  for (const [start, end] of strokes) {
    const grabbed = new Vector3(
      (start!.x / rect.width) * 2 - 1,
      1 - (start!.y / rect.height) * 2,
      0.5,
    ).unproject(cameraFor(view, rect.width, rect.height)).normalize().multiplyScalar(100);
    const at = performance.now();
    drag.start(start!, at);
    drag.move(end!, start!, 0.35, false, at + 40);
    drag.release();
    const projected = grabbed.project(cameraFor(view, rect.width, rect.height));
    const error = Math.hypot((projected.x + 1) * rect.width / 2 - end!.x, (1 - projected.y) * rect.height / 2 - end!.y);
    assert.ok(error < 0.01, `released drag must reach the pointer: ${error}px`);
  }
  assert.ok(Number.isFinite(velocity.yaw) && velocity.yaw !== 0);
});

test("the first mouse drag after a regrab starts at the displayed pose, including on immediate release", () => {
  for (const releaseWithoutFrame of [false, true]) {
    for (const direction of [-1, 1]) {
      const rect = { left: 0, top: 0, width: 1600, height: 900 };
      let view = { yaw: -direction * 179, pitch: 4, fov: 75 };
      const camera = cameraFor(view, rect.width, rect.height);
      let regrabbing = true;
      let releaseYaw = 0;
      let applied = 0;
      const handle = {
        getView: () => view,
        getPointerDragState: () => ({ revision: 1, anchored: true, brakeStep: regrabbing ? { yaw: 0, pitch: 0 } : undefined }),
        isInteractionLocked: () => false,
        applyViewDelta: (delta, options) => {
          applied++;
          if (options?.pointerOrigin) {
            view = {
              ...view,
              yaw: MathUtils.euclideanModulo(options.pointerOrigin.yaw + delta.yaw! + 180, 360) - 180,
              pitch: options.pointerOrigin.pitch + delta.pitch!,
            };
          }
          regrabbing = false;
          if (options?.velocity) releaseYaw = options.velocity.yaw;
        },
      } satisfies Partial<PanoramaViewRuntimeHandle>;
      const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement,
        () => handle as PanoramaViewRuntimeHandle, "mouse");
      const start = { x: 800, y: 450 };
      drag.start(start, 100);
      const jitter = { ...start, x: start.x - direction };
      const nextJitter = { ...start, x: start.x + direction };
      drag.move(jitter, start, 0.35, false, 104);
      drag.flush(1 / 120);
      drag.move(nextJitter, jitter, 0.35, false, 110);
      drag.flush(1 / 120);
      assert.equal(applied, 0, "jitter within 1.5px of the press must allow braking to continue");

      const displayed = { ...view, yaw: -direction * 179.9, pitch: 4.4 };
      view = displayed;
      if (releaseWithoutFrame) regrabbing = false; // Braking may finish before the first movement.
      const end = { x: start.x + direction * 12, y: start.y + 9 };
      const delta = new PointerDragAnchor(start, displayed, rect, camera).solve(end);
      drag.move(end, nextJitter, 0.35, false, 132);
      const expectedYaw = MathUtils.euclideanModulo(displayed.yaw + delta.yaw + 180, 360) - 180;
      if (!releaseWithoutFrame) {
        drag.flush(1 / 120);
        assert.ok(Math.abs(view.yaw - expectedYaw) < 1e-8, "the first frame must apply the full displacement");
        assert.equal(regrabbing, false);
      }
      drag.release(135);
      assert.ok(Math.abs(view.yaw - expectedYaw) < 1e-8);
      assert.ok(Math.abs(view.pitch - displayed.pitch - delta.pitch) < 1e-8);
      assert.equal(Math.sign(releaseYaw), -direction);
    }
  }
});

test("small mouse flicks coast through a regrab while slow adjustments still stop", () => {
  const view = { yaw: 0, pitch: 0, fov: 75 };
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  const camera = cameraFor(view, rect.width, rect.height);
  let regrabbing = false;
  let velocity = 0;
  let stopSpeed = 0;
  const handle = {
    getView: () => ({ ...view }),
    getPointerDragState: () => ({ revision: 1, anchored: true, brakeStep: regrabbing ? { yaw: 0, pitch: 0 } : undefined }),
    isInteractionLocked: () => false,
    applyViewDelta: (delta, options) => {
      if (options?.pointerOrigin) view.yaw = options.pointerOrigin.yaw + delta.yaw!;
      if (options?.velocity) {
        velocity = options.velocity.yaw;
        stopSpeed = options.velocity.stopSpeed;
      }
      return true;
    },
  } satisfies Partial<PanoramaViewRuntimeHandle>;
  const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement,
    () => handle as PanoramaViewRuntimeHandle, "mouse");
  const start = { x: 800, y: 450 };
  for (const [fps, speed] of [[60, 60], [60, 120], [60, 180], [30, 180]] as const) {
    let previous = start;
    drag.start(start, 0);
    for (let i = 1; i <= fps / 10; i++) {
      const point = { ...start, x: start.x - speed * i / fps };
      drag.move(point, previous, 0.35, false, i * 1000 / fps);
      drag.flush(1 / fps);
      previous = point;
    }
    drag.release(100 + 1000 / fps);
    if (speed === 60) assert.ok(velocity <= stopSpeed);
    else assert.ok(velocity > stopSpeed, `${speed}px/s at ${fps}Hz should coast`);
  }
  regrabbing = true;
  const before = view.yaw;
  drag.start(start, 150);
  drag.move({ ...start, x: 802 }, start, 0.35, false, 162);
  drag.flush(1 / 60);
  const first = view.yaw;
  assert.ok(first < before);
  drag.flush(1 / 60);
  assert.ok(view.yaw < first, "a small first move should continue across sparse input frames");
  drag.release(185);

  drag.start(start, 200);
  const jitter = { x: 801, y: 450 };
  drag.move(jitter, start, 0.35, false, 260);
  drag.move({ x: 808, y: 450 }, jitter, 0.35, false, 272);
  drag.release(280);
  assert.ok(velocity < -stopSpeed, "a brief flick after a hesitant regrab must use recent movement");

  for (const pause of [0, 80]) {
    drag.start(start, 300);
    drag.move({ x: 812, y: 450 }, start, 0.35, false, 372);
    drag.flush(1 / 60);
    drag.release(375 + pause);
    if (pause) assert.equal(velocity, 0, "holding after the movement cancels the flick");
    else assert.ok(velocity < -stopSpeed, "a single move within the regrab interval can still coast");
  }
});

test("releasing a mouse regrab with only jitter does not launch new inertia", () => {
  const view = { yaw: 0, pitch: 0, fov: 75 };
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  const camera = cameraFor(view, rect.width, rect.height);
  const handle = {
    getView: () => view,
    getPointerDragState: () => ({ revision: 1, anchored: true, brakeStep: { yaw: 1, pitch: 0 } }),
    isInteractionLocked: () => false,
    applyViewDelta: (delta, options) => {
      assert.deepEqual(delta, {});
      assert.deepEqual(options?.velocity, { yaw: 0, pitch: 0, stopSpeed: 0 });
      return true;
    },
  } satisfies Partial<PanoramaViewRuntimeHandle>;
  const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement,
    () => handle as PanoramaViewRuntimeHandle, "mouse");
  const start = { x: 800, y: 450 };
  const jitter = { ...start, x: 801 };
  drag.start(start, 100);
  drag.move(jitter, start, 0.35, false, 104);
  drag.move({ ...start, x: 799 }, jitter, 0.35, false, 109);
  drag.release(110);
});

test("a small same-direction mouse move keeps the brake moving until the drag catches up", () => {
  const rect = { left: 0, top: 0, width: 1600, height: 900 };
  const start = { x: 800, y: 450 };
  for (const sign of [-1, 1]) {
    let view = { yaw: 0, pitch: 0, fov: 75 };
    let braking = true;
    let releaseYaw = 0;
    const camera = cameraFor(view, rect.width, rect.height);
    const handle = {
      getView: () => view,
      getPointerDragState: () => ({
        revision: 1, anchored: true,
        brakeStep: braking ? { yaw: -sign * 0.8, pitch: 0 } : undefined,
      }),
      isInteractionLocked: () => false,
      applyViewDelta: (delta, options) => {
        braking = false;
        if (options?.pointerOrigin) view = { ...view, yaw: options.pointerOrigin.yaw + delta.yaw! };
        if (options?.velocity) releaseYaw = options.velocity.yaw;
        return true;
      },
    } satisfies Partial<PanoramaViewRuntimeHandle>;
    const drag = createPointerDrag(camera, { getBoundingClientRect: () => rect } as HTMLCanvasElement,
      () => handle as PanoramaViewRuntimeHandle, "mouse");
    for (const direction of [sign, -sign]) {
      braking = true;
      const initial = view.yaw;
      const first = { ...start, x: start.x + direction * 2 };
      const end = { ...start, x: start.x + direction * 19 };
      drag.start(start, 0);
      drag.move(first, start, 0.35, false, 16);
      drag.flush(1 / 60);
      if (direction === sign) {
        assert.ok(braking, "a 2px start must not replace a faster aligned frame");
        view = { ...view, yaw: initial - sign * 0.8 };
      } else {
        assert.ok(!braking && (view.yaw - initial) * direction < 0, "reverse immediately");
      }
      const before = view;
      drag.move(end, first, 0.35, false, 32);
      drag.flush(1 / 60);
      assert.ok(!braking && (view.yaw - before.yaw) * direction < 0);
      drag.release(36);
      if (direction === sign) {
        const expected = new PointerDragAnchor(first, before, rect, camera).solve(end);
        assert.ok(Math.abs(view.yaw - before.yaw - expected.yaw) < 1e-8, "do not replay the first 2px");
      }
      assert.ok(releaseYaw * direction < 0);
    }
  }
});

test("short mouse flicks keep moving between strokes without boosting precision drags", () => {
  const solve = (point: { x: number }) => ({ yaw: -point.x, pitch: 0 });
  const flick = (distance: number) => pointerReleaseVelocity(
    [{ x: 0, y: 0, at: 0 }, { x: distance, y: 0, at: 50 }], 52, solve, "mouse",
  );
  const fast = flick(15);
  assert.ok(-fast.yaw >= 0.5 * 300 && -fast.yaw < 300);
  assert.ok(Math.abs(flick(3).yaw) <= flick(3).stopSpeed);
});
