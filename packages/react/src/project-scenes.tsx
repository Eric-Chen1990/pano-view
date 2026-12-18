import { ScenesHostContext } from "./scenes-host";
import { hotspotAction, isLazyPanoProject } from "./data";
import type {
  ProjectHotspotTrigger,
  ProjectCustomHotspotAction,
  LoadedPanoProject,
  LazyPanoProject,
  LoadedProjectScene,
  ProjectHotspotDefinition,
  ProjectHotspotAction,
  ProjectPopupDefinition,
} from "./data";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type HTMLAttributeReferrerPolicy,
} from "react";
import { Scenes, type ScenesProps } from "./scenes";
import { PanoramaViewContext } from "./panorama-view-runtime";
import { SceneLoadProgressContext } from "./scene-load-progress";
import type { HotspotInteractionEvent } from "./hotspot/types";
import { ImageHotspot } from "./hotspot/image-hotspot";
import { GraphicHotspot } from "./hotspot/graphic-hotspot";
import { SequenceHotspot } from "./hotspot/sequence-hotspot";
import { VideoHotspot } from "./hotspot/video-hotspot";
import { AudioHotspot } from "./hotspot/audio-hotspot";
import { TextHotspot } from "./hotspot/text-hotspot";
import { IframeHotspot } from "./hotspot/iframe-hotspot";
import { CalloutHotspot } from "./hotspot/callout-hotspot";
import { PolygonHotspot } from "./hotspot/polygon-hotspot";
import { PolylineHotspot } from "./hotspot/polyline-hotspot";
import { PortalHotspot } from "./hotspot/portal-hotspot";
import { PortalHostContext } from "./hotspot/portal-host";
import { HotspotSizingProvider } from "./hotspot/sizing-context";

export type ProjectHotspotClickEvent = {
  sceneId: string;
  hotspot: ProjectHotspotDefinition;
  interaction: HotspotInteractionEvent;
  defaultPrevented: boolean;
  preventDefault: () => void;
};
export type ProjectHotspotEvent = ProjectHotspotClickEvent & { trigger: ProjectHotspotTrigger };
export type ProjectCustomActionEvent = ProjectHotspotEvent & { action: ProjectCustomHotspotAction };
export type ProjectPopupRequestEvent = {
  sceneId: string;
  hotspot: ProjectHotspotDefinition;
  popup: ProjectPopupDefinition;
};
export type ProjectHotspotErrorEvent = {
  sceneId: string;
  hotspot: ProjectHotspotDefinition;
  error: unknown;
  trigger?: ProjectHotspotTrigger;
};
export type ProjectHotspotRenderContext = {
  sceneId: string;
  playing: boolean;
  onClick: (event: HotspotInteractionEvent) => void;
  onHoverChange: (hovered: boolean, event: HotspotInteractionEvent) => void;
  togglePlayback: () => void;
  reportError: (error: unknown) => void;
  renderDefault: (options?: { onPortalPreviewReady?: () => void }) => ReactNode;
};
export type ProjectScenesProps = Omit<
  ScenesProps,
  "scenes" | "defaultActiveSceneId" | "renderHotspots" | "navigationSceneIds"
> & {
  project: LoadedPanoProject | LazyPanoProject;
  onHotspotEvent?: (event: ProjectHotspotEvent) => void;
  onCustomAction?: (event: ProjectCustomActionEvent) => void | Promise<void>;
  onHotspotClick?: (event: ProjectHotspotClickEvent) => void;
  onPopupRequest?: (event: ProjectPopupRequestEvent) => void;
  onHotspotError?: (event: ProjectHotspotErrorEvent) => void;
  /** Return undefined for the default renderer, or null to hide this hotspot. */
  renderHotspot?: (
    hotspot: ProjectHotspotDefinition,
    context: ProjectHotspotRenderContext
  ) => ReactNode;
};

function projectHasScene(
  project: LoadedPanoProject | LazyPanoProject,
  id: string,
): boolean {
  return isLazyPanoProject(project)
    ? project.sceneIndex.some((scene) => scene.id === id)
    : project.scenes.some(({ scene }) => scene.id === id);
}

function projectCatalogIds(project: LoadedPanoProject | LazyPanoProject): readonly string[] {
  return isLazyPanoProject(project)
    ? project.sceneIndex.map((scene) => scene.id)
    : project.scenes.map(({ scene }) => scene.id);
}

function isMedia(hotspot: ProjectHotspotDefinition): boolean {
  return (
    hotspot.type === "audio" ||
    hotspot.type === "video" ||
    hotspot.type === "sequence"
  );
}

export function handleProjectHotspotClick(
  hotspot: ProjectHotspotDefinition,
  sceneId: string,
  interaction: HotspotInteractionEvent,
  callback: ProjectScenesProps["onHotspotClick"],
  navigate: (id: string) => void,
  toggle: () => void,
  execute?: (action: Exclude<ProjectHotspotAction, { type: "scene" }>, event: ProjectHotspotEvent) => void | Promise<void>,
  trigger: ProjectHotspotTrigger = "click",
  onEvent?: ProjectScenesProps["onHotspotEvent"],
): void | Promise<void> {
  // Keyboard accessibility already prevents the browser's Enter/Space default.
  const nativeWasPrevented = interaction.nativeEvent.defaultPrevented;
  const event: ProjectHotspotEvent = {
    trigger,
    sceneId,
    hotspot,
    interaction,
    defaultPrevented: false,
    preventDefault: () => {
      event.defaultPrevented = true;
    },
  };
  onEvent?.(event);
  if (trigger === "click") callback?.(event);
  if (
    event.defaultPrevented ||
    (!nativeWasPrevented && interaction.nativeEvent.defaultPrevented)
  )
    return;
  const action = hotspotAction(hotspot, trigger);
  if (action?.type === "scene") navigate(action.sceneId);
  else if (action) {
    if (!execute) throw new Error("No handler for hotspot action");
    return execute(action, event);
  } else if (trigger === "click" && isMedia(hotspot)) toggle();
}

function hotspotProps<T extends ProjectHotspotDefinition>({
  type: _type,
  action: _action,
  events: _events,
  label: _label,
  ...props
}: T) {
  return props;
}

/** Shares one mapping for the default renderer and custom renderDefault calls. */
export function ProjectHotspotSource({
  hotspot,
  playing,
  onClick,
  onHoverChange,
  onEnded,
  onError,
  onAudioBlocked,
  onPortalPreviewReady,
}: {
  hotspot: ProjectHotspotDefinition;
  playing: boolean;
  onClick: (event: HotspotInteractionEvent) => void;
  onHoverChange?: (hovered: boolean, event: HotspotInteractionEvent) => void;
  onEnded: () => void;
  onError: (error: unknown) => void;
  onAudioBlocked?: (error: unknown) => void;
  onPortalPreviewReady?: () => void;
}) {
  const common = { ariaLabel: hotspot.label || hotspot.id, onClick, onHoverChange };
  // Narrow each variant before passing serializable data to its existing component.
  switch (hotspot.type) {
    case "portal": {
      const action = hotspotAction(hotspot, "click");
      return <PortalHotspot {...hotspotProps(hotspot)} {...common}
        targetSceneId={action?.type === "scene" ? action.sceneId : ""}
        onPreviewReady={onPortalPreviewReady} onError={onError} />;
    }
    case "image":
      return (
        <ImageHotspot
          {...hotspotProps(hotspot)}
          {...common}
          onError={onError}
        />
      );
    case "graphic":
      return (
        <GraphicHotspot
          {...hotspotProps(hotspot)}
          {...common}
          onError={onError}
        />
      );
    case "text":
      return (
        <TextHotspot {...hotspotProps(hotspot)} {...common} onError={onError} />
      );
    case "iframe":
      return (
        <IframeHotspot
          {...hotspotProps(hotspot)}
          {...common}
          referrerPolicy={
            hotspot.referrerPolicy as HTMLAttributeReferrerPolicy | undefined
          }
          onError={onError}
        />
      );
    case "callout":
      return <CalloutHotspot {...hotspotProps(hotspot)} {...common} />;
    case "polygon":
      return <PolygonHotspot {...hotspotProps(hotspot)} {...common} />;
    case "polyline":
      return <PolylineHotspot {...hotspotProps(hotspot)} {...common} />;
    case "sequence":
      return (
        <SequenceHotspot
          {...hotspotProps(hotspot)}
          {...common}
          playing={playing}
          onEnded={onEnded}
          onError={onError}
        />
      );
    case "video":
      return (
        <VideoHotspot
          {...hotspotProps(hotspot)}
          {...common}
          playing={playing}
          onEnded={onEnded}
          onError={onError}
          onPlaybackError={onError}
        />
      );
    case "audio":
      return (
        <AudioHotspot
          {...hotspotProps(hotspot)}
          {...common}
          playing={playing}
          onEnded={onEnded}
          onError={onError}
          onPlaybackError={hotspot.spatialAudio ? onAudioBlocked : onError}
        />
      );
  }
}

function ProjectHotspot({
  hotspot,
  sceneId,
  navigate,
  canEnterPortal,
  onHotspotClick,
  onHotspotEvent,
  onHotspotError,
  renderHotspot,
  execute,
}: {
  hotspot: ProjectHotspotDefinition;
  sceneId: string;
  navigate: (id: string) => void;
  /** Portal animation requires the destination scene description to be loaded. */
  canEnterPortal: (id: string) => boolean;
  execute: (action: Exclude<ProjectHotspotAction, { type: "scene" }>, event: ProjectHotspotEvent) => void | Promise<void>;
} & Pick<
  ProjectScenesProps,
  "onHotspotClick" | "onHotspotEvent" | "onHotspotError" | "renderHotspot"
>) {
  const portals = useContext(PortalHostContext);
  const [playing, setPlaying] = useState(
    "playing" in hotspot ? hotspot.playing ?? false : false
  );
  const togglePlayback = () => setPlaying((value) => !value);
  const reportError = (error: unknown) => {
    if (isMedia(hotspot)) setPlaying(false);
    onHotspotError?.({ sceneId, hotspot, error });
  };
  const dispatch = (trigger: ProjectHotspotTrigger, interaction: HotspotInteractionEvent) => {
    if (hotspot.visible === false || hotspot.interactive === false || (interaction.source === "pointer" && hotspot.pointerEvents === "none")) return;
    if (trigger !== "click" && (interaction.source !== "pointer" || ("pointerType" in interaction.nativeEvent && interaction.nativeEvent.pointerType === "touch"))) return;
    const failed = (error: unknown) => onHotspotError?.({ sceneId, hotspot, error, trigger });
    try {
      const request = hotspot.type === "portal" && trigger === "click" && portals
        ? (id: string) => {
            if (canEnterPortal(id)) portals.enter(hotspot.id, id);
            else navigate(id);
          }
        : navigate;
      const result = handleProjectHotspotClick(hotspot, sceneId, interaction, onHotspotClick, request, togglePlayback, execute, trigger, onHotspotEvent);
      if (result) void Promise.resolve(result).catch(failed);
    } catch (error) { failed(error); }
  };
  const onClick = (event: HotspotInteractionEvent) => dispatch("click", event);
  const onHoverChange = (hovered: boolean, event: HotspotInteractionEvent) => dispatch(hovered ? "pointerenter" : "pointerleave", event);
  const renderDefault: ProjectHotspotRenderContext["renderDefault"] = (options) => (
    <ProjectHotspotSource
      hotspot={hotspot}
      playing={playing}
      onClick={onClick}
      onHoverChange={onHoverChange}
      onEnded={() => setPlaying(false)}
      onError={reportError}
      onAudioBlocked={(error) => onHotspotError?.({ sceneId, hotspot, error })}
      onPortalPreviewReady={options?.onPortalPreviewReady}
    />
  );
  const rendered = renderHotspot?.(hotspot, {
    sceneId,
    playing,
    onClick,
    onHoverChange,
    togglePlayback,
    reportError,
    renderDefault,
  });
  return rendered === undefined ? renderDefault() : rendered;
}

export function ProjectScenes({
  project,
  activeSceneId,
  onActiveSceneIdChange,
  onSceneReady,
  onTransitionError,
  onHotspotClick,
  onHotspotEvent,
  onHotspotError,
  onPopupRequest,
  onCustomAction,
  renderHotspot,
  ...options
}: ProjectScenesProps) {
  const controls = useContext(PanoramaViewContext);
  if (!controls)
    throw new Error("<ProjectScenes> must be rendered inside <PanoViewer>.");
  const host = useContext(ScenesHostContext);
  const loadStore = useContext(SceneLoadProgressContext);
  const lazy = isLazyPanoProject(project);
  const catalogIds = useMemo(() => projectCatalogIds(project), [project]);
  const [restoredId] = useState(() => {
    const recovery = host?.recovery;
    return recovery?.project === project && projectHasScene(project, recovery.id)
      ? recovery.id
      : null;
  });
  const [selection, setSelection] = useState(() => ({
    project,
    id: restoredId ?? project.initialSceneId,
  }));
  const [loadGeneration, setLoadGeneration] = useState(0);
  const [loadedEntries, setLoadedEntries] = useState<Map<string, LoadedProjectScene>>(
    () => new Map(),
  );
  const [displayId, setDisplayId] = useState<string | null>(null);
  const loadOwner = useMemo(() => ({}), []);
  const failedRef = useRef<{ id: string; generation: number } | null>(null);
  const loadedRef = useRef(loadedEntries);
  const displayIdRef = useRef(displayId);
  const prefetchControllers = useRef(new Map<string, AbortController>());
  loadedRef.current = loadedEntries;
  displayIdRef.current = displayId;

  useLayoutEffect(() => {
    if (!host) return;
    host.project = project;
    return () => {
      if (host.project === project) host.project = null;
    };
  }, [host, project]);

  // Reset uncontrolled selection when a different loaded project is supplied.
  if (selection.project !== project) {
    setSelection({ project, id: project.initialSceneId });
    setLoadedEntries(new Map());
    setDisplayId(null);
    setLoadGeneration((value) => value + 1);
    failedRef.current = null;
  }

  const desiredId =
    activeSceneId ??
    (selection.project === project ? selection.id : project.initialSceneId);

  const eagerEntries = useMemo(() => {
    if (lazy) return null;
    return new Map(
      (project as LoadedPanoProject).scenes.map((entry) => [entry.scene.id, entry]),
    );
  }, [lazy, project]);

  const entries = lazy ? loadedEntries : eagerEntries!;

  const scenes = useMemo(
    () =>
      Array.from(entries.values()).map(({ scene, initialView }) => ({
        ...scene,
        initialView: initialView ?? scene.initialView,
      })),
    [entries],
  );

  const navigate = (id: string) => {
    if (!projectHasScene(project, id)) return;
    if (
      id === desiredId &&
      (failedRef.current?.id === id || (lazy && !loadedRef.current.has(id)))
    ) {
      failedRef.current = null;
      setLoadGeneration((value) => value + 1);
    }
    if (activeSceneId === undefined) setSelection({ project, id });
    onActiveSceneIdChange?.(id);
  };

  useEffect(() => {
    if (!lazy) return;
    const lazyProject = project as LazyPanoProject;
    if (!catalogIds.includes(desiredId)) return;
    if (failedRef.current?.id === desiredId && failedRef.current.generation === loadGeneration)
      return;

    const cached =
      lazyProject.getLoadedScene(desiredId) ?? loadedRef.current.get(desiredId);
    if (cached) {
      setLoadedEntries((current) => {
        if (current.get(desiredId) === cached) return current;
        const next = new Map(current);
        next.set(desiredId, cached);
        return next;
      });
      setDisplayId(desiredId);
      return;
    }

    const controller = new AbortController();
    // Own progress only before the first paintable scene exists; afterward Scenes keeps the live view.
    const trackProgress = displayIdRef.current === null;
    const attempt = trackProgress
      ? loadStore?.begin(loadOwner, desiredId, "loading")
      : null;
    void lazyProject
      .loadScene(desiredId, { signal: controller.signal, priority: "foreground" })
      .then((entry) => {
        if (controller.signal.aborted) return;
        failedRef.current = null;
        setLoadedEntries((current) => {
          const next = new Map(current);
          next.set(desiredId, entry);
          return next;
        });
        setDisplayId(desiredId);
        if (trackProgress) loadStore?.release(loadOwner);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        failedRef.current = { id: desiredId, generation: loadGeneration };
        attempt?.fail(error);
        onTransitionError?.({ sceneId: desiredId, error });
      });

    return () => {
      controller.abort();
      if (trackProgress) loadStore?.release(loadOwner);
    };
  }, [
    catalogIds,
    desiredId,
    lazy,
    loadGeneration,
    loadOwner,
    loadStore,
    onTransitionError,
    project,
  ]);

  useEffect(() => () => {
    for (const controller of prefetchControllers.current.values()) controller.abort();
    prefetchControllers.current.clear();
  }, [project]);

  const prefetchNeighbors = (sceneId: string) => {
    if (!lazy) return;
    const lazyProject = project as LazyPanoProject;
    for (const id of lazyProject.neighborSceneIds(sceneId)) {
      if (lazyProject.getLoadedScene(id) || loadedRef.current.has(id)) continue;
      if (prefetchControllers.current.has(id)) continue;
      const controller = new AbortController();
      prefetchControllers.current.set(id, controller);
      void lazyProject
        .loadScene(id, { signal: controller.signal, priority: "background" })
        .then((entry) => {
          if (controller.signal.aborted) return;
          setLoadedEntries((current) => {
            if (current.has(id)) return current;
            const next = new Map(current);
            next.set(id, entry);
            return next;
          });
        })
        .catch(() => {
          // Background prefetch failures stay silent; a later visit retries.
        })
        .finally(() => {
          if (prefetchControllers.current.get(id) === controller) {
            prefetchControllers.current.delete(id);
          }
        });
    }
  };

  const renderedId = lazy ? displayId : desiredId;

  return (
    <HotspotSizingProvider project={project.hotspotSizing}>
      <Scenes
        {...options}
        scenes={scenes}
        navigationSceneIds={catalogIds}
        activeSceneId={renderedId ?? ""}
        onActiveSceneIdChange={navigate}
        onSceneReady={(sceneId) => {
          prefetchNeighbors(sceneId);
          onSceneReady?.(sceneId);
        }}
        onTransitionError={onTransitionError}
        renderHotspots={(scene) =>
          entries
            .get(scene.id)
            ?.hotspots.map((hotspot) => (
              <ProjectHotspot
                key={`${scene.id}:${hotspot.id}`}
                hotspot={hotspot}
                sceneId={scene.id}
                navigate={navigate}
                canEnterPortal={(id) => entries.has(id)}
                execute={(action, event) => {
                  if (action.type === "view") {
                    return controls.current?.lookTo(action.view, { fov: action.view.fov, duration: action.duration }).then(() => {});
                  } else if (action.type === "custom") {
                    if (!onCustomAction) throw new Error("Custom action requires an onCustomAction handler");
                    return onCustomAction({ ...event, action });
                  } else {
                    const popup = project.popups?.find((entry) => entry.id === action.popupId);
                    if (!popup) throw new Error(`Popup does not exist: ${action.popupId}`);
                    if (!onPopupRequest) throw new Error("Popup action requires an onPopupRequest handler");
                    onPopupRequest({ sceneId: scene.id, hotspot, popup });
                  }
                }}
                onHotspotEvent={onHotspotEvent}
                onHotspotClick={onHotspotClick}
                onHotspotError={onHotspotError}
                renderHotspot={renderHotspot}
              />
            ))
        }
      />
    </HotspotSizingProvider>
  );
}
