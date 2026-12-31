import type { PanoBlurRegion } from "@ericchen1990/pano-view/data";
import { RehearsalView } from "./rehearsal-view";
import type { RehearsalFrame } from "./tour-schedule";
import { resolveEditorHotspotAsset } from "./hotspot-asset-url";
import { PROJECT_ASSET_DRAG_TYPE } from "./asset-library-panel";
import { customActionIssue } from "./custom-actions";
import { hotspotAction, type ProjectHotspotTrigger } from "@ericchen1990/pano-view/data";
import { PanoPlayer, PanoPlayerControlSample, ProjectPopupDialog } from "@ericchen1990/pano-view/ui";
import type { PlayerPanel } from "./player-settings-panel";
import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  PanoViewer,
  PanoFilter,
  resolvePlayerChrome,
  resolvePlayerAssets,
  resolvePlayerAppearance,
  PanoEvents,
  getHotspotCornerCenter,
  PanoMapOverlay,
  PanoGeoMapOverlay,
  type PanoGeoMapEdit,
  type PanoGeoMapSource,
  PanoOverlay,
  PanoSceneLoadProgress,
  PanoUiTranslationProvider,
  PanoVisitSession,
  Scenes,
  ProjectScenes,
  type PanoViewerHandle,
  type PanoPlayerDevice,
  type PanoViewerState,
  type HotspotInteractionEvent,
  type HotspotPosition,
  type ProjectHotspotDefinition,
  type ProjectHotspotRenderContext,
  type PanoMapDefinition,
  type PanoMapSpotDefinition,
} from "@ericchen1990/pano-view";
import {
  resolveProjectHotspotAssets,
  resolveProjectPopupAssets,
  resolvePanoMapAssets,
  resolvePanoGeoMapAssets,
  toSourcePanoPosition,
  type PanoProjectDefinition,
  type LoadedPanoProject,
  type LoadedProjectScene,
} from "@ericchen1990/pano-view/data";
import { SceneSources, projectRoot } from "./sources";
import { LocalFiles, LOCAL_ROOT } from "./local-files";
import { audioExtension } from "./local-media";
import { sceneStartingView, type HotspotGeometryPatch } from "./document";
import { AppearanceSample, PlayerChrome } from "./player-chrome";
import { HotspotLayer } from "./hotspot-layer";
import type { PanoEditorProps } from "./types";
import type { Translate } from "./i18n";
import { errorMessage } from "./errors";
import { hasDraggedFiles, hasDroppedDirectory } from "./dropped-files";

class ViewerBoundary extends Component<
  { children: ReactNode; sceneId?: string },
  { error?: string }
> {
  state: { error?: string } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error: errorMessage(error) };
  }
  componentDidUpdate(previous: Readonly<{ sceneId?: string }>) {
    if (this.state.error && previous.sceneId !== this.props.sceneId) {
      this.setState({ error: undefined });
    }
  }
  render() {
    return this.state.error ? (
      <p role="alert" className="pne-empty">
        {this.state.error}
      </p>
    ) : (
      this.props.children
    );
  }
}

export type HotspotTestRequest = {
  sceneId: string;
  hotspotId: string;
  trigger?: ProjectHotspotTrigger;
  fromView: PanoViewerState;
  token: number;
};
function PreviewHotspot({ context, hotspot, test }: {
  context: ProjectHotspotRenderContext;
  hotspot: ProjectHotspotDefinition;
  test: (hotspot: ProjectHotspotDefinition, context: ProjectHotspotRenderContext, portalReady: boolean) => void;
}) {
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => test(hotspot, context, portalReady), [test, hotspot, context, portalReady]);
  return context.renderDefault({ onPortalPreviewReady: () => setPortalReady(true) });
}

function ArrivalViewPreview({ scene, view, t }: {
  scene: LoadedProjectScene["scene"];
  view: PanoViewerState;
  t: Translate;
}) {
  const viewer = useRef<PanoViewerHandle>(null);
  const scenes = useMemo(() => [scene], [scene]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (loaded) viewer.current?.setView(view, { immediate: true });
  }, [loaded, view]);
  return failed ? <p className="pne-empty" role="status">{t("Could not load this scene")}</p> : (
    <>
      <PanoViewer ref={viewer} controls={false} initialView={view} aria-label={t("Arrival view preview")}>
        <Scenes scenes={scenes} activeSceneId={scene.id} transition="none" previewOnly
          onSceneReady={() => {
            viewer.current?.setView(view, { immediate: true });
            setLoaded(true);
          }}
          onTransitionError={() => setFailed(true)} />
      </PanoViewer>
      {!loaded ? <p className="pne-arrival-loading" role="status">{t("Loading scene…")}</p> : null}
    </>
  );
}

export function EditorViewer({
  project,
  local,
  directories,
  media,
  options,
  activeId,
  selectedId,
  preview,
  previewFromStart = false,
  previewHotspotTest = false,
  previewOrigin,
  showHorizon,
  blurEditing,
  onBlurRegionsChange,
  onCloseBlur,
  draft,
  draftKind,
  placing,
  viewerRef,
  onActive,
  onSelect,
  onHotspotContextMenu,
  onUpdate,
  onBegin,
  onEnd,
  onPlace,
  onDropMedia,
  onDropAsset,
  onError,
  onReady,
  testRequest,
  arrivalPreviewSlot,
  authoringPopupId,
  onCloseAuthoringPopup,
  onTestConsumed,
  mapEditing = false,
  mapEditFloorId,
  geoEditing,
  geoSpotId,
  geoPlacement,
  onGeoSelect,
  onGeoEdit,
  onGeoSourceChange,
  geoMapEmptyLabel,
  selectedMapSpotId,
  placementSceneId,
  onSelectedMapSpotIdChange,
  onMapSpotsChange,
  t,
  rehearsalRef,
  previewChrome,
  appearancePreview = false,
  appearanceDevice,
  appearancePanel,
  showOriginalPicture,
  onAppearanceScene,
}: {
  project: PanoProjectDefinition;
  local?: LocalFiles;
  directories: readonly LocalFiles[];
  media: readonly LocalFiles[];
  options: PanoEditorProps;
  activeId?: string;
  selectedId?: string;
  preview: boolean;
  previewFromStart?: boolean;
  previewHotspotTest?: boolean;
  previewOrigin?: { sceneId: string; view: PanoViewerState };
  showHorizon: boolean;
  blurEditing: boolean;
  onBlurRegionsChange: (sceneId: string, regions: PanoBlurRegion[]) => void;
  onCloseBlur: () => void;
  draft: HotspotPosition[];
  draftKind?: "polygon" | "polyline";
  placing: boolean;
  viewerRef: RefObject<PanoViewerHandle | null>;
  onActive: (id: string) => void;
  onSelect: (id: string) => void;
  onHotspotContextMenu?: (id: string, event: HotspotInteractionEvent) => void;
  onUpdate: (
    id: string,
    patch: HotspotGeometryPatch,
  ) => void;
  onBegin: () => void;
  onEnd: () => void;
  onPlace: (position: HotspotPosition) => void;
  onDropMedia?: (
    files: readonly File[],
    directory: boolean,
    position: HotspotPosition,
    viewport: { width: number; height: number },
  ) => void;
  onDropAsset?: (id: string, position: HotspotPosition) => void;
  onError: (message: string) => void;
  onReady?: (id: string) => void;
  testRequest?: HotspotTestRequest;
  arrivalPreviewSlot?: HTMLDivElement | null;
  authoringPopupId?: string;
  onCloseAuthoringPopup?: () => void;
  onTestConsumed?: () => void;
  mapEditing?: boolean;
  mapEditFloorId?: string;
  geoEditing?: boolean;
  geoSpotId?: string;
  geoPlacement?: { sceneId: string } | { spotId: string };
  onGeoSelect?: (spotId: string) => void;
  onGeoEdit?: (edit: PanoGeoMapEdit) => void;
  onGeoSourceChange?: (source: PanoGeoMapSource | undefined) => void;
  /** Translation key shown on the map when the editing basemap has no credentials yet. */
  geoMapEmptyLabel?: string;
  selectedMapSpotId?: string;
  placementSceneId?: string;
  onSelectedMapSpotIdChange?: (id: string | null) => void;
  onMapSpotsChange?: (spots: PanoMapSpotDefinition[], selectedSpotId?: string | null) => void;
  t: Translate;
  rehearsalRef?: RefObject<RehearsalFrame | null>;
  previewChrome?: ReactNode;
  /** Show player chrome in the editing view without visitor actions. */
  appearancePreview?: boolean;
  appearanceDevice?: PanoPlayerDevice;
  appearancePanel?: PlayerPanel;
  showOriginalPicture?: boolean;
  onAppearanceScene?: (sceneId: string) => void;
}) {
  const [popupSelection, setPopupSelection] = useState<{ id?: string; sceneId?: string; preview: boolean }>({ sceneId: activeId, preview });
  if (popupSelection.sceneId !== activeId || popupSelection.preview !== preview)
    setPopupSelection({ sceneId: activeId, preview });
  const [readyScene, setReadyScene] = useState<{ id: string; preview: boolean }>();
  const [dragSceneId, setDragSceneId] = useState<string>();
  const readyId = readyScene?.id;
  const [viewportHeight, setViewportHeight] = useState(768);
  const horizonGuide = useRef<HTMLDivElement | null>(null);
  function projectHorizon(view: PanoViewerState) {
    const guide = horizonGuide.current;
    if (!guide) return;
    guide.hidden = Math.abs(view.pitch) >= view.fov / 2;
    if (!guide.hidden) {
      const pitch = view.pitch * Math.PI / 180;
      const halfFov = view.fov * Math.PI / 360;
      guide.style.top = `${50 * (1 + Math.tan(pitch) / Math.tan(halfFov))}%`;
    }
  }
  const [previewFloorId, setPreviewFloorId] = useState<string>();
  const tested = useRef<number | undefined>(undefined);
  const portalAimStarted = useRef<number | undefined>(undefined);
  const [aimedPortal, setAimedPortal] = useState<number>();
  const pendingTest = useRef(testRequest);
  pendingTest.current = testRequest;
  const reportTestError = useRef(onError);
  reportTestError.current = onError;
  useEffect(() => {
    if (!testRequest || aimedPortal !== testRequest.token) return;
    const timer = window.setTimeout(() => reportTestError.current(t("The portal preview did not load in time.")), 12_000);
    return () => window.clearTimeout(timer);
  }, [aimedPortal, testRequest, t]);
  const loader = useMemo(
    () =>
      new SceneSources(
        {
          baseUrl: options.baseUrl,
          requestInit: options.requestInit,
          resolveAssetUrl: options.resolveAssetUrl,
        },
        local,
        directories,
      ),
    [local, directories, options.baseUrl, options.requestInit, options.resolveAssetUrl],
  );
  const sourceKey = JSON.stringify(
    project.scenes
      .map(({ id, source }) => ({ id, source }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  );
  const [sources, setSources] = useState<
    Map<string, LoadedProjectScene["scene"]>
  >(new Map());
  const [errors, setErrors] = useState<string[]>([]);
  const [localIssues, setLocalIssues] = useState<string[]>([]);
  useEffect(() => {
    setReadyScene(undefined);
  }, [preview, sourceKey]);
  useEffect(() => {
    const files = [...(local ? [local] : []), ...directories];
    const update = () => setLocalIssues(files.flatMap((entry) => [...entry.issues]));
    update();
    const unsubscribe = files.map((entry) => entry.subscribe(update));
    return () => unsubscribe.forEach((stop) => stop());
  }, [local, directories]);
  useEffect(() => {
    if (!testRequest) return;
    const failure = errors.find((message) => message.startsWith(`${testRequest.sceneId}:`));
    if (failure) { onTestConsumed?.(); onError(failure); }
  }, [errors, testRequest, onTestConsumed, onError]);
  const priorSources = useRef({ loader, keys: new Map<string, string>() });
  useEffect(() => {
    const controller = new AbortController();
    const definitions: PanoProjectDefinition["scenes"] = JSON.parse(sourceKey);
    const previous = priorSources.current;
    const keys = new Map(
      definitions.map(({ id, source }) => [id, JSON.stringify(source)]),
    );
    setSources(
      (current) =>
        new Map(
          [...current].filter(
            ([id]) =>
              previous.loader === loader &&
              keys.get(id) === previous.keys.get(id),
          ),
        ),
    );
    priorSources.current = { loader, keys };
    setErrors([]);
    void Promise.all(
      definitions.map(async ({ id, source }) => {
        try {
          const scene = await loader.load(id, source, controller.signal);
          if (!controller.signal.aborted)
            setSources((current) => new Map(current).set(id, scene));
        } catch (error) {
          if (!controller.signal.aborted)
            setErrors((current) => [
              ...current,
              `${id}: ${errorMessage(error)}`,
            ]);
        }
      }),
    );
    return () => controller.abort();
  }, [loader, sourceKey]);

  const runtime = useMemo(() => {
    const issues: string[] = [];
    const scenes: LoadedProjectScene[] = [];
    const assetFiles = (path: string) =>
      media.find((files) => files.containsPath(path))
      ?? directories.find((files) => files.containsPath(path)) ?? local;
    for (const definition of project.scenes) {
      const scene = sources.get(definition.id);
      if (!scene) continue;
      const hotspots: LoadedProjectScene["hotspots"] = [];
      for (const hotspot of definition.hotspots ?? []) {
        try {
          const resolved = resolveProjectHotspotAssets(
            hotspot,
            local ? LOCAL_ROOT : projectRoot(options.baseUrl),
            definition.id,
            (path, context) => resolveEditorHotspotAsset(path, context, assetFiles(path), options.resolveAssetUrl),
          );
          // Local sessions only preview documents. Keep authored permissions in
          // the saved definition, but never execute local HTML scripts or forms.
          if (
            resolved.type === "iframe" &&
            hotspot.type === "iframe" &&
            assetFiles(hotspot.src)
          )
            resolved.sandbox = "";
          if (
            resolved.type === "audio" &&
            hotspot.type === "audio" &&
            !resolved.format &&
            (Array.isArray(hotspot.src) ? hotspot.src : [hotspot.src])
              .every((src) => assetFiles(src))
          ) {
            resolved.format = (
              Array.isArray(hotspot.src) ? hotspot.src : [hotspot.src]
            ).map((src) => {
              const file = assetFiles(src)!.file(src);
              const extension = file.name.split(".").pop()?.toLowerCase();
              const mime = file.type.split("/")[1]?.split(";")[0];
              return extension &&
                [
                  "mp3",
                  "ogg",
                  "oga",
                  "opus",
                  "wav",
                  "aac",
                  "caf",
                  "m4a",
                  "m4b",
                  "mp4",
                  "webm",
                  "weba",
                  "flac",
                ].includes(extension)
                ? extension
                : (audioExtension(file.type) ?? mime ?? "mp3");
            });
          }
          hotspots.push(resolved);
        } catch (error) {
          issues.push(`${definition.id}/${hotspot.id}: ${errorMessage(error)}`);
        }
      }
      scenes.push({
        scene: {
          ...scene,
          ...(definition.viewLimits === undefined ? {} : { viewLimits: definition.viewLimits }),
          northYaw: definition.northYaw,
          levelCorrection: definition.levelCorrection,
          blurRegions: definition.blurRegions,
          ...(definition.timeline === undefined ? {} : { timeline: definition.timeline }),
          ...(definition.containCoverage === undefined ? {} : { containCoverage: definition.containCoverage }),
        },
        title: definition.title,
        floorId: definition.floorId,
        zone: definition.zone,
        initialView: { ...sceneStartingView(definition), fov: definition.initialView?.fov ?? definition.playback?.defaultFov ?? project.player?.defaultFov ?? 75 },
        hotspots,
      });
    }
    const popups: NonNullable<LoadedPanoProject["popups"]> = [];
    for (const popup of project.popups ?? []) {
      try {
        popups.push(resolveProjectPopupAssets(popup, local ? LOCAL_ROOT : projectRoot(options.baseUrl), (path, context) => {
          const files = assetFiles(path);
          return files ? files.resolveFrom(path, { ...context, defaultUrl: new URL(path, LOCAL_ROOT).href }, LOCAL_ROOT)
            : (options.resolvePopupAssetUrl?.(path, context) ?? context.defaultUrl);
        }));
      } catch (error) { issues.push(`${popup.title || popup.id}: ${errorMessage(error)}`); }
    }
    const loadMap = (definition: PanoMapDefinition | undefined, label: string) => {
      if (!definition?.image) return undefined;
      try {
        return resolvePanoMapAssets(
          definition,
          local ? LOCAL_ROOT : projectRoot(options.baseUrl),
          (path, context) => {
            const files = assetFiles(path);
            return files
              ? files.resolve(path, { ...context, defaultUrl: new URL(path, LOCAL_ROOT).href })
              : (options.resolveAssetUrl?.(path, context) ?? context.defaultUrl);
          },
        );
      } catch (error) {
        issues.push(`${label}: ${errorMessage(error)}`);
        return undefined;
      }
    };
    const map = loadMap(project.map, "map");
    const floors = project.floors?.map((floor) => ({ ...floor, map: loadMap(floor.map, floor.title ?? floor.id) }));
    let geoMap: LoadedPanoProject["geoMap"];
    if (project.geoMap) {
      try {
        geoMap = resolvePanoGeoMapAssets(project.geoMap, local ? LOCAL_ROOT : projectRoot(options.baseUrl), (path, context) => {
          const files = assetFiles(path);
          return files ? files.resolve(path, { ...context, defaultUrl: new URL(path, LOCAL_ROOT).href })
            : (options.resolveAssetUrl?.(path, context) ?? context.defaultUrl);
        });
      } catch (error) {
        issues.push(`geoMap: ${errorMessage(error)}`);
        geoMap = { ...project.geoMap, spots: project.geoMap.spots.map((spot) => ({ ...spot, icon: undefined })) };
      }
    }
    function loadPlayback<T extends NonNullable<typeof project.player>>(settings: T, sceneId?: string): T | undefined {
      try {
        const root = local ? LOCAL_ROOT : projectRoot(options.baseUrl);
        return resolvePlayerAssets(settings, root, (path, context) => {
          const files = assetFiles(path);
          return files ? files.resolve(path, { ...context, defaultUrl: new URL(path, LOCAL_ROOT).href })
            : options.resolveAssetUrl?.(path, context) ?? context.defaultUrl;
        }, sceneId);
      } catch (error) {
        issues.push(`${sceneId ?? "player"}: ${errorMessage(error)}`);
        return undefined;
      }
    }
    for (const entry of scenes) {
      const definition = project.scenes.find((definition) => definition.id === entry.scene.id);
      if (definition?.playback) entry.playback = loadPlayback(definition.playback, definition.id);
    }
    const loaded: LoadedPanoProject = {
      title: project.title,
      player: project.player ? loadPlayback(project.player) : undefined,
      initialSceneId: project.initialSceneId ?? scenes[0]?.scene.id ?? "",
      scenes,
      ...(project.hotspotSizing === undefined
        ? {}
        : { hotspotSizing: project.hotspotSizing }),
      ...(project.popups === undefined ? {} : { popups }),
      ...(map === undefined ? {} : { map }),
      ...(floors === undefined ? {} : { floors }),
      ...(geoMap === undefined ? {} : { geoMap }),
      ...(project.tour === undefined ? {} : { tour: project.tour }),
      ...(project.skin === undefined ? {} : { skin: project.skin }),
      ...(project.contentStyles === undefined ? {} : { contentStyles: project.contentStyles }),
    };
    return { loaded, issues };
  }, [project, sources, local, directories, media, options.baseUrl, options.resolveAssetUrl, options.resolvePopupAssetUrl]);
  const sceneFloorId = project.scenes.find((scene) => scene.id === activeId)?.floorId;
  const displayedMap = mapEditing && !preview
    ? mapEditFloorId ? runtime.loaded.floors?.find((floor) => floor.id === mapEditFloorId)?.map : runtime.loaded.map
    : runtime.loaded.floors?.find((floor) => floor.id === (preview && previewHotspotTest ? previewFloorId ?? sceneFloorId : sceneFloorId))?.map ?? runtime.loaded.map;
  const playerAppearance = appearancePreview ? resolvePlayerAppearance(project.player, appearanceDevice ?? "desktop") : undefined;
  const mapAppearance = appearancePanel === "mapControls" ? playerAppearance : undefined;
  const visitorProject = useMemo(() => {
    if (!preview || previewHotspotTest || previewFromStart || !previewOrigin) return runtime.loaded;
    return {
      ...runtime.loaded,
      initialSceneId: previewOrigin.sceneId,
      scenes: runtime.loaded.scenes.map((entry) => entry.scene.id === previewOrigin.sceneId
        ? { ...entry, initialView: previewOrigin.view }
        : entry),
    };
  }, [preview, previewHotspotTest, previewFromStart, previewOrigin, runtime.loaded]);
  const previewCustomAction: NonNullable<React.ComponentProps<typeof ProjectScenes>["onCustomAction"]> = (event) => {
    const issue = customActionIssue(event.action, options.customActions);
    if (issue) throw new Error(issue);
    if (!options.customActions?.some((item) => item.id === event.action.actionId)) throw new Error(t("Action is not registered in this environment"));
    if (!options.onPreviewCustomAction) throw new Error(t("No custom action preview handler"));
    return options.onPreviewCustomAction(event);
  };
  const sceneTitles = useMemo(() => Object.fromEntries(
    project.scenes.map((scene) => [scene.id, scene.title ?? scene.id]),
  ), [project.scenes]);
  const scenes = useMemo(
    () => runtime.loaded.scenes.map(({ scene, initialView }) => ({ ...scene, initialView })),
    [runtime.loaded.scenes],
  );
  const active = runtime.loaded.scenes.find(
    (entry) => entry.scene.id === activeId,
  );
  const selected = active?.hotspots.find((hotspot) => hotspot.id === selectedId);
  const arrivalView = selected?.type === "portal" ? selected.arrivalView : undefined;
  const arrivalAction = arrivalView && selected ? hotspotAction(selected, "click") : undefined;
  const arrivalSceneId = arrivalAction?.type === "scene" ? arrivalAction.sceneId : undefined;
  const arrivalScene = runtime.loaded.scenes.find(({ scene }) => scene.id === arrivalSceneId)?.scene;
  const viewerSceneId = active?.scene.id ??
    (activeId && scenes.some((scene) => scene.id === readyId) ? readyId : undefined);
  const sceneReady =
    readyScene !== undefined &&
    readyScene.id === activeId &&
    readyScene.preview === preview;
  const canEditScene = !preview && sceneReady;
  const acceptsMedia = Boolean(onDropMedia && active && canEditScene);
  const acceptsAsset = Boolean(onDropAsset && active && canEditScene);
  const showingDropHint = (acceptsMedia || acceptsAsset) && dragSceneId === activeId;
  useEffect(() => setDragSceneId(undefined), [acceptsMedia, acceptsAsset, activeId, sourceKey]);

  function canDropOnCanvas() {
    const viewer = viewerRef.current;
    if (!viewer) return false;
    const load = viewer.getSceneLoadProgress();
    return load.status === "ready" && load.sceneId === activeId &&
      viewer.getActiveSceneId() === activeId && !viewer.isSceneTransitioning();
  }
  function overPanorama(event: DragEvent<HTMLDivElement>) {
    if (!(acceptsMedia && hasDraggedFiles(event.dataTransfer)) &&
      !(acceptsAsset && event.dataTransfer.types.includes(PROJECT_ASSET_DRAG_TYPE))) return;
    const target = event.target;
    if (target instanceof HTMLCanvasElement && event.currentTarget.contains(target) &&
      target.closest("[data-pano-screenshot-canvas]") && canDropOnCanvas()) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setDragSceneId(activeId);
    } else {
      setDragSceneId(undefined);
    }
  }
  const BlurEditor = options.blurRegionEditor;
  const ready = (id: string) => {
    setReadyScene({ id, preview });
    const initialView = runtime.loaded.scenes.find(({ scene }) => scene.id === id)?.initialView;
    const startTest = preview && testRequest?.sceneId === id && (testRequest.trigger ?? "click") === "click" &&
      active?.hotspots.some((hotspot) => hotspot.id === testRequest.hotspotId && hotspot.type === "portal");
    // ProjectScenes applies the starting view or a portal's arrival view in Preview.
    if (startTest) {
      viewerRef.current?.setView(testRequest.fromView, { immediate: true });
    } else if (!preview && !rehearsalRef?.current?.enabled) {
      viewerRef.current?.setView(initialView ?? { yaw: 0, pitch: 0, fov: 75 }, { immediate: true });
    }
    onReady?.(id);
  };
  return (
    <div
      className="pne-viewer-area"
      data-pne-drawing={placing || Boolean(draftKind) ? "" : undefined}
      onDragOver={overPanorama}
      onDragLeave={(event) => {
        if (event.target instanceof HTMLCanvasElement && event.relatedTarget !== event.target)
          setDragSceneId(undefined);
      }}
      onDrop={() => setDragSceneId(undefined)}
    >
      {!preview && arrivalPreviewSlot && arrivalView && arrivalSceneId ? createPortal(
        arrivalScene ? <ViewerBoundary key={sourceKey} sceneId={arrivalSceneId}>
          <ArrivalViewPreview key={arrivalSceneId} scene={arrivalScene} view={arrivalView} t={t} />
        </ViewerBoundary> : <p className="pne-empty" role="status">
          {t(errors.some((message) => message.startsWith(`${arrivalSceneId}:`)) ? "Could not load this scene" : "Loading scene…")}
        </p>,
        arrivalPreviewSlot,
      ) : null}
      {errors.length || runtime.issues.length || localIssues.length ? (
        <div className="pne-resource-errors" role="alert">
          {[...new Set([...errors, ...runtime.issues, ...localIssues])].map(
            (message) => (
              <div key={message}>{message}</div>
            ),
          )}
        </div>
      ) : null}
      {preview && !previewHotspotTest && runtime.loaded.scenes.some((entry) => entry.scene.id === activeId) ? (
        <ViewerBoundary sceneId={activeId}>
          <PanoUiTranslationProvider translate={t}>
            <PanoPlayer project={visitorProject} className="pne-viewer" renderer={options.renderer}
              ref={viewerRef} activeSceneId={activeId} onActiveSceneIdChange={onActive} skipOpening={!previewFromStart}
              device={appearanceDevice} style={appearanceDevice === "phone" ? { maxWidth: 390, marginInline: "auto" }
                : appearanceDevice === "tablet" ? { maxWidth: 820, marginInline: "auto" } : undefined}
              geoMapSources={options.geoMapSources} onCustomAction={previewCustomAction}
              onTransitionError={({ error }) => onError(errorMessage(error))} />
          </PanoUiTranslationProvider>
        </ViewerBoundary>
      ) : !viewerSceneId ? (
        appearancePreview && !project.scenes.length ? (
          <AppearanceSample
            skin={project.skin}
            device={appearanceDevice}
            label={t("Style sample")}
            reason={t("Add a scene from Scenes to start. Player appearance is saved with the project and does not add sample scenes.")}
            floating={false}
          />
        ) : (
        <p className="pne-empty" role="status">
          {t(
            errors.some((message) => message.startsWith(`${activeId}:`))
              ? "Could not load this scene"
              : project.scenes.length
                ? "Loading scene…"
                : "Select a scene to begin",
          )}
        </p>
        )
      ) : (
        <ViewerBoundary key={sourceKey} sceneId={activeId}>
          <PanoUiTranslationProvider translate={t}>
          <PanoViewer
            ref={viewerRef}
            className="pne-viewer"
            renderer={options.renderer}
            style={preview || appearancePreview ? {
              ...resolvePlayerChrome(project.skin).style,
              ...(appearanceDevice === "phone" ? { maxWidth: 390, marginInline: "auto" }
                : appearanceDevice === "tablet" ? { maxWidth: 820, marginInline: "auto" } : undefined),
            } : undefined}
            aria-label={t("Tour editor")}
            hotspotSizing={project.hotspotSizing}
            containCoverage={runtime.loaded.scenes.find((entry) => entry.scene.id === activeId)?.scene.containCoverage}
            viewLimits={runtime.loaded.scenes.find((entry) => entry.scene.id === activeId)?.scene.viewLimits}
            controls={
              placing || Boolean(draftKind)
                ? false
                : { keyboard: { enabled: false } }
            }
            onViewChange={showHorizon ? projectHorizon : undefined}
            onPanoramaClick={({ position }) => {
              if (!preview && canEditScene) onPlace(toSourcePanoPosition(position, active?.scene.levelCorrection));
            }}
            onPanoramaDrop={acceptsMedia || acceptsAsset ? ({ position, nativeEvent }) => {
              const data = nativeEvent.dataTransfer;
              const canvas = nativeEvent.currentTarget;
              if (!data || !(canvas instanceof HTMLCanvasElement) || !canDropOnCanvas()) return;
              const assetId = acceptsAsset ? data.getData(PROJECT_ASSET_DRAG_TYPE) : "";
              if (assetId) {
                nativeEvent.preventDefault();
                onDropAsset?.(assetId, toSourcePanoPosition(position, active?.scene.levelCorrection));
                return;
              }
              if (!acceptsMedia || !hasDraggedFiles(data)) return;
              nativeEvent.preventDefault();
              const { width, height } = canvas.getBoundingClientRect();
              onDropMedia?.(
                Array.from(data.files),
                hasDroppedDirectory(data),
                position,
                { width, height },
              );
            } : undefined}
          >
            {project.player?.adjustments ? <PanoFilter adjustments={project.player.adjustments} enabled={!showOriginalPicture} /> : null}
            <PanoVisitSession enabled={preview} />
            {!preview ? (
              <PanoEvents onResize={({ height }) => {
                if (height > 0) setViewportHeight(height);
              }} />
            ) : null}
            {preview ? (
              <ProjectScenes
                project={runtime.loaded}
                device={appearanceDevice}
                activeSceneId={viewerSceneId}
                onActiveSceneIdChange={onActive}
                transition="none"
                useProjectPlayback
                onSceneReady={ready}
                onTransitionError={({ error }) => onError(errorMessage(error))}
                onCustomAction={previewCustomAction}
                onPopupRequest={({ popup, sceneId }) => setPopupSelection({ id: popup.id, sceneId, preview: true })}
                renderHotspot={(hotspot, context) => <PreviewHotspot hotspot={hotspot} context={context} test={(item, runtimeContext, portalReady) => {
                  if (!testRequest || testRequest.sceneId !== activeId || !sceneReady ||
                      testRequest.hotspotId !== item.id || tested.current === testRequest.token) return;
                  if (item.visible === false || item.interactive === false || item.pointerEvents === "none") {
                    onError(t("Show the hotspot and enable pointer interaction to test a click.")); return;
                  }
                  const trigger = testRequest.trigger ?? "click";
                  if (item.type === "portal" && trigger === "click") {
                    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    const viewer = viewerRef.current;
                    if (!viewer) return;
                    if (portalAimStarted.current !== testRequest.token) {
                      const request = testRequest;
                      portalAimStarted.current = request.token;
                      void viewer.lookToHotspot(item.id, { duration: reducedMotion ? 0 : 650 }).then(({ status }) => {
                        if (pendingTest.current?.token !== request.token || viewer.getActiveSceneId() !== request.sceneId) return;
                        if (status === "completed") setAimedPortal(request.token);
                        else if (status === "not-found") reportTestError.current(t("Could not aim at this portal."));
                        else onTestConsumed?.();
                      });
                    }
                    if (aimedPortal !== testRequest.token || (!portalReady && !reducedMotion)) return;
                  }
                  tested.current = testRequest.token;
                  onTestConsumed?.();
                  const center = (item.type === "image" || item.type === "video") && item.corners
                    ? getHotspotCornerCenter(item.corners) : null;
                  const interaction = { id: item.id, position: center ?? ("position" in item ? item.position : item.vertices[0]!), source: "pointer", nativeEvent: new MouseEvent("click", { cancelable: true }) } as const;
                  if (trigger === "click") runtimeContext.onClick(interaction);
                  else runtimeContext.onHoverChange(trigger === "pointerenter", interaction);
                }} />}
                onHotspotError={({ hotspot, error }) =>
                  onError(`${hotspot.id}: ${String(error)}`)
                }
              />
            ) : (
              <Scenes
                scenes={scenes}
                activeSceneId={viewerSceneId}
                onActiveSceneIdChange={onActive}
                transition={(rehearsalRef?.current?.enabled ? rehearsalRef.current.transition ?? "none" : "none") as "none" | "crossfade" | "dissolve" | "blackout" | "zoom"}
                onSceneReady={ready}
                onTransitionError={({ error }) => onError(String(error))}
                renderHotspots={(scene) => active?.scene.id === scene.id && canEditScene ? (
                  <HotspotLayer
                    hotspots={active.hotspots}
                    selectedId={selectedId}
                    viewportHeight={viewportHeight}
                    drawing={placing || Boolean(draftKind)}
                    draft={draft}
                    draftKind={draftKind}
                    onSelect={onSelect}
                    onContextMenu={onHotspotContextMenu}
                    onUpdate={onUpdate}
                    onBegin={onBegin}
                    onEnd={onEnd}
                    onError={onError}
                    t={t}
                    sceneId={active.scene.id}
                    rehearsalRef={rehearsalRef}
                    tourSteps={project.tour?.steps}
                    contentStyles={project.contentStyles}
                    device={appearanceDevice}
                  />
                ) : null}
              />
            )}
            {!preview && rehearsalRef ? (
              <RehearsalView
                rehearsal={rehearsalRef}
                sceneId={activeId}
                steps={project.tour?.steps}
                keyframes={project.scenes.find((scene) => scene.id === activeId)?.timeline?.keyframes ?? []}
                viewerRef={viewerRef}
              />
            ) : null}
            <PanoOverlay>
              {appearancePanel === "loading" && project.player && playerAppearance?.loader !== false ? (
                <PanoSceneLoadProgress label={project.player.loadLabel} variant={playerAppearance?.loaderStyle}
                  showPercentage={playerAppearance?.loaderPercent}
                  appearance={{ background: playerAppearance?.loaderBackground, width: playerAppearance?.loaderWidth }}
                  progress={{ status: "loading", sceneId: viewerSceneId, percent: 62 }} />
              ) : <PanoSceneLoadProgress
                showDelayMs={300}
                label={t("Loading scene…")}
              />}
              {appearancePreview && (appearancePanel === "brand" || appearancePanel === "toolbar" || appearancePanel === "intro" ||
                appearancePanel === "hints" || appearancePanel === "navigation" || appearancePanel === "viewing" || appearancePanel === "audio")
                ? <PanoPlayerControlSample project={runtime.loaded} device={appearanceDevice} panel={appearancePanel} /> : null}
              {preview && viewerSceneId ? (
                <PlayerChrome
                  project={runtime.loaded}
                  activeSceneId={viewerSceneId}
                  onSelectScene={onActive}
                />
              ) : null}
              {appearancePreview && viewerSceneId ? (
                runtime.loaded.scenes.length > 1 ? (
                  <PlayerChrome
                    project={runtime.loaded}
                    activeSceneId={viewerSceneId}
                    onSelectScene={onAppearanceScene ?? onActive}
                    device={appearanceDevice}
                    appearance={playerAppearance}
                    avoidCover
                  />
                ) : (
                  <AppearanceSample
                    skin={project.skin}
                    device={appearanceDevice}
                    label={t("Style sample")}
                    reason={t("The scene menu appears when a tour has at least two scenes. This sample shows the style only.")}
                  />
                )
              ) : null}
              {showingDropHint ? (
                <div className="pne-media-drop" role="status">
                  <span>{t("Drop here to add a media hotspot")}</span>
                </div>
              ) : null}
              {BlurEditor && blurEditing && !preview && canEditScene && active ? (
                <BlurEditor
                  sceneId={active.scene.id}
                  value={active.scene.blurRegions ?? []}
                  onChange={(regions) => onBlurRegionsChange(active.scene.id, regions)}
                  viewerRef={viewerRef}
                  levelCorrection={active.scene.levelCorrection}
                  yawOffset={active.scene.type === "sphereTile" ? active.scene.yawOffset : undefined}
                  locale={options.locale}
                  onClose={onCloseBlur}
                />
              ) : null}
              {showHorizon && canEditScene ? <div aria-hidden="true" className="pne-horizon-guide"
                ref={(node) => {
                  horizonGuide.current = node;
                  const view = viewerRef.current?.getView();
                  if (view) projectHorizon(view);
                }} /> : null}
              <ProjectPopupDialog device={appearanceDevice} onSelectScene={onActive} contentStyles={project.contentStyles} pauseTourDefault={project.player?.pauseTourWithPopup ?? true}
                popup={runtime.loaded.popups?.find((popup) => popup.id === (preview
                  ? popupSelection.sceneId === activeId ? popupSelection.id : undefined
                  : authoringPopupId)) ?? null}
                onOpenChange={(open) => {
                  if (open) return;
                  if (preview) setPopupSelection({ sceneId: activeId, preview });
                  else onCloseAuthoringPopup?.();
                }} closeLabel={t("Close")}
                onMediaError={(block) => onError(`${block.id}: ${t("Could not load popup media")}`)}
              />
              {runtime.loaded.geoMap && mapAppearance?.mapVisible !== false && (geoEditing || (!mapEditing || preview)) ? (
                <PanoGeoMapOverlay
                  geoMap={runtime.loaded.geoMap}
                  contentStyles={project.contentStyles}
                  device={appearanceDevice}
                  sources={options.geoMapSources ?? []}
                  activeSceneId={activeId}
                  sceneTitles={sceneTitles}
                  selectedSpotId={geoEditing ? geoSpotId : undefined}
                  placement={geoEditing ? geoPlacement : undefined}
                  onSelectSpot={geoEditing ? onGeoSelect : undefined}
                  onEdit={geoEditing ? onGeoEdit : undefined}
                  onSourceChange={onGeoSourceChange}
                  emptyLabel={geoMapEmptyLabel}
                  onSelectScene={geoEditing ? undefined : onActive}
                  editorSurface={!preview && !appearancePreview}
                  presentation={mapAppearance?.mapPresentation} width={mapAppearance?.mapWidth} height={mapAppearance?.mapHeight}
                  anchor={mapAppearance?.mapAnchor ? { align: mapAppearance.mapAnchor }
                    : !geoEditing && displayedMap && !runtime.loaded.geoMap.presentation?.anchor ? { align: "top-right" } : displayedMap ? { align: "top-right" } : undefined}
                  translate={t}
                />
              ) : null}
              {preview && previewHotspotTest && (runtime.loaded.floors?.some((floor) => floor.map) || runtime.loaded.map) ? (
                <label className="pne-preview-floors">
                  {t("Floor plan")}
                  <select value={previewFloorId ?? sceneFloorId ?? ""} onChange={(event) => setPreviewFloorId(event.currentTarget.value || undefined)}>
                    {runtime.loaded.map ? <option value="">{t("Overview")}</option> : null}
                    {(runtime.loaded.floors ?? []).filter((floor) => floor.map).map((floor) => (
                      <option key={floor.id} value={floor.id}>{floor.title || floor.id}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              {displayedMap && !geoEditing && mapAppearance?.mapVisible !== false ? (
                <PanoMapOverlay
                  key={mapAppearance ? `appearance-map-${mapAppearance.mapExpanded}` : undefined}
                  map={displayedMap}
                  contentStyles={project.contentStyles}
                  device={appearanceDevice}
                  presentation={mapAppearance?.mapPresentation}
                  anchor={mapAppearance?.mapAnchor ? { align: mapAppearance.mapAnchor } : undefined}
                  width={mapAppearance?.mapPresentation === "dialog" ? undefined : mapAppearance?.mapWidth}
                  height={mapAppearance?.mapPresentation === "dialog" ? undefined : mapAppearance?.mapHeight}
                  dialogWidth={mapAppearance?.mapWidth} dialogHeight={mapAppearance?.mapHeight}
                  defaultCollapsed={mapAppearance?.mapExpanded === false}
                  showCollapseControl={mapAppearance?.mapExpanded === undefined ? undefined : true}
                  activeSceneId={activeId}
                  openLabel={t("Map")}
                  closeLabel={t("Close")}
                  title={t("Floor plan")}
                  editorSurface={mapEditing && !preview}
                  mode={mapEditing && !preview ? "edit" : "view"}
                  selectedSpotId={selectedMapSpotId}
                  placementSceneId={mapEditing && !preview ? placementSceneId : undefined}
                  onSelectedSpotIdChange={(id) => {
                    onSelectedMapSpotIdChange?.(id);
                    if (id) {
                      const spot = displayedMap.spots.find((entry) => entry.id === id);
                      if (spot) onActive(spot.sceneId);
                    }
                  }}
                  onEditChange={(change) => {
                    if (change.spots) onMapSpotsChange?.(change.spots, change.selectedSpotId);
                  }}
                  onSelectScene={(sceneId) => onActive(sceneId)}
                />
              ) : null}
            </PanoOverlay>
          </PanoViewer>
          </PanoUiTranslationProvider>
        </ViewerBoundary>
      )}
      {previewChrome}
    </div>
  );
}
