import { useThree } from "@react-three/fiber";
import { resolveContentHotspot } from "./data/content-styles";
import { playerDeviceForSize, type PanoPlayerDevice } from "./player-skin";
import { ScenesHostContext, type ScenesHost } from "./scenes-host";
import { hotspotAction, isLazyPanoProject, resolveHotspotAction, type HotspotActionContext } from "./data";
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
import type { PanoTourStepTransition } from "./tour/timeline";
import { GuidedTourDriver, TimedHotspot } from "./tour/driver";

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
  device?: PanoPlayerDevice;
  /** Apply authored transition and view defaults in the full player. */
  useProjectPlayback?: boolean;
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
  /**
   * Description ids to prefetch ahead of ordinary neighbors.
   * The route's next step belongs here. At most two descriptions are prefetched.
   */
  prefetchSceneIds?: readonly string[];
  /** Change this value to retry a failed description load of the current scene. */
  reloadKey?: string | number;
};

/** Current, previous, pending, and a few neighbor descriptions. The loader LRU holds the rest. */
export const PROJECT_SCENE_RESIDENT_LIMIT = 5;

export function retainLoadedProjectScenes<T>(
  entries: ReadonlyMap<string, T>,
  pinned: readonly (string | null | undefined)[],
  neighbors: readonly string[],
): Map<string, T> {
  const next = new Map<string, T>();
  for (const id of pinned) {
    if (!id) continue;
    const entry = entries.get(id);
    if (entry !== undefined && !next.has(id)) next.set(id, entry);
  }
  for (const id of neighbors) {
    if (next.size >= PROJECT_SCENE_RESIDENT_LIMIT) break;
    const entry = entries.get(id);
    if (entry !== undefined && !next.has(id)) next.set(id, entry);
  }
  return next;
}

/** Waiting for a known scene keeps the last view. An id outside the catalog is unknown. */
export function lazyScenePresentation(input: {
  desiredId: string;
  displayId: string | null;
  catalogHasDesired: boolean;
}): { sceneId: string | null; unknown: boolean } {
  if (!input.catalogHasDesired) return { sceneId: input.displayId, unknown: true };
  return { sceneId: input.displayId, unknown: false };
}

/** Ignore a description that finished after its caller switched away or cancelled. */
export function acceptLazySceneLoad(requestId: string, activeId: string, aborted: boolean): boolean {
  return !aborted && requestId === activeId;
}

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
  execute?: (action: Exclude<ProjectHotspotAction, { type: "scene" | "branch" }>, event: ProjectHotspotEvent) => void | Promise<void>,
  trigger: ProjectHotspotTrigger = "click",
  onEvent?: ProjectScenesProps["onHotspotEvent"],
  context: HotspotActionContext = { visitedSceneIds: new Set(), tourPlaying: false },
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
  const stored = hotspotAction(hotspot, trigger);
  const action = resolveHotspotAction(stored, context);
  if (stored?.type === "branch" && !action) return;
  if (action?.type === "scene") navigate(action.sceneId);
  else if (action) {
    if (!execute) throw new Error("No handler for hotspot action");
    return execute(action, event);
  } else if (trigger === "click" && isMedia(hotspot)) toggle();
}

function actionContext(host: ScenesHost | null): HotspotActionContext {
  return {
    visitedSceneIds: host && host.recordVisits ? host.visitedSceneIds : new Set(),
    tourPlaying: host?.tour?.getSnapshot().status === "playing",
  };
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
  execute: (action: Exclude<ProjectHotspotAction, { type: "scene" | "branch" }>, event: ProjectHotspotEvent) => void | Promise<void>;
} & Pick<
  ProjectScenesProps,
  "onHotspotClick" | "onHotspotEvent" | "onHotspotError" | "renderHotspot"
>) {
  const portals = useContext(PortalHostContext);
  const scenesHost = useContext(ScenesHostContext);
  const scenesHostRef = useRef(scenesHost);
  scenesHostRef.current = scenesHost;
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
      const result = handleProjectHotspotClick(hotspot, sceneId, interaction, onHotspotClick, request, togglePlayback, execute, trigger, onHotspotEvent, actionContext(scenesHostRef.current));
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
  device,
  useProjectPlayback,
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
  prefetchSceneIds,
  reloadKey,
  onTransitionEnd,
  ...options
}: ProjectScenesProps) {
  const controls = useContext(PanoramaViewContext);
  if (!controls)
    throw new Error("<ProjectScenes> must be rendered inside <PanoViewer>.");
  const measuredDevice = useThree((state) => playerDeviceForSize(state.size.width, state.size.height));
  const layoutDevice = device ?? measuredDevice;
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
  const previousRef = useRef<string | null>(null);
  const neighborRef = useRef<readonly string[]>([]);
  const prefetchIdsRef = useRef<readonly string[]>([]);
  const tourOwned = useRef(false);
  const tourBridge = useRef({ settled: (_sceneId: string) => {}, failed: (_message: string) => {} });
  const stepTransitionToken = useRef(0);
  const [stepTransition, setStepTransition] = useState<{ id: string; preset: PanoTourStepTransition; token: number }>();
  const [tourPrefetch, setTourPrefetch] = useState<readonly string[]>([]);
  const [readySceneId, setReadySceneId] = useState<string | null>(null);
  const desiredId =
    activeSceneId ??
    (selection.project === project ? selection.id : project.initialSceneId);
  const desiredRef = useRef(desiredId);
  const requestToken = useRef(0);
  const readySceneRef = useRef<string | null>(null);
  const seenReload = useRef(reloadKey);
  loadedRef.current = loadedEntries;
  displayIdRef.current = displayId;
  desiredRef.current = desiredId;
  prefetchIdsRef.current = [...new Set([...tourPrefetch, ...(prefetchSceneIds ?? [])])];
  if (seenReload.current !== reloadKey) {
    seenReload.current = reloadKey;
    if (failedRef.current?.id === desiredId) failedRef.current = null;
  }

  const pinnedIds = () => [previousRef.current, displayIdRef.current, desiredRef.current];
  const rememberDisplay = (id: string) => {
    setDisplayId((current) => {
      if (current && current !== id) previousRef.current = current;
      return id;
    });
  };
  const storeEntry = (id: string, entry: LoadedProjectScene) => {
    setLoadedEntries((current) => retainLoadedProjectScenes(
      new Map(current).set(id, entry),
      pinnedIds(),
      neighborRef.current,
    ));
  };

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
    previousRef.current = null;
    neighborRef.current = [];
  }

  const eagerEntries = useMemo(() => {
    if (lazy) return null;
    return new Map(
      (project as LoadedPanoProject).scenes.map((entry) => [entry.scene.id, entry]),
    );
  }, [lazy, project]);

  const entries = lazy ? loadedEntries : eagerEntries!;

  const scenes = useMemo(
    () =>
      Array.from(entries.values()).map(({ scene, initialView, playback }) => {
        const view = initialView ?? scene.initialView;
        const fov = useProjectPlayback ? playback?.defaultFov ?? project.player?.defaultFov : undefined;
        return { ...scene, initialView: fov === undefined ? view : { yaw: 0, pitch: 0, ...view, fov: view?.fov ?? fov } };
      }),
    [entries, project.player?.defaultFov, useProjectPlayback],
  );

  const navigate = (id: string, transition?: PanoTourStepTransition) => {
    if (!projectHasScene(project, id)) return;
    setStepTransition(transition ? { id, preset: transition, token: ++stepTransitionToken.current } : undefined);
    const tour = host?.tour?.getSnapshot();
    if (!tourOwned.current && tour && tour.status !== "idle" && tour.status !== "ended") {
      host?.tour?.stop();
    }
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
    if (!lazy || catalogIds.includes(desiredId)) return;
    onTransitionError?.({
      sceneId: desiredId,
      error: new Error(`Unknown panorama scene: ${desiredId}`),
    });
  }, [catalogIds, desiredId, lazy, onTransitionError]);

  useEffect(() => {
    if (!lazy) return;
    const lazyProject = project as LazyPanoProject;
    if (!catalogIds.includes(desiredId)) return;
    if (failedRef.current?.id === desiredId && failedRef.current.generation === loadGeneration)
      return;

    const token = ++requestToken.current;
    const requestId = desiredId;
    const cached =
      lazyProject.getLoadedScene(requestId) ?? loadedRef.current.get(requestId);
    if (cached) {
      storeEntry(requestId, cached);
      rememberDisplay(requestId);
      return;
    }

    const controller = new AbortController();
    // Own progress only before the first paintable scene exists; afterward Scenes keeps the live view.
    const trackProgress = displayIdRef.current === null;
    const attempt = trackProgress
      ? loadStore?.begin(loadOwner, requestId, "loading")
      : null;
    const currentRequest = () => acceptLazySceneLoad(
      requestId,
      desiredRef.current,
      controller.signal.aborted || requestToken.current !== token,
    );
    void Promise.resolve()
      .then(() => lazyProject.loadScene(requestId, { signal: controller.signal, priority: "foreground" }))
      .then((entry) => {
        if (!currentRequest()) return;
        failedRef.current = null;
        storeEntry(requestId, entry);
        rememberDisplay(requestId);
        if (trackProgress) loadStore?.release(loadOwner);
      })
        .catch((error) => {
        if (!currentRequest()) return;
        failedRef.current = { id: requestId, generation: loadGeneration };
        attempt?.fail(error);
        onTransitionError?.({ sceneId: requestId, error });
        tourBridge.current.failed(error instanceof Error ? error.message : "Could not load scene");
      });

    return () => {
      if (requestToken.current === token) requestToken.current += 1;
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
    reloadKey,
  ]);

  useEffect(() => () => {
    for (const controller of prefetchControllers.current.values()) controller.abort();
    prefetchControllers.current.clear();
  }, [project]);

  const prefetchNeighbors = (sceneId: string) => {
    if (!lazy) return;
    const lazyProject = project as LazyPanoProject;
    const ids = lazyProject.neighborSceneIds(sceneId, prefetchIdsRef.current);
    neighborRef.current = ids;
    for (const [id, controller] of prefetchControllers.current) {
      if (ids.includes(id)) continue;
      controller.abort();
      prefetchControllers.current.delete(id);
    }
    for (const id of ids) {
      const cached = lazyProject.getLoadedScene(id);
      if (cached) {
        storeEntry(id, cached);
        continue;
      }
      if (loadedRef.current.has(id) || prefetchControllers.current.has(id)) continue;
      const controller = new AbortController();
      prefetchControllers.current.set(id, controller);
      void lazyProject
        .loadScene(id, { signal: controller.signal, priority: "background" })
        .then((entry) => {
          if (controller.signal.aborted) return;
          storeEntry(id, entry);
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

  // Re-prefetch when the route's next step changes after the current scene is ready.
  useEffect(() => {
    if (!lazy || !displayId || readySceneRef.current !== displayId) return;
    prefetchNeighbors(displayId);
  }, [displayId, lazy, prefetchSceneIds, project, tourPrefetch]);

  const presentation = lazy
    ? lazyScenePresentation({
      desiredId,
      displayId,
      catalogHasDesired: catalogIds.includes(desiredId),
    })
    : { sceneId: desiredId, unknown: false };

  const authoredPlayback = useProjectPlayback ? {
    ...project.player, ...entries.get(presentation.sceneId ?? "")?.playback,
  } : undefined;
  const transition = stepTransition?.id === presentation.sceneId && stepTransition.token === stepTransitionToken.current ? stepTransition.preset
    : authoredPlayback?.transition ? { preset: authoredPlayback.transition, duration: authoredPlayback.transitionDuration }
      : options.transition;
  return (
    <HotspotSizingProvider project={project.hotspotSizing}>
      <GuidedTourDriver
        project={project}
        desiredSceneId={desiredId}
        readySceneId={readySceneId}
        scene={entries.get(presentation.sceneId ?? "")?.scene}
        navigate={navigate}
        owned={tourOwned}
        onPrefetch={(ids) => setTourPrefetch((current) =>
          current.length === ids.length && current.every((id, index) => id === ids[index]) ? current : ids)}
        bridgeRef={tourBridge}
      >
      {presentation.sceneId ? <Scenes
        {...options}
        transition={transition}
        scenes={scenes}
        navigationSceneIds={catalogIds}
        activeSceneId={presentation.sceneId}
        onActiveSceneIdChange={navigate}
        onSceneReady={(sceneId) => {
          readySceneRef.current = sceneId;
          setReadySceneId(sceneId);
          prefetchNeighbors(sceneId);
          onSceneReady?.(sceneId);
        }}
        onTransitionEnd={(event) => {
          onTransitionEnd?.(event);
          tourBridge.current.settled(event.sceneId);
        }}
        onTransitionError={(event) => {
          onTransitionError?.(event);
          tourBridge.current.failed(event.error instanceof Error ? event.error.message : "Could not open scene");
        }}
        renderHotspots={(scene) =>
          entries
            .get(scene.id)
            ?.hotspots.map((hotspot) => resolveContentHotspot(hotspot, project.contentStyles, layoutDevice)).map((hotspot) => (
              <TimedHotspot key={`${scene.id}:${hotspot.id}`} sceneId={scene.id} hotspotId={hotspot.id} hotspotType={hotspot.type} range={hotspot.timeRange}>
              <ProjectHotspot
                hotspot={hotspot}
                sceneId={scene.id}
                navigate={navigate}
                canEnterPortal={(id) => entries.has(id)}
                execute={(action, event) => {
                  switch (action.type) {
                    case "view":
                      return controls.current?.lookTo(action.view, { fov: action.view.fov, duration: action.duration }).then(() => {});
                    case "custom":
                      if (!onCustomAction) throw new Error("Custom action requires an onCustomAction handler");
                      return onCustomAction({ ...event, action });
                    case "popup": {
                      const popup = project.popups?.find((entry) => entry.id === action.popupId);
                      if (!popup) throw new Error(`Popup does not exist: ${action.popupId}`);
                      if (!onPopupRequest) throw new Error("Popup action requires an onPopupRequest handler");
                      onPopupRequest({ sceneId: scene.id, hotspot, popup });
                      return;
                    }
                    default: {
                      const exhaustive: never = action;
                      throw new Error(`Unsupported hotspot action: ${String(exhaustive)}`);
                    }
                  }
                }}
                onHotspotEvent={onHotspotEvent}
                onHotspotClick={onHotspotClick}
                onHotspotError={onHotspotError}
                renderHotspot={renderHotspot}
              />
              </TimedHotspot>
            ))
        }
      /> : null}
      </GuidedTourDriver>
    </HotspotSizingProvider>
  );
}
