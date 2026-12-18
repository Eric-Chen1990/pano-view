import {
  buildScaleProject,
  clearPanoTextureCache,
  createPanoQualityTrace,
  loadPanoProject,
  measureProjectCatalog,
  PanoViewer,
  Scenes,
  usePanoViewer,
  type LazyPanoProject,
  type PanoProjectDefinition,
  type ProjectCatalogMeasurement,
  type ViewerConfig,
} from "@ericchen1990/pano-view";
import { useMemo, useRef, useState, useEffect } from "react";
import { CUBE_VIEWER_CONFIG } from "../../constants";
import { usePlaygroundLanguage } from "../../i18n/language";
import { playgroundViewerHeight, segmentedButtonClassName } from "../../ui";

const COUNTS = [100, 1_000, 3_000] as const;
const viewerConfig = CUBE_VIEWER_CONFIG satisfies ViewerConfig;

function percentile(values: readonly number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[rank] ?? null;
}

function formatMs(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : `${Math.round(value)} ms`;
}

function formatBytes(value: number): string {
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function visibleCatalog(sceneCount: number): PanoProjectDefinition {
  const project = buildScaleProject({ sceneCount, source: "viewerUrl", viewerConfig });
  return {
    ...project,
    scenes: project.scenes.map((scene, index) => index > 1 ? scene : {
      ...scene,
      source: {
        viewerConfig,
        baseUrl: `/fixtures/panorama/cube-tiles/${index + 1}`,
      },
    }),
  };
}

function waitMark(
  trace: ReturnType<typeof createPanoQualityTrace>,
  which: "first-visible" | "settled",
  timeoutMs: number,
  signal: AbortSignal,
): Promise<boolean> {
  let timer: number | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = window.setTimeout(() => resolve(false), timeoutMs);
  });
  return Promise.race([trace.waitFor(which, signal), timeout]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer);
  });
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("The measurement was cancelled.", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("The measurement was cancelled.", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function LargeTourBenchmark({
  renderer,
  onActiveChange,
}: {
  renderer: "auto" | "webgl";
  onActiveChange: (active: boolean) => void;
}) {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const trace = useMemo(() => createPanoQualityTrace(), []);
  const abortRef = useRef<AbortController | null>(null);
  const [rows, setRows] = useState<ProjectCatalogMeasurement[]>([]);
  const [sceneCount, setSceneCount] = useState<(typeof COUNTS)[number]>(1000);
  const [sceneId, setSceneId] = useState("0");
  const [scenes, setScenes] = useState<Awaited<ReturnType<LazyPanoProject["loadScene"]>>["scene"][]>([]);
  const [running, setRunning] = useState<"catalog" | "route" | null>(null);
  const [routeReport, setRouteReport] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => onActiveChange(false), [onActiveChange]);

  async function measureCatalogs() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning("catalog");
    setError("");
    try {
      const next: ProjectCatalogMeasurement[] = [];
      for (const count of COUNTS) {
        for (const source of ["viewerUrl", "viewerConfig"] as const) {
          if (controller.signal.aborted) return;
          next.push(await measureProjectCatalog({ sceneCount: count, source, viewerConfig }));
          setRows([...next]);
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (abortRef.current === controller) setRunning(null);
    }
  }

  async function measureRoute() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning("route");
    setError("");
    setRouteReport("");
    setScenes([]);
    try {
      const viewerRequests = () => performance.getEntriesByType("resource")
        .filter((entry) => entry.name.includes("viewer.json")).length;
      const before = viewerRequests();
      clearPanoTextureCache();
      const loaded = await loadPanoProject(visibleCatalog(sceneCount), {
        baseUrl: window.location.href,
        mode: "lazy",
        requestInit: { signal: controller.signal },
      });
      if (!("loadScene" in loaded)) throw new Error("Expected a lazy project");
      const first = await loaded.loadScene("0", { signal: controller.signal });
      const second = await loaded.loadScene("1", { signal: controller.signal });
      onActiveChange(true);
      await delay(80, controller.signal);
      setScenes([first.scene, second.scene]);
      setSceneId("0");
      trace.cancel();
      trace.begin({ label: `${sceneCount} scenes`, scenario: "switch", cache: "cold", sceneId: "0" });
      const started = await waitMark(trace, "first-visible", 20000, controller.signal);
      if (!started) throw new Error("The first scene did not become visible.");
      const switches = ["1", "0", "1", "0"];
      for (const id of switches) {
        setSceneId(id);
        trace.request(id);
        const ready = await waitMark(trace, "first-visible", 20000, controller.signal);
        if (!ready) throw new Error(`Scene ${id} did not become visible.`);
        await delay(50, controller.signal);
      }
      const run = trace.finish(viewer.ref.current?.getRendererBackend() ?? null);
      const switchTimes = (run?.requests.slice(1) ?? [])
        .map((request) => request.firstVisibleMs)
        .filter((value): value is number => value !== null);
      const requests = viewerRequests() - before;
      setRouteReport([
        `${t("Renderer backend")}: ${run?.backend ?? "—"}`,
        `${t("First visible")}: ${formatMs(run?.requests[0]?.firstVisibleMs ?? null)}`,
        `${t("Switch P50")}: ${formatMs(percentile(switchTimes, 50))}`,
        `${t("Switch P95")}: ${formatMs(percentile(switchTimes, 95))}`,
        `${t("Requests")}: ${requests}`,
        `${t("Resident descriptions")}: ${loaded.cachedSceneCount()} / ${sceneCount}`,
      ].join(" · "));
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      trace.cancel();
      onActiveChange(false);
      if (abortRef.current === controller) setRunning(null);
    }
  }

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{t("Large tour catalog")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        {t("Catalog measurement compares document size and lazy index time for linked viewer.json files and embedded viewer config. It does not decode panoramas. The visible route then times two real scenes inside the selected catalog; other scenes stay linked and are not requested. Times are renderer commit times, not screen presentation times.")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {COUNTS.map((count) => (
          <button key={count} type="button" className={segmentedButtonClassName} aria-pressed={sceneCount === count} onClick={() => setSceneCount(count)}>
            {count}
          </button>
        ))}
        <button type="button" className={segmentedButtonClassName} disabled={running !== null} onClick={() => void measureCatalogs()}>
          {t("Measure catalogs")}
        </button>
        <button type="button" className={segmentedButtonClassName} disabled={running !== null} onClick={() => void measureRoute()}>
          {t("Measure visible route")}
        </button>
      </div>
      {rows.length ? (
        <table className="mt-4 w-full max-w-3xl text-left text-sm">
          <thead>
            <tr>
              <th>{t("Scene count")}</th>
              <th>{t("Source")}</th>
              <th>{t("Manifest")}</th>
              <th>{t("Parse")}</th>
              <th>{t("Resident descriptions")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.sceneCount}-${row.source}`}>
                <td>{row.sceneCount}</td>
                <td>{row.source === "viewerUrl" ? t("Linked viewer.json") : t("Embedded viewer config")}</td>
                <td>{formatBytes(row.manifestBytes)}</td>
                <td>{formatMs(row.parseMs)}</td>
                <td>{row.cachedSceneCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {routeReport ? <p className="mt-3 text-sm text-muted">{routeReport}</p> : null}
      {error ? <p role="alert" className="mt-3 text-sm text-muted">{error}</p> : null}
      {running === "route" && scenes.length > 0 ? (
        <PanoViewer
          ref={viewer.ref}
          renderer={renderer}
          qualityTrace={trace}
          initialView={{ yaw: 0, pitch: 0, fov: 75 }}
          controls={false}
          contextMenu={false}
          className="mt-4 overflow-hidden rounded-lg border border-line"
          style={{ height: playgroundViewerHeight }}
        >
          <Scenes scenes={scenes} activeSceneId={sceneId} transition="none" />
        </PanoViewer>
      ) : null}
    </section>
  );
}
