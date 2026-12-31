import assert from "node:assert/strict";
import test from "node:test";
import { configuredPixelRatio } from "../src/performance/device";
import {
  buildQualityReport,
  classifyQualityDevice,
  clearPanoTextureCache,
  createPanoQualityTrace,
  distribution,
  qualityCoverage,
  readProcessMemoryBytes,
  summarizeQualityRuns,
  type PanoQualityRun,
  type PanoQualityStage,
} from "../src/performance/quality-trace";

function stage(overrides: Partial<PanoQualityStage> = {}): PanoQualityStage {
  return {
    source: "tile",
    sceneId: null,
    visible: true,
    drawable: true,
    targetReady: false,
    settledReady: false,
    failed: false,
    dpr: 2,
    level: 1,
    expectedLevel: 4,
    residentBytes: 1024,
    ...overrides,
  };
}

test("configured pixel ratio follows the device inside the requested range", () => {
  assert.equal(configuredPixelRatio([1, 2], 3), 2);
  assert.equal(configuredPixelRatio([1, 2], 1.5), 1.5);
  assert.equal(configuredPixelRatio([1, 2], 0.5), 1);
  assert.equal(configuredPixelRatio(1, 3), 1);
});

test("records first visible preview separately from the sharp target commit", async () => {
  let clock = 1000;
  const trace = createPanoQualityTrace({ now: () => clock });
  trace.begin({ label: "startup", scenario: "startup", cache: "cold" });
  trace.setExpectedDpr(2);
  trace.stage(stage());
  trace.commitFrame({ now: 1200, hidden: false, frameloop: "always", processBytes: null });
  const pendingSettle = trace.waitFor("settled");
  let settledEarly = false;
  void pendingSettle.then((ready) => {
    settledEarly = ready;
  });
  await Promise.resolve();
  assert.equal(settledEarly, false);
  trace.stage(stage({ targetReady: true, settledReady: true, level: 4, residentBytes: 4096 }));
  trace.commitFrame({ now: 1800, hidden: false, frameloop: "always", processBytes: null });
  const run = trace.finish("webgl");
  assert.ok(run);
  assert.equal(run.requests[0]?.firstVisibleMs, 200);
  assert.equal(run.requests[0]?.sharpMs, 800);
  assert.equal(run.requests[0]?.outcome, "detail");
  assert.equal(run.requests[0]?.metTarget, true);
  assert.equal(run.requests[0]?.dprMet, true);
  assert.equal(run.memory.textureEstimatePeakBytes, 4096);
  assert.equal(run.memory.processMemory, "unmeasurable");
  assert.equal(run.backend, "webgl");
});

test("records DPR drops and recovery separately from the first sharp frame", () => {
  const trace = createPanoQualityTrace({ now: () => 0 });
  trace.begin({ label: "settle", scenario: "settle", cache: "warm" });
  trace.setExpectedDpr(3);
  for (const [now, dpr] of [[100, 2], [200, 3], [300, 2.75], [400, 3]]) {
    trace.stage(stage({ dpr, level: 4, targetReady: true, settledReady: true }));
    trace.commitFrame({ now, hidden: false, frameloop: "always", processBytes: null });
  }
  const run = trace.finish();
  assert.equal(run?.requests[0]?.firstVisibleMs, 100);
  assert.equal(run?.requests[0]?.sharpMs, 200);
  assert.deepEqual(run?.qualityChanges?.map((change) => change.dpr), [2, 3, 2.75, 3]);
});

test("a budget-limited settle stays unmet until the expected level is drawn", () => {
  let clock = 0;
  const trace = createPanoQualityTrace({ now: () => clock });
  trace.begin({ label: "settle", scenario: "settle", cache: "warm", sceneId: "hall" });
  trace.setExpectedDpr(2);
  trace.stage(stage({
    sceneId: "hall",
    settledReady: true,
    level: 2,
    dpr: 1,
  }));
  trace.commitFrame({ now: 500, hidden: false, frameloop: "always", processBytes: 100 });
  let request = trace.finish()?.requests[0];
  assert.equal(request?.sharpMs, null);
  assert.equal(request?.unmetMs, 500);
  assert.equal(request?.outcome, "budget");
  assert.equal(request?.metTarget, false);
  assert.equal(request?.dprMet, false);

  clock = 0;
  trace.begin({ label: "settle", scenario: "settle", cache: "warm", sceneId: "hall" });
  trace.stage(stage({ sceneId: "other", targetReady: true, level: 4 }));
  trace.commitFrame({ now: 100, hidden: false, frameloop: "always", processBytes: null });
  trace.stage(stage({ sceneId: "hall", settledReady: true, level: 2 }));
  trace.commitFrame({ now: 200, hidden: false, frameloop: "always", processBytes: null });
  trace.stage(stage({ sceneId: "hall", targetReady: true, settledReady: true, level: 4 }));
  trace.commitFrame({ now: 700, hidden: false, frameloop: "always", processBytes: null });
  request = trace.finish()?.requests[0];
  assert.equal(request?.sharpMs, 700);
  assert.equal(request?.unmetMs, null);
  assert.equal(request?.metTarget, true);
});

test("interaction summary ignores hidden frames, idle gaps, and time outside the gesture", () => {
  const trace = createPanoQualityTrace({ now: () => 0 });
  trace.begin({ label: "drag", scenario: "drag", cache: "warm" });
  trace.setInteraction(true);
  let now = 0;
  const frames = [16, 16, 20, 80, 16, 1200, 16];
  for (const interval of frames) {
    now += interval;
    trace.commitFrame({
      now,
      hidden: interval === 20,
      frameloop: "always",
      processBytes: null,
    });
  }
  trace.setInteraction(false);
  now += 40;
  trace.commitFrame({ now, hidden: false, frameloop: "demand", processBytes: null });
  const interaction = trace.finish()?.interaction;
  assert.equal(interaction?.samples, 4);
  assert.equal(interaction?.p95Ms, 80);
  assert.equal(interaction?.over50msRatio, 0.25);
  assert.ok((interaction?.fps ?? 0) > 30);
});

test("five runs report the median and range without treating unmet runs as sharp", () => {
  const runs: PanoQualityRun[] = [100, 300, 200, 400, 500].map((sharpMs, index) => ({
    label: `startup ${index + 1}`,
    scenario: "startup",
    cache: "cold",
    backend: "webgl",
    startedAt: 0,
    endedAt: 1000,
    requests: [{
      sceneId: null,
      firstVisibleMs: sharpMs / 2,
      sharpMs: index === 4 ? null : sharpMs,
      unmetMs: index === 4 ? sharpMs : null,
      dpr: 2,
      expectedDpr: 2,
      dprMet: true,
      level: index === 4 ? 2 : 4,
      expectedLevel: 4,
      metTarget: index !== 4,
      outcome: index === 4 ? "budget" : "detail",
      source: "tile",
    }],
    interaction: { samples: 0, fps: null, p95Ms: null, over50msRatio: null },
    memory: {
      textureEstimatePeakBytes: (index + 1) * 1000,
      textureResidentBytes: 1000,
      processBytes: null,
      processMemory: "unmeasurable",
    },
  }));
  const summary = summarizeQualityRuns(runs);
  assert.equal(summary.runs, 5);
  assert.equal(summary.sharpMs.median, 250);
  assert.equal(summary.sharpMs.min, 100);
  assert.equal(summary.sharpMs.max, 400);
  assert.equal(summary.sharpMs.count, 4);
  assert.equal(summary.unmetRequests, 1);
  assert.deepEqual(distribution([4, 2]), { median: 3, min: 2, max: 4, count: 2 });
});

test("classifies device groups and leaves unavailable coverage unverified", () => {
  assert.equal(classifyQualityDevice({
    userAgent: "Mozilla/5.0 (Linux; Android 12) AppleWebKit Chrome/120.0 Mobile",
    deviceMemory: 4,
    hardwareConcurrency: 8,
  }).group, "android-chrome-low");
  assert.equal(classifyQualityDevice({
    userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/120.0 Mobile",
    deviceMemory: 8,
    hardwareConcurrency: 8,
  }).group, "android-chrome");
  assert.equal(classifyQualityDevice({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Version/17.0 Mobile/15E148 Safari/604.1",
  }).group, "iphone-safari");
  assert.equal(classifyQualityDevice({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit Chrome/120.0 Safari/537.36",
  }).group, "desktop");
  assert.deepEqual(qualityCoverage({ requested: "auto", observed: "webgpu", hasWebGPU: true }), {
    observed: "webgpu",
    nativeWebGPU: "observed",
    explicitWebGL: "unverified",
    automaticFallback: "unverified",
  });
  assert.equal(qualityCoverage({
    requested: "auto",
    observed: "webgl",
    hasWebGPU: false,
  }).automaticFallback, "unverified");
  assert.equal(readProcessMemoryBytes({ memory: { usedJSHeapSize: 10 } }), 10);
  assert.equal(readProcessMemoryBytes(undefined), null);
  clearPanoTextureCache();
});

test("an aborted wait does not resolve a later frame", async () => {
  const trace = createPanoQualityTrace({ now: () => 0 });
  trace.begin({ label: "startup", scenario: "startup", cache: "warm" });
  const controller = new AbortController();
  const waiting = trace.waitFor("sharp", controller.signal);
  controller.abort();
  assert.equal(await waiting, false);
  trace.stage(stage({ targetReady: true, settledReady: true, level: 4 }));
  trace.commitFrame({ now: 50, hidden: false, frameloop: "always", processBytes: null });
  const report = buildQualityReport({
    generatedAt: "2026-01-01T00:00:00.000Z",
    device: null,
    coverage: qualityCoverage({ requested: "webgl", observed: "webgl", hasWebGPU: false }),
    runs: [trace.finish("webgl")!],
  });
  assert.equal(report.coverage.explicitWebGL, "observed");
  assert.match(report.note, /not display presentation/);
  assert.equal(report.runs[0]?.requests[0]?.sharpMs, 50);
});
