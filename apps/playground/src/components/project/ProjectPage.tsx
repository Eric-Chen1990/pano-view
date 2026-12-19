import { demoContent } from "../../public-content";
import { message, type LocalizedMessage } from "../../i18n/locale";
import { usePlaygroundLanguage } from "../../i18n/language";
import { PanoPlayer, ProjectPopupDialog } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/ui/styles.css";
import { useEffect, useState } from "react";
import {
  PanoOverlay,
  PanoViewer,
  ProjectScenes,
  PanoDataError,
  loadPanoProject,
  type LazyPanoProject,
  type LoadedPanoProject,
  type ProjectPopupDefinition,
} from "@ericchen1990/pano-view";
import { ExampleCode } from "../ExampleCode";
import { SiteHeader } from "../SiteHeader";
import { SiteFooter } from "../SiteFooter";
import {
  controlLabelClassName,
  pageSectionClassName,
  playgroundViewerHeight,
  segmentedButtonActiveClassName,
  segmentedButtonClassName,
  shellClassName,
} from "../../ui";
import { cn } from "../../cn";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { playgroundRenderMode } from "../../viewer-mode";

const projectUrl = "/fixtures/projects/tour/project-v2.json";

const PLAYER_SNIPPET = `import { useEffect, useState } from "react";
import { loadPanoProject, type LazyPanoProject } from "@ericchen1990/pano-view/data";
import { PanoPlayer } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

export function Tour() {
  const [project, setProject] = useState<LazyPanoProject>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject(${JSON.stringify(projectUrl)}, { mode: "lazy", requestInit: { signal: controller.signal } })
      .then((loaded) => { if (!controller.signal.aborted) setProject(loaded); })
      .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!project) return <p role="status">Loading tour…</p>;
  return <PanoPlayer project={project} style={{ height: ${JSON.stringify(playgroundViewerHeight)} }} />;
}`;

const PROJECT_SNIPPET = `import { useEffect, useState } from "react";
import {
  PanoOverlay,
  PanoViewer,
  ProjectScenes,
  loadPanoProject,
  type LoadedPanoProject,
  type ProjectPopupDefinition,
} from "@ericchen1990/pano-view";
import { ProjectPopupDialog } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

export function Tour() {
  const [project, setProject] = useState<LoadedPanoProject>();
  const [activeSceneId, setActiveSceneId] = useState<string>();
  const [error, setError] = useState<string>();
  const [popup, setPopup] = useState<ProjectPopupDefinition | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject(${JSON.stringify(projectUrl)}, {
      requestInit: { signal: controller.signal },
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setProject(loaded);
        setActiveSceneId(loaded.initialSceneId);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!project) return <p role="status">Loading tour…</p>;

  return (
    <PanoViewer style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}>
      <ProjectScenes
        project={project}
        activeSceneId={activeSceneId}
        onActiveSceneIdChange={(id) => {
          setActiveSceneId(id);
          setPopup(null);
        }}
        onPopupRequest={({ popup }) => setPopup(popup)}
        transition="dissolve"
      />
      <PanoOverlay>
        <ProjectPopupDialog
          popup={popup}
          onOpenChange={(open) => {
            if (!open) setPopup(null);
          }}
        />
      </PanoOverlay>
    </PanoViewer>
  );
}`;

export function ProjectPage() {
  const { locale, t } = usePlaygroundLanguage();
  const [showFullPlayer, setShowFullPlayer] = useState(false);
  const [player, setPlayer] = useState<LazyPanoProject>();
  const [playerError, setPlayerError] = useState<string>();
  const [popup, setPopup] = useState<ProjectPopupDefinition | null>(null);
  const [project, setProject] = useState<LoadedPanoProject>();
  const [error, setError] = useState<string>();
  const [activeSceneId, setActiveSceneId] = useState<string>();
  const [status, setStatus] = useState<LocalizedMessage>("Loading project.json…");
  useEffect(() => {
    if (!showFullPlayer || player) return;
    const controller = new AbortController();
    let cancelled = false;
    let loaded = false;
    loadPanoProject(projectUrl, { mode: "lazy", requestInit: { signal: controller.signal } })
      .then((result) => {
        loaded = true;
        if (!cancelled) setPlayer(result);
      })
      .catch((cause: unknown) => {
        if (!cancelled && !controller.signal.aborted) setPlayerError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      cancelled = true;
      // Lazy scene loads keep using this signal after the project index arrives.
      if (!loaded) controller.abort();
    };
  }, [player, showFullPlayer]);
  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject(projectUrl, {
      requestInit: { signal: controller.signal },
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setProject(loaded);
        setActiveSceneId(loaded.initialSceneId);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof PanoDataError
            ? `${cause.code}: ${cause.message}`
            : String(cause)
        );
      });
    return () => controller.abort();
  }, []);

  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section
        className={cn(pageSectionClassName, "mt-8")}
        aria-labelledby="project-title"
      >
        <ExamplePageHeading
          id="project-title"
          title={t(demoContent["/project"].title)}
          description={t(demoContent["/project"].description)}
        />
        <p
          role={error ? "alert" : "status"}
          className="m-0 border-b border-[#244047] px-6 py-3 text-sm text-[#9ab1b7]"
        >
          {t(error ?? status)}
        </p>
        <div className="my-3 flex flex-wrap gap-1.5" role="group" aria-label={locale === "en" ? "React API" : "React 接入方式"}>
          {([false, true] as const).map((full) => <button type="button" key={String(full)}
            className={cn(segmentedButtonClassName, full === showFullPlayer && segmentedButtonActiveClassName)}
            aria-pressed={full === showFullPlayer} onClick={() => { setPlayerError(undefined); setShowFullPlayer(full); }}>
            {full ? "PanoPlayer" : "ProjectScenes"}
          </button>)}
        </div>
        {showFullPlayer ? player ? (
          <PanoPlayer project={player} renderer={playgroundRenderMode().renderer} style={{ height: playgroundViewerHeight }} />
        ) : <p role={playerError ? "alert" : "status"}>{playerError ?? t("Loading project.json…")}</p> : project ? (
          <>
            <div className={cn(controlLabelClassName, "mb-4")}>{t("Scene")}<div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={t("Project scenes")}
              >
                {project.scenes.map((entry) => (
                  <button
                    key={entry.scene.id}
                    type="button"
                    className={cn(
                      segmentedButtonClassName,
                      activeSceneId === entry.scene.id &&
                        segmentedButtonActiveClassName
                    )}
                    aria-pressed={activeSceneId === entry.scene.id}
                    onClick={() => { setActiveSceneId(entry.scene.id); setPopup(null); }}
                  >
                    {entry.title ?? entry.scene.id}
                  </button>
                ))}
              </div>
            </div>
            <PanoViewer style={{ height: playgroundViewerHeight }}>
              <ProjectScenes
                project={project}
                activeSceneId={activeSceneId}
                onActiveSceneIdChange={(id) => { setActiveSceneId(id); setPopup(null); }}
                onPopupRequest={({ popup }) => setPopup(popup)}
                transition="dissolve"
                onSceneReady={(id) => setStatus(message("Ready: {scene}", { scene: id }))}
                onTransitionError={({ sceneId }) =>
                  setStatus(message("Could not load {name}", { name: sceneId }))
                }
                onHotspotClick={({ hotspot }) =>
                  setStatus(message("Clicked: {label}", { label: hotspot.label ?? hotspot.id }))
                }
                onHotspotError={({ hotspot }) =>
                  setStatus(
                    message("Could not play or load {label}", { label: hotspot.label ?? hotspot.id })
                  )
                }
              />
              <PanoOverlay>
                <ProjectPopupDialog closeLabel={t("Close")} popup={popup} onOpenChange={(open) => { if (!open) setPopup(null); }} />
              </PanoOverlay>
            </PanoViewer>
          </>
        ) : null}
        <ExampleCode
          json={{ format: "project", files: [{
            label: "project.json",
            blurb: t("Open the source in its demo directory to preserve its relative viewer and media URLs."),
            url: projectUrl,
          }] }}
          react={{
            blurb: showFullPlayer
              ? (locale === "en" ? "PanoPlayer presents the authored tour with on-demand scene loading." : "PanoPlayer 按需加载场景，并按工程配置呈现访客界面。")
              : t("loadPanoProject resolves viewer.json and hotspot assets. ProjectScenes drives navigation; onPopupRequest hands shared content to ProjectPopupDialog."),
            code: showFullPlayer ? PLAYER_SNIPPET : PROJECT_SNIPPET,
            label: showFullPlayer ? "loadPanoProject + PanoPlayer" : "loadPanoProject + ProjectScenes",
          }}
        />
      </section>
      <SiteFooter label="@ericchen1990/pano-view · static projects" />
    </main>
  );
}
