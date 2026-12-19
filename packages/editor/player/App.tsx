import { useCallback, useEffect, useState } from "react";
import {
  loadPanoProject,
  type LazyPanoProject,
  type PanoGeoMapSource,
} from "@ericchen1990/pano-view";
import { PanoPlayer } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";
import "./styles.css";
import { parseMapSources } from "./map-sources";

const PROJECT_URL = new URL("./project.json", document.baseURI).href;
const MAP_SOURCES_URL = new URL("./map-sources.json", document.baseURI).href;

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
  const [project, setProject] = useState<LazyPanoProject>();
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState("Loading tour…");
  const [notice, setNotice] = useState<string>();
  const [mapSources, setMapSources] = useState<PanoGeoMapSource[]>();
  const [reloadToken, setReloadToken] = useState(0);

  const load = useCallback(() => {
    const controller = new AbortController();
    setError(undefined);
    setStatus("Loading tour…");
    setProject(undefined);
    setMapSources(undefined);
    setNotice(undefined);
    loadPanoProject(PROJECT_URL, {
      mode: "lazy",
      requestInit: { signal: controller.signal },
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setProject(loaded);
        setStatus("");
        const title = loaded.title?.trim();
        document.title = title || "Panorama tour";
        if (loaded.geoMap) {
          void fetch(MAP_SOURCES_URL, { signal: controller.signal })
            .then((response) => {
              if (!response.ok) throw new Error("Map sources unavailable");
              return response.json();
            })
            .then((value: unknown) => {
              if (controller.signal.aborted) return;
              const sources = parseMapSources(value);
              if (!sources.length) throw new Error("No map source configured");
              setMapSources(sources);
            })
            .catch(() => {
              if (!controller.signal.aborted) {
                setNotice("Online map unavailable. Configure map-sources.json on the site to enable it.");
              }
            });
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

  if (!project) {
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
      <PanoPlayer project={project} className="tour-player__viewer" geoMapSources={mapSources}
        onCustomAction={(event) => {
          setNotice(`Custom action "${event.action.actionId}" needs a host application and is unavailable in this standalone site.`);
        }}
        onTransitionError={({ error: cause }) => setError(errorText(cause))}
      />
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
