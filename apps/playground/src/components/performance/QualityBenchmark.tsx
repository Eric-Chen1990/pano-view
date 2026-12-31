import {
  buildQualityReport,
  classifyQualityDevice,
  clearPanoTextureCache,
  createPanoQualityTrace,
  PanoViewer,
  qualityCoverage,
  Scenes,
  Tile,
  usePanoViewer,
  type PanoQualityCache,
  type PanoQualityDevice,
  type PanoQualityRun,
  type PanoQualityScenario,
  type PanoQualityTrace,
  type PanoQualityWait,
  type PanoViewerHandle,
} from "@ericchen1990/pano-view";
import { useEffect, useMemo, useRef, useState } from "react";
import { CUBE_SCENES, cubeTileProps } from "../../constants";
import { usePlaygroundLanguage } from "../../i18n/language";
import {
  controlLabelClassName,
  pageControlsClassName,
  playgroundViewerHeight,
  segmentedButtonClassName,
} from "../../ui";

const SCENARIOS: readonly PanoQualityScenario[] = ["startup", "drag", "settle", "switch"];
const SWITCH_SCENES = CUBE_SCENES.slice(0, 2);
const tile = cubeTileProps(1);

function formatMs(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : `${Math.round(value)} ms`;
}

function formatRatio(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : `${Math.round(value * 100)}%`;
}

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function currentDevice(): PanoQualityDevice {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return classifyQualityDevice({
    userAgent: navigator.userAgent,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency,
    devicePixelRatio: window.devicePixelRatio,
  });
}

function abortError(): DOMException {
  return new DOMException("The quality run was cancelled.", "AbortError");
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function waitUntil(ready: () => boolean, timeoutMs: number, signal: AbortSignal) {
  const started = performance.now();
  while (!ready()) {
    if (performance.now() - started > timeoutMs) return false;
    await delay(30, signal);
  }
  return true;
}

async function waitMark(
  trace: PanoQualityTrace,
  which: PanoQualityWait,
  timeoutMs: number,
  signal: AbortSignal,
) {
  let timer: number | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = window.setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([trace.waitFor(which, signal), timeout]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

async function sweepView(viewer: PanoViewerHandle, signal: AbortSignal) {
  const origin = viewer.getView();
  const started = performance.now();
  const duration = 2500;
  await new Promise<void>((resolve, reject) => {
    const step = () => {
      if (signal.aborted) {
        reject(abortError());
        return;
      }
      const progress = Math.min(1, (performance.now() - started) / duration);
      viewer.setView({
        yaw: origin.yaw + progress * 80,
        pitch: origin.pitch,
        fov: origin.fov - Math.sin(progress * Math.PI) * 20,
      }, { immediate: true });
      if (progress >= 1) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function scenarioLabel(scenario: PanoQualityScenario): string {
  switch (scenario) {
    case "startup":
      return "Startup";
    case "drag":
      return "Drag and zoom";
    case "settle":
      return "Settle sharp";
    case "switch":
      return "Scene switches";
    default: {
      const exhaustive: never = scenario;
      return exhaustive;
    }
  }
}

export function QualityBenchmark({
  renderer,
  onActiveChange,
}: {
  renderer: "auto" | "webgl";
  onActiveChange: (active: boolean) => void;
}) {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const trace = useMemo(() => createPanoQualityTrace(), []);
  const [scenario, setScenario] = useState<PanoQualityScenario>("startup");
  const [cache, setCache] = useState<PanoQualityCache>("cold");
  const [runs, setRuns] = useState<PanoQualityRun[]>([]);
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [sceneId, setSceneId] = useState(SWITCH_SCENES[0]?.id ?? "tile-1");
  const mounted = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current += 1;
  }, [generation]);

  useEffect(() => () => {
    abortRef.current?.abort();
    trace.cancel();
  }, [trace]);

  useEffect(() => {
    onActiveChange(running);
  }, [onActiveChange, running]);

  async function runBenchmark(signal: AbortSignal) {
    const collected: PanoQualityRun[] = [];
    const repeats = 5;
    for (let index = 0; index < repeats; index += 1) {
      setStatus(t("Quality run {current} of {total}", { current: index + 1, total: repeats }));
      trace.cancel();
      setGeneration(0);
      await delay(40, signal);
      if (cache === "cold") clearPanoTextureCache();
      const before = mounted.current;
      const initialScene = SWITCH_SCENES[0]?.id ?? "tile-1";
      setSceneId(initialScene);
      setGeneration((current) => current + 1);
      trace.begin({
        label: `${scenario} ${index + 1}`,
        scenario,
        cache,
        sceneId: scenario === "switch" ? initialScene : null,
      });
      await waitUntil(() => mounted.current > before, 8000, signal);
      if (scenario === "drag" || scenario === "settle") {
        await waitMark(trace, "first-visible", 20000, signal);
        const handle = viewer.ref.current;
        if (handle) {
          trace.setInteraction(true);
          await sweepView(handle, signal);
          trace.setInteraction(false);
        }
        if (scenario === "settle") {
          trace.request(null);
          await waitMark(trace, "sharp", 12000, signal);
        }
      } else if (scenario === "switch") {
        await waitMark(trace, "settled", 20000, signal);
        for (const id of [SWITCH_SCENES[1]?.id, SWITCH_SCENES[0]?.id, SWITCH_SCENES[1]?.id]) {
          if (!id) continue;
          setSceneId(id);
          trace.request(id);
          await waitMark(trace, "settled", 20000, signal);
        }
      } else {
        await waitMark(trace, "settled", 20000, signal);
      }
      const run = trace.finish(viewer.ref.current?.getRendererBackend() ?? null);
      if (run) {
        collected.push(run);
        setRuns([...collected]);
      }
    }
  }

  const summary = runs.length > 0
    ? buildQualityReport({
      generatedAt: new Date(0).toISOString(),
      device: null,
      coverage: qualityCoverage({ requested: renderer, observed: null, hasWebGPU: false }),
      runs,
    }).summary
    : null;
  const device = currentDevice();

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{t("Quality baseline")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        {t("Record five cold or warm runs and export the median, range, frame time, and memory. Commit time is not screen presentation time.")}
      </p>
      <div className={pageControlsClassName}>
        <div className={controlLabelClassName}>
          {t("Scenario")}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Scenario")}>
            {SCENARIOS.map((value) => (
              <button
                key={value}
                type="button"
                className={segmentedButtonClassName}
                aria-pressed={scenario === value}
                disabled={running}
                onClick={() => setScenario(value)}
              >
                {t(scenarioLabel(value))}
              </button>
            ))}
          </div>
        </div>
        <div className={controlLabelClassName}>
          {t("Texture cache")}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Texture cache")}>
            {(["cold", "warm"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={segmentedButtonClassName}
                aria-pressed={cache === value}
                disabled={running}
                onClick={() => setCache(value)}
              >
                {value === "cold" ? t("Cold cache") : t("Warm cache")}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={segmentedButtonClassName}
          disabled={running}
          onClick={() => {
            abortRef.current?.abort();
            const controller = new AbortController();
            abortRef.current = controller;
            setRuns([]);
            setRunning(true);
            void runBenchmark(controller.signal).then(() => {
              if (!controller.signal.aborted) setStatus(t("Quality run complete"));
            }, (error: unknown) => {
              if (error instanceof DOMException && error.name === "AbortError") return;
              setStatus(error instanceof Error ? error.message : t("Quality run failed"));
            }).finally(() => {
              if (abortRef.current === controller) setRunning(false);
            });
          }}
        >
          {running ? t("Running quality baseline") : t("Run five times")}
        </button>
        <button
          type="button"
          className={segmentedButtonClassName}
          disabled={running || runs.length === 0}
          onClick={() => downloadReport(runs, device, renderer, scenario, cache)}
        >
          {t("Export JSON")}
        </button>
      </div>
      <p className="mt-3 text-sm text-muted">
        {t("Device group")}: {device.group}
        {status ? ` · ${status}` : ""}
      </p>
      {running && generation > 0 ? (
        <PanoViewer
          key={`${renderer}-${generation}`}
          ref={viewer.ref}
          renderer={renderer}
          qualityTrace={trace}
          initialView={{ yaw: 0, pitch: 0, fov: 75 }}
          controls={false}
          contextMenu={false}
          className="mt-4 overflow-hidden rounded-lg border border-line"
          style={{ height: playgroundViewerHeight }}
        >
          {scenario === "switch" ? (
            <Scenes scenes={SWITCH_SCENES} activeSceneId={sceneId} />
          ) : (
            <Tile {...tile} />
          )}
        </PanoViewer>
      ) : null}
      {summary ? <QualitySummary summary={summary} /> : null}
    </section>
  );
}

function QualitySummary({
  summary,
}: {
  summary: ReturnType<typeof buildQualityReport>["summary"];
}) {
  const { t } = usePlaygroundLanguage();
  return (
    <div className="mt-4 text-sm">
      <p>
        {t("First visible")}: {formatMs(summary.firstVisibleMs.median)}
        {" "}({formatMs(summary.firstVisibleMs.min)}–{formatMs(summary.firstVisibleMs.max)})
        {" · "}
        {t("Sharp frame")}: {formatMs(summary.sharpMs.median)}
        {" "}({formatMs(summary.sharpMs.min)}–{formatMs(summary.sharpMs.max)})
        {" · "}
        {t("Unmet")}: {summary.unmetRequests}
      </p>
      <p className="mt-1">
        {t("Interaction P95")}: {formatMs(summary.interaction.p95Ms.median)}
        {" · "}
        {t("Frames over 50 ms")}: {formatRatio(summary.interaction.over50msRatio.median)}
        {" · "}
        {t("Texture peak")}: {formatBytes(summary.textureEstimatePeakBytes.median)}
      </p>
    </div>
  );
}

function downloadReport(
  runs: readonly PanoQualityRun[],
  device: PanoQualityDevice,
  renderer: "auto" | "webgl",
  scenario: PanoQualityScenario,
  cache: PanoQualityCache,
) {
  const observed = runs.find((run) => run.backend)?.backend ?? null;
  const report = buildQualityReport({
    generatedAt: new Date().toISOString(),
    device,
    coverage: qualityCoverage({
      requested: renderer,
      observed,
      hasWebGPU: "gpu" in navigator && navigator.gpu != null,
    }),
    runs,
  });
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `pano-quality-${scenario}-${cache}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
