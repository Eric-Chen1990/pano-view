import { message, type LocalizedMessage } from "../../i18n/locale";
import { usePlaygroundLanguage } from "../../i18n/language";
import {
  findProjectScenePath,
  isOverlayCorner,
  loadPanoProject,
  PanoDataError,
  PanoMapOverlay,
  PANO_OVERLAY_ALIGNS,
  PanoOverlay,
  PanoViewer,
  projectFloorMap,
  ProjectScenes,
  queryProjectScenes,
  type LazyPanoProject,
  type PanoOverlayAlign,
  type PanoOverlayAxis,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";
import { useEffect, useMemo, useState } from "react";
import { cn } from "../../cn";
import {
  controlInputClassName,
  controlLabelClassName,
  pageControlsClassName,
  pageSectionClassName,
  playgroundViewerHeight,
  segmentedButtonActiveClassName,
  segmentedButtonClassName,
  shellClassName,
} from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";
import { FLOOR_TOUR_PROJECT } from "./floor-tour";

type PresentationMode = "panel" | "dialog";
type RouteState = { path: readonly string[]; step: number };

function buildMapSnippet(
  presentation: PresentationMode,
  align: PanoOverlayAlign,
  axis: PanoOverlayAxis,
  customToggle: boolean,
): string {
  const width = presentation === "dialog" ? 52 : 260;
  const height = presentation === "dialog" ? 52 : 180;
  return `import { useEffect, useMemo, useState } from "react";
import {
  findProjectScenePath,
  loadPanoProject,
  PanoMapOverlay,
  PanoOverlay,
  PanoViewer,
  projectFloorMap,
  ProjectScenes,
  queryProjectScenes,
  type LazyPanoProject,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

const projectDocument = ${JSON.stringify(FLOOR_TOUR_PROJECT, null, 2)};

export function FloorPlanTour() {
  const [project, setProject] = useState<LazyPanoProject>();
  const [activeSceneId, setActiveSceneId] = useState<string>();
  const [previewFloorId, setPreviewFloorId] = useState<string>();
  const [query, setQuery] = useState("");
  const [route, setRoute] = useState<readonly string[] | null>(null);
  const [step, setStep] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject(projectDocument, {
      baseUrl: window.location.href,
      mode: "lazy",
      requestInit: { signal: controller.signal },
    }).then((loaded) => {
      if (controller.signal.aborted) return;
      setProject(loaded);
      setActiveSceneId(loaded.initialSceneId);
    }).catch((error: Error) => {
      if (!controller.signal.aborted) console.error(error);
    });
    return () => controller.abort();
  }, []);

  const scene = project?.sceneIndex.find((entry) => entry.id === activeSceneId);
  const floorId = previewFloorId ?? scene?.floorId;
  const map = project ? projectFloorMap(project, floorId) : undefined;
  const matches = useMemo(
    () => project ? queryProjectScenes(project, { text: query, limit: 8 }) : [],
    [project, query],
  );
  const nextId = route?.[step + 1];

  if (!project || !activeSceneId || !map) return <p role="status">Loading tour…</p>;

  return (
    <div>
      <div>
        {project.floors?.map((floor) => (
          <button key={floor.id} type="button" onClick={() => setPreviewFloorId(floor.id === scene?.floorId ? undefined : floor.id)}>
            {floor.title ?? floor.id}
          </button>
        ))}
      </div>
      <PanoViewer style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}>
        <ProjectScenes
          project={project}
          activeSceneId={activeSceneId}
          onActiveSceneIdChange={setActiveSceneId}
          prefetchSceneIds={nextId ? [nextId] : undefined}
          reloadKey={reloadKey}
          transition="dissolve"
          onSceneReady={(id) => {
            setPreviewFloorId(undefined);
            if (!route || route[step + 1] !== id) return;
            setStep((current) => current + 1);
          }}
        />
        <PanoOverlay>
          <PanoMapOverlay
            map={map}
            activeSceneId={activeSceneId}
            presentation="${presentation}"
            anchor={{ align: "${align}"${isOverlayCorner(align) ? `, axis: "${axis}"` : ""}, inset: 16 }}
            width={${width}}
            height={${height}}
            dialogWidth={640}
            dialogHeight={480}
            onSelectScene={setActiveSceneId}
${presentation === "panel" && customToggle ? `            toggle={{
              style: { background: "#0c4a6e", color: "#7dd3fc", border: "1px solid #7dd3fc" },
              icon: ({ collapsed }) => (collapsed ? "+" : "–"),
            }}
` : ""}          />
        </PanoOverlay>
      </PanoViewer>
      <label>Search<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      {matches.map((entry) => (
        <button key={entry.id} type="button" onClick={() => {
          const path = findProjectScenePath(project, activeSceneId, entry.id);
          if (!path || path.length < 2) return;
          setRoute(path);
          setStep(0);
        }}>{entry.title ?? entry.id}</button>
      ))}
      <button type="button" disabled={!nextId} onClick={() => nextId && setActiveSceneId(nextId)}>Next step</button>
      <button type="button" onClick={() => setReloadKey((value) => value + 1)}>Retry step</button>
    </div>
  );
}`;
}

export function MapPage() {
  const { t } = usePlaygroundLanguage();
  const [project, setProject] = useState<LazyPanoProject>();
  const [error, setError] = useState<string>();
  const [activeSceneId, setActiveSceneId] = useState<string>();
  const [readySceneId, setReadySceneId] = useState<string>();
  const [previewFloorId, setPreviewFloorId] = useState<string>();
  const [query, setQuery] = useState("");
  const [zone, setZone] = useState("");
  const [route, setRoute] = useState<RouteState | null>(null);
  const [routeNote, setRouteNote] = useState<LocalizedMessage | "">("");
  const [reloadKey, setReloadKey] = useState(0);
  const [failedSceneId, setFailedSceneId] = useState<string>();
  const [status, setStatus] = useState<LocalizedMessage>("Loading map demo…");
  const [presentation, setPresentation] = useState<PresentationMode>("panel");
  const [align, setAlign] = useState<PanoOverlayAlign>("bottom-left");
  const [axis, setAxis] = useState<PanoOverlayAxis>("horizontal");
  const [customToggle, setCustomToggle] = useState(false);
  const snippet = useMemo(
    () => buildMapSnippet(presentation, align, axis, customToggle),
    [align, axis, customToggle, presentation],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject(FLOOR_TOUR_PROJECT, {
      baseUrl: window.location.href,
      mode: "lazy",
      requestInit: { signal: controller.signal },
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setProject(loaded);
        setActiveSceneId(loaded.initialSceneId);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof PanoDataError ? `${cause.code}: ${cause.message}` : String(cause));
      });
    return () => controller.abort();
  }, []);

  const locatedSceneId = failedSceneId && readySceneId && failedSceneId === activeSceneId
    ? readySceneId
    : activeSceneId;
  const located = project?.sceneIndex.find((scene) => scene.id === locatedSceneId);
  const shownFloorId = previewFloorId ?? located?.floorId;
  const map = project ? projectFloorMap(project, shownFloorId) : undefined;
  const zones = useMemo(() => {
    const values = new Set<string>();
    for (const scene of project?.sceneIndex ?? []) {
      if (scene.zone) values.add(scene.zone);
    }
    return [...values];
  }, [project]);
  const searchable = project ? queryProjectScenes(project, { text: query, zone: zone || undefined, limit: 8 }) : [];
  const nextId = route?.path[route.step + 1];
  const destination = route?.path[route.path.length - 1];

  function guideTo(targetId: string) {
    if (!project || !locatedSceneId) return;
    const path = findProjectScenePath(project, locatedSceneId, targetId);
    if (!path) {
      setRoute(null);
      setRouteNote("Unreachable");
      return;
    }
    if (path.length < 2) {
      setRoute(null);
      setRouteNote("Already there");
      return;
    }
    setActiveSceneId(locatedSceneId);
    setFailedSceneId(undefined);
    setRoute({ path, step: 0 });
    setRouteNote("Route ready");
  }

  function replacementRoute() {
    if (!project || !route || !readySceneId || !failedSceneId || !destination) return null;
    if (failedSceneId === readySceneId || failedSceneId === destination || !route.path.includes(failedSceneId)) return null;
    const path = findProjectScenePath(project, readySceneId, destination, { avoid: [failedSceneId] });
    return path && path.length >= 2 ? path : null;
  }

  function skipFailedStep() {
    const path = replacementRoute();
    if (!path || !readySceneId) return;
    setActiveSceneId(readySceneId);
    setFailedSceneId(undefined);
    setRoute({ path, step: 0 });
    setRouteNote("Route updated");
  }

  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section className={cn(pageSectionClassName, "mt-8")} aria-labelledby="map-title">
        <ExamplePageHeading
          id="map-title"
          title={t("Floor plan map")}
          description={t("Icons switch scenes. Preview another floor without leaving the panorama, search by name or zone, and follow the shortest hotspot route one step at a time.")}
        />
        <p role={error ? "alert" : "status"} className="m-0 border-b border-[#244047] px-6 py-3 text-sm text-[#9ab1b7]">
          {t(error || routeNote || status)}
        </p>
        {project && map && activeSceneId ? (
          <>
            <div className={pageControlsClassName}>
              <div className={controlLabelClassName}>{t("Floor")}<div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Floor")}>
                {project.floors?.map((floor) => (
                  <button
                    key={floor.id}
                    type="button"
                    className={cn(segmentedButtonClassName, shownFloorId === floor.id && segmentedButtonActiveClassName)}
                    aria-pressed={shownFloorId === floor.id}
                    onClick={() => setPreviewFloorId(floor.id === located?.floorId ? undefined : floor.id)}
                  >{floor.title ?? floor.id}</button>
                ))}
              </div></div>
              <label className={controlLabelClassName}>{t("Search scenes")}
                <input className={controlInputClassName} value={query} onChange={(event) => setQuery(event.target.value)} />
              </label>
              <label className={controlLabelClassName}>{t("Zone")}
                <select className={controlInputClassName} value={zone} onChange={(event) => setZone(event.target.value)}>
                  <option value="">{t("All zones")}</option>
                  {zones.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <div className={controlLabelClassName}>{t("Results")}<div className="flex flex-wrap gap-1.5" role="list">
                {searchable.map((scene) => (
                  <button key={scene.id} type="button" className={segmentedButtonClassName} onClick={() => guideTo(scene.id)}>
                    {scene.title ?? scene.id}
                  </button>
                ))}
              </div></div>
              <div className={controlLabelClassName}>{t("Route")}<div className="flex flex-wrap gap-1.5">
                <button type="button" className={segmentedButtonClassName} disabled={!nextId} onClick={() => nextId && setActiveSceneId(nextId)}>{t("Next step")}</button>
                <button type="button" className={segmentedButtonClassName} onClick={() => setReloadKey((value) => value + 1)}>{t("Retry step")}</button>
                <button type="button" className={segmentedButtonClassName} disabled={!replacementRoute()} onClick={skipFailedStep}>{t("Skip step")}</button>
                <button type="button" className={segmentedButtonClassName} disabled={!route} onClick={() => { setRoute(null); setRouteNote(""); }}>{t("Cancel route")}</button>
              </div>
              {route ? <p className="m-0 normal-case tracking-normal">{t("Step {current} of {total}", { current: route.step + 1, total: route.path.length })}</p> : null}
              </div>
              <div className={controlLabelClassName}>{t("Presentation")}<div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Map presentation")}>
                {(["panel", "dialog"] as const).map((mode) => (
                  <button key={mode} type="button" className={cn(segmentedButtonClassName, presentation === mode && segmentedButtonActiveClassName)} aria-pressed={presentation === mode} onClick={() => setPresentation(mode)}>
                    {mode === "panel" ? t("Panel") : t("Dialog button")}
                  </button>
                ))}
              </div></div>
            </div>
            {presentation === "panel" ? (
              <details className="border-b border-line">
                <summary className="px-6 py-4">{t("Placement and appearance")}</summary>
                <div className={pageControlsClassName}>
                  <div className={controlLabelClassName}>{t("Align")}<div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Map align")}>
                    {PANO_OVERLAY_ALIGNS.map((value) => (
                      <button key={value} type="button" className={cn(segmentedButtonClassName, align === value && segmentedButtonActiveClassName)} aria-pressed={align === value} onClick={() => setAlign(value)}>{t(value)}</button>
                    ))}
                  </div></div>
                  {isOverlayCorner(align) ? (
                    <div className={controlLabelClassName}>{t("Axis")}<div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Map axis")}>
                      {(["horizontal", "vertical"] as const).map((value) => (
                        <button key={value} type="button" className={cn(segmentedButtonClassName, axis === value && segmentedButtonActiveClassName)} aria-pressed={axis === value} onClick={() => setAxis(value)}>{t(value)}</button>
                      ))}
                    </div></div>
                  ) : null}
                  <div className={controlLabelClassName}>{t("Edge tab")}<div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Map edge tab")}>
                    <button type="button" className={cn(segmentedButtonClassName, customToggle && segmentedButtonActiveClassName)} aria-pressed={customToggle} onClick={() => setCustomToggle((value) => !value)}>{t("Custom toggle")}</button>
                  </div></div>
                </div>
              </details>
            ) : null}
            <PanoViewer style={{ height: playgroundViewerHeight }}>
              <ProjectScenes
                project={project}
                activeSceneId={activeSceneId}
                onActiveSceneIdChange={setActiveSceneId}
                prefetchSceneIds={nextId ? [nextId] : undefined}
                reloadKey={reloadKey}
                transition="dissolve"
                onSceneReady={(id) => {
                  setReadySceneId(id);
                  setPreviewFloorId(undefined);
                  setFailedSceneId(undefined);
                  setStatus(message("Ready: {scene}", { scene: id }));
                  if (!route || !project) {
                    setRouteNote("");
                    return;
                  }
                  if (id === route.path[route.step]) {
                    setRouteNote((current) => current === "Route failed" ? "" : current);
                    return;
                  }
                  if (id === route.path[route.step + 1]) {
                    setRoute({ ...route, step: route.step + 1 });
                    setRouteNote("");
                    return;
                  }
                  const goal = route.path[route.path.length - 1];
                  const next = goal ? findProjectScenePath(project, id, goal) : null;
                  if (!next) {
                    setRoute(null);
                    setRouteNote("Unreachable");
                    return;
                  }
                  setRoute({ path: next, step: Math.max(0, next.indexOf(id)) });
                  setRouteNote("Route updated");
                }}
                onTransitionError={(event) => {
                  setFailedSceneId(event.sceneId);
                  setRouteNote(route ? "Route failed" : "");
                  setStatus(message("Could not open {scene}", { scene: event.sceneId }));
                }}
              />
              <PanoOverlay>
                <PanoMapOverlay
                  key={`${presentation}:${shownFloorId ?? ""}`}
                  map={map}
                  activeSceneId={locatedSceneId ?? activeSceneId}
                  presentation={presentation}
                  anchor={{ align, ...(isOverlayCorner(align) ? { axis } : {}), inset: 16 }}
                  width={presentation === "dialog" ? 52 : 260}
                  height={presentation === "dialog" ? 52 : 180}
                  dialogWidth={640}
                  dialogHeight={480}
                  title={project.floors?.find((floor) => floor.id === shownFloorId)?.title}
                  onSelectScene={(sceneId) => {
                    setPreviewFloorId(undefined);
                    setFailedSceneId(undefined);
                    setActiveSceneId(sceneId);
                    setRouteNote((current) =>
                      current === "Route failed" || current === "Unreachable" || current === "Already there" ? "" : current);
                    setStatus(message("Map selected: {scene}", { scene: sceneId }));
                  }}
                  toggle={presentation === "panel" && customToggle ? {
                    style: { background: "#0c4a6e", color: "#7dd3fc", border: "1px solid #7dd3fc" },
                    icon: ({ collapsed }) => (collapsed ? "+" : "–"),
                  } : undefined}
                />
              </PanoOverlay>
            </PanoViewer>
          </>
        ) : null}
        <ExampleCode
          json={{
            format: "project",
            files: [{
              label: t("Two-floor project"),
              blurb: t("Add optional floors, and floorId plus zone on each scene. A floor map takes priority; the old project map is the fallback. The editor does not yet round-trip these fields."),
              value: FLOOR_TOUR_PROJECT,
            }],
          }}
          react={{
            blurb: t("Load the same document lazily. Previewing a floor only swaps the map. Search reads the catalog, and the route advances after the destination scene is ready."),
            code: snippet,
            label: "ProjectScenes",
          }}
        />
      </section>
      <SiteFooter label="@ericchen1990/pano-view · floor plan map" />
    </main>
  );
}
