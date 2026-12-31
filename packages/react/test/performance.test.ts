import assert from "node:assert/strict";
import test from "node:test";
import {
  createPanoPerformanceHost,
  IDLE_PANO_PERFORMANCE,
  PERFORMANCE_IDLE_INTERVAL_MS,
} from "../src/performance/host";
import {
  automaticPixelRatio,
  canCommitTextureUpload,
  canReduceLargeDrawingBuffer,
  canStartTextureDecode,
  createAdaptiveDprState,
  createDprAdaptor,
  createLoadTuning,
  devicePerformance,
  syncAdaptiveDprViewport,
} from "../src/performance/device";
import { createStartupPresentation } from "../src/performance/startup-presentation";

test("the large-buffer check uses drawing pixels, independently of display scaling", () => {
  assert.equal(canReduceLargeDrawingBuffer(3840, 2160, 1), true);
  assert.equal(canReduceLargeDrawingBuffer(1920, 1080, 2), true);
  assert.equal(canReduceLargeDrawingBuffer(1920, 1080, 1), false);
  assert.equal(canReduceLargeDrawingBuffer(7680, 4320, 0.9), false);
});

test("a 4K pointer drag steps below 1 only while the trial improves frame pacing", () => {
  const adaptive = createDprAdaptor(1);
  for (let now = 0; now <= 960; now += 40) adaptive.sample(now, 40, true);
  assert.equal(adaptive.ratio, 1);
  for (let now = 1000; now <= 1960; now += 40) adaptive.sample(now, 40, true, true);
  assert.equal(adaptive.ratio, 0.875);
  for (let now = 2000; now <= 3300; now += 34) adaptive.sample(now, 34, true, true);
  assert.equal(adaptive.ratio, 0.75);
  for (let now = 3334; now <= 4750; now += 34) adaptive.sample(now, 34, true, true);
  assert.equal(adaptive.ratio, 0.875);
  assert.equal(adaptive.sample(4800, 40, true), 1);
});

test("startup waits once for detail and releases on timeout or source replacement", () => {
  const source = {};
  const preview = { drawable: true, detail: false };
  let waiting = false;
  let timeout: (() => void) | undefined;
  let count = 0;
  const create = () => createStartupPresentation(
    (active) => { waiting = active; },
    (release) => {
      timeout = release;
      count++;
      return () => { timeout = undefined; };
    },
  );
  const first = create();
  first.stage(source, { ...preview, drawable: false });
  assert.equal(first.isPending(), true);
  assert.equal(waiting, false);
  first.stage(source, preview);
  first.stage(source, preview);
  assert.equal(count, 1);
  assert.equal(waiting, true);
  timeout?.();
  assert.equal(waiting, false);
  first.stage(source, preview);
  assert.equal(first.isFinished(), true);
  assert.equal(count, 1);

  const second = create();
  second.stage(source, preview);
  second.stage({}, preview);
  assert.equal(waiting, false);
  assert.equal(timeout, undefined);
  assert.equal(second.isPending(), false);
});

test("an already drawable original skips the startup wait", () => {
  const presentation = createStartupPresentation(
    (waiting) => assert.equal(waiting, false),
    () => assert.fail("A complete frame needs no timer"),
  );
  presentation.stage({}, { drawable: true, detail: true });
  assert.equal(presentation.isFinished(), true);
});

test("a preview is immediately visible when detail has not started arriving", () => {
  const presentation = createStartupPresentation(
    (waiting) => assert.equal(waiting, false),
    () => assert.fail("A fixed delay cannot improve this preview"),
  );
  presentation.stage({}, { drawable: true, detail: false, detailStarted: false });
  assert.equal(presentation.isFinished(), true);
});

test("automatic budgets stay standard without device hints and respect data saver", () => {
  assert.equal(devicePerformance({ hardwareConcurrency: 16 }).strong, false);
  assert.equal(devicePerformance({ deviceMemory: 4 }).constrained, true);
  const high = devicePerformance({
    hardwareConcurrency: 8, deviceMemory: 8, connection: { saveData: true, downlink: 10 },
  });
  assert.ok(high.strong);
  assert.equal(high.planarCanvasPixels, 8 * 1024 * 1024);
  assert.equal(high.fastNetwork, false);
  assert.ok(high.slowNetwork);
});

test("automatic resolution budgets high density without changing the ordinary Retina target", () => {
  assert.equal(automaticPixelRatio(3, 367, 579, 8192, false), 3);
  assert.equal(automaticPixelRatio(2, 1440, 900, 8192, false), 2);
  assert.equal(automaticPixelRatio(3, 1000, 500, 8192, true), 2);
  assert.ok(Math.abs(automaticPixelRatio(3, 800, 800, 8192, false) - Math.sqrt(3_000_000 / 640_000)) < 0.001);
  assert.equal(automaticPixelRatio(3, 1200, 600, 2048, false), 2048 / 1200);
});

test("stationary views hold their target and fixed frame pacing only causes a temporary trial", () => {
  const idle = createDprAdaptor(2);
  for (let now = 0; now <= 60_000; now += 40) idle.sample(now, 40, false);
  assert.equal(idle.ratio, 2);

  const fixedRate = createDprAdaptor(3, 1.5);
  let lowest = 3;
  for (let now = 0; now <= 20_000; now += 34) {
    lowest = Math.min(lowest, fixedRate.sample(now, 34, true));
  }
  assert.equal(lowest, 2.75);
  assert.equal(fixedRate.ratio, 3);
});

test("size-only viewport changes keep the published DPR and skip React updates", () => {
  let state = createAdaptiveDprState(2, 1200, 800, 0);
  state.published = 1.5;
  state.adaptor = createDprAdaptor(2, 1, 1.5);
  const sizes = [
    [1188, 794],
    [1176, 788],
    [1164, 782],
    [1152, 776],
  ] as const;
  for (const [width, height] of sizes) {
    const synced = syncAdaptiveDprViewport(state, { now: 16, target: 2, width, height });
    assert.equal(synced.notify, false);
    assert.equal(synced.created, false);
    assert.equal(synced.state.published, 1.5);
    assert.equal(synced.state.adaptor.ratio, 1.5);
    assert.equal(synced.state.target, 2);
    state = synced.state;
  }
  assert.equal(state.width, 1152);
  assert.equal(state.height, 776);
});

test("a new automatic target reclamps DPR without bouncing back to the ceiling", () => {
  const state = createAdaptiveDprState(3, 800, 600, 0, 2.75);
  const lowered = syncAdaptiveDprViewport(state, { now: 16, target: 2, width: 1400, height: 900 });
  assert.equal(lowered.notify, true);
  assert.equal(lowered.state.published, 2);
  assert.equal(lowered.state.target, 2);
  assert.equal(lowered.state.adaptor.ratio, 2);

  const raised = syncAdaptiveDprViewport(lowered.state, { now: 32, target: 3, width: 800, height: 600 });
  assert.equal(raised.notify, true);
  assert.equal(raised.state.published, 2);
  assert.equal(raised.state.target, 3);
  assert.equal(raised.state.adaptor.ratio, 2);
  assert.equal(raised.state.adaptor.reset(400), 3);
});

test("motion keeps a DPR reduction that helps and settling restores the target", () => {
  const moving = createDprAdaptor(3, 1.5);
  for (let now = 0; now <= 960; now += 40) moving.sample(now, 40, true);
  assert.equal(moving.ratio, 2.75);
  for (let now = 990; now <= 3000; now += 30) moving.sample(now, 30, true);
  assert.equal(moving.ratio, 2.75);
  assert.equal(moving.reset(3400), 3);
  assert.equal(moving.sample(8400, 5000, true), 3);
});

test("decode and upload budgets keep one texture moving", () => {
  assert.equal(canStartTextureDecode(0, 4_000_000, 0, 1024 * 1024), true);
  assert.equal(canStartTextureDecode(800_000, 400_000, 1, 1024 * 1024), false);
  assert.equal(canCommitTextureUpload(0, 8 * 1024 * 1024, 6 * 1024 * 1024), true);
  assert.equal(canCommitTextureUpload(5 * 1024 * 1024, 2 * 1024 * 1024, 6 * 1024 * 1024), false);
});

test("adaptive concurrency responds to sustained frame pressure and only recovers on a fast connection", () => {
  const tuning = createLoadTuning(4, 6, 3);
  for (let now = 0; now <= 2000; now += 40) tuning.sample(now, true, true);
  assert.equal(tuning.limit, 3);
  for (let now = 2016; now < 11_000; now += 16) tuning.sample(now, true, false);
  assert.equal(tuning.limit, 3);
  for (let now = 11_000; now < 20_000; now += 16) tuning.sample(now, true, true);
  assert.equal(tuning.limit, 6);
});

function sample(
  now: number,
  overrides: Partial<Parameters<ReturnType<typeof createPanoPerformanceHost>["recordFrame"]>[0]> = {},
) {
  return {
    now,
    cpuMs: 4,
    drawCalls: 12,
    triangles: 2400,
    geometries: 3,
    textures: 5,
    dpr: 2,
    canvasWidth: 1600,
    canvasHeight: 900,
    frameloop: "always" as const,
    hidden: false,
    ...overrides,
  };
}

test("is inactive until a monitor acquires a lease", () => {
  const host = createPanoPerformanceHost(8);
  assert.equal(host.isActive(), false);
  const release = host.acquire(250);
  assert.equal(host.isActive(), true);
  release();
  assert.equal(host.isActive(), false);
  assert.equal(host.getSnapshot().backend, null);
  assert.equal(host.getSnapshot().history.length, 0);
});

test("computes fps and average or max frame time from recent samples", () => {
  const host = createPanoPerformanceHost(32);
  host.acquire(0);
  host.setBackend("webgl");
  let at = 1_000;
  for (let i = 0; i < 10; i += 1) {
    at += 16;
    host.recordFrame(sample(at, {
      intervalMs: 16,
      cpuMs: 3 + i * 0.1,
      drawCalls: 10 + i,
    }));
  }
  host.flush(at);
  const snapshot = host.getSnapshot();
  assert.equal(snapshot.backend, "webgl");
  assert.equal(snapshot.fps, 10);
  assert.ok(snapshot.frameTimeMs.avg !== null);
  assert.ok(snapshot.frameTimeMs.max !== null);
  assert.ok(snapshot.frameTimeMs.max! >= snapshot.frameTimeMs.avg!);
  assert.equal(snapshot.drawCalls, 19);
  assert.equal(snapshot.canvas.width, 1600);
  assert.equal(snapshot.history.length, 10);
});

test("excludes idle gaps from average frame time but keeps them in history", () => {
  const host = createPanoPerformanceHost(16);
  host.acquire(0);
  host.recordFrame(sample(100, { intervalMs: 16 }));
  host.recordFrame(sample(100 + PERFORMANCE_IDLE_INTERVAL_MS + 50, {
    intervalMs: PERFORMANCE_IDLE_INTERVAL_MS + 50,
  }));
  host.recordFrame(sample(100 + PERFORMANCE_IDLE_INTERVAL_MS + 66, { intervalMs: 16 }));
  host.flush(100 + PERFORMANCE_IDLE_INTERVAL_MS + 66);
  const snapshot = host.getSnapshot();
  assert.equal(snapshot.history.length, 3);
  assert.equal(snapshot.frameTimeMs.avg, 16);
  assert.equal(snapshot.frameTimeMs.max, 16);
});

test("throttles snapshot publishes to the shortest acquired interval", () => {
  const host = createPanoPerformanceHost(16);
  const events: number[] = [];
  host.subscribe(() => events.push(host.getSnapshot().drawCalls));
  const releaseFast = host.acquire(40);
  host.acquire(200);
  host.recordFrame(sample(1_000, { drawCalls: 1 }));
  host.recordFrame(sample(1_010, { drawCalls: 2 }));
  host.recordFrame(sample(1_050, { drawCalls: 3 }));
  assert.deepEqual(events, [1, 3]);
  releaseFast();
  host.recordFrame(sample(1_060, { drawCalls: 4 }));
  host.recordFrame(sample(1_250, { drawCalls: 5 }));
  assert.equal(events.at(-1), 5);
});

test("wraps the ring buffer and clears fps while the document is hidden", () => {
  const host = createPanoPerformanceHost(4);
  host.acquire(0);
  for (let i = 0; i < 6; i += 1) {
    host.recordFrame(sample(2_000 + i * 16, { drawCalls: i + 1, intervalMs: 16 }));
  }
  host.flush(2_000 + 5 * 16);
  assert.equal(host.getSnapshot().history.length, 4);
  assert.equal(host.getSnapshot().drawCalls, 6);
  host.setHidden(true, 2_100);
  assert.equal(host.getSnapshot().fps, null);
  host.setHidden(false, 2_200);
  assert.notEqual(host.getSnapshot().fps, null);
});

test("idle snapshot keeps the backend after the last lease releases", () => {
  const host = createPanoPerformanceHost();
  host.setBackend("webgpu");
  const release = host.acquire();
  host.recordFrame(sample(500));
  host.flush(500);
  assert.notEqual(host.getSnapshot(), IDLE_PANO_PERFORMANCE);
  release();
  assert.equal(host.getSnapshot().backend, "webgpu");
  assert.equal(host.getSnapshot().history.length, 0);
  assert.equal(host.isActive(), false);
});
