import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PanoMapOverlay,
  PanoOverlay,
  PanoSceneLoadProgress,
  PanoSceneMenu,
  PanoViewer,
  ProjectScenes,
  loadPanoProject,
  type LoadedPanoProject,
  type ProjectPopupDefinition,
} from "@ericchen1990/pano-view";
import { ProjectPopupDialog } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";
import "./styles.css";

const PROJECT_URL = new URL("./project.json", document.baseURI).href;

function errorText(cause: unknown): string {
  if (cause instanceof Error) return cause.message || cause.name;
  if (cause && typeof cause === "object" && "type" in cause) {
    const event = cause as Event & { message?: string; target?: EventTarget | null };
    if (typeof event.message === "string" && event.message) return event.message;
    const target = event.target;
    if (target && "src" in target && typeof (target as { src?: unknown }).src === "string") {
      return `Could not load ${(target as { src: string }).src}`;
    }
    return `Could not load media (${event.type || "error"})`;
  }
  return String(cause);
}

export function App() {
  const [project, setProject] = useState<LoadedPanoProject>();
  const [activeSceneId, setActiveSceneId] = useState<string>();
  const [popup, setPopup] = useState<ProjectPopupDefinition | null>(null);
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState("Loading tour…");
  const [notice, setNotice] = useState<string>();
  const [reloadToken, setReloadToken] = useState(0);

  const load = useCallback(() => {
    const controller = new AbortController();
    setError(undefined);
    setStatus("Loading tour…");
    setProject(undefined);
    setPopup(null);
    loadPanoProject(PROJECT_URL, {
      requestInit: { signal: controller.signal },
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setProject(loaded);
        setActiveSceneId(loaded.initialSceneId);
        setStatus("");
        const title = loaded.title?.trim();
        document.title = title || "Panorama tour";
        if (loaded.geoMap) {
          setNotice(
            "This tour includes an online map, but basemap providers are not bundled with the standalone site. Floor plans and other tour features still work.",
          );
        } else {
          setNotice(undefined);
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorText(cause));
        setStatus("");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => load(), [load, reloadToken]);

  const menuItems = useMemo(
    () =>
      project?.scenes.map(({ scene, title }) => ({
        id: scene.id,
        title: title ?? scene.id,
        thumbnailUrl: scene.previewUrl,
      })) ?? [],
    [project],
  );

  if (error) {
    return (
      <div className="tour-player">
        <p className="tour-player__error" role="alert">
          {error}
          <button type="button" onClick={() => setReloadToken((value) => value + 1)}>
            Retry
          </button>
        </p>
      </div>
    );
  }

  if (!project || !activeSceneId) {
    return (
      <div className="tour-player">
        <p className="tour-player__status" role="status">
          {status || "Loading tour…"}
        </p>
      </div>
    );
  }

  return (
    <div className="tour-player">
      <PanoViewer className="tour-player__viewer" aria-label={project.title ?? "Panorama tour"}>
        <ProjectScenes
          project={project}
          activeSceneId={activeSceneId}
          onActiveSceneIdChange={(id) => {
            setActiveSceneId(id);
            setPopup(null);
          }}
          transition="dissolve"
          onPopupRequest={({ popup: next }) => setPopup(next)}
          onCustomAction={(event) => {
            setNotice(
              `Custom action "${event.action.actionId}" needs a host application and is unavailable in this standalone site.`,
            );
          }}
          onTransitionError={({ error: cause }) => setError(errorText(cause))}
        />
        <PanoOverlay>
          <PanoSceneLoadProgress />
          {menuItems.length > 1 ? (
            <PanoSceneMenu
              items={menuItems}
              activeId={activeSceneId}
              onSelect={(id) => {
                setActiveSceneId(id);
                setPopup(null);
              }}
              collapsible
              showArrows
            />
          ) : null}
          {project.map ? (
            <PanoMapOverlay
              map={project.map}
              activeSceneId={activeSceneId}
              onSelectScene={(sceneId) => {
                setActiveSceneId(sceneId);
                setPopup(null);
              }}
            />
          ) : null}
          <ProjectPopupDialog
            popup={popup}
            onOpenChange={(open) => {
              if (!open) setPopup(null);
            }}
          />
        </PanoOverlay>
      </PanoViewer>
      {notice ? (
        <div className="tour-player__notice" role="status">
          <p>{notice}</p>
          <button type="button" onClick={() => setNotice(undefined)}>
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
