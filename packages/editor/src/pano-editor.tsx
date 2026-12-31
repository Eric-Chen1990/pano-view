import { GeoMapInspector, GeoMapLibrary } from "./geo-map-panels";
import { basemapBlockReason, basemapSessionFromSources, editorBasemapSource } from "./editor-basemap";
import { resolveEditorHotspotAsset } from "./hotspot-asset-url";
import { applyPanoramaCalibration, actionReferencesScene, hotspotAction, hotspotCustomActions, setHotspotAction, projectHotspotTriggers, type PanoGeoCoordinateSystem, type PanoPlayerSkin, type ProjectHotspotTrigger } from "@ericchen1990/pano-view/data";
import { customActionIssue, validateCustomActions } from "./custom-actions";
import { siteExportImpacts } from "./site-export";
import { PopupLibrary, PopupInspector } from "./popup-panels";
import { emptyMap, MapInspector, MapLibrary } from "./map-panels";
import { cursorImage, imageCursor } from "../../../shared/cursor-assets";
import { validateCursorImage } from "./cursor-image";
import { projectRoot } from "./sources";
import { SceneSidebar, SceneSettings } from "./scene-panels";
import { PlayerSkinPanel, SceneMenuSettings } from "./skin-panel";
import { PLAYER_PANELS, PlayerSettingsPanel, ScenePlaybackFields, type PlayerPanel } from "./player-settings-panel";
import { AssetInspector, AssetLibraryList } from "./asset-library-panel";
import { ContentStylePicker, ObjectDeviceStyles, StyleLibraryInspector, StyleLibraryList } from "./content-style-panel";
import { applyStyleToMarker, applyStyleToHotspot, detachHotspotKeepingAppearance, detachMarkerKeepingAppearance, detachPopupKeepingAppearance, removeContentStyle, styleReferences } from "./content-style-document";
import type { ProjectContentStyle } from "@ericchen1990/pano-view/data";
import { ProjectHotspotsPanel } from "./project-hotspots-panel";
import { assetReferences, replaceAssetReferenceAt, replaceAssetReferences } from "./asset-references";
import type { ProjectAsset, ProjectAssetKind } from "@ericchen1990/pano-view/data";
import { TimelineInspector } from "./tour-panel";
import { TourTimeline, type TimelineHandle, type TimelineSelection } from "./tour-timeline";
import { removeHotspotTourTimes, resolvedStepHotspotRange, setTourHotspotTimeRange } from "./tour-document";
import { emptyRehearsal, type RehearsalFrame } from "./tour-schedule";
import {
  EditorDialog,
  type EditorDialogState as Dialog,
} from "./editor-dialog";
import {
  IconAppearance,
  IconBack,
  IconChevron,
  IconDownload,
  IconDuplicate,
  IconEdit,
  IconEye,
  IconFocus,
  IconFolder,
  IconFullscreen,
  IconImage,
  IconMap,
  IconMore,
  IconPlay,
  IconPlus,
  IconPopups,
  IconRedo,
  IconScenes,
  IconTrash,
  IconUndo,
} from "./icons";

const LIBRARY_ITEMS = [
  { id: "scenes", label: "Scenes" },
  { id: "popups", label: "Popup content" },
  { id: "map", label: "Map" },
  { id: "appearance", label: "Player appearance" },
  { id: "assets", label: "Asset library" },
  { id: "styles", label: "Style library" },
  { id: "project", label: "Project settings" },
] as const;

type LibraryMode = (typeof LIBRARY_ITEMS)[number]["id"];

function libraryIcon(id: LibraryMode) {
  switch (id) {
    case "scenes":
      return <IconScenes />;
    case "assets":
      return <IconFolder />;
    case "popups":
      return <IconPopups />;
    case "map":
      return <IconMap />;
    case "appearance":
    case "styles":
      return <IconAppearance />;
    case "project":
      return <IconMore />;
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}
import {
  EDITOR_CUSTOM_PANEL_MIN_WIDTH,
  EDITOR_INSPECTOR_MIN_WIDTH,
  EDITOR_LIBRARY_MIN_WIDTH,
  PanelSplitter,
  clampEditorPanelWidths,
  editorPanelDragMax,
} from "./panel-splitter";
import {
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  parsePanoProject,
  isPopupMediaBlock,
  inheritedContentStyle,
  hotspotStyleFields,
  toSourcePanoPosition,
  validateHotspotCorners,
  type PanoProjectDefinition,
  type PanoMapDefinition,
  type PanoGeoMapDefinition,
  type PanoGeoMapEdit,
  type PanoGeoMapSource,
  type PanoProjectSceneDefinition,
  type ProjectHotspotDefinition,
  type HotspotPosition,
  type PanoViewerHandle,
  type PanoPlayerDevice,
  type PanoViewerState,
  type ProjectPopupDefinition,
} from "@ericchen1990/pano-view";
import type {
  PanoAssetRequest,
  PanoEditorProps,
  PanoImportProgress,
} from "./types";
import { DocumentHistory } from "./history";
import {
  copyHotspots,
  createHotspot,
  duplicateScenes,
  emptyProject,
  exportDocument,
  geometryIssue,
  newId,
  patchHotspots,
  patchSceneViews,
  readDocument,
  moveScene,
  removeScene,
  removePopup,
  type HotspotKind,
  type HotspotGeometryPatch,
} from "./document";
import { LocalFiles, LOCAL_ROOT } from "./local-files";
import { BatchViewDialog, CopyHotspotsDialog } from "./batch-dialog";
import {
  DraftAmbiguousDialog,
  DraftDirectoryBanner,
  DraftRecoveryDialog,
  DraftStatus,
  useEditorDraft,
} from "./draft-recovery";
import type { DraftDirectory, DraftSnapshot } from "./draft-storage";
import { applySceneLinks } from "./scene-links";
import { SceneLinkDialog } from "./scene-link-dialog";
import { hasDraggedFiles } from "./dropped-files";
import {
  hotspotAssetPicker,
  mediaHotspotCorners,
  mediaHotspotSize,
  popupAssetPicker,
  readDroppedMediaSize,
  selectDroppedMedia,
} from "./local-media";
import { SceneSources } from "./sources";
import { ImportTask } from "./import-task";
import { translator } from "./i18n";
import { Field, getField, setField } from "./fields";
import { EditorMenu, type MenuState } from "./context-menu";
import { FieldHelpProvider } from "./field-help";
import { HotspotInspector } from "./inspector";
import { EditorViewer, type HotspotTestRequest } from "./editor-viewer";
import { errorMessage } from "./errors";

export function PanoEditor(props: PanoEditorProps) {
  const hostManaged = Boolean(
    props.onSave ||
    props.onImportPanorama ||
    props.onPickAsset || props.onPickPopupAsset,
  );
  const t = useMemo(() => translator(props.locale ?? "en"), [props.locale]);
  const [history] = useState(
    () =>
      new DocumentHistory(
        readDocument(props.value ?? props.defaultValue ?? emptyProject()),
      ),
  );
  const [, render] = useReducer((value: number) => value + 1, 0);
  if (
    props.value &&
    JSON.stringify(props.value) !== JSON.stringify(history.current)
  )
    history.replace(readDocument(props.value));
  const project = history.current;
  const [activeId, setActiveId] = useState(
    project.initialSceneId ?? project.scenes[0]?.id,
  );
  const active =
    project.scenes.find((scene) => scene.id === activeId) ?? project.scenes[0];
  const [selectedId, setSelectedId] = useState<string>();
  const selected = active?.hotspots?.find(
    (hotspot) => hotspot.id === selectedId,
  );
  const [local, setLocal] = useState<LocalFiles>();
  const [directories, setDirectories] = useState<LocalFiles[]>([]);
  const [media, setMedia] = useState<LocalFiles[]>([]);
  const retainedFiles = useRef<LocalFiles[]>([]);
  const activeLocal =
    directories.find((files) => active && files.containsSource(active.source)) ?? local;
  const localSession = Boolean(local || directories.length);
  const localMediaEnabled = localSession || !hostManaged;
  const [preview, setPreview] = useState(false);
  const [previewFromStart, setPreviewFromStart] = useState(false);
  const [blurSceneId, setBlurSceneId] = useState<string>();
  const [horizonSceneId, setHorizonSceneId] = useState<string>();
  const [sidebarMode, setSidebarMode] = useState<LibraryMode>("scenes");
  const [showProjectHotspots, setShowProjectHotspots] = useState(false);
  const [selectedStyleId, setSelectedStyleId] = useState<string>();
  const selectedStyle = project.contentStyles?.find((style) => style.id === selectedStyleId);
  const [selectedAssetId, setSelectedAssetId] = useState<string>();
  const selectedAsset = project.assetLibrary?.find((asset) => asset.id === selectedAssetId);
  const [playerPanel, setPlayerPanel] = useState<PlayerPanel>("theme");
  const [showOriginalPicture, setShowOriginalPicture] = useState(false);
  const [playerDevice, setPlayerDevice] = useState<PanoPlayerDevice>("desktop");
  const [previewHotspotTest, setPreviewHotspotTest] = useState(false);
  const [projectCheck, setProjectCheck] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [compact, setCompact] = useState(false);
  const [focusLayout, setFocusLayout] = useState(false);
  const [popupPreviewId, setPopupPreviewId] = useState<string>();
  const [selectedPopupId, setSelectedPopupId] = useState<string>();
  const selectedPopup = project.popups?.find((popup) => popup.id === selectedPopupId);
  const [selectedMapSpotId, setSelectedMapSpotId] = useState<string>();
  const [editFloorId, setEditFloorId] = useState<string>();
  const editedFloor = project.floors?.find((floor) => floor.id === editFloorId);
  const floorMap = editedFloor ? editedFloor.map : project.map;
  const selectedFloorSpot = floorMap?.spots.find((spot) => spot.id === selectedMapSpotId);
  const floorProject = editedFloor ? {
    ...project, scenes: project.scenes.filter((scene) => !scene.floorId || scene.floorId === editedFloor.id),
  } : project;
  const [mapKind, setMapKind] = useState<"image" | "online">("image");
  const [geoSpotId, setGeoSpotId] = useState<string>();
  const [geoPlacement, setGeoPlacement] = useState<{ sceneId: string } | { spotId: string }>();
  const [geoSource, setGeoSource] = useState<PanoGeoMapSource>();
  const [basemapSession, setBasemapSession] = useState(() => basemapSessionFromSources(props.geoMapSources));
  const [appliedBasemap, setAppliedBasemap] = useState(basemapSession);
  const editorBasemap = editorBasemapSource(appliedBasemap);
  const changeBasemap = (next: typeof basemapSession, apply?: boolean) => {
    setBasemapSession(next);
    if (apply) setAppliedBasemap(next);
  };
  const geoSpot = project.geoMap?.spots.find((spot) => spot.id === geoSpotId);
  const geoIconInput = useRef<HTMLInputElement>(null);
  const geoIconTarget = useRef<string | undefined>(undefined);

  const [placementSceneId, setPlacementSceneId] = useState<string>();
  const mapInput = useRef<HTMLInputElement>(null);
  const mapPickField = useRef<"image" | "icon">("image");
  const [testRequest, setTestRequest] = useState<HotspotTestRequest>();
  const [arrivalPreviewSlot, setArrivalPreviewSlot] = useState<HTMLDivElement | null>(null);
  const testGeneration = useRef(0);
  const previewOrigin = useRef<{ sceneId: string; hotspotId?: string; view: PanoViewerState; sheet?: "library" | "inspector" } | undefined>(undefined);
  const restoreView = useRef<{ sceneId: string; view: PanoViewerState } | undefined>(undefined);
  const [tool, setTool] = useState<HotspotKind>();
  const [placement, setPlacement] = useState<ProjectHotspotDefinition>();
  const [draft, setDraft] = useState<HotspotPosition[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canDropMedia = Boolean(active && localMediaEnabled && sidebarMode === "scenes" &&
    !preview && !busy && !dialog && !tool && !placement && blurSceneId !== active.id);
  const pendingMediaDrop = useRef<AbortController | null>(null);
  const [readingMediaDrop, setReadingMediaDrop] = useState(false);
  useEffect(() => () => pendingMediaDrop.current?.abort(), [canDropMedia, active?.id]);
  const [progress, setProgress] = useState<PanoImportProgress>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(() => JSON.stringify(project));
  const dirty = JSON.stringify(project) !== saved;
  const [fullscreen, setFullscreen] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ completed: number; total: number }>();
  const [exportNotice, setExportNotice] = useState("");
  const exportController = useRef<AbortController | undefined>(undefined);
  const cursorInput = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const directoryRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<PanoViewerHandle>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const dockMoreRef = useRef<HTMLDivElement>(null);
  const [libraryWidth, setLibraryWidth] = useState(252);
  const [inspectorWidth, setInspectorWidth] = useState(286);
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  const [customPanelWidths, setCustomPanelWidths] = useState(false);
  const [dockMoreOpen, setDockMoreOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportedSnapshot, setExportedSnapshot] = useState<string>();
  const [timelineSelection, setTimelineSelection] = useState<TimelineSelection>();
  const [canvasMenu, setCanvasMenu] = useState<MenuState>();
  const rehearsalRef = useRef<RehearsalFrame | null>(emptyRehearsal());
  const timelineRef = useRef<TimelineHandle>(null);
  const timelineScene = useRef<string | undefined>(undefined);
  const previewFocus = useRef<HTMLElement | null>(null);
  const appearanceOrigin = useRef<{ sceneId: string; hotspotId?: string; view: PanoViewerState } | undefined>(undefined);
  const exportRef = useRef<HTMLDivElement>(null);
  const [compactSheet, setCompactSheet] = useState<"library" | "inspector">();
  const compactLayout = () =>
    (rootRef.current?.clientWidth ?? EDITOR_CUSTOM_PANEL_MIN_WIDTH) <
    EDITOR_CUSTOM_PANEL_MIN_WIDTH;
  const closeCompactSheet = () => setCompactSheet(undefined);
  const openCompactSheet = (sheet: "library" | "inspector") => {
    setCompactSheet(sheet);
  };
  const toggleCompactLibrary = (mode: LibraryMode) => {
    end();
    if (compactSheet === "library" && sidebarMode === mode) {
      closeCompactSheet();
      return;
    }
    setSidebarMode(mode);
    if (mode === "map") setSelectedId(undefined);
    openCompactSheet("library");
  };
  const toggleFocusLayout = () => {
    setFocusLayout((value) => {
      if (!value) timelineRef.current?.pause();
      return !value;
    });
  };
  const appearancePreview =
    !preview &&
    sidebarMode === "appearance" &&
    (!compact || focusLayout || compactSheet !== undefined);
  const picturePanelOpen = sidebarMode === "appearance" && playerPanel === "viewing" && !preview;
  const hasPictureAdjustments = Boolean(project.player?.adjustments);
  useEffect(() => {
    if (!picturePanelOpen || !hasPictureAdjustments) setShowOriginalPicture(false);
  }, [picturePanelOpen, hasPictureAdjustments]);
  useEffect(() => {
    if (sidebarMode === "appearance") {
      if (!appearanceOrigin.current && active) {
        appearanceOrigin.current = {
          sceneId: active.id,
          hotspotId: selectedId,
          view: viewerRef.current?.getView() ?? { yaw: 0, pitch: 0, fov: 75 },
        };
      }
      return;
    }
    const origin = appearanceOrigin.current;
    appearanceOrigin.current = undefined;
    if (!origin || preview) return;
    restoreView.current = { sceneId: origin.sceneId, view: origin.view };
    setActiveId(origin.sceneId);
    setSelectedId(origin.hotspotId);
  }, [sidebarMode]);
  const focusInspectorField = () => {
    if (compactLayout()) return;
    requestAnimationFrame(() => {
      inspectorRef.current
        ?.querySelector<HTMLElement>("input, textarea, select")
        ?.focus();
    });
  };
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      const wide = root.clientWidth >= EDITOR_CUSTOM_PANEL_MIN_WIDTH;
      setWorkspaceWidth(root.clientWidth);
      setCustomPanelWidths(wide);
      setCompact(!wide);
      if (wide) {
        setCompactSheet(undefined);
        setDockMoreOpen(false);
      }
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const dock = dockRef.current;
    const workspace = workspaceRef.current;
    if (!compact || !dock || !workspace || typeof ResizeObserver === "undefined") {
      workspace?.style.removeProperty("--pne-dock-offset");
      return;
    }
    const syncDock = () => {
      workspace.style.setProperty("--pne-dock-offset", `${dock.offsetHeight}px`);
    };
    syncDock();
    const observer = new ResizeObserver(syncDock);
    observer.observe(dock);
    return () => {
      observer.disconnect();
      workspace.style.removeProperty("--pne-dock-offset");
    };
  }, [compact, preview]);
  const libraryVisible = !focusLayout && libraryOpen;
  const inspectorVisible = !focusLayout && inspectorOpen;
  const appliedPanels = customPanelWidths
    ? clampEditorPanelWidths({
        workspaceWidth,
        libraryWidth,
        inspectorWidth,
        libraryOpen: libraryVisible,
        inspectorOpen: inspectorVisible,
      })
    : { libraryWidth, inspectorWidth };
  const [task] = useState(() => new ImportTask());
  const [batchMode, setBatchMode] = useState<"scenes" | "hotspots">();
  const [sceneSelection, setSceneSelection] = useState<string[]>([]);
  const [hotspotSelection, setHotspotSelection] = useState<string[]>([]);
  const [batchDialog, setBatchDialog] = useState<"view" | "copy">();
  const [linkSource, setLinkSource] = useState<"map" | "geo">();
  const [linkImage, setLinkImage] = useState<{ width: number; height: number } | { error: string }>();
  const rebindRef = useRef<HTMLInputElement>(null);
  const linkImageToken = useRef(0);
  const restoreDraftRef = useRef<(snapshot: DraftSnapshot, mediaFiles: LocalFiles[]) => void>(() => {});
  const bindDraftRef = useRef<(files: LocalFiles, directory: DraftDirectory) => void>(() => {});
  const draftEnabled = Boolean(props.draftKey) && props.value === undefined && !hostManaged;
  const drafts = useEditorDraft({
    enabled: draftEnabled,
    draftKey: props.draftKey,
    project,
    activeSceneId: active?.id,
    root: local,
    directories,
    media,
    onRestore: (snapshot, mediaFiles) => restoreDraftRef.current(snapshot, mediaFiles),
    onBind: (files, directory) => bindDraftRef.current(files, directory),
  });
  const alive = useRef(true);
  const generation = useRef(0);
  const operation = useRef(0);
  const pickerOperation = useRef(0);
  const focusBeforeDialog = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const importTarget = useRef<string | undefined>(undefined);
  const dialogTitleId = useId();
  const end = () => {
    history.end();
    render();
  };
  const begin = () => history.begin();
  const report = (cause: unknown) => setError(errorMessage(cause));

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      generation.current++;
      operation.current++;
      task.cancel();
      exportController.current?.abort();
      for (const files of retainedFiles.current) files.dispose();
    };
  }, [task]);
  useEffect(() => () => local?.dispose(), [local]);
  useEffect(() => {
    const listener = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", listener);
    return () => window.removeEventListener("beforeunload", listener);
  }, [dirty]);
  useEffect(() => {
    const listener = () =>
      setFullscreen(
        (document.fullscreenElement ??
          (document as Document & { webkitFullscreenElement?: Element })
            .webkitFullscreenElement) === rootRef.current,
      );
    document.addEventListener("fullscreenchange", listener);
    document.addEventListener("webkitfullscreenchange", listener);
    return () => {
      document.removeEventListener("fullscreenchange", listener);
      document.removeEventListener("webkitfullscreenchange", listener);
    };
  }, []);
  useEffect(() => {
    if (!dialog) return;
    focusBeforeDialog.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialogRef.current
      ?.querySelector<HTMLElement>("button, input:not([hidden]), select, textarea")
      ?.focus();
    return () => focusBeforeDialog.current?.focus();
  }, [dialog?.kind]);
  useEffect(() => {
    if (!moreOpen && !exportOpen && !dockMoreOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
      if (!exportRef.current?.contains(event.target as Node)) setExportOpen(false);
      if (!dockMoreRef.current?.contains(event.target as Node)) setDockMoreOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [moreOpen, exportOpen, dockMoreOpen]);

  function publish(next: PanoProjectDefinition) {
    const checked = readDocument(next);
    if (history.commit(checked)) {
      props.onChange?.(checked);
      render();
    }
  }
  function enterPreview(hotspotId?: string, trigger: ProjectHotspotTrigger = "click", fromStart = false) {
    end();
    if (!active) return;
    if (hotspotId) {
      const target = active.hotspots?.find(item => item.id === hotspotId);
      const action = target && hotspotAction(target, trigger);
      const issue = hotspotCustomActions(action).map((item) => customActionIssue(item, props.customActions)).find(Boolean);
      if (issue) { report(new Error(issue)); return; }
    }
    previewFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    timelineRef.current?.pause();
    previewOrigin.current = { sceneId: active.id, hotspotId: selectedId, sheet: compactSheet, view: viewerRef.current?.getView() ?? { yaw: 0, pitch: 0, fov: 75 } };
    if (hotspotId) void viewerRef.current?.activateMedia().catch(report);
    setTestRequest(hotspotId ? {
      sceneId: active.id, hotspotId, trigger, fromView: previewOrigin.current.view, token: ++testGeneration.current,
    } : undefined);
    setPreviewFromStart(fromStart);
    setPreviewHotspotTest(Boolean(hotspotId));
    if (fromStart) setActiveId(project.initialSceneId ?? project.scenes[0]?.id);
    setPreview(true);
    setTool(undefined); setPlacement(undefined); setDraft([]);
    closeCompactSheet();
  }
  function leavePreview() {
    const origin = previewOrigin.current;
    setTestRequest(undefined);
    setPreview(false);
    setPreviewFromStart(false);
    setPreviewHotspotTest(false);
    if (origin && history.current.scenes.some((scene) => scene.id === origin.sceneId)) {
      restoreView.current = origin;
      setActiveId(origin.sceneId); setSelectedId(origin.hotspotId);
      setCompactSheet(origin.sheet);
    }
    previewOrigin.current = undefined;
    const focus = previewFocus.current;
    requestAnimationFrame(() => focus?.focus());
  }
  function updatePopup(popup: ProjectPopupDefinition) {
    publish({ ...history.current, popups: history.current.popups?.map((item) => item.id === popup.id ? popup : item) });
  }
  function deletePopup(id: string) {
    end();
    publish(removePopup(history.current, id));
    setSelectedPopupId((current) => current === id ? undefined : current);
    setPopupPreviewId((current) => current === id ? undefined : current);
  }
  function createPopup(linkHotspot = false, trigger: ProjectHotspotTrigger = "click") {
    end();
    const names = new Set(history.current.popups?.map((popup) => popup.title));
    let index = 1;
    while (names.has(`${t("Popup")} ${index}`)) index++;
    const popup: ProjectPopupDefinition = { id: newId(), title: `${t("Popup")} ${index}`, blocks: [{ id: newId(), type: "text", text: "" }] };
    const next = { ...history.current, popups: [...history.current.popups ?? [], popup] };
    if (linkHotspot && active && selected) next.scenes = next.scenes.map((scene) => scene.id === active.id
      ? { ...scene, hotspots: scene.hotspots?.map((hotspot) => hotspot.id === selected.id ? setHotspotAction(hotspot, trigger, { type: "popup", popupId: popup.id }) : hotspot) } : scene);
    publish(next);
    setSelectedPopupId(popup.id);
    setSidebarMode("popups");
    openCompactSheet("inspector");
  }
  function setPopupResource(popupId: string, blockId: string, field: "src" | "poster", url: string) {
    const popup = history.current.popups?.find((item) => item.id === popupId);
    if (!popup) return;
    updatePopup({ ...popup, blocks: popup.blocks.map((block) => {
      if (block.id !== blockId) return block;
      if (block.type === "gallery" && field === "src") return { ...block, images: block.images.map((image, index) => index === 0 && !image.src ? { ...image, src: url } : image).concat(block.images.some((image) => !image.src) ? [] : [{ src: url }]) };
      return isPopupMediaBlock(block) && (field !== "poster" || block.type === "video") ? { ...block, [field]: url } : block;
    }) });
  }
  async function pickPopupAsset(popupId: string, blockId: string, field: "src" | "poster") {
    end();
    const block = history.current.popups?.find((popup) => popup.id === popupId)?.blocks.find((item) => item.id === blockId);
    if (!block || (!isPopupMediaBlock(block) && block.type !== "gallery")) return;
    const token = ++pickerOperation.current;
    const documentToken = generation.current;
    if (!localSession && props.onPickPopupAsset) {
      try {
        const url = await props.onPickPopupAsset({ popupId, blockId, field, kind: field === "poster" || block.type === "gallery" ? "image" : block.type,
          currentUrl: field === "poster" && block.type === "video" ? block.poster : block.type === "gallery" ? block.images[0]?.src : block.src });
        if (url && alive.current && token === pickerOperation.current && documentToken === generation.current)
          setPopupResource(popupId, blockId, field, url);
      } catch (cause) { report(cause); }
    } else {
      const { title, mediaKind } = popupAssetPicker(field, block.type === "gallery" ? "image" : block.type);
      setDialog({
        kind: "asset", title, popupId, blockId, field,
        selected: field === "poster" && block.type === "video" ? block.poster ?? "" : block.type === "gallery" ? block.images[0]?.src ?? "" : block.src,
        mediaKind: localMediaEnabled ? mediaKind : undefined,
      });
    }
  }
  function updateScene(
    id: string,
    change: (scene: PanoProjectSceneDefinition) => PanoProjectSceneDefinition,
  ) {
    publish({
      ...history.current,
      scenes: history.current.scenes.map((scene) =>
        scene.id === id ? change(scene) : scene,
      ),
    });
  }
  function updateHotspot(next: ProjectHotspotDefinition) {
    const current = history.current.scenes
      .find((scene) => scene.id === active?.id)
      ?.hotspots?.find((hotspot) => hotspot.id === next.id);
    if (!current || next.type !== current.type)
      throw new Error("Unknown hotspot");
    if (current.locked && next.locked !== false && next.locked !== undefined) return;
    const issue = geometryIssue(next);
    if (issue) throw new Error(issue);
    updateScene(active!.id, (scene) => ({
      ...scene,
      hotspots: scene.hotspots?.map((hotspot) =>
        hotspot.id === next.id ? next : hotspot,
      ),
    }));
  }
  function assetHotspot(
    hotspot: ProjectHotspotDefinition,
    field: string,
    url: string,
  ): ProjectHotspotDefinition {
    if (field === "cursor") return { ...hotspot, cursor: imageCursor(url) };
    if (field === "graphic.src" && hotspot.type === "graphic")
      return { ...hotspot, graphic: { kind: "svg", src: url } };
    const value =
      field.startsWith("tooltip.") && typeof hotspot.tooltip === "string"
        ? { ...hotspot, tooltip: { text: hotspot.tooltip } }
        : hotspot;
    return setField(
      value,
      field,
      hotspot.type === "audio" && field === "src" ? [url] : url,
    );
  }
  function patchHotspot(
    id: string,
    patch: HotspotGeometryPatch,
  ) {
    const hotspot = history.current.scenes
      .find((scene) => scene.id === active?.id)
      ?.hotspots?.find((item) => item.id === id);
    if (!hotspot) return;
    try {
      updateHotspot({ ...hotspot, ...patch } as ProjectHotspotDefinition);
    } catch (cause) {
      report(cause);
    }
  }
  function activateFromTimeline(id: string) {
    timelineScene.current = id;
    setActiveId(id);
    setSelectedId(undefined);
    setTimelineSelection(undefined);
    timelineRef.current?.clearHotspotSelection();
  }
  function navigate(id: string, source?: { keepSheet?: boolean }) {
    const fromPlayhead = timelineScene.current === id;
    timelineScene.current = undefined;
    history.end();
    pendingMediaDrop.current?.abort();
    setBlurSceneId(undefined);
    pickerOperation.current++;
    setTestRequest(undefined);
    setActiveId(id);
    setSelectedId(undefined);
    setTimelineSelection(undefined);
    timelineRef.current?.clearHotspotSelection();
    setPlacement(undefined);
    setTool(undefined);
    setDraft([]);
    if (!source?.keepSheet) closeCompactSheet();
    if (!fromPlayhead) timelineRef.current?.seekScene(id);
  }
  function resetDocument(next: PanoProjectDefinition, files?: LocalFiles, options?: { markSaved?: boolean }) {
    generation.current++;
    operation.current++;
    task.cancel();
    exportController.current?.abort();
    setBusy(false);
    setProgress(undefined);
    history.replace(next);
    setLocal(files);
    for (const entry of retainedFiles.current) entry.dispose();
    retainedFiles.current = [];
    setDirectories([]);
    setMedia([]);
    if (options?.markSaved !== false) setSaved(JSON.stringify(next));
    navigate(next.initialSceneId ?? next.scenes[0]?.id ?? "");
    setPreview(false);
    setTestRequest(undefined); previewOrigin.current = undefined; restoreView.current = undefined;
    setSidebarMode("scenes"); setSelectedStyleId(undefined); setSelectedPopupId(undefined); setPopupPreviewId(undefined); setEditFloorId(undefined);
    setBatchMode(undefined); setSceneSelection([]); setHotspotSelection([]); setBatchDialog(undefined);
    setError("");
    props.onChange?.(next);
    render();
  }
  restoreDraftRef.current = (snapshot, mediaFiles) => {
    const next = readDocument(snapshot.document);
    resetDocument(next, undefined, { markSaved: false });
    for (const entry of mediaFiles) retainedFiles.current.push(entry);
    setMedia(mediaFiles);
    if (snapshot.activeSceneId && next.scenes.some((scene) => scene.id === snapshot.activeSceneId))
      setActiveId(snapshot.activeSceneId);
  };
  bindDraftRef.current = (files, directory) => {
    retainedFiles.current.push(files);
    if (directory.prefix) setDirectories((current) => [...current, files]);
    else setLocal(files);
  };
  function importProjectAssets(files: readonly File[]) {
    const assets: ProjectAsset[] = [];
    const imports: LocalFiles[] = [];
    for (const file of files) {
      const kind = (["image", "audio", "video"] as const).find((kind) => file.type.startsWith(`${kind}/`));
      if (!kind) continue;
      const id = newId();
      const imported = LocalFiles.imported(file, `assets/library/${id}/`);
      const path = LocalFiles.reference(imported.files.keys().next().value!);
      assets.push({ id, name: file.name, kind, path });
      imports.push(imported);
    }
    if (!assets.length) return;
    end();
    publish({ ...history.current, assetLibrary: [...(history.current.assetLibrary ?? []), ...assets] });
    retainedFiles.current.push(...imports);
    setMedia((previous) => [...previous, ...imports]);
    setSelectedAssetId(assets[0]?.id);
  }

  function updateContentStyle(next: ProjectContentStyle) {
    const current = history.current;
    publish({ ...current, contentStyles: current.contentStyles?.map((style) => style.id === next.id ? next
      : next.default && style.target === next.target ? { ...style, default: undefined } : style) });
  }

  function addProjectAssetUrl(path: string, kind: ProjectAssetKind) {
    try {
      const url = new URL(path);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error(t("Enter an HTTP or HTTPS asset URL."));
      const existing = history.current.assetLibrary?.find((asset) => asset.path === url.href);
      if (existing) { setSelectedAssetId(existing.id); return; }
      const asset = { id: newId(), name: url.pathname.split("/").at(-1) || url.hostname, kind, path: url.href };
      end();
      publish({ ...history.current, assetLibrary: [...(history.current.assetLibrary ?? []), asset] });
      setSelectedAssetId(asset.id);
    } catch (cause) {
      report(cause);
    }
  }

  function assetPreview(path: string) {
    try { return resolveEditorAsset(path); } catch { return undefined; }
  }

  function resolveEditorAsset(path: string): string {
    const files = [local, ...directories, ...media].find((entry) => entry?.containsPath(path));
    const base = files ? LOCAL_ROOT : projectRoot(props.baseUrl);
    const context = { defaultUrl: new URL(path, base).href, kind: "map" as const, sceneId: "" };
    return files ? files.resolve(path, context) : props.resolveAssetUrl?.(path, context) ?? context.defaultUrl;
  }
  function openSceneLinks(source: "map" | "geo") {
    end();
    setError("");
    setLinkImage(undefined);
    setLinkSource(source);
    const image = source === "map" ? history.current.map?.image : undefined;
    if (!image) return;
    const element = new Image();
    const token = ++linkImageToken.current;
    element.onload = () => {
      if (token !== linkImageToken.current) return;
      if (element.naturalWidth > 0 && element.naturalHeight > 0)
        setLinkImage({ width: element.naturalWidth, height: element.naturalHeight });
      else setLinkImage({ error: t("Could not read the floor plan size.") });
    };
    element.onerror = () => {
      if (token === linkImageToken.current) setLinkImage({ error: t("Could not read the floor plan size.") });
    };
    element.src = resolveEditorAsset(image);
  }
  const liveSceneSelection = sceneSelection.filter((id) => project.scenes.some((scene) => scene.id === id));
  const liveHotspotSelection = active?.hotspots?.filter((hotspot) => !hotspot.locked && hotspotSelection.includes(hotspot.id)).map((hotspot) => hotspot.id) ?? [];
  const linkCoordinateSystem: PanoGeoCoordinateSystem | undefined = editorBasemap?.kind === "amap" ? "gcj02"
    : editorBasemap?.kind === "baidu" ? "bd09"
      : editorBasemap?.kind === "google" ? editorBasemap.coordinateSystem ?? "wgs84"
        : editorBasemap ? "wgs84" : undefined;
  async function openDirectory(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (
      !files.length ||
      (dirty && !window.confirm(t("Leave without exporting your changes?")))
    )
      return;
    const token = ++operation.current;
    let selectedFiles: LocalFiles | undefined;
    try {
      selectedFiles = new LocalFiles(files);
      const imported = await selectedFiles.project();
      if (!alive.current || token !== operation.current) {
        selectedFiles.dispose();
        return;
      }
      resetDocument(imported ?? emptyProject(), selectedFiles);
      if (!imported)
        setDialog({
          kind: "scenes",
          paths: selectedFiles.viewerPaths(),
          selected: selectedFiles.viewerPaths(),
        });
    } catch (cause) {
      selectedFiles?.dispose();
      report(cause);
    }
  }
  async function addDirectory(selection: File[] | Promise<File[]>) {
    if (busy) return;
    const token = ++operation.current;
    const documentToken = generation.current;
    const replace = dialog && "replace" in dialog ? dialog.replace : undefined;
    let selectedFiles: LocalFiles | undefined;
    setBusy(true);
    setError("");
    try {
      const files = await selection;
      if (
        !files.length ||
        !alive.current ||
        token !== operation.current ||
        documentToken !== generation.current
      )
        return;
      if (!files[0]!.webkitRelativePath.includes("/"))
        throw new Error(
          t("Select or drop a complete folder, including viewer.json, previews and tiles. Unzip ZIP files first."),
        );
      const prefix = `imports/${newId()}/${files[0]!.webkitRelativePath.split("/")[0]}/`;
      selectedFiles = new LocalFiles(files, prefix);
      const paths = selectedFiles.viewerPaths();
      if (!paths.length) throw new Error(t("No viewer.json found"));
      if (replace && paths.length !== 1)
        throw new Error(
          t("Choose a directory containing one viewer.json to replace a scene"),
        );
      await Promise.all(
        paths.map((path) =>
          selectedFiles!.source({ viewerUrl: LocalFiles.reference(path) }),
        ),
      );
      if (
        !alive.current ||
        token !== operation.current ||
        documentToken !== generation.current
      )
        return;
      const additions = await Promise.all(paths.map(async (path) => {
        const scene = {
          id: newId(),
          title: path
            .slice(prefix.length)
            .replace(/\/viewer\.json$/, "")
            .replace(/^viewer\.json$/, selectedFiles!.name),
          source: { viewerUrl: LocalFiles.reference(path) },
          hotspots: [],
        };
        return applyPanoramaCalibration(scene, await selectedFiles!.calibration(path));
      }));
      if (replace) addScene(additions[0]!.source, additions[0]!.title, replace);
      else {
        publish({
          ...history.current,
          initialSceneId: history.current.initialSceneId ?? additions[0]!.id,
          scenes: [...history.current.scenes, ...additions],
        });
        navigate(additions[0]!.id);
      }
      const imported = selectedFiles;
      retainedFiles.current.push(imported);
      setDirectories((current) => [...current, imported]);
      selectedFiles = undefined;
      setDialog(undefined);
    } catch (cause) {
      if (
        alive.current && token === operation.current &&
        documentToken === generation.current
      )
        report(cause);
    } finally {
      selectedFiles?.dispose();
      if (
        alive.current && token === operation.current &&
        documentToken === generation.current
      )
        setBusy(false);
    }
  }
  function addScene(
    source: PanoProjectSceneDefinition["source"],
    title: string,
    replace?: string,
  ) {
    const id = replace ?? newId();
    const next = replace
      ? {
          ...history.current,
          scenes: history.current.scenes.map((scene) =>
            scene.id === replace ? { ...scene, source } : scene,
          ),
        }
      : {
          ...history.current,
          initialSceneId: history.current.initialSceneId ?? id,
          scenes: [
            ...history.current.scenes,
            { id, title, source, hotspots: [] },
          ],
        };
    publish(next);
    navigate(id);
  }
  async function confirmDialog() {
    if (!dialog) return;
    if (dialog.kind === "portal") {
      if (active?.id !== dialog.sceneId || dialog.targetId === active.id ||
          !project.scenes.some((scene) => scene.id === dialog.targetId)) return;
      setPlacement(setHotspotAction(newHotspot("portal", { yaw: 0, pitch: 0 }), "click", {
        type: "scene", sceneId: dialog.targetId,
      }));
      setTool("portal");
      setDialog(undefined);
      return;
    }
    if (dialog.kind === "exportSite") {
      setDialog(undefined);
      await downloadPackage({ includePlayer: true });
      return;
    }
    const token = generation.current;
    setBusy(true);
    setError("");
    try {
      if (dialog.kind === "scenes" && local) {
        const paths = dialog.replace
          ? dialog.selected.slice(0, 1)
          : dialog.selected;
        await Promise.all(
          paths.map((path) =>
            local.source({ viewerUrl: LocalFiles.reference(path) }),
          ),
        );
        if (!alive.current || token !== generation.current) return;
        const additions = paths.map((path) => ({
          id: newId(),
          title: path
            .replace(/\/viewer\.json$/, "")
            .replace(/^viewer\.json$/, local.name),
          source: { viewerUrl: LocalFiles.reference(path) },
          hotspots: [],
        }));
        if (dialog.replace && additions[0])
          addScene(additions[0].source, additions[0].title, dialog.replace);
        else if (additions.length) {
          publish({
            ...history.current,
            initialSceneId: history.current.initialSceneId ?? additions[0]!.id,
            scenes: [...history.current.scenes, ...additions],
          });
          navigate(additions[0]!.id);
        }
      } else if (dialog.kind === "source") {
        const viewerUrl = dialog.url.trim();
        const baseUrl = dialog.root.trim();
        const urlError = t("Use an HTTP(S) URL for online resources. For files on your computer, choose Local folder.");
        for (const path of [viewerUrl, baseUrl].filter(Boolean)) {
          let url: URL;
          try {
            url = new URL(path);
          } catch {
            throw new Error(urlError);
          }
          if (!/^https?:\/\//i.test(path) || !/^https?:$/.test(url.protocol))
            throw new Error(urlError);
        }
        const source = {
          viewerUrl,
          ...(baseUrl ? { baseUrl } : {}),
        };
        await new SceneSources({
          baseUrl: props.baseUrl,
          requestInit: props.requestInit,
          resolveAssetUrl: props.resolveAssetUrl,
          resolvePopupAssetUrl: props.resolvePopupAssetUrl,
        })
          .load("validate", source, new AbortController().signal)
          .catch((cause: unknown) => {
            throw new Error(`${t("Could not read viewer.json. Check the public URL, CORS permissions and JSON format.")} ${errorMessage(cause)}`);
          });
        if (!alive.current || token !== generation.current) return;
        addScene(source, "Scene", dialog.replace);
      } else if (dialog.kind === "asset") {
        const imported = dialog.file && LocalFiles.imported(dialog.file, `assets/media/${newId()}/`);
        let path = dialog.selected;
        if (imported) {
          path = LocalFiles.reference(imported.files.keys().next().value!);
        } else {
          if (!path.trim()) throw new Error("Choose a resource path");
          const assetLocal = media.find((files) => files.containsPath(path))
            ?? directories.find((files) => files.containsPath(path)) ?? local;
          if (assetLocal) assetLocal.file(path);
        }
        if (dialog.popupId && dialog.blockId) {
          setPopupResource(dialog.popupId, dialog.blockId, dialog.field as "src" | "poster", path);
        } else if (dialog.hotspotId && active) {
          const hotspot = active.hotspots?.find(
            (item) => item.id === dialog.hotspotId,
          );
          if (hotspot) {
            const updated = assetHotspot(hotspot, dialog.field, path);
            // A format override belongs to the old source list.
            updateHotspot(imported && updated.type === "audio" && dialog.field === "src"
              ? { ...updated, format: undefined }
              : updated);
          }
        } else if (dialog.hotspotKind) {
          setPlacement(
            newHotspot(
              dialog.hotspotKind,
              { yaw: 0, pitch: 0 },
              path,
            ),
          );
          setTool(dialog.hotspotKind);
        }
        if (imported) {
          retainedFiles.current.push(imported);
          setMedia((current) => [...current, imported]);
        }
      } else if (dialog.kind === "delete") {
        if (dialog.target === "scene") {
          const next = removeScene(history.current, dialog.id);
          publish(next);
          if (active?.id === dialog.id)
            navigate(next.initialSceneId ?? next.scenes[0]?.id ?? "");
        } else if (dialog.target === "hotspot") {
          const current = history.current;
          publish(removeHotspotTourTimes({
            ...current,
            scenes: current.scenes.map((scene) => scene.id === dialog.sceneId ? {
              ...scene,
              hotspots: scene.hotspots?.filter((hotspot) => hotspot.id !== dialog.id),
            } : scene),
          }, dialog.sceneId, dialog.id));
          if (active?.id === dialog.sceneId && selectedId === dialog.id) {
            setSelectedId(undefined);
            setTimelineSelection(undefined);
            timelineRef.current?.clearHotspotSelection();
          }
        } else if (dialog.target === "map") {
          if (dialog.removeFloor && dialog.floorId) {
            const current = history.current;
            publish({ ...current,
              floors: current.floors?.filter((floor) => floor.id !== dialog.floorId),
              scenes: current.scenes.map((scene) => scene.floorId === dialog.floorId ? { ...scene, floorId: undefined } : scene),
            });
            selectFloor(undefined);
          } else changeFloorMap(undefined, dialog.floorId);
          setSelectedMapSpotId(undefined);
        } else {
          const next = { ...history.current };
          delete next.geoMap;
          publish(next);
          setGeoSpotId(undefined);
          setGeoPlacement(undefined);
        }
        requestAnimationFrame(() => {
          const root = rootRef.current;
          const target = root?.querySelector<HTMLElement>(
            dialog.target === "scene" ? ".pne-scene[aria-pressed='true']" : ".pne-add-hotspot",
          ) ?? root?.querySelector<HTMLElement>(".pne-icon-rail button") ?? root;
          target?.focus();
        });
      }
      setDialog(undefined);
    } catch (cause) {
      report(cause);
    } finally {
      if (alive.current && token === generation.current) setBusy(false);
    }
  }
  async function importPanorama(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !props.onImportPanorama) return;
    const token = generation.current;
    const replace = importTarget.current;
    setBusy(true);
    setProgress({ stage: "upload" });
    setError("");
    try {
      const source = await task.run(
        file,
        props.onImportPanorama,
        setProgress,
        async (result, signal) => {
          parsePanoProject({
            schemaVersion: 1,
            scenes: [{ id: "validate", source: result }],
          });
          await new SceneSources({
            baseUrl: props.baseUrl,
            requestInit: props.requestInit,
            resolveAssetUrl: props.resolveAssetUrl,
          resolvePopupAssetUrl: props.resolvePopupAssetUrl,
          }).load("validate", result, signal);
        },
      );
      if (source && alive.current && token === generation.current)
        addScene(source, file.name.replace(/\.[^.]+$/, ""), replace);
    } catch (cause) {
      if (alive.current && token === generation.current) report(cause);
    } finally {
      if (alive.current && token === generation.current) {
        setBusy(false);
        setProgress(undefined);
      }
    }
  }
  async function pickAsset(field: string, hotspotKind?: HotspotKind) {
    if (!active) return;
    if (field === "cursor" && (localSession || !props.onPickAsset)) {
      cursorInput.current?.click();
      return;
    }
    const pickerToken = ++pickerOperation.current;
    if (!localSession && props.onPickAsset) {
      const token = generation.current;
      const sceneId = active.id;
      const hotspot = hotspotKind
        ? newHotspot(hotspotKind, { yaw: 0, pitch: 0 })
        : selected;
      const request: PanoAssetRequest = {
        kind:
          field === "cursor"
            ? "image"
            : (hotspotKind ?? hotspot?.type) === "video" && field === "src"
            ? "video"
            : (hotspotKind ?? hotspot?.type) === "audio" && field === "src"
            ? "audio"
            : (hotspotKind ?? hotspot?.type) === "iframe"
            ? "document"
            : "image",
        sceneId,
        hotspotId: hotspot?.id ?? "",
        field,
        currentUrl: hotspot
          ? field === "cursor"
            ? cursorImage(hotspot.cursor)
            : String(getField(hotspot, field) ?? "")
          : undefined,
      };
      try {
        const url = await props.onPickAsset(request);
        if (
          !url ||
          !alive.current ||
          generation.current !== token ||
          pickerOperation.current !== pickerToken
        )
          return;
        if (hotspotKind) {
          setPlacement(assetHotspot(hotspot!, field, url));
          setTool(hotspotKind);
        } else if (hotspot)
          updateScene(sceneId, (scene) => ({
            ...scene,
            hotspots: scene.hotspots?.map((item) =>
              item.id === hotspot.id ? assetHotspot(item, field, url) : item,
            ),
          }));
      } catch (cause) {
        report(cause);
      }
    } else {
      const { title, mediaKind } = hotspotAssetPicker(field, hotspotKind ?? selected?.type);
      setDialog({
        kind: "asset",
        title,
        field,
        hotspotId: hotspotKind ? undefined : selectedId,
        hotspotKind,
        selected: "",
        mediaKind: localMediaEnabled ? mediaKind : undefined,
      });
    }
  }
  function changeGeoMap(geoMap: PanoGeoMapDefinition) {
    begin();
    publish({ ...history.current, geoMap });
    end();
  }

  function selectGeoSpot(id: string) {
    const spot = history.current.geoMap?.spots.find((entry) => entry.id === id);
    if (!spot) return;
    setGeoSpotId(id);
    setGeoPlacement(undefined);
    if (spot.sceneId !== active?.id) navigate(spot.sceneId);
  }

  function editGeoSpot(edit: PanoGeoMapEdit) {
    const map = history.current.geoMap;
    if (!map) return;
    if (edit.type === "place") {
      if (!history.current.scenes.some((scene) => scene.id === edit.sceneId)) return;
      const id = newId();
      changeGeoMap({ ...map, spots: [...map.spots, {
        id, sceneId: edit.sceneId, positions: { [edit.coordinateSystem]: edit.position },
      }] });
      selectGeoSpot(id);
    } else {
      const target = map.spots.find((spot) => spot.id === edit.spotId);
      if (!target) return;
      if (edit.type === "heading" && history.current.scenes.some((scene) => scene.id === target.sceneId && scene.northYaw !== undefined)) {
        end();
        updateScene(target.sceneId, (scene) => ({ ...scene, northYaw: -edit.heading }));
        setGeoPlacement(undefined);
        return;
      }
      changeGeoMap({ ...map, spots: map.spots.map((spot) => spot.id !== edit.spotId ? spot
        : edit.type === "heading" ? { ...spot, heading: edit.heading }
        : { ...spot, positions: { ...spot.positions, [edit.coordinateSystem]: edit.position } }) });
      setGeoPlacement(undefined);
    }
  }

  function deleteGeoSpot(id: string) {
    const map = history.current.geoMap;
    if (!map) return;
    changeGeoMap({ ...map, spots: map.spots.filter((spot) => spot.id !== id) });
    if (geoSpotId === id) setGeoSpotId(undefined);
    setGeoPlacement(undefined);
  }

  function setGeoIcon(id: string, icon: string) {
    const map = history.current.geoMap;
    if (map?.spots.some((spot) => spot.id === id)) {
      changeGeoMap({ ...map, spots: map.spots.map((spot) => spot.id === id ? { ...spot, icon } : spot) });
    }
  }

  async function pickGeoIcon() {
    if (!geoSpot) return;
    if (!localSession && props.onPickAsset) {
      const token = generation.current;
      try {
        const url = await props.onPickAsset({
          kind: "image", field: "geoMap.icon", sceneId: geoSpot.sceneId, hotspotId: geoSpot.id, currentUrl: geoSpot.icon,
        });
        if (url && alive.current && generation.current === token) setGeoIcon(geoSpot.id, url);
      } catch (cause) { report(cause); }
      return;
    }
    geoIconTarget.current = geoSpot.id;
    geoIconInput.current?.click();
  }

  function importGeoIcon(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    const id = geoIconTarget.current;
    if (!file || !id || !history.current.geoMap?.spots.some((spot) => spot.id === id)) return;
    try {
      const files = LocalFiles.imported(file, `assets/map/${newId()}/`);
      const path = LocalFiles.reference([...files.files.keys()][0]!);
      retainedFiles.current.push(files);
      setDirectories((current) => [...current, files]);
      setGeoIcon(id, path);
      setError("");
    } catch (cause) { report(cause); }
  }

  function changeFloorMap(map: PanoMapDefinition | undefined, floorId = editedFloor?.id) {
    const current = history.current;
    if (floorId) {
      publish({ ...current, floors: current.floors?.map((floor) => floor.id === floorId ? { ...floor, map } : floor) });
    } else {
      publish({ ...current, map });
    }
  }
  function selectFloor(id: string | undefined) {
    end();
    setEditFloorId(id);
    setSelectedMapSpotId(undefined);
    setPlacementSceneId(undefined);
  }

  function moveFloor(id: string, direction: -1 | 1) {
    const floors = [...(history.current.floors ?? [])];
    const from = floors.findIndex((floor) => floor.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= floors.length) return;
    end();
    [floors[from], floors[to]] = [floors[to]!, floors[from]!];
    publish({ ...history.current, floors });
  }

  function applyMapAsset(path: string, field: "image" | "icon") {
    const current = floorMap;
    if (!current) return;
    begin();
    if (field === "image") changeFloorMap({ ...current, image: path });
    else if (selectedMapSpotId) {
      changeFloorMap({ ...current, spots: current.spots.map((spot) => spot.id === selectedMapSpotId ? { ...spot, icon: path } : spot) });
    }
    end();
  }
  async function pickMapAsset(field: "image" | "icon") {
    if (!floorMap) return;
    mapPickField.current = field;
    if (!localSession && props.onPickAsset) {
      const token = generation.current;
      try {
        const url = await props.onPickAsset({
          kind: "image",
          sceneId: "",
          hotspotId: selectedMapSpotId ?? "",
          field: field === "image" ? "map.image" : "map.icon",
          currentUrl:
            field === "image"
              ? floorMap.image
              : floorMap.spots.find((spot) => spot.id === selectedMapSpotId)?.icon,
        });
        if (!url || !alive.current || generation.current !== token) return;
        applyMapAsset(url, field);
      } catch (cause) {
        report(cause);
      }
      return;
    }
    mapInput.current?.click();
  }
  async function importMapAsset(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !floorMap) return;
    const field = mapPickField.current;
    const token = generation.current;
    try {
      const files = LocalFiles.imported(file, `assets/map/${newId()}/`);
      const path = LocalFiles.reference([...files.files.keys()][0]!);
      if (!alive.current || generation.current !== token) return;
      retainedFiles.current.push(files);
      setDirectories((current) => [...current, files]);
      applyMapAsset(path, field);
      setError("");
    } catch (cause) {
      report(cause);
    }
  }
  async function importCursor(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !active || !selected) return;
    const sceneId = active.id,
      hotspotId = selected.id,
      token = generation.current;
    try {
      await validateCursorImage(file);
      const imageUrl = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = imageUrl;
        await image.decode();
      } catch {
        throw new Error("Choose a PNG cursor image up to 32 × 32 pixels.");
      } finally {
        URL.revokeObjectURL(imageUrl);
      }
      if (!alive.current || generation.current !== token) return;
      const files = LocalFiles.imported(file, `assets/cursors/${newId()}/`);
      const path = LocalFiles.reference([...files.files.keys()][0]!);
      updateScene(sceneId, (scene) => ({
        ...scene,
        hotspots: scene.hotspots?.map((hotspot) =>
          hotspot.id === hotspotId
            ? { ...hotspot, cursor: imageCursor(path) }
            : hotspot,
        ),
      }));
      retainedFiles.current.push(files);
      setDirectories((current) => [...current, files]);
      setError("");
    } catch (cause) {
      report(t(errorMessage(cause)));
    }
  }
  let cursorPreviewUrl: string | undefined;
  const cursorPath = cursorImage(selected?.cursor);
  if (cursorPath && selected && active) {
    try {
      const files =
        directories.find((entry) => entry.containsPath(cursorPath)) ?? local;
      const context = {
        kind: "hotspot" as const,
        sceneId: active.id,
        hotspotId: selected.id,
        defaultUrl: new URL(
          cursorPath,
          files ? "https://pano-editor.invalid/" : projectRoot(props.baseUrl),
        ).href,
      };
      cursorPreviewUrl = files
        ? files.resolve(cursorPath, context)
        : props.resolveAssetUrl?.(cursorPath, context) ?? context.defaultUrl;
    } catch {
      /* The viewer reports missing resources; keep the inspector usable. */
    }
  }
  function newHotspot(kind: HotspotKind, position: HotspotPosition, src = "") {
    return createHotspot(kind, position, src, { hotspots: active?.hotspots, t });
  }
  function chooseTool(kind: HotspotKind) {
    setBlurSceneId(undefined);
    history.end();
    setDraft([]);
    setPlacement(undefined);
    setSelectedId(undefined);
    setError("");
    closeCompactSheet();
    if (kind === "portal" && active) {
      setTool(undefined);
      setDialog({ kind: "portal", sceneId: active.id, targetId: "" });
    } else if (["image", "sequence", "video", "audio", "iframe"].includes(kind)) {
      setTool(undefined);
      void pickAsset("src", kind);
    } else {
      setTool(kind);
      if (kind !== "polygon" && kind !== "polyline")
        setPlacement(newHotspot(kind, { yaw: 0, pitch: 0 }));
    }
  }
  function selectHotspot(id: string) {
    setSelectedId(id);
    setTool(undefined);
    setPlacement(undefined);
    setDraft([]);
  }
  function editHotspot(id: string) {
    selectHotspot(id);
    setSidebarMode("scenes");
    setInspectorOpen(true);
    openCompactSheet("inspector");
    focusInspectorField();
  }
  function cancelPlacement() {
    setTool(undefined);
    setPlacement(undefined);
    setDraft([]);
  }
  function appendHotspot(hotspot: ProjectHotspotDefinition) {
    if (!active) return;
    updateScene(active.id, (scene) => ({
      ...scene,
      hotspots: [...(scene.hotspots ?? []), hotspot],
    }));
    setSelectedId(hotspot.id);
    setTool(undefined);
    setPlacement(undefined);
    setDraft([]);
  }
  async function addDroppedMedia(
    files: readonly File[],
    directory: boolean,
    position: HotspotPosition,
    viewport: { width: number; height: number },
  ) {
    if (!canDropMedia || !active || pendingMediaDrop.current) return;
    const view = viewerRef.current?.getView();
    if (!view) return;
    const token = generation.current;
    const controller = new AbortController();
    try {
      const { kind, file } = selectDroppedMedia(files, directory);
      let size;
      if (kind !== "audio") {
        pendingMediaDrop.current = controller;
        setReadingMediaDrop(true);
        setError("");
        size = await readDroppedMediaSize(file, kind, controller.signal);
      }
      if (controller.signal.aborted || !alive.current || token !== generation.current) return;
      const scene = history.current.scenes.find((entry) => entry.id === active.id);
      if (!scene) return;

      const imported = LocalFiles.imported(file, `assets/media/${newId()}/`);
      const path = LocalFiles.reference(imported.files.keys().next().value!);
      const toSource = (point: HotspotPosition) => toSourcePanoPosition(point, scene.levelCorrection);
      const hotspot = createHotspot(kind, toSource(position), path, { hotspots: scene.hotspots, t });
      if (size && (hotspot.type === "image" || hotspot.type === "video")) {
        const dimensions = mediaHotspotSize(size, viewport, view.fov);
        const corners = mediaHotspotCorners(position, view, dimensions, toSource);
        Object.assign(hotspot, dimensions);
        if (validateHotspotCorners(corners)) hotspot.corners = corners;
      }
      history.end();
      try {
        appendHotspot(hotspot);
      } finally {
        // Retain committed assets through undo/redo, even if onChange throws.
        if (history.current.scenes.find((scene) => scene.id === active.id)
          ?.hotspots?.some((item) => item.id === hotspot.id)) {
          retainedFiles.current.push(imported);
          setMedia((current) => [...current, imported]);
        }
      }
      setError("");
    } catch (cause) {
      if (!controller.signal.aborted) setError(t(errorMessage(cause)));
    } finally {
      if (pendingMediaDrop.current === controller) {
        pendingMediaDrop.current = null;
        if (alive.current) setReadingMediaDrop(false);
      }
    }
  }
  function finishDrawing() {
    if (tool !== "polygon" && tool !== "polyline") return;
    const hotspot = {
      ...newHotspot(tool, { yaw: 0, pitch: 0 }),
      vertices: draft,
    } as ProjectHotspotDefinition;
    const issue = geometryIssue(hotspot);
    if (issue) {
      setError(issue);
      return;
    }
    try {
      appendHotspot(hotspot);
      setError("");
    } catch (cause) {
      report(cause);
    }
  }
  function place(position: HotspotPosition) {
    if (tool === "polygon" || tool === "polyline")
      setDraft((vertices) => [...vertices, position]);
    else if (placement && "position" in placement) {
      try {
        appendHotspot({ ...placement, position });
      } catch (cause) {
        report(cause);
      }
    }
    else setSelectedId(undefined);
  }
  function undo(redo = false) {
    end();
    const next = redo ? history.redo() : history.undo();
    props.onChange?.(next);
    render();
  }
  function requestDeleteHotspot(id = selected?.id) {
    const hotspot = active?.hotspots?.find((item) => item.id === id);
    if (active && hotspot && !hotspot.locked) {
      end();
      setError("");
      setDialog({
        kind: "delete",
        target: "hotspot",
        id: hotspot.id,
        sceneId: active.id,
        title: hotspot.label || hotspot.id,
        sceneTitle: active.title ?? active.id,
      });
    }
  }
  function deleteMapSpot(id: string) {
    if (!floorMap) return;
    begin();
    changeFloorMap({ ...floorMap, spots: floorMap.spots.filter((spot) => spot.id !== id) });
    end();
    setSelectedMapSpotId((current) => (current === id ? undefined : current));
  }
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || (event.target as HTMLElement).closest("[data-pano-dialog]")) return;
    if (moreOpen && event.key === "Escape") {
      setMoreOpen(false);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (dockMoreOpen && event.key === "Escape") {
      setDockMoreOpen(false);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (canvasMenu && event.key === "Escape") {
      setCanvasMenu(undefined);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (dialog) {
      if (event.key === "Escape" && !busy) {
        setDialog(undefined);
        if (dialog.kind === "asset") setError("");
        event.stopPropagation();
      }
      if (event.key === "Tab") {
        const nodes = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input:not(:disabled):not([hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex='0']",
          ) ?? [],
        );
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        if (nodes.length) {
          event.preventDefault();
          nodes[
            (index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length
          ]?.focus();
        }
      }
      return;
    }
    if (compactSheet && !focusLayout && event.key === "Escape") {
      closeCompactSheet();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (
      (event.target as HTMLElement).closest(
        "input,textarea,select,[contenteditable='true']",
      )
    )
      return;
    if (preview && event.key === "Escape") {
      const fullscreenElement = document.fullscreenElement ??
        (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement;
      if (fullscreenElement) return;
      event.preventDefault();
      leavePreview();
      return;
    }
    if (
      !preview &&
      !focusLayout &&
      event.key === " " &&
      !(event.target as HTMLElement).closest("button, a, [role='slider']")
    ) {
      event.preventDefault();
      timelineRef.current?.togglePlay();
      return;
    }
    if (!preview && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undo(event.shiftKey);
    } else if (event.key === "Escape") {
      if (focusLayout && !tool && !placement && !draft.length) setFocusLayout(false);
      else cancelPlacement();
    } else if (
      !preview &&
      (tool === "polygon" || tool === "polyline") &&
      event.key === "Enter"
    ) {
      event.preventDefault();
      finishDrawing();
    } else if (!preview && draft.length && event.key === "Backspace") {
      event.preventDefault();
      setDraft((vertices) => vertices.slice(0, -1));
    } else if (
      !preview &&
      !busy &&
      !tool &&
      !placement &&
      sidebarMode === "map" &&
      selectedMapSpotId &&
      ["Delete", "Backspace"].includes(event.key) &&
      !(event.target as HTMLElement).closest(".pne-timeline")
    ) {
      event.preventDefault();
      deleteMapSpot(selectedMapSpotId);
    } else if (
      !preview &&
      !busy &&
      !tool &&
      !placement &&
      selected &&
      ["Delete", "Backspace"].includes(event.key) &&
      !(event.target as HTMLElement).closest(".pne-timeline")
    ) {
      event.preventDefault();
      requestDeleteHotspot();
    }
  }
  async function save(download: boolean) {
    const token = generation.current;
    try {
      end();
      validateCustomActions(history.current, props.customActions);
      const text = exportDocument(history.current, { allowEmptyScenes: !download });
      const snapshot = JSON.stringify(history.current);
      if (download) {
        const url = URL.createObjectURL(
          new Blob([text], { type: "application/json" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "project.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        setSaving(true);
        await props.onSave?.(JSON.parse(text) as PanoProjectDefinition);
      }
      if (alive.current && token === generation.current) {
        if (!download) setSaved(snapshot);
        if (download) setExportedSnapshot(snapshot);
        setError("");
      }
    } catch (cause) {
      if (alive.current && token === generation.current) report(cause);
    } finally {
      if (alive.current) setSaving(false);
    }
  }
  async function exportPackage(options: { includePlayer?: boolean } = {}) {
    if (exportController.current) return;
    end();
    try { validateCustomActions(history.current, props.customActions); } catch (error) { report(error); return; }
    if (options.includePlayer) {
      const impacts = siteExportImpacts(history.current);
      if (impacts.length) {
        setDialog({ kind: "exportSite", impacts });
        return;
      }
    }
    await downloadPackage(options);
  }
  async function downloadPackage(options: { includePlayer?: boolean } = {}) {
    if (exportController.current) return;
    const controller = new AbortController();
    exportController.current = controller;
    const token = generation.current;
    const snapshot = JSON.stringify(history.current);
    setExportProgress({ completed: 0, total: 0 });
    setError("");
    setExportNotice("");
    try {
      const { buildProjectPackage } = await import("./project-package");
      const blob = await buildProjectPackage(
        JSON.parse(snapshot) as PanoProjectDefinition,
        {
          baseUrl: props.baseUrl,
          requestInit: props.requestInit,
          resolveAssetUrl: props.resolveAssetUrl,
          resolvePopupAssetUrl: props.resolvePopupAssetUrl,
          local,
          directories: [...directories, ...media],
          signal: controller.signal,
          includePlayer: options.includePlayer,
          onProgress: (value) => {
            if (
              alive.current &&
              token === generation.current &&
              !controller.signal.aborted
            )
              setExportProgress(value);
          },
        },
      );
      if (
        !alive.current ||
        token !== generation.current ||
        controller.signal.aborted
      )
        return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = options.includePlayer
        ? "panorama-site.zip"
        : "panorama-project.zip";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (!options.includePlayer) setSaved(snapshot);
      setExportedSnapshot(snapshot);
      if (options.includePlayer) {
        setExportNotice(
          t(
            "Unzip the archive, upload every file to an HTTP(S) static host, then open the site URL. Project data is public with the site. Opening index.html as a local file is not supported.",
          ),
        );
      }
    } catch (cause) {
      if (
        alive.current &&
        token === generation.current &&
        !controller.signal.aborted
      ) {
        const message = errorMessage(cause);
        const separator = message.indexOf(": ");
        setError(
          separator < 0
            ? t(message)
            : `${message.slice(0, separator)}: ${t(
                message.slice(separator + 2),
              )}`,
        );
      }
    } finally {
      if (exportController.current === controller)
        exportController.current = undefined;
      if (alive.current) setExportProgress(undefined);
    }
  }
  async function toggleFullscreen() {
    try {
      if (fullscreen) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else
          await (
            document as Document & { webkitExitFullscreen?: () => void }
          ).webkitExitFullscreen?.();
      } else if (rootRef.current?.requestFullscreen)
        await rootRef.current.requestFullscreen();
      else
        await (
          rootRef.current as
            | (HTMLDivElement & { webkitRequestFullscreen?: () => void })
            | null
        )?.webkitRequestFullscreen?.();
    } catch (cause) {
      report(cause);
    }
  }
  const draftKind =
    tool === "polygon" || tool === "polyline" ? tool : undefined;
  const sourceDialog = (replace?: string) =>
    local
      ? setDialog({
          kind: "scenes",
          paths: local.viewerPaths(),
          selected: [],
          replace,
        })
      : setDialog({ kind: "source", url: "", root: "", replace });
  const incoming =
    dialog?.kind === "delete" && dialog.target === "scene"
      ? project.scenes
          .flatMap((scene) => scene.hotspots ?? [])
          .filter((hotspot) => projectHotspotTriggers.some((trigger) => actionReferencesScene(hotspotAction(hotspot, trigger), dialog.id))).length
      : 0;

  return (
    <div
      ref={rootRef}
      className={`pne-root ${props.className ?? ""}`}
      style={props.style}
      lang={props.locale ?? "en"}
      onKeyDown={keyDown}
      onDragOver={(event) => {
        if (event.defaultPrevented || !hasDraggedFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "none";
      }}
      onDrop={(event) => {
        if (hasDraggedFiles(event.dataTransfer)) event.preventDefault();
      }}
      data-preview={preview ? "true" : "false"}
      tabIndex={-1}
      aria-label={t("Tour editor")}
    >
      <FieldHelpProvider>
      <div className="pne-topbar">
        <div className="pne-brand">
          <span className="pne-brand-dot" />
          <span className="pne-brand-title">{t("Tour editor")}</span>
          <small>{local?.name ?? "PANO / VIEW"}</small>
          {draftEnabled ? <DraftStatus savedAt={drafts.savedAt} error={drafts.error} locale={props.locale ?? "en"} t={t} /> : null}
        </div>
        <div className="pne-toolbar">
          <div className="pne-toolbar-group pne-wide-only" role="group" aria-label={t("File")}>
            <button
              type="button"
              className="pne-icon-button"
              disabled={busy}
              title={t("Open directory")}
              aria-label={t("Open directory")}
              data-tip={t("Open directory")}
              onClick={() => directoryRef.current?.click()}
            >
              <IconFolder />
            </button>
            {props.onImportPanorama && !localSession ? (
              <button
                type="button"
                className="pne-icon-button"
                disabled={busy}
                title={t("Import image")}
                aria-label={t("Import image")}
                data-tip={t("Import image")}
                onClick={() => {
                  importTarget.current = undefined;
                  importRef.current?.click();
                }}
              >
                <IconImage />
              </button>
            ) : null}
          </div>
          <div className="pne-toolbar-group" role="group" aria-label={t("History")}>
            <button
              type="button"
              className="pne-icon-button"
              disabled={!history.past.length || preview}
              title={`${t("Undo")} (Ctrl/⌘Z)`}
              aria-label={t("Undo")}
              data-tip={`${t("Undo")} (Ctrl/⌘Z)`}
              onClick={() => undo()}
            >
              <IconUndo />
            </button>
            <button
              type="button"
              className="pne-icon-button"
              disabled={!history.future.length || preview}
              title={`${t("Redo")} (Ctrl/⌘⇧Z)`}
              aria-label={t("Redo")}
              data-tip={`${t("Redo")} (Ctrl/⌘⇧Z)`}
              onClick={() => undo(true)}
            >
              <IconRedo />
            </button>
          </div>
          <div className="pne-toolbar-group" role="group" aria-label={t("View")}>
            <button
              type="button"
              className="pne-icon-button"
              disabled={!project.scenes.length}
              aria-pressed={preview}
              title={t("Preview current view")}
              aria-label={t("Preview current view")}
              data-tip={t("Preview current view")}
              onClick={() => enterPreview()}
            >
              <IconEye />
            </button>
            {project.scenes.length ? (
              <details className="pne-preview-options pne-wide-only">
                <summary aria-label={t("Preview options")}><IconChevron /></summary>
                <button type="button" onClick={(event) => {
                  const summary = event.currentTarget.closest("details")?.querySelector("summary");
                  summary?.focus();
                  event.currentTarget.closest("details")?.removeAttribute("open");
                  enterPreview(undefined, "click", true);
                }}>{t("Preview from start")}</button>
              </details>
            ) : null}
            <button
              type="button"
              className="pne-icon-button pne-toolbar-view-extra"
              title={t(fullscreen ? "Exit fullscreen" : "Fullscreen")}
              aria-label={t(fullscreen ? "Exit fullscreen" : "Fullscreen")}
              data-tip={t(fullscreen ? "Exit fullscreen" : "Fullscreen")}
              onClick={() => void toggleFullscreen()}
            >
              <IconFullscreen />
            </button>
            <button
              type="button"
              className="pne-icon-button pne-toolbar-view-extra"
              aria-pressed={focusLayout}
              disabled={preview}
              aria-label={t(focusLayout ? "Restore layout" : "Focus mode")}
              data-tip={t(focusLayout ? "Restore layout" : "Focus mode")}
              onClick={toggleFocusLayout}
            >
              <IconFocus />
            </button>
          </div>
          <div className="pne-toolbar-group pne-wide-only" role="group" aria-label={t("Export")}>
            {props.onSave && !localSession ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void save(false)}
              >
                {t("Save")}
              </button>
            ) : null}
            <div className="pne-more" ref={exportRef}>
              <button
                type="button"
                className="pne-primary"
                disabled={saving || Boolean(exportProgress)}
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((open) => !open)}
              >
                <IconDownload />
                {t("Export")}
              </button>
              {exportOpen ? (
                <div className="pne-more-menu" role="menu">
                  <button type="button" role="menuitem" disabled={saving || Boolean(exportProgress)} onClick={() => { setExportOpen(false); void exportPackage(); }}>
                    {t("Export project package")}
                  </button>
                  <button type="button" role="menuitem" disabled={!project.scenes.length || saving || Boolean(exportProgress)} title={t("Download a complete static site with a built-in player. Upload the unzipped folder to any HTTP(S) host.")} onClick={() => { setExportOpen(false); void exportPackage({ includePlayer: true }); }}>
                    {t("Export static site")}
                  </button>
                  <button type="button" role="menuitem" disabled={!project.scenes.length || saving || Boolean(exportProgress)} title={t("Export configuration only; assets are not included.")} onClick={() => { setExportOpen(false); void save(true); }}>
                    {t("Export JSON")}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          <div className="pne-toolbar-group pne-compact-only">
            <div className="pne-more" ref={moreRef}>
              <button
                type="button"
                className="pne-icon-button"
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                title={t("More")}
                aria-label={t("More")}
                data-tip={t("More")}
                onClick={() => setMoreOpen((open) => !open)}
              >
                <IconMore />
              </button>
              {moreOpen ? (
                <div className="pne-more-menu" role="menu">
                  {project.scenes.length ? (
                    <button
                      type="button"
                      role="menuitem"
                      className="pne-compact-only"
                      onClick={() => {
                        setMoreOpen(false);
                        enterPreview(undefined, "click", true);
                      }}
                    >
                      {t("Preview from start")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    className="pne-compact-only"
                    onClick={() => {
                      setMoreOpen(false);
                      void toggleFullscreen();
                    }}
                  >
                    {t(fullscreen ? "Exit fullscreen" : "Fullscreen")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pne-compact-only"
                    disabled={preview}
                    onClick={() => {
                      setMoreOpen(false);
                      toggleFocusLayout();
                    }}
                  >
                    {t(focusLayout ? "Restore layout" : "Focus mode")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pne-compact-only"
                    disabled={busy}
                    onClick={() => {
                      setMoreOpen(false);
                      directoryRef.current?.click();
                    }}
                  >
                    {t("Open directory")}
                  </button>
                  {props.onImportPanorama && !localSession ? (
                    <button
                      type="button"
                      role="menuitem"
                      className="pne-compact-only"
                      disabled={busy}
                      onClick={() => {
                        setMoreOpen(false);
                        importTarget.current = undefined;
                        importRef.current?.click();
                      }}
                    >
                      {t("Import image")}
                    </button>
                  ) : null}
                  {props.onSave && !localSession ? (
                    <button
                      type="button"
                      role="menuitem"
                      className="pne-compact-only"
                      disabled={saving}
                      onClick={() => {
                        setMoreOpen(false);
                        void save(false);
                      }}
                    >
                      {t("Save")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    className="pne-compact-only"
                    disabled={saving || Boolean(exportProgress)}
                    onClick={() => {
                      setMoreOpen(false);
                      void exportPackage();
                    }}
                  >
                    {t("Export project package")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pne-compact-only"
                    disabled={!project.scenes.length || saving || Boolean(exportProgress)}
                    title={t("Download a complete static site with a built-in player. Upload the unzipped folder to any HTTP(S) host.")}
                    onClick={() => {
                      setMoreOpen(false);
                      void exportPackage({ includePlayer: true });
                    }}
                  >
                    {t("Export static site")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pne-compact-only"
                    disabled={!project.scenes.length || saving || Boolean(exportProgress)}
                    title={t("Export configuration only; assets are not included.")}
                    onClick={() => {
                      setMoreOpen(false);
                      void save(true);
                    }}
                  >
                    {t("Export JSON")}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      {draftEnabled ? <DraftDirectoryBanner directories={drafts.unbound} onRelink={() => rebindRef.current?.click()} t={t} /> : null}
      <input
        ref={(node) => {
          directoryRef.current = node;
          if (node) node.setAttribute("webkitdirectory", "");
        }}
        type="file"
        multiple
        hidden
        aria-label={t("Open directory")}
        onChange={(event) => void openDirectory(event)}
      />
      <input
        ref={(node) => {
          rebindRef.current = node;
          if (node) node.setAttribute("webkitdirectory", "");
        }}
        type="file"
        multiple
        hidden
        aria-label={t("Relink panorama folder")}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (!files.length) return;
          void drafts.rebind(files).then((status) => {
            if (status === "mismatch") report(new Error(t("This folder does not match the saved draft. Choose the original panorama folder.")));
            else if (status === "none") report(new Error(t("Choose the original panorama folder for this draft.")));
          });
        }}
      />
      <input ref={cursorInput} type="file" accept="image/png,.png" hidden aria-label={t("Choose cursor image")} onChange={event => void importCursor(event)} />
      <input ref={geoIconInput} type="file" accept="image/*,.svg" hidden onChange={importGeoIcon} />
      <input
        ref={mapInput}
        type="file"
        accept="image/png,.png,image/jpeg,.jpg,.jpeg,image/webp,.webp,image/svg+xml,.svg"
        hidden
        aria-label={t("Choose map image")}
        onChange={(event) => void importMapAsset(event)}
      />
      {props.onImportPanorama && !localSession ? (
        <input
          ref={importRef}
          type="file"
          accept="image/*"
          hidden
          aria-label={t("Import image")}
          onChange={(event) => void importPanorama(event)}
        />
      ) : null}
      <div className="pne-session">
        <span>
          {localSession
            ? t("Local session · files stay on your computer")
            : hostManaged
              ? t(
                  "Host-managed session · uploads and saving use your application",
                )
              : project.scenes.length
                ? t("Browser session · export before leaving")
                : t(
                  "Select a project directory containing viewer.json and tiles. Nothing is uploaded or saved. Export project.json before leaving.",
                )}
        </span>
        <span>
          {dirty ? t("Unsaved changes") : drafts.savedAt ? t("Draft saved") : t("No pending changes")}
          {" · "}
          {t(exportedSnapshot && exportedSnapshot === JSON.stringify(project) ? "Exported" : "Project not exported")}
        </span>
      </div>
      {error && dialog?.kind !== "asset" ? (
        <div className="pne-alert" role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label={t("Close")}
          >
            ×
          </button>
        </div>
      ) : null}
      {exportProgress ? <div className="pne-progress" role="status">
        {t("Preparing project package")} · {exportProgress.total ? `${exportProgress.completed} / ${exportProgress.total}` : t("Collecting resources…")}
        <button type="button" onClick={() => exportController.current?.abort()}>{t("Cancel")}</button>
      </div> : null}
      {exportNotice ? (
        <div className="pne-alert pne-export-notice" role="status">
          <span>{exportNotice}</span>
          <button
            type="button"
            onClick={() => setExportNotice("")}
            aria-label={t("Close")}
          >
            ×
          </button>
        </div>
      ) : null}
      {progress ? (
        <div className="pne-progress" role="status">
          {t("Conversion in progress")} · {t(progress.stage)}
          {progress.progress !== undefined
            ? ` ${Math.round(progress.progress * 100)}%`
            : "…"}
          <button
            type="button"
            onClick={() => {
              generation.current++;
              task.cancel();
              setBusy(false);
              setProgress(undefined);
            }}
          >
            {t("Cancel")}
          </button>
        </div>
      ) : null}
      <div
        ref={workspaceRef}
        className={`pne-workspace ${preview ? "pne-preview" : ""}`}
        data-sheet={compactSheet}
        data-library={!focusLayout && libraryOpen ? "open" : "closed"}
        data-inspector={!focusLayout && inspectorOpen ? "open" : "closed"}
        data-focus={focusLayout ? "true" : "false"}
        data-library-mode={sidebarMode}
        style={
          customPanelWidths
            ? {
                ["--pne-library-width" as string]: `${appliedPanels.libraryWidth}px`,
                ["--pne-inspector-width" as string]: `${appliedPanels.inspectorWidth}px`,
              }
            : undefined
        }
      >
        {compactSheet ? (
          <button
            type="button"
            className="pne-sheet-dismiss"
            aria-label={t("Close panel")}
            onClick={closeCompactSheet}
          />
        ) : null}
        {!preview ? (
          <nav className="pne-icon-rail pne-wide-only" aria-label={t("Project library")}>
            {LIBRARY_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="pne-icon-button"
                aria-label={t(item.label)}
                data-tip={t(item.label)}
                aria-pressed={sidebarMode === item.id}
                onClick={() => {
                  end();
                  if (!compactLayout() && libraryOpen && sidebarMode === item.id) {
                    setLibraryOpen(false);
                    return;
                  }
                  setSidebarMode(item.id);
                  setLibraryOpen(true);
                  if (item.id === "map") setSelectedId(undefined);
                  if (item.id === "project") setInspectorOpen(true);
                }}
              >
                {libraryIcon(item.id)}
              </button>
            ))}
          </nav>
        ) : null}
        <div className="pne-library-sidebar">
          <div className="pne-panel-title pne-sheet-close-bar">
            <span>{t(LIBRARY_ITEMS.find((item) => item.id === sidebarMode)?.label ?? "Scenes")}</span>
            <span className="pne-library-section-actions">
            <button
              type="button"
              className="pne-icon-button pne-sheet-close"
              title={t("Close panel")}
              aria-label={t("Close panel")}
              onClick={closeCompactSheet}
            >
              ×
            </button>
            <button
              type="button"
              className="pne-icon-button pne-wide-only"
              aria-expanded={true}
              aria-label={t("Hide library")}
              data-tip={t("Hide library")}
              onClick={() => setLibraryOpen(false)}
            >
              <IconChevron className="pne-collapse-left" />
            </button>
            </span>
          </div>
          {sidebarMode === "scenes" && !preview ? (
            <div className="pne-segmented" role="group" aria-label={t("Scene library view")}>
              <button type="button" aria-pressed={!showProjectHotspots} onClick={() => setShowProjectHotspots(false)}>{t("Scene tree")}</button>
              <button type="button" aria-pressed={showProjectHotspots} onClick={() => setShowProjectHotspots(true)}>{t("All hotspots")}</button>
            </div>
          ) : null}
          {sidebarMode === "map" && !preview ? (
            <div className="pne-segmented" role="group" aria-label={t("Map type")}>
              <button type="button" aria-pressed={mapKind === "image"} onClick={() => { setGeoPlacement(undefined); setMapKind("image"); }}>{t("Floor plan")}</button>
              <button type="button" aria-pressed={mapKind === "online"} onClick={() => setMapKind("online")}>{t("Online map")}</button>
            </div>
          ) : null}
          {sidebarMode === "popups" && !preview ? (
            <PopupLibrary
              project={project}
              selectedId={selectedPopupId}
              onSelect={(id) => { end(); setSelectedPopupId(id); }}
              onEdit={(id) => {
                end();
                setSelectedPopupId(id);
                openCompactSheet("inspector");
                focusInspectorField();
              }}
              onAdd={() => createPopup()}
              onDelete={deletePopup}
              t={t}
            />
          ) : sidebarMode === "map" && !preview ? (
            mapKind === "online" ? (
              <GeoMapLibrary
                map={project.geoMap}
                scenes={project.scenes}
                selectedId={geoSpot?.id}
                onSelect={selectGeoSpot}
                onEdit={(id) => {
                  selectGeoSpot(id);
                  openCompactSheet("inspector");
                  focusInspectorField();
                }}
                onDelete={deleteGeoSpot}
                onAdd={() => {
                  closeCompactSheet();
                  if (!project.geoMap) {
                    changeGeoMap({ spots: [] });
                    return;
                  }
                  setGeoSpotId(undefined);
                  setGeoPlacement(undefined);
                  const scene = active ?? project.scenes[0];
                  if (scene) setGeoPlacement({ sceneId: scene.id });
                }}
                onClear={() => {
                  end();
                  setError("");
                  setDialog({
                    kind: "delete",
                    target: "geoMap",
                    title: t("Online map"),
                    spotCount: project.geoMap?.spots.length ?? 0,
                  });
                }}
                onSuggestLinks={() => openSceneLinks("geo")}
                t={t}
              />
            ) : (
              <>
              <div className="pne-fields">
                <label>{t("Floor plan")}
                  <select value={editedFloor?.id ?? ""} onChange={(event) => selectFloor(event.currentTarget.value || undefined)}>
                    <option value="">{t("Overview")}</option>
                    {project.floors?.map((floor) => <option value={floor.id} key={floor.id}>{floor.title || floor.id}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => {
                  const id = newId();
                  end();
                  publish({ ...history.current, floors: [
                    ...(history.current.floors ?? []), { id, title: `${t("Floor plan")} ${(history.current.floors?.length ?? 0) + 1}`, map: emptyMap() },
                  ] });
                  selectFloor(id);
                  setInspectorOpen(true);
                  if (compactLayout()) openCompactSheet("inspector");
                }}>{t("Add floor")}</button>
                {editedFloor ? <div className="pne-batch" role="group" aria-label={t("Floor plan")}>
                  <button type="button" disabled={project.floors?.[0]?.id === editedFloor.id}
                    onClick={() => moveFloor(editedFloor.id, -1)}>{t("Move up")}</button>
                  <button type="button" disabled={project.floors?.at(-1)?.id === editedFloor.id}
                    onClick={() => moveFloor(editedFloor.id, 1)}>{t("Move down")}</button>
                  <button type="button" onClick={() => {
                    end();
                    const id = newId();
                    publish({ ...history.current, floors: [...(history.current.floors ?? []), {
                      ...editedFloor, id, title: `${editedFloor.title ?? t("Floor plan")} ${t("Copy")}`,
                      map: editedFloor.map ? { ...editedFloor.map, spots: [] } : undefined,
                    }] });
                    selectFloor(id);
                  }}>{t("Duplicate floor layout")}</button>
                  <button type="button" onClick={() => {
                    end(); setError("");
                    setDialog({ kind: "delete", target: "map", floorId: editedFloor.id, removeFloor: true,
                      title: editedFloor.title ?? t("Floor plan"), spotCount: editedFloor.map?.spots.length ?? 0 });
                  }}>{t("Delete floor")}</button>
                </div> : null}
              </div>
              <MapLibrary
                map={floorMap}
                project={floorProject}
                selectedSpotId={selectedMapSpotId}
                onSelectMap={() => setSelectedMapSpotId(undefined)}
                onSelectSpot={(id) => {
                  setSelectedMapSpotId(id);
                  const spot = floorMap?.spots.find((entry) => entry.id === id);
                  if (spot) navigate(spot.sceneId);
                }}
                onEditSpot={(id) => {
                  setSelectedMapSpotId(id);
                  const spot = floorMap?.spots.find((entry) => entry.id === id);
                  if (spot) {
                    history.end();
                    pendingMediaDrop.current?.abort();
                    setBlurSceneId(undefined);
                    pickerOperation.current++;
                    setTestRequest(undefined);
                    setActiveId(spot.sceneId);
                    setSelectedId(undefined);
                    setPlacement(undefined);
                    setTool(undefined);
                    setDraft([]);
                  }
                  openCompactSheet("inspector");
                  focusInspectorField();
                }}
                onDeleteSpot={deleteMapSpot}
                onAdd={() => {
                  end();
                  closeCompactSheet();
                  changeFloorMap(emptyMap());
                  setPlacementSceneId(floorProject.scenes.find((scene) => scene.id === active?.id)?.id ?? floorProject.scenes[0]?.id);
                }}
                onAddSpot={() => {
                  closeCompactSheet();
                  setPlacementSceneId(floorProject.scenes.find((scene) => scene.id === active?.id)?.id ?? floorProject.scenes[0]?.id);
                }}
                onClear={() => {
                  end();
                  setError("");
                  setDialog({
                    kind: "delete",
                    target: "map",
                    title: t("Floor plan"),
                    floorId: editedFloor?.id,
                    spotCount: floorMap?.spots.length ?? 0,
                  });
                }}
                onSuggestLinks={editedFloor ? undefined : () => openSceneLinks("map")}
                t={t}
              />
              </>
            )
          ) : sidebarMode === "styles" && !preview ? (
            <StyleLibraryList styles={project.contentStyles ?? []} selectedId={selectedStyleId} t={t}
              onSelect={(id) => {
                end(); setSelectedStyleId(id); setInspectorOpen(true);
                if (compactLayout()) openCompactSheet("inspector");
              }}
              onAdd={(target) => {
                end();
                const style: ProjectContentStyle = { id: newId(), name: t("New style"), target, values: {} };
                publish({ ...history.current, contentStyles: [...(history.current.contentStyles ?? []), style] });
                setSelectedStyleId(style.id); setInspectorOpen(true);
                if (compactLayout()) openCompactSheet("inspector");
              }} />
          ) : sidebarMode === "assets" && !preview ? (
            <AssetLibraryList assets={project.assetLibrary ?? []} selectedId={selectedAssetId}
              onSelect={(id) => {
                setSelectedAssetId(id);
                setInspectorOpen(true);
                if (compactLayout()) openCompactSheet("inspector");
              }}
              onImport={localMediaEnabled ? importProjectAssets : undefined} onAddUrl={addProjectAssetUrl} t={t} />
          ) : sidebarMode === "appearance" && !preview ? (
              <div className="pne-fields pne-player-panel-list">
                {PLAYER_PANELS.map(({ id, label }) => (
                  <button key={id} type="button" aria-pressed={playerPanel === id} onClick={() => {
                    end();
                    setPlayerPanel(id);
                    setInspectorOpen(true);
                    if (compactLayout()) openCompactSheet("inspector");
                  }}>{t(label)}</button>
                ))}
              </div>
            ) : sidebarMode === "project" && !preview ? (
              <div className="pne-fields">
                <button type="button" onClick={() => {
                  setInspectorOpen(true);
                  if (compactLayout()) openCompactSheet("inspector");
                }}>{t("Project settings")}</button>
              </div>
            ) : showProjectHotspots && !preview ? (
              <ProjectHotspotsPanel key={generation.current} project={project}
                onLocate={(sceneId, hotspotId) => {
                  navigate(sceneId);
                  editHotspot(hotspotId);
                }}
                onApplyStyle={(targets, preset, keep) => {
                  end();
                  publish({ ...history.current, scenes: history.current.scenes.map((scene) => {
                    const ids = targets.get(scene.id);
                    return ids ? { ...scene, hotspots: scene.hotspots?.map((hotspot) =>
                      ids.includes(hotspot.id) ? applyStyleToHotspot(hotspot, preset, keep as never) : hotspot) } : scene;
                  }) });
                }}
                onPatch={(targets, patch) => {
                  end();
                  let next = history.current;
                  for (const [sceneId, ids] of targets) next = patchHotspots(next, sceneId, ids, patch);
                  if (next !== history.current) publish(next);
                }}
                t={t} />
            ) : (
            <SceneSidebar
              project={project}
              activeId={active?.id}
              selectedId={selectedId}
              preview={preview}
              busy={busy}
              t={t}
              batch={preview ? undefined : {
                mode: batchMode,
                sceneIds: liveSceneSelection,
                hotspotIds: liveHotspotSelection,
                onMode: (mode) => {
                  end();
                  setBatchMode(mode);
                  if (mode !== "scenes") setSceneSelection([]);
                  if (mode !== "hotspots") setHotspotSelection([]);
                },
                onSceneIds: setSceneSelection,
                onHotspotIds: setHotspotSelection,
                onEditView: () => setBatchDialog("view"),
                onDuplicateScenes: () => {
                  end();
                  const next = duplicateScenes(history.current, liveSceneSelection, { suffix: ` ${t("Copy")}` });
                  if (next !== history.current) publish(next);
                },
                onVisible: (visible) => {
                  if (!active) return;
                  end();
                  const next = patchHotspots(history.current, active.id, liveHotspotSelection, { visible });
                  if (next !== history.current) publish(next);
                },
                onInteractive: (interactive) => {
                  if (!active) return;
                  end();
                  const next = patchHotspots(history.current, active.id, liveHotspotSelection, { interactive });
                  if (next !== history.current) publish(next);
                },
                onCopyHotspots: () => setBatchDialog("copy"),
              }}
              onBegin={begin}
              onEnd={end}
              onTitle={(title) => publish({ ...history.current, title })}
              onNavigate={navigate}
              onSelectHotspot={selectHotspot}
              onEditHotspot={editHotspot}
              onDeleteHotspot={requestDeleteHotspot}
              onEditScene={(id) => {
                setInspectorOpen(true);
                history.end();
                pendingMediaDrop.current?.abort();
                setBlurSceneId(undefined);
                pickerOperation.current++;
                setTestRequest(undefined);
                setActiveId(id);
                setSelectedId(undefined);
                setPlacement(undefined);
                setTool(undefined);
                setDraft([]);
                openCompactSheet("inspector");
                focusInspectorField();
              }}
              onAdd={() => sourceDialog()}
              onDelete={(id) => {
                const scene = history.current.scenes.find((item) => item.id === id);
                if (!scene) return;
                end();
                setError("");
                setDialog({ kind: "delete", target: "scene", id, title: scene.title ?? id, hotspotCount: scene.hotspots?.length ?? 0 });
              }}
              onReorder={(id, beforeId) => {
                end();
                publish(moveScene(history.current, id, beforeId));
              }}
            />
          )}
        </div>
        {!preview ? (
          <PanelSplitter
            side="library"
            value={appliedPanels.libraryWidth}
            defaultValue={252}
            min={EDITOR_LIBRARY_MIN_WIDTH}
            max={editorPanelDragMax({
              side: "library",
              workspaceWidth,
              libraryWidth: appliedPanels.libraryWidth,
              inspectorWidth: appliedPanels.inspectorWidth,
              libraryOpen: libraryVisible,
              inspectorOpen: inspectorVisible,
            })}
            cssVar="--pne-library-width"
            label={t("Resize library")}
            onChange={setLibraryWidth}
            applyCssVars={customPanelWidths}
            interactive={!focusLayout && libraryOpen}
          />
        ) : null}
        <section className="pne-center" aria-label={t("Tour editor")}>
          {!preview && active ? (
            <div className="pne-tools pne-wide-only">
              <span className="pne-view-context">{active.title ?? active.id}</span>
              <button
                type="button"
                className="pne-primary pne-add-hotspot"
                disabled={busy}
                onClick={() => {
                  end();
                  setDialog({ kind: "hotspot" });
                }}
              >
                {t("Add hotspot")}
              </button>
              {tool ? <span className="pne-tool-kind">{t(tool)}</span> : null}
            </div>
          ) : null}
          <div className="pne-viewer-shell">
            {!preview && !focusLayout ? (
              <button
                type="button"
                className="pne-panel-restore pne-wide-only"
                aria-expanded={inspectorOpen}
                aria-label={t(inspectorOpen ? "Hide properties" : "Show properties")}
                data-tip={t(inspectorOpen ? "Hide properties" : "Show properties")}
                onClick={() => setInspectorOpen((open) => !open)}
              >
                <IconChevron className={inspectorOpen ? undefined : "pne-collapse-left"} />
              </button>
            ) : null}
            <EditorViewer
              project={project}
              local={local}
              directories={directories}
              media={media}
              options={{ ...props, geoMapSources: editorBasemap ? [editorBasemap] : [] }}
              activeId={active?.id}
              selectedId={selectedId}
              preview={preview}
              previewFromStart={previewFromStart}
              previewHotspotTest={previewHotspotTest}
              previewOrigin={preview ? previewOrigin.current : undefined}
              blurEditing={blurSceneId === active?.id && (sidebarMode === "scenes" || sidebarMode === "appearance") && !selected && !dialog}
              onBlurRegionsChange={(id, regions) => updateScene(id, (scene) => ({
                ...scene, blurRegions: regions.length ? regions : undefined,
              }))}
              onCloseBlur={() => setBlurSceneId(undefined)}
              showHorizon={Boolean(active && horizonSceneId === active.id && !preview)}
              draft={draft}
              draftKind={draftKind}
              placing={Boolean(placement)}
              viewerRef={viewerRef}
              onActive={navigate}
              onSelect={selectHotspot}
              onHotspotContextMenu={(id, event) => {
                if (preview || busy || dialog || tool || placement) return;
                const hotspot = active?.hotspots?.find((item) => item.id === id);
                if (!hotspot || !active) return;
                if (!("clientX" in event.nativeEvent)) return;
                selectHotspot(id);
                const name = hotspot.label || hotspot.id;
                setCanvasMenu({
                  x: event.nativeEvent.clientX,
                  y: event.nativeEvent.clientY,
                  items: [
                    { id: "edit", label: `${t("Edit hotspot")}: ${name}`, onSelect: () => editHotspot(id) },
                    resolvedStepHotspotRange(history.current, rehearsalRef.current?.enabled ? rehearsalRef.current.stepIndex : undefined, active.id, id)
                      ? { id: "clear", label: `${t("Clear timing")}: ${name}`, onSelect: () => { end(); publish(setTourHotspotTimeRange(history.current, rehearsalRef.current?.enabled ? rehearsalRef.current.stepIndex : undefined, active.id, id, undefined)); } }
                      : { id: "timing", label: `${t("Add timing")}: ${name}`, onSelect: () => timelineRef.current?.addHotspotTiming(active.id, id) },
                    { id: "delete", label: `${t("Delete hotspot")}: ${name}`, onSelect: () => requestDeleteHotspot(id) },
                  ],
                });
              }}
              onUpdate={patchHotspot}
              onBegin={begin}
              onEnd={end}
              onPlace={place}
              onDropMedia={canDropMedia && !readingMediaDrop ? addDroppedMedia : undefined}
              onDropAsset={sidebarMode === "assets" && !busy && !dialog ? (id, position) => {
                const asset = history.current.assetLibrary?.find((item) => item.id === id);
                if (!asset || asset.kind === "document") return;
                end();
                const hotspot = newHotspot(asset.kind, position, asset.path);
                appendHotspot(hotspot);
                editHotspot(hotspot.id);
              } : undefined}
              onError={(message) => { setError(message); setTestRequest(undefined); }}
              onReady={(id) => {
                const restore = restoreView.current;
                if (!preview && restore?.sceneId === id) {
                  viewerRef.current?.setView(restore.view, { immediate: true }); restoreView.current = undefined;
                }
              }}
              appearancePreview={appearancePreview}
              appearanceDevice={playerDevice}
              appearancePanel={appearancePreview ? playerPanel : undefined}
              showOriginalPicture={picturePanelOpen && showOriginalPicture}
              onAppearanceScene={(id) => navigate(id, { keepSheet: true })}
              testRequest={testRequest}
              arrivalPreviewSlot={arrivalPreviewSlot}
              authoringPopupId={sidebarMode === "popups" && !preview ? popupPreviewId : undefined}
              onCloseAuthoringPopup={() => setPopupPreviewId(undefined)}
              onTestConsumed={() => setTestRequest(undefined)}
              mapEditing={sidebarMode === "map" && mapKind === "image"}
              mapEditFloorId={editedFloor?.id}
              geoEditing={sidebarMode === "map" && mapKind === "online" && !preview}
              geoSpotId={geoSpot?.id}
              geoPlacement={geoPlacement}
              onGeoSelect={selectGeoSpot}
              onGeoEdit={editGeoSpot}
              onGeoSourceChange={setGeoSource}
              geoMapEmptyLabel={basemapBlockReason(appliedBasemap)}
              selectedMapSpotId={selectedMapSpotId}
              placementSceneId={placementSceneId}
              onSelectedMapSpotIdChange={(id) => setSelectedMapSpotId(id ?? undefined)}
              onMapSpotsChange={(spots, selected) => {
                if (!floorMap) return;
                begin();
                changeFloorMap({ ...floorMap, spots });
                end();
                if (selected !== undefined) setSelectedMapSpotId(selected ?? undefined);
              }}
              t={t}
              rehearsalRef={rehearsalRef}
              previewChrome={preview ? (
                <div className="pne-preview-bar">
                  <button type="button" onClick={leavePreview}>{t("Back to editing")}</button>
                  <button
                    type="button"
                    className="pne-icon-button"
                    title={t(fullscreen ? "Exit fullscreen" : "Fullscreen")}
                    aria-label={t(fullscreen ? "Exit fullscreen" : "Fullscreen")}
                    onClick={() => void toggleFullscreen()}
                  >
                    <IconFullscreen />
                  </button>
                </div>
              ) : null}
            />
          </div>
          {readingMediaDrop || draftKind || placement || tool ? (
          <div className="pne-canvas-status" role="status">
            <span>
              {readingMediaDrop
                ? t("Reading media dimensions…")
                : draftKind
                ? t("Click to draw vertices; Finish completes; Cancel or Escape exits")
                : placement
                  ? t(placement.type === "portal" ? "Click the panorama to place the portal" : "Click the panorama to place a hotspot")
                  : tool
                    ? t(tool)
                  : (active?.title ?? t("Select a scene to begin"))}
            </span>
            {draftKind ? (
              <div className="pne-canvas-status-actions">
                <button
                  type="button"
                  disabled={draft.length === 0}
                  onClick={() => setDraft((vertices) => vertices.slice(0, -1))}
                >
                  {t("Remove last vertex")}
                </button>
                <button type="button" onClick={finishDrawing}>
                  {t("Finish drawing")}
                </button>
                <button type="button" onClick={cancelPlacement}>
                  {t("Cancel")}
                </button>
              </div>
            ) : placement || tool ? (
              <div className="pne-canvas-status-actions">
                <button type="button" onClick={cancelPlacement}>
                  {t("Cancel placement")}
                </button>
              </div>
            ) : null}
          </div>
          ) : null}
          <TourTimeline
              ref={timelineRef}
              project={project}
              activeSceneId={active?.id}
              selectedHotspotId={selectedId}
              suspended={preview}
              rehearsalRef={rehearsalRef}
              viewerRef={viewerRef}
              onChange={publish}
              onBegin={begin}
              onEnd={end}
              onActivateScene={activateFromTimeline}
              onSelectHotspot={(sceneId, hotspotId, options) => {
                if (sceneId !== active?.id) activateFromTimeline(sceneId);
                setSidebarMode("scenes");
                setInspectorOpen(true);
                selectHotspot(hotspotId);
                if (options?.revealInspector !== false) openCompactSheet("inspector");
              }}
              onSelectionChange={(selection) => {
                setTimelineSelection(selection);
                if (!selection || selection.kind === "hotspot") return;
                setSelectedId(undefined);
                if ((selection.kind === "keyframe" || selection.kind === "segment") && selection.sceneId !== active?.id) activateFromTimeline(selection.sceneId);
              }}
              getView={() => viewerRef.current?.getView()}
              hidden={focusLayout}
              t={t}
            />
        </section>
        {!preview ? (
          <PanelSplitter
            side="inspector"
            value={appliedPanels.inspectorWidth}
            defaultValue={286}
            min={EDITOR_INSPECTOR_MIN_WIDTH}
            max={editorPanelDragMax({
              side: "inspector",
              workspaceWidth,
              libraryWidth: appliedPanels.libraryWidth,
              inspectorWidth: appliedPanels.inspectorWidth,
              libraryOpen: libraryVisible,
              inspectorOpen: inspectorVisible,
            })}
            cssVar="--pne-inspector-width"
            label={t("Resize inspector")}
            onChange={setInspectorWidth}
            applyCssVars={customPanelWidths}
            interactive={!focusLayout && inspectorOpen}
          />
        ) : null}
        {!preview ? (
          <aside ref={inspectorRef} className="pne-inspector" aria-label={t("Appearance")}>
            <div className="pne-panel-title">
              <span className="pne-inspector-heading">
                {sidebarMode === "styles" ? selectedStyle?.name ?? t("Style library")
                  : sidebarMode === "assets" ? selectedAsset?.name ?? t("Asset library")
                  : sidebarMode === "appearance" ? t(PLAYER_PANELS.find(({ id }) => id === playerPanel)!.label)
                  : sidebarMode === "project" ? t("Project settings")
                  : sidebarMode === "map"
                  ? t(mapKind === "online" ? "Online map" : "Floor plan")
                  : sidebarMode === "popups"
                    ? selectedPopup?.title || t("Popup content")
                    : selected
                      ? selected.label || selected.id
                      : (active?.title ?? t("Scene source"))}
                {sidebarMode === "appearance" ? <small>{t("Entire project")}</small> : null}
                {sidebarMode === "scenes" && selected && active ? (
                  <small>{active.title ?? active.id}</small>
                ) : null}
              </span>
              <span className="pne-library-section-actions">
                <button
                  type="button"
                  className="pne-icon-button pne-sheet-close"
                  title={t("Close panel")}
                  aria-label={t("Close panel")}
                  onClick={closeCompactSheet}
                >
                  ×
                </button>
                {sidebarMode === "scenes" && selected ? (
                  <>
                    <button
                      type="button"
                      className="pne-icon-button"
                      title={t("Back to scene")}
                      aria-label={t("Back to scene")}
                      onClick={() => {
                        setSelectedId(undefined);
                        setTimelineSelection(undefined);
                        timelineRef.current?.clearHotspotSelection();
                      }}
                    >
                      <IconBack />
                    </button>
                    {selected.type !== "portal" ? <button
                      type="button"
                      className="pne-icon-button"
                      title={t("Test this hotspot")}
                      aria-label={t("Test this hotspot")}
                      onClick={() => enterPreview(selected.id)}
                    >
                      <IconPlay />
                    </button> : null}
                    <button
                      type="button"
                      className="pne-icon-button"
                      title={t("Duplicate hotspot")}
                      aria-label={t("Duplicate hotspot")}
                      onClick={() =>
                        appendHotspot({
                          ...structuredClone(selected),
                          id: newId(),
                        })
                      }
                    >
                      <IconDuplicate />
                    </button>
                    <button
                      type="button"
                      className="pne-icon-button"
                      title={t("Delete hotspot")}
                      aria-label={t("Delete hotspot")}
                      onClick={() => requestDeleteHotspot()}
                    >
                      <IconTrash />
                    </button>
                  </>
                ) : null}
                {sidebarMode === "popups" && selectedPopup ? (
                  <>
                    <button
                      type="button"
                      className="pne-icon-button"
                      title={t("Duplicate popup")}
                      aria-label={t("Duplicate popup")}
                      onClick={() => {
                        end();
                        const popup = {
                          ...structuredClone(selectedPopup),
                          id: newId(),
                          title: `${selectedPopup.title} (${t("Copy")})`,
                          blocks: selectedPopup.blocks.map((block) => ({
                            ...block,
                            id: newId(),
                          })),
                        };
                        publish({
                          ...history.current,
                          popups: [...(history.current.popups ?? []), popup],
                        });
                        setSelectedPopupId(popup.id);
                      }}
                    >
                      <IconDuplicate />
                    </button>
                    <button
                      type="button"
                      className="pne-icon-button"
                      title={t("Delete popup")}
                      aria-label={t("Delete popup")}
                      onClick={() => deletePopup(selectedPopup.id)}
                    >
                      <IconTrash />
                    </button>
                  </>
                ) : null}
              </span>
            </div>
            {timelineSelection && sidebarMode === "scenes" ? (
              <TimelineInspector
                project={project}
                selection={timelineSelection}
                onChange={publish}
                onBegin={begin}
                onEnd={end}
                getView={() => viewerRef.current?.getView()}
                onSelect={setTimelineSelection}
                onAddTiming={(sceneId, hotspotId) => timelineRef.current?.addHotspotTiming(sceneId, hotspotId)}
                t={t}
              />
            ) : null}
            {sidebarMode === "styles" ? selectedStyle ? (
              <StyleLibraryInspector key={selectedStyle.id} style={selectedStyle} styles={project.contentStyles ?? []}
                references={styleReferences(project, selectedStyle)} onBegin={begin} onEnd={end} onChange={updateContentStyle}
                onCopy={() => {
                  end();
                  const duplicate = { ...selectedStyle, id: newId(), name: `${selectedStyle.name} ${t("Copy")}`, default: undefined };
                  publish({ ...history.current, contentStyles: [...(history.current.contentStyles ?? []), duplicate] });
                  setSelectedStyleId(duplicate.id);
                }}
                onRemove={(replacement) => {
                  end(); publish(removeContentStyle(history.current, selectedStyle, replacement)); setSelectedStyleId(replacement?.id);
                }} t={t} />
            ) : <p className="pne-hint">{t("Select a named style.")}</p> : sidebarMode === "assets" ? selectedAsset ? (
              <AssetInspector key={selectedAsset.id + selectedAsset.path}
                asset={selectedAsset} url={assetPreview(selectedAsset.path)}
                references={assetReferences(project).filter(({ path }) => path === selectedAsset.path)}
                replacements={(project.assetLibrary ?? []).filter((asset) => asset.kind === selectedAsset.kind && asset.path !== selectedAsset.path)}
                onLocate={(sceneId, hotspotId) => {
                  if (!sceneId) {
                    const label = assetReferences(history.current).find(({ path }) => path === selectedAsset.path)?.label;
                    setSidebarMode(label === "Player" ? "appearance" : label === "Online map" || label === "Floor plan" ? "map" : "popups");
                    return;
                  }
                  navigate(sceneId);
                  setSidebarMode("scenes");
                  if (hotspotId) editHotspot(hotspotId);
                }}
                onReplaceOne={(id, index) => {
                  const current = history.current;
                  const replacement = current.assetLibrary?.find((asset) => asset.id === id && asset.kind === selectedAsset.kind);
                  if (!replacement || replacement.path === selectedAsset.path) return;
                  end();
                  publish(replaceAssetReferenceAt(current, selectedAsset.path, replacement.path, index));
                }}
                onReconnect={(path) => {
                  end();
                  const next = replaceAssetReferences(history.current, selectedAsset.path, path);
                  publish({ ...next, assetLibrary: next.assetLibrary?.map((asset) => asset.id === selectedAsset.id ? { ...asset, path } : asset) });
                }}
                onPickHost={!localSession && props.onPickAsset ? () => {
                  void props.onPickAsset?.({ kind: selectedAsset.kind, sceneId: "", hotspotId: "", field: "assetLibrary", currentUrl: selectedAsset.path }).then((url) => {
                    if (!url) return;
                    end();
                    const next = replaceAssetReferences(history.current, selectedAsset.path, url);
                    publish({ ...next, assetLibrary: next.assetLibrary?.map((asset) => asset.id === selectedAsset.id ? { ...asset, path: url } : asset) });
                  }).catch(report);
                } : undefined}
                onReplace={(id) => {
                  const current = history.current;
                  const replacement = current.assetLibrary?.find((asset) => asset.id === id && asset.kind === selectedAsset.kind);
                  if (!replacement || replacement.path === selectedAsset.path) return;
                  end();
                  const next = replaceAssetReferences(current, selectedAsset.path, replacement.path);
                  publish({ ...next, assetLibrary: next.assetLibrary?.filter((asset) => asset.id !== selectedAsset.id) });
                  setSelectedAssetId(replacement.id);
                }}
                onBegin={begin} onEnd={end}
                onChange={(patch) => publish({ ...history.current, assetLibrary: history.current.assetLibrary?.map((asset) =>
                  asset.id === selectedAsset.id ? { ...asset, ...patch } : asset) })}
                onRemove={() => {
                  if (assetReferences(history.current).some(({ path }) => path === selectedAsset.path)) return;
                  end();
                  const assets = history.current.assetLibrary?.filter((asset) => asset.id !== selectedAsset.id);
                  publish({ ...history.current, assetLibrary: assets?.length ? assets : undefined });
                }}
                onPlace={active && selectedAsset.kind !== "document" ? () => {
                  const kind = selectedAsset.kind;
                  if (kind === "document") return;
                  setSidebarMode("scenes");
                  closeCompactSheet();
                  setPlacement(newHotspot(kind, { yaw: 0, pitch: 0 }, selectedAsset.path));
                  setTool(kind);
                } : undefined}
                t={t} />
            ) : <p className="pne-hint">{t("Select a project asset.")}</p> : sidebarMode === "appearance" ? (() => {
              const changeSkin = (skin: PanoPlayerSkin | undefined) => {
                const next = { ...history.current };
                if (skin) next.skin = skin;
                else delete next.skin;
                publish(next);
              };
              return playerPanel === "theme" ? (
                <>
                  <PlayerSkinPanel skin={project.skin} onBegin={begin} onEnd={end} onChange={changeSkin} t={t} />
                  <PlayerSettingsPanel panel={playerPanel} settings={project.player} device={playerDevice} onDevice={setPlayerDevice}
                    onBegin={begin} onEnd={end} t={t} onChange={(player) => publish({ ...history.current, player })} />
                </>
              ) : playerPanel === "menu" ? (
                <SceneMenuSettings skin={project.skin} device={playerDevice} onDevice={setPlayerDevice}
                  onBegin={begin} onEnd={end} onChange={changeSkin} t={t} />
              ) : (
                <PlayerSettingsPanel panel={playerPanel} settings={project.player} assets={project.assetLibrary}
                  device={playerDevice} onDevice={setPlayerDevice}
                  showOriginalPicture={showOriginalPicture} onShowOriginalPicture={setShowOriginalPicture}
                  onBegin={begin} onEnd={end} t={t}
                  onChange={(player) => publish({ ...history.current, player })} />
              );
            })() : sidebarMode === "project" ? (
              <div className="pne-fields">
                <Field spec={{ name: "title", label: "Project title" }} value={project.title} onBegin={begin} onEnd={end}
                  onChange={(value) => publish({ ...history.current, title: typeof value === "string" && value ? value : undefined })} t={t} />
                <label>{t("Initial scene")}
                  <select disabled={!project.scenes.length} value={project.initialSceneId ?? ""}
                    onChange={(event) => { end(); publish({ ...history.current, initialSceneId: event.currentTarget.value || undefined }); }}>
                    <option value="">{t("First scene")}</option>
                    {project.scenes.map((scene) => <option key={scene.id} value={scene.id}>{scene.title || scene.id}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => {
                  end(); setSidebarMode("appearance"); setPlayerPanel("viewing"); setLibraryOpen(true);
                }}>{t("Player playback defaults")}</button>
                <button type="button" aria-expanded={projectCheck} onClick={() => setProjectCheck((open) => !open)}>
                  {t("Check project")}
                </button>
                {projectCheck ? (() => {
                  const checks = [
                    { label: "Project package", run: () => { parsePanoProject(project, { allowEmptyScenes: true }); } },
                    { label: "Project JSON", run: () => { exportDocument(project); } },
                    { label: "Static site", run: () => {
                      if (!project.scenes.length) throw new Error("scenes: expected a nonempty array");
                      exportDocument(project);
                      if (project.scenes.some((scene) => "type" in scene.source)) throw new Error("Export packages viewer.json tile scenes; host sphere images and video separately.");
                    } },
                  ];
                  return <div className="pne-fields">{checks.map((check) => {
                    let problem: unknown;
                    try { check.run(); } catch (error) { problem = error; }
                    const sceneId = typeof problem === "object" && problem && "sceneId" in problem && typeof problem.sceneId === "string" ? problem.sceneId : undefined;
                    return <div key={check.label} role="status">
                      <p>{t(check.label)}: {problem ? (problem instanceof Error ? t(problem.message) : String(problem)) : t("Ready")}</p>
                      {sceneId ? <button type="button" onClick={() => { setSidebarMode("scenes"); navigate(sceneId); }}>{t("Locate scene")}</button> : null}
                    </div>;
                  })}
                  <p className="pne-hint">{t("Packages allow 60000 files or 1 GB. JSON and site export do not replace a project package backup.")}</p>
                  </div>;
                })() : null}
              </div>
            ) : sidebarMode === "map" ? mapKind === "online" ? project.geoMap ? <>
              {geoSpot ? <div className="pne-fields" key={geoSpot.id}><ContentStylePicker styles={project.contentStyles} target="mapMarker"
                styleId={geoSpot.styleId} local={geoSpot}
                onApply={(style, keep) => {
                  const map = history.current.geoMap;
                  if (map) { end(); changeGeoMap({ ...map, spots: map.spots.map((spot) => spot.id === geoSpot.id ? applyStyleToMarker(spot, style, keep) : spot) }); }
                }}
                onClear={() => {
                  const map = history.current.geoMap;
                  if (map) { end(); changeGeoMap({ ...map, spots: map.spots.map((spot) => spot.id === geoSpot.id ? detachMarkerKeepingAppearance(spot, history.current.contentStyles) : spot) }); }
                }} t={t} />
                <ObjectDeviceStyles target="mapMarker" device={playerDevice === "desktop" ? undefined : playerDevice} onDevice={setPlayerDevice} devices={geoSpot.styleDevices}
                  inherited={(device) => ({ ...inheritedContentStyle(project.contentStyles, "mapMarker", geoSpot.styleId, device),
                    ...(geoSpot.iconSize === undefined ? {} : { iconSize: geoSpot.iconSize }),
                    ...(geoSpot.color === undefined ? {} : { color: geoSpot.color }),
                  })} onBegin={begin} onEnd={end} t={t}
                  onChange={(device, value) => {
                    const map = history.current.geoMap;
                    if (map) changeGeoMap({ ...map, spots: map.spots.map((spot) => spot.id === geoSpot.id ? {
                      ...spot, styleDevices: { ...spot.styleDevices, [device]: value },
                    } : spot) });
                  }} />
              </div> : null}
              <GeoMapInspector
              map={project.geoMap} scenes={project.scenes} sources={editorBasemap ? [editorBasemap] : []}
              activeSource={geoSource} basemapSession={basemapSession} onBasemapSession={changeBasemap}
              spot={geoSpot} placement={geoPlacement} onPlacement={setGeoPlacement} onChange={changeGeoMap}
              onEdit={editGeoSpot} onIcon={() => void pickGeoIcon()} t={t}
            /></> : <p className="pne-hint">{t("Add an online map from the Map tab.")}</p> : floorMap ? <>
              {editedFloor ? <div className="pne-fields">
                <Field spec={{ name: "floorName", label: "Floor name" }} value={editedFloor.title}
                  onBegin={begin} onEnd={end} t={t} onChange={(title) => publish({ ...history.current,
                    floors: history.current.floors?.map((floor) => floor.id === editedFloor.id ? {
                      ...floor, title: typeof title === "string" && title.trim() ? title : undefined,
                    } : floor),
                  })} />
              </div> : null}
              {selectedFloorSpot ? <div className="pne-fields" key={selectedFloorSpot.id}><ContentStylePicker styles={project.contentStyles} target="mapMarker"
                styleId={selectedFloorSpot.styleId} local={selectedFloorSpot}
                onApply={(style, keep) => {
                  end(); changeFloorMap({ ...floorMap, spots: floorMap.spots.map((spot) => spot.id === selectedFloorSpot.id ? applyStyleToMarker(spot, style, keep) : spot) });
                }}
                onClear={() => {
                  end(); changeFloorMap({ ...floorMap, spots: floorMap.spots.map((spot) => spot.id === selectedFloorSpot.id ? detachMarkerKeepingAppearance(spot, history.current.contentStyles) : spot) });
                }} t={t} />
                <ObjectDeviceStyles target="mapMarker" device={playerDevice === "desktop" ? undefined : playerDevice} onDevice={setPlayerDevice} devices={selectedFloorSpot.styleDevices}
                  inherited={(device) => ({ ...inheritedContentStyle(project.contentStyles, "mapMarker", selectedFloorSpot.styleId, device),
                    ...(selectedFloorSpot.iconSize === undefined ? {} : { iconSize: selectedFloorSpot.iconSize }),
                    ...(selectedFloorSpot.color === undefined ? {} : { color: selectedFloorSpot.color }),
                  })} onBegin={begin} onEnd={end} t={t}
                  onChange={(device, value) => changeFloorMap({ ...floorMap, spots: floorMap.spots.map((spot) => spot.id === selectedFloorSpot.id ? {
                    ...spot, styleDevices: { ...spot.styleDevices, [device]: value },
                  } : spot) })} />
              </div> : null}
              <MapInspector
              map={floorMap}
              project={floorProject}
              selectedSpotId={selectedMapSpotId}
              placementSceneId={placementSceneId}
              onChange={(next) => changeFloorMap(next)}
              onBegin={begin}
              onEnd={end}
              onPickImage={() => void pickMapAsset("image")}
              onPickIcon={() => void pickMapAsset("icon")}
              onSelectedSpotIdChange={setSelectedMapSpotId}
              onPlacementSceneIdChange={setPlacementSceneId}
              t={t}
            /></> : <p className="pne-hint">{t("Add a floor plan from the Map tab.")}</p> : sidebarMode === "popups" ? selectedPopup ? <PopupInspector
              key={selectedPopup.id} popup={selectedPopup} project={project} device={playerDevice} onDevice={setPlayerDevice} onChange={updatePopup}
              onPreview={active ? () => { end(); closeCompactSheet(); setPopupPreviewId(selectedPopup.id); } : undefined}
              onBegin={begin} onEnd={end} onPick={(blockId, field) => void pickPopupAsset(selectedPopup.id, blockId, field)}
              onReference={(sceneId, hotspotId) => { navigate(sceneId); setSelectedId(hotspotId); setSidebarMode("scenes"); }} t={t}
            /> : <p className="pne-hint">{t("Select or create a shared popup.")}</p> : selected ? (
              <>
                <div className="pne-fields">
                  <label className="pne-check"><input type="checkbox" checked={selected.locked ?? false}
                    onChange={(event) => { end(); updateHotspot({ ...selected, locked: event.currentTarget.checked }); }} />
                    {t("Lock hotspot")}
                  </label>
                </div>
                {selected.locked ? <p className="pne-hint">{t("Unlock this hotspot to edit it.")}</p> : <>
                  <ContentStylePicker key={`style-${selected.id}`} styles={project.contentStyles} target={selected.type}
                    styleId={selected.styleId} local={hotspotStyleFields(selected)}
                    onApply={(preset, keep) => { end(); updateHotspot(applyStyleToHotspot(selected, preset, keep)); }}
                    onClear={() => { end(); updateHotspot(detachHotspotKeepingAppearance(selected, history.current.contentStyles)); }} t={t} />
                  <ObjectDeviceStyles key={`device-${selected.id}`} target={selected.type} device={playerDevice === "desktop" ? undefined : playerDevice} onDevice={setPlayerDevice} devices={selected.styleDevices}
                    inherited={(device) => ({ ...inheritedContentStyle(project.contentStyles, selected.type, selected.styleId, device),
                      ...hotspotStyleFields(selected) })}
                    onBegin={begin} onEnd={end} onChange={(device, values) =>
                      updateHotspot({ ...selected, styleDevices: { ...selected.styleDevices, [device]: values } })} t={t} />
              <HotspotInspector
                customActions={props.customActions}
                key={selected.id}
                hotspot={selected}
                projectHotspotSizing={project.hotspotSizing}
                scenes={selected.type === "portal" ? project.scenes.filter((scene) => scene.id !== active?.id) : project.scenes}
                popups={project.popups}
                getView={() => viewerRef.current?.getView() ?? { yaw: 0, pitch: 0, fov: 75 }}
                onCreatePopup={(trigger) => createPopup(true, trigger)}
                onEditPopup={(id) => {
                  end();
                  setSelectedPopupId(id);
                  setSidebarMode("popups");
                  openCompactSheet("inspector");
                }}
                onTest={(trigger) => enterPreview(selected.id, trigger)}
                onArrivalPreviewMount={setArrivalPreviewSlot}
                onChange={updateHotspot}
                getRectangleCorners={(id) => {
                  const corners = viewerRef.current?.getHotspotCorners(id);
                  if (!corners) return null;
                  const toSource = (point: HotspotPosition) => toSourcePanoPosition(point, active?.levelCorrection);
                  return [toSource(corners[0]), toSource(corners[1]), toSource(corners[2]), toSource(corners[3])];
                }}
                onBegin={begin}
                onEnd={end}
                onPick={(field) => void pickAsset(field)}
                cursorPreviewUrl={cursorPreviewUrl}
                resolveMediaUrl={active ? (path) => {
                  const files = media.find((entry) => entry.containsPath(path))
                    ?? directories.find((entry) => entry.containsPath(path)) ?? local;
                  return resolveEditorHotspotAsset(path, {
                    kind: "hotspot", sceneId: active.id, hotspotId: selected.id,
                    defaultUrl: new URL(path, projectRoot(props.baseUrl)).href,
                  }, files, props.resolveAssetUrl);
                } : undefined}
                getViewPosition={() => toSourcePanoPosition(
                  viewerRef.current?.getView() ?? { yaw: 0, pitch: 0 }, active?.levelCorrection,
                )}
                t={t}
              />
                </>}
              </>
            ) : active ? (
              <>
              {props.blurRegionEditor ? (
                <button className="pne-inspector-tool" type="button" aria-pressed={blurSceneId === active.id}
                  onClick={() => {
                    end();
                    setTool(undefined);
                    setPlacement(undefined);
                    setDraft([]);
                    const next = blurSceneId === active.id ? undefined : active.id;
                    setBlurSceneId(next);
                    if (next) closeCompactSheet();
                  }}>
                  {t("Blur regions")}
                </button>
              ) : null}
              <SceneSettings
                floors={project.floors}
                key={active.id}
                scene={active}
                initialSceneId={project.initialSceneId}
                hotspotSizing={project.hotspotSizing}
                onHotspotSizingChange={(hotspotSizing) => {
                  const next = { ...project };
                  if (hotspotSizing === undefined) delete next.hotspotSizing;
                  else next.hotspotSizing = hotspotSizing;
                  publish(next);
                }}
                busy={busy}
                t={t}
                onBegin={begin}
                onEnd={end}
                onChange={(scene) => updateScene(active.id, () => scene)}
                showHorizon={horizonSceneId === active.id}
                onShowHorizonChange={(show) => setHorizonSceneId(show ? active.id : undefined)}
                onSetInitial={() =>
                  publish({ ...project, initialSceneId: active.id })
                }
                getView={() => viewerRef.current?.getView()}
                onReplace={() => sourceDialog(active.id)}
                onImport={
                  props.onImportPanorama && !localSession
                    ? () => {
                        importTarget.current = active.id;
                        importRef.current?.click();
                      }
                    : undefined
                }
              />
              <ScenePlaybackFields key={`playback-${active.id}`} playback={active.playback} defaults={project.player} assets={project.assetLibrary}
                onBegin={begin} onEnd={end} t={t} onChange={(playback) => updateScene(active.id, (scene) => ({
                  ...scene, playback: Object.keys(playback).length ? playback : undefined,
                }))} />
              </>
            ) : (
              <p className="pne-hint">{t("Select a scene to begin")}</p>
            )}
          </aside>
        ) : null}
        <nav
          ref={dockRef}
          className={`pne-dock${preview ? " pne-dock-preview" : ""}`}
          aria-label={t("Project library")}
        >
          {preview ? (
            <button
              type="button"
              aria-pressed={compactSheet === "library" && sidebarMode === "scenes"}
              onClick={() => toggleCompactLibrary("scenes")}
            >
              <IconScenes />
              <span>{t("Scenes")}</span>
            </button>
          ) : (
            <>
              {LIBRARY_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === "scenes" ? undefined : "pne-dock-extra"}
                  aria-pressed={compactSheet === "library" && sidebarMode === item.id}
                  onClick={() => toggleCompactLibrary(item.id)}
                >
                  {libraryIcon(item.id)}
                  <span>{t(item.label)}</span>
                </button>
              ))}
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => {
                  end();
                  closeCompactSheet();
                  setDialog({ kind: "hotspot" });
                }}
              >
                <IconPlus />
                <span>{t("Add hotspot")}</span>
              </button>
              <button
                type="button"
                aria-pressed={compactSheet === "inspector"}
                disabled={!active && sidebarMode === "scenes"}
                onClick={() => {
                  end();
                  if (compactSheet === "inspector") closeCompactSheet();
                  else openCompactSheet("inspector");
                }}
              >
                <IconEdit />
                <span>{t("Properties")}</span>
              </button>
              <div className="pne-dock-more" ref={dockMoreRef}>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={dockMoreOpen}
                  aria-pressed={compactSheet === "library" && sidebarMode !== "scenes"}
                  aria-label={t("More")}
                  onClick={() => setDockMoreOpen((open) => !open)}
                >
                  <IconMore />
                  <span>{t("More")}</span>
                </button>
                {dockMoreOpen ? (
                  <div className="pne-dock-more-menu" role="menu">
                    {LIBRARY_ITEMS.filter((item) => item.id !== "scenes").map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        aria-pressed={compactSheet === "library" && sidebarMode === item.id}
                        onClick={() => {
                          setDockMoreOpen(false);
                          toggleCompactLibrary(item.id);
                        }}
                      >
                        {libraryIcon(item.id)}
                        {t(item.label)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </nav>
      </div>
      {dialog ? (
        <EditorDialog
          dialog={dialog}
          local={dialog.kind === "asset" ? dialog.popupId ? directories.find((files) => files.containsPath(dialog.selected)) ?? local ?? directories[0] : activeLocal : local}
          busy={busy}
          error={error}
          incoming={incoming}
          titleId={dialogTitleId}
          elementRef={dialogRef}
          onChange={(next) => {
            setError("");
            setDialog(next);
          }}
          onConfirm={confirmDialog}
          onError={setError}
          onDirectory={addDirectory}
          onChooseHotspot={(kind) => {
            setDialog(undefined);
            chooseTool(kind);
          }}
          checkBlurRegions={(dialog.kind === "source" || dialog.kind === "scenes") && !!dialog.replace &&
            project.scenes.some((scene) => scene.id === dialog.replace && !!scene.blurRegions?.length)}
          portalTargets={dialog.kind === "portal" ? project.scenes.filter((scene) => scene.id !== dialog.sceneId) : []}
          t={t}
        />
      ) : null}
      {draftEnabled ? <DraftRecoveryDialog
        prompt={drafts.prompt}
        error={drafts.error}
        onAccept={drafts.accept}
        onDecline={drafts.decline}
        onDiscard={drafts.discard}
        t={t}
      /> : null}
      {drafts.ambiguous ? <DraftAmbiguousDialog
        directories={drafts.ambiguous.directories}
        onChoose={drafts.chooseAmbiguous}
        onClose={drafts.cancelAmbiguous}
        t={t}
      /> : null}
      {batchDialog === "view" ? <BatchViewDialog
        project={project}
        ids={liveSceneSelection}
        t={t}
        onClose={() => setBatchDialog(undefined)}
        onApply={(patch) => {
          end();
          const next = patchSceneViews(history.current, liveSceneSelection, patch);
          if (next !== history.current) publish(next);
          setBatchDialog(undefined);
        }}
      /> : null}
      {batchDialog === "copy" && active ? <CopyHotspotsDialog
        project={project}
        sceneId={active.id}
        hotspotIds={liveHotspotSelection}
        t={t}
        onClose={() => setBatchDialog(undefined)}
        onApply={(targetSceneIds) => {
          end();
          const result = copyHotspots(history.current, active.id, liveHotspotSelection, targetSceneIds);
          if (result.applied) publish(result.project);
          setBatchDialog(undefined);
        }}
      /> : null}
      {linkSource ? <SceneLinkDialog
        source={linkSource}
        project={project}
        image={linkImage}
        coordinateSystem={linkCoordinateSystem}
        t={t}
        onClose={() => setLinkSource(undefined)}
        onApply={(links) => {
          end();
          const next = applySceneLinks(history.current, links, { t });
          if (next !== history.current) publish(next);
          setLinkSource(undefined);
        }}
      /> : null}
        {canvasMenu ? <EditorMenu {...canvasMenu} label={t("Context menu")} onClose={() => setCanvasMenu(undefined)} /> : null}
      </FieldHelpProvider>
    </div>
  );
}
