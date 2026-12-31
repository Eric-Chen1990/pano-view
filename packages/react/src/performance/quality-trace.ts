import { Cache } from "three";
import { PERFORMANCE_IDLE_INTERVAL_MS, type PanoPerformanceFrameloop } from "./host";

export type PanoQualityScenario = "startup" | "drag" | "settle" | "switch";
export type PanoQualityCache = "cold" | "warm";
export type PanoQualitySource = "sphere" | "tile" | "sphereTile";
export type PanoQualityOutcome = "preview" | "original" | "detail" | "budget" | "error";
export type PanoQualityWait = "first-visible" | "sharp" | "settled";
export type PanoQualityDeviceGroup =
  | "android-chrome-low"
  | "android-chrome"
  | "iphone-safari"
  | "iphone-chrome"
  | "desktop"
  | "other";
export type PanoQualityCoverageState = "observed" | "unverified";

export type PanoQualityStage = {
  source: PanoQualitySource;
  sceneId: string | null;
  visible: boolean;
  drawable: boolean;
  targetReady: boolean;
  settledReady: boolean;
  failed: boolean;
  dpr: number;
  level: number | null;
  expectedLevel: number | null;
  residentBytes: number;
};

export type PanoQualityRequest = {
  sceneId: string | null;
  firstVisibleMs: number | null;
  sharpMs: number | null;
  unmetMs: number | null;
  dpr: number | null;
  expectedDpr: number | null;
  dprMet: boolean | null;
  level: number | null;
  expectedLevel: number | null;
  metTarget: boolean | null;
  outcome: PanoQualityOutcome | null;
  source: PanoQualitySource | null;
};

export type PanoQualityInteraction = {
  samples: number;
  fps: number | null;
  p95Ms: number | null;
  over50msRatio: number | null;
};

export type PanoQualityMemory = {
  /** Peak RGBA8 mip-chain estimate for resident panorama textures. Not driver memory. */
  textureEstimatePeakBytes: number;
  /** Resident estimate when the run finished. */
  textureResidentBytes: number;
  /** Peak `performance.memory` heap, or null when the browser does not expose one. */
  processBytes: number | null;
  processMemory: "measured" | "unmeasurable";
};

export type PanoQualityDevice = {
  group: PanoQualityDeviceGroup;
  userAgent: string;
  deviceMemory: number | null;
  hardwareConcurrency: number | null;
  devicePixelRatio: number | null;
};

export type PanoQualityCoverage = {
  observed: "webgl" | "webgpu" | null;
  nativeWebGPU: PanoQualityCoverageState;
  explicitWebGL: PanoQualityCoverageState;
  automaticFallback: PanoQualityCoverageState;
};

type PanoQualityChange = {
  elapsedMs: number;
  sceneId: string | null;
  dpr: number;
  expectedDpr: number | null;
  level: number | null;
  expectedLevel: number | null;
  detailReady: boolean;
};

export type PanoQualityRun = {
  label: string;
  scenario: PanoQualityScenario;
  cache: PanoQualityCache;
  backend: "webgl" | "webgpu" | null;
  startedAt: number;
  endedAt: number;
  requests: PanoQualityRequest[];
  qualityChanges?: PanoQualityChange[];
  interaction: PanoQualityInteraction;
  memory: PanoQualityMemory;
};

export type PanoQualityDistribution = {
  median: number | null;
  min: number | null;
  max: number | null;
  count: number;
};

export type PanoQualitySummary = {
  runs: number;
  requests: number;
  unmetRequests: number;
  firstVisibleMs: PanoQualityDistribution;
  sharpMs: PanoQualityDistribution;
  interaction: {
    fps: PanoQualityDistribution;
    p95Ms: PanoQualityDistribution;
    over50msRatio: PanoQualityDistribution;
  };
  textureEstimatePeakBytes: PanoQualityDistribution;
};

export type PanoQualityReport = {
  generatedAt: string;
  note: string;
  device: PanoQualityDevice | null;
  coverage: PanoQualityCoverage;
  runs: PanoQualityRun[];
  summary: PanoQualitySummary;
};

export const QUALITY_REPORT_NOTE =
  "Times are renderer commit times, not display presentation times. A cold run clears the Three.js image cache; the HTTP cache is not controlled. processBytes is null when the browser does not expose a measurable heap. Texture bytes estimate an RGBA8 mip chain and are not a GPU-driver measurement.";

const SLOW_FRAME_MS = 50;

type FrameSample = {
  intervalMs: number;
  hidden: boolean;
  frameloop: PanoPerformanceFrameloop;
  interaction: boolean;
};

type RequestState = PanoQualityRequest & { startedAt: number };

type Waiter = {
  which: PanoQualityWait;
  resolve: (ready: boolean) => void;
};

function blankRequest(sceneId: string | null, startedAt: number): RequestState {
  return {
    sceneId,
    startedAt,
    firstVisibleMs: null,
    sharpMs: null,
    unmetMs: null,
    dpr: null,
    expectedDpr: null,
    dprMet: null,
    level: null,
    expectedLevel: null,
    metTarget: null,
    outcome: null,
    source: null,
  };
}

function publishRequest(request: RequestState): PanoQualityRequest {
  return {
    sceneId: request.sceneId,
    firstVisibleMs: request.firstVisibleMs,
    sharpMs: request.sharpMs,
    unmetMs: request.unmetMs,
    dpr: request.dpr,
    expectedDpr: request.expectedDpr,
    dprMet: request.dprMet,
    level: request.level,
    expectedLevel: request.expectedLevel,
    metTarget: request.metTarget,
    outcome: request.outcome,
    source: request.source,
  };
}

export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0 || !Number.isFinite(p)) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((Math.min(100, Math.max(0, p)) / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? null;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export function distribution(values: readonly number[]): PanoQualityDistribution {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) {
    return { median: null, min: null, max: null, count: 0 };
  }
  return {
    median: median(finite),
    min: Math.min(...finite),
    max: Math.max(...finite),
    count: finite.length,
  };
}

export function interactionFrame(intervalMs: number, hidden: boolean): boolean {
  return !hidden && Number.isFinite(intervalMs) && intervalMs > 0 && intervalMs < PERFORMANCE_IDLE_INTERVAL_MS;
}

export function summarizeInteraction(frames: readonly FrameSample[]): PanoQualityInteraction {
  const intervals = frames
    .filter((frame) => frame.interaction && interactionFrame(frame.intervalMs, frame.hidden))
    .map((frame) => frame.intervalMs);
  if (intervals.length === 0) {
    return { samples: 0, fps: null, p95Ms: null, over50msRatio: null };
  }
  const elapsed = intervals.reduce((sum, interval) => sum + interval, 0);
  const slow = intervals.filter((interval) => interval > SLOW_FRAME_MS).length;
  return {
    samples: intervals.length,
    fps: elapsed > 0 ? (1000 * intervals.length) / elapsed : null,
    p95Ms: percentile(intervals, 95),
    over50msRatio: slow / intervals.length,
  };
}

function numbers(values: readonly (number | null | undefined)[]): number[] {
  return values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
}

export function summarizeQualityRuns(runs: readonly PanoQualityRun[]): PanoQualitySummary {
  const requests = runs.flatMap((run) => run.requests);
  return {
    runs: runs.length,
    requests: requests.length,
    unmetRequests: requests.filter((request) => request.sharpMs === null && request.unmetMs !== null).length,
    firstVisibleMs: distribution(numbers(requests.map((request) => request.firstVisibleMs))),
    sharpMs: distribution(numbers(requests.map((request) => request.sharpMs))),
    interaction: {
      fps: distribution(numbers(runs.map((run) => run.interaction.fps))),
      p95Ms: distribution(numbers(runs.map((run) => run.interaction.p95Ms))),
      over50msRatio: distribution(numbers(runs.map((run) => run.interaction.over50msRatio))),
    },
    textureEstimatePeakBytes: distribution(runs.map((run) => run.memory.textureEstimatePeakBytes)),
  };
}

export function classifyQualityDevice(input: {
  userAgent?: string;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  devicePixelRatio?: number;
}): PanoQualityDevice {
  const userAgent = input.userAgent ?? "";
  const deviceMemory = typeof input.deviceMemory === "number" && Number.isFinite(input.deviceMemory)
    ? input.deviceMemory
    : null;
  const hardwareConcurrency = typeof input.hardwareConcurrency === "number" && input.hardwareConcurrency > 0
    ? input.hardwareConcurrency
    : null;
  const low = (deviceMemory !== null && deviceMemory <= 4) ||
    (hardwareConcurrency !== null && hardwareConcurrency <= 4);
  let group: PanoQualityDeviceGroup = "other";
  if (/iPhone|iPod/.test(userAgent) && /CriOS/.test(userAgent)) {
    group = "iphone-chrome";
  } else if (/iPhone|iPod/.test(userAgent) && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent)) {
    group = "iphone-safari";
  } else if (/Android/.test(userAgent) && /Chrome\//.test(userAgent)) {
    group = low ? "android-chrome-low" : "android-chrome";
  } else if (/Windows|Macintosh|Linux|CrOS|X11/.test(userAgent)) {
    group = "desktop";
  }
  return {
    group,
    userAgent,
    deviceMemory,
    hardwareConcurrency,
    devicePixelRatio: typeof input.devicePixelRatio === "number" && input.devicePixelRatio > 0
      ? input.devicePixelRatio
      : null,
  };
}

export function qualityCoverage(input: {
  requested: "auto" | "webgl";
  observed: "webgl" | "webgpu" | null;
  hasWebGPU: boolean;
}): PanoQualityCoverage {
  return {
    observed: input.observed,
    nativeWebGPU: input.requested === "auto" && input.observed === "webgpu" ? "observed" : "unverified",
    explicitWebGL: input.requested === "webgl" && input.observed === "webgl" ? "observed" : "unverified",
    automaticFallback: input.requested === "auto" && input.observed === "webgl" && input.hasWebGPU
      ? "observed"
      : "unverified",
  };
}

/** Drops decoded images kept by Three.js. It does not clear the browser HTTP cache. */
export function clearPanoTextureCache(): void {
  Cache.clear();
}

export function readProcessMemoryBytes(
  performanceLike: { memory?: { usedJSHeapSize?: number } } | null | undefined,
): number | null {
  const value = performanceLike?.memory?.usedJSHeapSize;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function buildQualityReport(input: {
  generatedAt: string;
  device: PanoQualityDevice | null;
  coverage: PanoQualityCoverage;
  runs: readonly PanoQualityRun[];
}): PanoQualityReport {
  return {
    generatedAt: input.generatedAt,
    note: QUALITY_REPORT_NOTE,
    device: input.device,
    coverage: input.coverage,
    runs: [...input.runs],
    summary: summarizeQualityRuns(input.runs),
  };
}

function sharpOutcome(stage: PanoQualityStage): PanoQualityOutcome {
  return stage.expectedLevel === null ? "original" : "detail";
}

function budgetLimited(stage: PanoQualityStage): boolean {
  return stage.level !== null && stage.expectedLevel !== null && stage.level < stage.expectedLevel;
}

function dprMet(actual: number, expected: number | null): boolean | null {
  if (expected === null || !Number.isFinite(actual) || !Number.isFinite(expected)) return null;
  return actual + 0.05 >= expected;
}

function pickStage(stages: readonly PanoQualityStage[]): PanoQualityStage | null {
  return stages.find((stage) => stage.targetReady)
    ?? stages.find((stage) => stage.settledReady)
    ?? stages.find((stage) => stage.failed)
    ?? stages.find((stage) => stage.drawable)
    ?? null;
}

function requestReady(request: RequestState, which: PanoQualityWait): boolean {
  switch (which) {
    case "first-visible":
      return request.firstVisibleMs !== null;
    case "sharp":
      return request.sharpMs !== null;
    case "settled":
      return request.sharpMs !== null || request.unmetMs !== null;
    default: {
      const exhaustive: never = which;
      return exhaustive;
    }
  }
}

export type PanoQualityTrace = {
  readonly expectedDpr: number | null;
  readonly recording: boolean;
  begin(input: {
    label: string;
    scenario: PanoQualityScenario;
    cache: PanoQualityCache;
    sceneId?: string | null;
  }): void;
  request(sceneId: string | null): void;
  stage(stage: PanoQualityStage): void;
  setExpectedDpr(value: number | null): void;
  setBackend(backend: "webgl" | "webgpu" | null): void;
  setInteraction(active: boolean): void;
  commitFrame(sample: {
    now: number;
    hidden: boolean;
    frameloop: PanoPerformanceFrameloop;
    processBytes: number | null;
  }): void;
  waitFor(which: PanoQualityWait, signal?: AbortSignal): Promise<boolean>;
  finish(backend?: "webgl" | "webgpu" | null): PanoQualityRun | null;
  cancel(): void;
};

export function createPanoQualityTrace(options?: { now?: () => number }): PanoQualityTrace {
  const now = options?.now ?? (() => performance.now());
  let recording = false;
  let qualityChanges: PanoQualityChange[] = [];
  let label = "";
  let scenario: PanoQualityScenario = "startup";
  let cache: PanoQualityCache = "warm";
  let startedAt = 0;
  let backend: "webgl" | "webgpu" | null = null;
  let expectedDpr: number | null = null;
  let interaction = false;
  let requests: RequestState[] = [];
  let current = blankRequest(null, 0);
  let pending: PanoQualityStage[] = [];
  let frames: FrameSample[] = [];
  let lastFrameAt: number | null = null;
  let texturePeak = 0;
  let textureResident = 0;
  let processPeak: number | null = null;
  let waiters: Waiter[] = [];

  function settleWaiters() {
    if (waiters.length === 0) return;
    const pendingWaiters = waiters;
    waiters = [];
    for (const waiter of pendingWaiters) {
      if (requestReady(current, waiter.which)) waiter.resolve(true);
      else waiters.push(waiter);
    }
  }

  function cancelWaiters() {
    const pendingWaiters = waiters;
    waiters = [];
    for (const waiter of pendingWaiters) waiter.resolve(false);
  }

  function rememberQuality(
    stage: PanoQualityStage,
    elapsed: number,
    outcome: PanoQualityOutcome,
    metTarget: boolean,
    markUnmet = false,
  ) {
    current.source = stage.source;
    current.dpr = stage.dpr;
    current.expectedDpr = expectedDpr;
    current.dprMet = dprMet(stage.dpr, expectedDpr);
    current.level = stage.level;
    current.expectedLevel = stage.expectedLevel;
    current.metTarget = metTarget;
    current.outcome = outcome;
    if (metTarget) current.unmetMs = null;
    else if (markUnmet && current.unmetMs === null) current.unmetMs = elapsed;
  }

  function apply(stage: PanoQualityStage, at: number) {
    const elapsed = Math.max(0, at - current.startedAt);
    const sharp = stage.targetReady && dprMet(stage.dpr, expectedDpr) !== false;
    if (current.firstVisibleMs === null && (stage.drawable || stage.targetReady || stage.failed)) {
      current.firstVisibleMs = elapsed;
      rememberQuality(
        stage,
        elapsed,
        stage.targetReady ? sharpOutcome(stage) : stage.failed ? "error" : "preview",
        sharp,
      );
    }
    if (sharp && current.sharpMs === null) {
      current.sharpMs = elapsed;
      current.unmetMs = null;
      rememberQuality(stage, elapsed, sharpOutcome(stage), true);
      return;
    }
    if (current.sharpMs !== null) return;
    if (stage.failed) {
      rememberQuality(stage, elapsed, "error", false);
      return;
    }
    if (stage.settledReady && budgetLimited(stage)) {
      rememberQuality(stage, elapsed, "budget", false, true);
    }
  }

  function matches(stage: PanoQualityStage): boolean {
    if (!stage.visible) return false;
    return current.sceneId === null ? stage.sceneId === null : stage.sceneId === current.sceneId;
  }

  return {
    get expectedDpr() {
      return expectedDpr;
    },
    get recording() {
      return recording;
    },
    begin(input) {
      cancelWaiters();
      recording = true;
      qualityChanges = [];
      label = input.label;
      scenario = input.scenario;
      cache = input.cache;
      startedAt = now();
      requests = [];
      current = blankRequest(input.sceneId ?? null, startedAt);
      pending = [];
      frames = [];
      lastFrameAt = null;
      texturePeak = 0;
      textureResident = 0;
      processPeak = null;
      interaction = false;
    },
    request(sceneId) {
      if (!recording) return;
      requests.push(current);
      current = blankRequest(sceneId, now());
    },
    stage(stage) {
      if (!recording) return;
      pending.push(stage);
    },
    setExpectedDpr(value) {
      expectedDpr = value !== null && Number.isFinite(value) ? value : null;
    },
    setBackend(next) {
      backend = next;
    },
    setInteraction(active) {
      interaction = active;
    },
    commitFrame(sample) {
      const staged = pending;
      pending = [];
      if (!recording) return;
      const chosen = pickStage(staged.filter(matches));
      if (chosen) {
        const last = qualityChanges.at(-1);
        if (!last || last.sceneId !== chosen.sceneId || last.dpr !== chosen.dpr ||
            last.expectedDpr !== expectedDpr || last.level !== chosen.level ||
            last.expectedLevel !== chosen.expectedLevel || last.detailReady !== chosen.targetReady) {
          if (qualityChanges.length === 256) qualityChanges.shift();
          qualityChanges.push({
            elapsedMs: Math.max(0, sample.now - startedAt),
            sceneId: chosen.sceneId,
            dpr: chosen.dpr,
            expectedDpr,
            level: chosen.level,
            expectedLevel: chosen.expectedLevel,
            detailReady: chosen.targetReady,
          });
        }
        apply(chosen, sample.now);
      }
      const intervalMs = lastFrameAt === null ? 0 : Math.max(0, sample.now - lastFrameAt);
      lastFrameAt = sample.now;
      frames.push({
        intervalMs,
        hidden: sample.hidden,
        frameloop: sample.frameloop,
        interaction,
      });
      if (frames.length > 3600) frames.splice(0, frames.length - 3600);
      const resident = staged.reduce(
        (peak, stage) => Math.max(peak, stage.residentBytes),
        textureResident,
      );
      if (Number.isFinite(resident) && resident > 0) {
        textureResident = resident;
        texturePeak = Math.max(texturePeak, resident);
      }
      if (sample.processBytes !== null) {
        processPeak = Math.max(processPeak ?? 0, sample.processBytes);
      }
      settleWaiters();
    },
    waitFor(which, signal) {
      if (signal?.aborted || !recording) return Promise.resolve(false);
      if (requestReady(current, which)) return Promise.resolve(true);
      return new Promise((resolve) => {
        const waiter: Waiter = {
          which,
          resolve: (ready) => {
            signal?.removeEventListener("abort", onAbort);
            resolve(ready);
          },
        };
        const onAbort = () => {
          waiters = waiters.filter((item) => item !== waiter);
          resolve(false);
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        waiters.push(waiter);
      });
    },
    finish(observed = backend) {
      if (!recording) return null;
      recording = false;
      requests.push(current);
      const run: PanoQualityRun = {
        label,
        scenario,
        cache,
        backend: observed ?? null,
        startedAt,
        endedAt: now(),
        requests: requests.map(publishRequest),
        qualityChanges,
        interaction: summarizeInteraction(frames),
        memory: {
          textureEstimatePeakBytes: texturePeak,
          textureResidentBytes: textureResident,
          processBytes: processPeak,
          processMemory: processPeak === null ? "unmeasurable" : "measured",
        },
      };
      pending = [];
      frames = [];
      interaction = false;
      cancelWaiters();
      return run;
    },
    cancel() {
      recording = false;
      qualityChanges = [];
      pending = [];
      frames = [];
      interaction = false;
      cancelWaiters();
    },
  };
}
