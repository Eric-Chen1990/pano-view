import { parsePlaybackSettings, parsePlayerSettings, resolvePlayerAssets, type PanoPlaybackSettings, type PanoPlayerSettings } from "./player-settings";
import { parseContentStyles, type ContentStyleTarget, type ProjectContentStyle } from "./content-styles";
import { parseProjectAssets, type ProjectAsset } from "./project-assets";
import { parseBlurRegions, type PanoBlurRegion } from "../blur/regions";
import { parsePanoGeoMap, resolvePanoGeoMapAssets, type PanoGeoMapDefinition } from "./geo-map";
import { normalizePanoYaw } from "../hotspot/position-math";
import { parseLevelCorrection, type PanoLevelCorrection } from "../level-correction";
import { parseViewLimits, type PanoViewLimits } from "../view-limits";
import { parsePopups, resolveProjectPopupAssets, type ProjectPopupDefinition, type PopupAssetUrlResolver } from "./popups";
import {
  isRecord,
  requiredString,
  type ViewerConfig,
} from "../../../../shared/viewer-config";
import type { SphereScene, SphereTileScene, TileScene, VideoScene } from "../scenes";
import type { PanoPlayerSkin } from "../player-skin";
import { parsePlayerSkin } from "../player-skin";
import type { PanoSceneTimeline, PanoTourDefinition } from "../tour/timeline";
import { parsePanoTour, parseSceneTimeline } from "../tour/timeline";
import {
  isDirectSceneSource,
  materializeDirectScene,
  parseDirectSceneSource,
  type PanoDirectSceneSource,
} from "./direct-scene";
import type { PanoViewerState } from "../types";
import { PanoDataError, aborted } from "./errors";
import {
  parseHotspot,
  parseHotspotSizing,
  projectHotspotTriggers,
  hotspotAction,
  hotspotLeafActions,
  parsePosition,
  resolveHotspotAssets,
  type HotspotSizing,
  type ProjectHotspotDefinition,
} from "./hotspots";
import {
  documentUrl,
  directoryUrl,
  readJson,
  parseConfig,
  resolveResource,
  sceneFromViewerConfig,
  loadSceneFromJson,
  type AssetUrlResolver,
  type JsonRequestOptions,
} from "./viewer";
import { mountLazyProject } from "./lazy-loader";
import {
  parsePanoMap,
  resolvePanoMapAssets,
  type PanoMapDefinition,
} from "./map";
import { clickSceneTargets, selectPrefetchSceneIds } from "./project-links";

export type PanoProjectSceneDefinition = {
  id: string;
  title?: string;
  source: (
    | { viewerUrl: string; viewerConfig?: never }
    | { viewerConfig: ViewerConfig; viewerUrl?: never }
    | PanoDirectSceneSource
  ) & { baseUrl?: string };
  initialView?: Partial<PanoViewerState>;
  /** Initial horizontal field of view. Ignored when `initialView.fov` is set. */
  initialHorizontalFov?: number;
  /** Keep the viewport inside a cropped panorama when it fits. */
  containCoverage?: boolean;
  viewLimits?: PanoViewLimits;
  /** Viewer yaw when facing true north, in degrees. */
  northYaw?: number;
  levelCorrection?: PanoLevelCorrection;
  /** Camera keyframes sampled in seconds. Video scenes use media time. An optional duration can stand alone with no keyframes. */
  timeline?: PanoSceneTimeline;
  hotspots?: ProjectHotspotDefinition[];
  blurRegions?: PanoBlurRegion[];
  /** Floor declared in `floors`. Omitted scenes can still appear on the legacy project map. */
  playback?: PanoPlaybackSettings;
  floorId?: string;
  /** Search label. It does not create a separate map. */
  zone?: string;
};
export type PanoFloorDefinition = {
  id: string;
  title?: string;
  /** Floor plan for this level. When omitted, callers fall back to the project map. */
  map?: PanoMapDefinition;
};
export const PANO_PROJECT_SCHEMA_VERSION = 2;

export type PanoProjectDefinition = {
  schemaVersion: 1 | typeof PANO_PROJECT_SCHEMA_VERSION;
  title?: string;
  initialSceneId?: string;
  scenes: PanoProjectSceneDefinition[];
  /**
   * Optional multi-floor maps. Each floor reuses the single-floor map schema.
   * The legacy top-level `map` remains valid and is the fallback.
   */
  floors?: PanoFloorDefinition[];
  /**
   * Cross-device floating hotspot size compensation for every scene.
   * Omit for the built-in default. `false` disables. An object sets options.
   * Individual hotspots may override with `sizing`.
   */
  hotspotSizing?: HotspotSizing;
  popups?: ProjectPopupDefinition[];
  map?: PanoMapDefinition;
  geoMap?: PanoGeoMapDefinition;
  /** Ordered automatic tour. Omitted projects stay on manual navigation. */
  tour?: PanoTourDefinition;
  /** Optional player chrome. Omitted projects keep the built-in appearance. */
  skin?: PanoPlayerSkin;
  contentStyles?: ProjectContentStyle[];
  player?: PanoPlayerSettings;
  /** Authoring assets retained by editable project packages. */
  assetLibrary?: ProjectAsset[];
};
export type LoadedProjectScene = {
  scene: TileScene | SphereTileScene | SphereScene | VideoScene;
  playback?: PanoPlaybackSettings;
  title?: string;
  floorId?: string;
  zone?: string;
  initialView?: PanoViewerState;
  hotspots: ProjectHotspotDefinition[];
};
export type LoadedPanoProject = {
  title?: string;
  initialSceneId: string;
  scenes: LoadedProjectScene[];
  hotspotSizing?: HotspotSizing;
  popups?: ProjectPopupDefinition[];
  floors?: PanoFloorDefinition[];
  map?: PanoMapDefinition;
  geoMap?: PanoGeoMapDefinition;
  tour?: PanoTourDefinition;
  skin?: PanoPlayerSkin;
  contentStyles?: ProjectContentStyle[];
  player?: PanoPlayerSettings;
};
export type LazyPanoProjectSceneIndex = {
  id: string;
  title?: string;
  floorId?: string;
  zone?: string;
};
export type ProjectSceneQuery = {
  /** Matches scene id or title, case-insensitive. */
  text?: string;
  floorId?: string;
  zone?: string;
  /** Maximum returned rows. Defaults to 50. Zero or negative yields an empty list. */
  limit?: number;
};
export type LoadLazySceneOptions = {
  signal?: AbortSignal;
  /** Foreground loads preempt background prefetch. Defaults to `"foreground"`. */
  priority?: "foreground" | "background";
};
export type LazyPanoProject = {
  title?: string;
  initialSceneId: string;
  sceneIndex: readonly LazyPanoProjectSceneIndex[];
  hotspotSizing?: HotspotSizing;
  popups?: ProjectPopupDefinition[];
  floors?: PanoFloorDefinition[];
  map?: PanoMapDefinition;
  geoMap?: PanoGeoMapDefinition;
  tour?: PanoTourDefinition;
  skin?: PanoPlayerSkin;
  contentStyles?: ProjectContentStyle[];
  player?: PanoPlayerSettings;
  /** Load one scene description. Concurrent callers for the same id share one request. */
  loadScene(id: string, options?: LoadLazySceneOptions): Promise<LoadedProjectScene>;
  /** Return a cached scene without starting a new request. */
  getLoadedScene(id: string): LoadedProjectScene | undefined;
  /** Descriptions currently retained by the loader LRU. */
  cachedSceneCount(): number;
  /**
   * Interactive click targets, including portals. Bad or non-interactive edges are omitted.
   * This reads the project manifest and does not fetch `viewer.json`.
   */
  sceneLinks(sceneId: string): readonly string[];
  /**
   * Prefetch candidates, at most two.
   * `preferredIds` (the route's next step) come first, then click targets, otherwise list neighbors.
   */
  neighborSceneIds(sceneId: string, preferredIds?: readonly string[]): string[];
};
export type LoadPanoProjectOptions = JsonRequestOptions & {
  /** Directory used for project-relative references. Required for object input. */
  baseUrl?: string;
  resolveAssetUrl?: AssetUrlResolver;
  resolvePopupAssetUrl?: PopupAssetUrlResolver;
  /**
   * `"lazy"` returns a project index and loads scene descriptions on demand.
   * Omit or `"eager"` keeps the original all-or-nothing load.
   */
  mode?: "eager" | "lazy";
};

function catalogEntry(
  id: string,
  title?: string,
  floorId?: string,
  zone?: string,
): LazyPanoProjectSceneIndex {
  return {
    id,
    ...(title === undefined ? {} : { title }),
    ...(floorId === undefined ? {} : { floorId }),
    ...(zone === undefined ? {} : { zone }),
  };
}

function assertFloorSpots(
  floorId: string,
  map: PanoMapDefinition,
  sceneFloors: ReadonlyMap<string, string | undefined>,
  field: string,
): void {
  for (const [index, spot] of map.spots.entries()) {
    const owner = sceneFloors.get(spot.sceneId);
    if (owner !== undefined && owner !== floorId) {
      throw new PanoDataError(
        "INVALID_REFERENCE",
        "Floor spot scene belongs to another floor",
        { sceneId: spot.sceneId, field: `${field}.spots[${index}].sceneId` },
      );
    }
  }
}

function parseFloors(
  value: unknown,
  sceneIds: Set<string>,
  sceneFloors: ReadonlyMap<string, string | undefined>,
  options: { draft?: boolean } = {},
): PanoFloorDefinition[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0) {
    if (options.draft && Array.isArray(value)) return undefined;
    throw new Error("floors: expected a nonempty array");
  }
  const ids = new Set<string>();
  const floors: PanoFloorDefinition[] = [];
  for (const [index, entry] of value.entries()) {
    const field = `floors[${index}]`;
    if (!isRecord(entry)) throw new Error(`${field}: expected an object`);
    const id = requiredString(entry.id, `${field}.id`);
    if (ids.has(id)) throw new Error(`${field}.id: duplicate floor ID`);
    ids.add(id);
    const title = entry.title === undefined ? undefined : requiredString(entry.title, `${field}.title`);
    const map = parsePanoMap(entry.map, sceneIds, options);
    if (map) assertFloorSpots(id, map, sceneFloors, `${field}.map`);
    floors.push({
      id,
      ...(title === undefined ? {} : { title }),
      ...(map === undefined ? {} : { map }),
    });
  }
  return floors;
}

function assertSceneFloors(
  scenes: readonly { id: string; floorId?: string }[],
  floors: readonly PanoFloorDefinition[] | undefined,
): void {
  const ids = new Set(floors?.map((floor) => floor.id) ?? []);
  for (const [index, scene] of scenes.entries()) {
    if (scene.floorId === undefined) continue;
    if (!ids.has(scene.floorId)) {
      throw new PanoDataError("INVALID_REFERENCE", "floorId: floor does not exist", {
        sceneId: scene.id,
        field: `scenes[${index}].floorId`,
      });
    }
  }
}

function optionalString(
  record: Record<string, unknown>,
  key: string
): string | undefined {
  return record[key] === undefined
    ? undefined
    : requiredString(record[key], key);
}

function validatePopupTargets(popups: readonly ProjectPopupDefinition[] | undefined, scenes: ReadonlySet<string>, draft?: boolean) {
  if (draft) return;
  for (const popup of popups ?? []) {
    for (const block of popup.blocks) {
      if (block.type === "button" && block.target.kind === "scene" && !scenes.has(block.target.sceneId)) {
        throw new PanoDataError("INVALID_REFERENCE", "Popup button scene does not exist", {
          field: `popups.${popup.id}.${block.id}.target.sceneId`, sceneId: block.target.sceneId,
        });
      }
    }
  }
}

function validateStyleReference(
  { styleId }: { styleId?: string },
  target: ContentStyleTarget,
  field: string,
  styles: readonly ProjectContentStyle[] | undefined,
) {
  if (styleId && !styles?.some((style) => style.id === styleId && style.target === target)) {
    throw new PanoDataError("INVALID_REFERENCE", `Unknown or incompatible content style: ${styleId}`, { field: `${field}.styleId` });
  }
}

function validateSharedStyleReferences(project: Pick<PanoProjectDefinition, "popups" | "map" | "floors" | "geoMap" | "contentStyles">) {
  const { popups, map, floors, geoMap, contentStyles } = project;
  for (const popup of popups ?? []) validateStyleReference(popup, "popup", `popups.${popup.id}`, contentStyles);
  for (const spot of map?.spots ?? []) validateStyleReference(spot, "mapMarker", `map.spots.${spot.id}`, contentStyles);
  for (const spot of geoMap?.spots ?? []) validateStyleReference(spot, "mapMarker", `geoMap.spots.${spot.id}`, contentStyles);
  for (const floor of floors ?? []) {
    for (const spot of floor.map?.spots ?? []) validateStyleReference(spot, "mapMarker", `floors.${floor.id}.map.spots.${spot.id}`, contentStyles);
  }
}

function validateTourHotspotTimes(
  tour: PanoTourDefinition | undefined,
  scenes: readonly { id: string; hotspots?: readonly { id: string }[] }[],
  options: { draft?: boolean; sceneId?: string } = {},
) {
  if (!tour || options.draft) return;
  const known = new Map(scenes.map((scene) => [scene.id, new Set((scene.hotspots ?? []).map((hotspot) => hotspot.id))]));
  for (const [index, step] of tour.steps.entries()) {
    if (options.sceneId && step.sceneId !== options.sceneId) continue;
    const ids = known.get(step.sceneId);
    if (!ids) continue;
    for (const [hotspotIndex, item] of (step.hotspotTimes ?? []).entries()) {
      if (!ids.has(item.hotspotId)) {
        throw new PanoDataError(
          "INVALID_REFERENCE",
          `tour.steps[${index}].hotspotTimes[${hotspotIndex}].hotspotId: hotspot does not exist`,
          { field: `tour.steps[${index}].hotspotTimes[${hotspotIndex}].hotspotId`, sceneId: step.sceneId },
        );
      }
    }
  }
}

function validateSceneReferences(
  scenes: PanoProjectSceneDefinition[],
  popups: ProjectPopupDefinition[] | undefined,
  options: { draft?: boolean } = {},
): void {
  const ids = new Set(scenes.map((scene) => scene.id));
  for (const [index, scene] of scenes.entries()) {
    for (const [i, hotspot] of (scene.hotspots ?? []).entries()) {
      if (hotspot.type === "portal") {
        const target = hotspotAction(hotspot, "click");
        const field = `scenes[${index}].hotspots[${i}].events.click`;
        if (target?.type !== "scene" && (target || !options.draft)) {
          throw new PanoDataError("INVALID_REFERENCE", "Portal requires a target scene", { sceneId: scene.id, field });
        }
        if (target?.type === "scene" && target.sceneId === scene.id) {
          throw new PanoDataError("INVALID_REFERENCE", "Portal target must be a different scene", { sceneId: scene.id, field });
        }
      }
      for (const trigger of projectHotspotTriggers) {
        const action = hotspotAction(hotspot, trigger);
        const field = `scenes[${index}].hotspots[${i}].${hotspot.events?.[trigger] ? `events.${trigger}` : "action"}`;
        assertActionReferences(action, ids, popups, scene.id, field);
      }
    }
  }
}

function parseSceneDefinition(
  entry: unknown,
  index: number,
  ids: Set<string>,
  { draft = false, legacy = false }: { draft?: boolean; legacy?: boolean } = {},
): PanoProjectSceneDefinition {
  let id: string | undefined;
  const field = `scenes[${index}]`;
  try {
    if (!isRecord(entry)) throw new Error("expected a scene object");
    id = requiredString(entry.id, "id");
    if (ids.has(id)) throw new Error("id: duplicate scene ID");
    ids.add(id);
    if (!isRecord(entry.source))
      throw new Error("source: expected an object");
    const src = entry.source;
    const baseUrl = optionalString(src, "baseUrl");
    let source: PanoProjectSceneDefinition["source"];
    if (src.type === "sphere" || src.type === "video") {
      source = { ...parseDirectSceneSource(src), ...(baseUrl === undefined ? {} : { baseUrl }) };
    } else if (src.type !== undefined) {
      throw new Error("source.type: expected sphere or video");
    } else if ((src.viewerUrl !== undefined) === (src.viewerConfig !== undefined)) {
      throw new Error("source: provide exactly one of viewerUrl or viewerConfig");
    } else {
      source = src.viewerUrl !== undefined
        ? { viewerUrl: requiredString(src.viewerUrl, "source.viewerUrl"), baseUrl }
        : { viewerConfig: parseConfig(src.viewerConfig), baseUrl };
    }
    const timeline = parseSceneTimeline(entry.timeline);
    const blurRegions = parseBlurRegions(entry.blurRegions);
    const viewLimits = parseViewLimits(entry.viewLimits);
    const levelCorrection = parseLevelCorrection(entry.levelCorrection);
    const northYaw = entry.northYaw;
    if (northYaw !== undefined && (typeof northYaw !== "number" || !Number.isFinite(northYaw)))
      throw new Error("northYaw: expected a finite number");
    let initialView: Partial<PanoViewerState> | undefined;
    if (entry.initialView !== undefined) {
      if (!isRecord(entry.initialView))
        throw new Error("initialView: expected an object");
      const input = entry.initialView;
      const position = parsePosition(
        { yaw: input.yaw ?? 0, pitch: input.pitch ?? 0 },
        "initialView"
      );
      const fov = input.fov ?? (legacy ? 75 : undefined);
      if (
        fov !== undefined && (typeof fov !== "number" ||
        !Number.isFinite(fov) ||
        fov <= 0 ||
        fov >= 180)
      )
        throw new Error(
          "initialView.fov: expected a number between 0 and 180"
        );
      initialView = { ...position, ...(fov === undefined ? {} : { fov }) };
    }
    const initialHorizontalFov = entry.initialHorizontalFov;
    if (initialHorizontalFov !== undefined && (typeof initialHorizontalFov !== "number" ||
      !Number.isFinite(initialHorizontalFov) || initialHorizontalFov <= 0 || initialHorizontalFov > 360))
      throw new Error("initialHorizontalFov: expected a number from 0 to 360");
    if (entry.containCoverage !== undefined && typeof entry.containCoverage !== "boolean")
      throw new Error("containCoverage: expected a boolean");
    const playback = parsePlaybackSettings(entry.playback, `${field}.playback`, draft);
    const floorId = optionalString(entry, "floorId");
    const zone = optionalString(entry, "zone");
    if (entry.hotspots !== undefined && !Array.isArray(entry.hotspots))
      throw new Error("hotspots: expected an array");
    const hotspotIds = new Set<string>();
    const hotspots = ((entry.hotspots ?? []) as unknown[]).map(
      (hotspot, i) => {
        const result = parseHotspot(
          hotspot,
          id!,
          `${field}.hotspots[${i}]`
        );
        if (hotspotIds.has(result.id))
          throw new Error(`hotspots[${i}].id: duplicate hotspot ID`);
        hotspotIds.add(result.id);
        return result;
      }
    );
    return {
      id,
      title: optionalString(entry, "title"),
      source,
      initialView,
      ...(initialHorizontalFov === undefined ? {} : { initialHorizontalFov }),
      ...(entry.containCoverage === undefined ? {} : { containCoverage: entry.containCoverage }),
      ...(viewLimits === undefined ? {} : { viewLimits }),
      ...(northYaw === undefined ? {} : { northYaw: normalizePanoYaw(northYaw) }),
      ...(levelCorrection === undefined ? {} : { levelCorrection }),
      ...(timeline === undefined ? {} : { timeline }),
      hotspots,
      ...(blurRegions === undefined ? {} : { blurRegions }),
      ...(floorId === undefined ? {} : { floorId }),
      ...(playback === undefined ? {} : { playback }),
      ...(zone === undefined ? {} : { zone }),
    };
  } catch (cause) {
    if (cause instanceof PanoDataError && cause.sceneId) throw cause;
    const detail =
      cause instanceof Error ? cause.message : "Invalid scene";
    throw new PanoDataError(
      cause instanceof PanoDataError ? cause.code : "INVALID_PROJECT",
      `${field}.${detail}`,
      {
        sceneId: id,
        field: `${field}.${
          cause instanceof PanoDataError
            ? `source.viewerConfig.${cause.field ?? ""}`
            : detail.split(":")[0]
        }`,
        cause,
      }
    );
  }
}

/** Authoring can allow empty projects. Drafts also permit unfinished popup titles and media. */
export function parsePanoProject(value: unknown, options: { draft?: boolean; allowEmptyScenes?: boolean } = {}): PanoProjectDefinition {
  if (!isRecord(value))
    throw new PanoDataError("INVALID_PROJECT", "Expected a project object");
  if (value.schemaVersion !== 1 && value.schemaVersion !== PANO_PROJECT_SCHEMA_VERSION)
    throw new PanoDataError(
      "UNSUPPORTED_SCHEMA_VERSION",
      "Unsupported project schemaVersion",
      { field: "schemaVersion" }
    );
  try {
    const popups = parsePopups(value.popups, options.draft);
    if (!Array.isArray(value.scenes) || (!options.draft && !options.allowEmptyScenes && !value.scenes.length))
      throw new Error("scenes: expected a nonempty array");
    const ids = new Set<string>();
    const scenes = value.scenes.map((entry, index) =>
      parseSceneDefinition(entry, index, ids, { draft: options.draft, legacy: value.schemaVersion === 1 })
    );
    const initialSceneId =
      optionalString(value, "initialSceneId") ?? scenes[0]?.id;
    if (initialSceneId !== undefined && !ids.has(initialSceneId))
      throw new PanoDataError(
        "INVALID_REFERENCE",
        "initialSceneId: scene does not exist",
        { field: "initialSceneId" }
      );
    validateSceneReferences(scenes, popups, options);
    validatePopupTargets(popups, ids, options.draft);
    const sceneFloors = new Map(scenes.map((scene) => [scene.id, scene.floorId]));
    const floors = parseFloors(value.floors, ids, sceneFloors, options);
    assertSceneFloors(scenes, floors);
    const map = parsePanoMap(value.map, ids, options);
    const geoMap = parsePanoGeoMap(value.geoMap, ids);
    const hotspotSizing =
      value.hotspotSizing === undefined
        ? undefined
        : parseHotspotSizing(value.hotspotSizing, "hotspotSizing");
    const tour = parsePanoTour(value.tour, scenes.map((scene) => ({
      id: scene.id,
      video: isDirectSceneSource(scene.source) && scene.source.type === "video",
    })));
    validateTourHotspotTimes(tour, scenes, options);
    const skin = parsePlayerSkin(value.skin);
    const contentStyles = parseContentStyles(value.contentStyles);
    validateSharedStyleReferences({ popups, map, geoMap, floors, contentStyles });
    for (const scene of scenes) {
      for (const hotspot of scene.hotspots ?? []) {
        validateStyleReference(hotspot, hotspot.type, `scenes.${scene.id}.hotspots.${hotspot.id}`, contentStyles);
      }
    }
    const player = parsePlayerSettings(value.player, options.draft);
    const assetLibrary = parseProjectAssets(value.assetLibrary);
    return {
      schemaVersion: value.schemaVersion,
      title: optionalString(value, "title"),
      initialSceneId,
      scenes,
      ...(hotspotSizing === undefined ? {} : { hotspotSizing }),
      ...(popups === undefined ? {} : { popups }),
      ...(floors === undefined ? {} : { floors }),
      ...(map === undefined ? {} : { map }),
      ...(geoMap === undefined ? {} : { geoMap }),
      ...(tour === undefined ? {} : { tour }),
      ...(skin === undefined ? {} : { skin }),
      ...(contentStyles === undefined ? {} : { contentStyles }),
      ...(player === undefined ? {} : { player }),
      ...(assetLibrary === undefined ? {} : { assetLibrary }),
    };
  } catch (cause) {
    if (cause instanceof PanoDataError) throw cause;
    const message = cause instanceof Error ? cause.message : "Invalid project";
    throw new PanoDataError("INVALID_PROJECT", message, {
      cause,
      field: message.split(":")[0],
    });
  }
}

type DeferredSceneEntry = {
  id: string;
  title?: string;
  floorId?: string;
  zone?: string;
  index: number;
  raw: Record<string, unknown>;
  legacy: boolean;
};

type ProjectIndex = {
  title?: string;
  initialSceneId: string;
  sceneIndex: LazyPanoProjectSceneIndex[];
  deferred: Map<string, DeferredSceneEntry>;
  sceneIds: Set<string>;
  hotspotSizing?: HotspotSizing;
  popups?: ProjectPopupDefinition[];
  floors?: PanoFloorDefinition[];
  map?: PanoMapDefinition;
  geoMap?: PanoGeoMapDefinition;
  tour?: PanoTourDefinition;
  skin?: PanoPlayerSkin;
  contentStyles?: ProjectContentStyle[];
  player?: PanoPlayerSettings;
};

/** Index-only parse for lazy loading: shared project fields are strict; scene bodies are deferred. */
export function parsePanoProjectIndex(value: unknown): ProjectIndex {
  if (!isRecord(value))
    throw new PanoDataError("INVALID_PROJECT", "Expected a project object");
  if (value.schemaVersion !== 1 && value.schemaVersion !== PANO_PROJECT_SCHEMA_VERSION)
    throw new PanoDataError(
      "UNSUPPORTED_SCHEMA_VERSION",
      "Unsupported project schemaVersion",
      { field: "schemaVersion" }
    );
  try {
    const popups = parsePopups(value.popups);
    if (!Array.isArray(value.scenes) || !value.scenes.length)
      throw new Error("scenes: expected a nonempty array");
    const ids = new Set<string>();
    const deferred = new Map<string, DeferredSceneEntry>();
    const sceneIndex: LazyPanoProjectSceneIndex[] = [];
    for (const [index, entry] of value.scenes.entries()) {
      const field = `scenes[${index}]`;
      if (!isRecord(entry))
        throw new PanoDataError("INVALID_PROJECT", `${field}.expected a scene object`, {
          field,
        });
      const id = requiredString(entry.id, "id");
      if (ids.has(id))
        throw new PanoDataError("INVALID_PROJECT", `${field}.id: duplicate scene ID`, {
          sceneId: id,
          field: `${field}.id`,
        });
      ids.add(id);
      const title =
        entry.title === undefined
          ? undefined
          : typeof entry.title === "string"
            ? entry.title
            : undefined;
      const floorId = optionalString(entry, "floorId");
      const zone = optionalString(entry, "zone");
      sceneIndex.push(catalogEntry(id, title, floorId, zone));
      deferred.set(id, { id, title, floorId, zone, index, raw: entry, legacy: value.schemaVersion === 1 });
    }
    const initialSceneId =
      optionalString(value, "initialSceneId") ?? sceneIndex[0]?.id;
    if (initialSceneId === undefined || !ids.has(initialSceneId))
      throw new PanoDataError(
        "INVALID_REFERENCE",
        "initialSceneId: scene does not exist",
        { field: "initialSceneId" }
      );
    validatePopupTargets(popups, ids);
    const sceneFloors = new Map(sceneIndex.map((scene) => [scene.id, scene.floorId]));
    const floors = parseFloors(value.floors, ids, sceneFloors);
    assertSceneFloors(sceneIndex, floors);
    const map = parsePanoMap(value.map, ids);
    const geoMap = parsePanoGeoMap(value.geoMap, ids);
    const hotspotSizing =
      value.hotspotSizing === undefined
        ? undefined
        : parseHotspotSizing(value.hotspotSizing, "hotspotSizing");
    const tour = parsePanoTour(value.tour, sceneIndex.map((scene) => {
      const rawSource = deferred.get(scene.id)?.raw.source;
      return {
        id: scene.id,
        video: isRecord(rawSource) && rawSource.type === "video",
      };
    }));
    const skin = parsePlayerSkin(value.skin);
    const contentStyles = parseContentStyles(value.contentStyles);
    validateSharedStyleReferences({ popups, map, geoMap, floors, contentStyles });
    const player = parsePlayerSettings(value.player);
    return {
      title: optionalString(value, "title"),
      initialSceneId,
      sceneIndex,
      deferred,
      sceneIds: ids,
      ...(floors === undefined ? {} : { floors }),
      ...(hotspotSizing === undefined ? {} : { hotspotSizing }),
      ...(popups === undefined ? {} : { popups }),
      ...(map === undefined ? {} : { map }),
      ...(geoMap === undefined ? {} : { geoMap }),
      ...(tour === undefined ? {} : { tour }),
      ...(skin === undefined ? {} : { skin }),
      ...(contentStyles === undefined ? {} : { contentStyles }),
      ...(player === undefined ? {} : { player }),
    };
  } catch (cause) {
    if (cause instanceof PanoDataError) throw cause;
    const message = cause instanceof Error ? cause.message : "Invalid project";
    throw new PanoDataError("INVALID_PROJECT", message, {
      cause,
      field: message.split(":")[0],
    });
  }
}

function parseDeferredScene(
  entry: DeferredSceneEntry,
  sceneIds: ReadonlySet<string>,
  popups: ProjectPopupDefinition[] | undefined,
  styles: ProjectContentStyle[] | undefined,
  tour: PanoTourDefinition | undefined,
): PanoProjectSceneDefinition {
  // parseSceneDefinition tracks duplicates within one call; empty set is fine for a single scene.
  const scene = parseSceneDefinition(entry.raw, entry.index, new Set(), { legacy: entry.legacy });
  for (const [i, hotspot] of (scene.hotspots ?? []).entries()) {
    validateStyleReference(hotspot, hotspot.type, `scenes[${entry.index}].hotspots[${i}]`, styles);
    if (hotspot.type === "portal") {
      const target = hotspotAction(hotspot, "click");
      const field = `scenes[${entry.index}].hotspots[${i}].events.click`;
      if (target?.type !== "scene" && target) {
        throw new PanoDataError("INVALID_REFERENCE", "Portal requires a target scene", {
          sceneId: scene.id,
          field,
        });
      }
      if (target?.type !== "scene") {
        throw new PanoDataError("INVALID_REFERENCE", "Portal requires a target scene", {
          sceneId: scene.id,
          field,
        });
      }
      if (target.sceneId === scene.id) {
        throw new PanoDataError("INVALID_REFERENCE", "Portal target must be a different scene", {
          sceneId: scene.id,
          field,
        });
      }
    }
    for (const trigger of projectHotspotTriggers) {
      const action = hotspotAction(hotspot, trigger);
      const field = `scenes[${entry.index}].hotspots[${i}].${hotspot.events?.[trigger] ? `events.${trigger}` : "action"}`;
      assertActionReferences(action, sceneIds, popups, scene.id, field);
    }
  }
  validateTourHotspotTimes(tour, [scene], { sceneId: scene.id });
  return scene;
}

async function materializeProjectScene(
  item: PanoProjectSceneDefinition,
  index: number,
  root: string,
  options: LoadPanoProjectOptions,
  projectFov?: number,
  signal?: AbortSignal,
): Promise<LoadedProjectScene> {
  try {
    const sourceBase =
      item.source.baseUrl === undefined
        ? undefined
        : resolveResource(root, item.source.baseUrl);
    const sceneOptions = {
      id: item.id,
      resolveAssetUrl: options.resolveAssetUrl,
    };
    const scene: SphereScene | VideoScene | TileScene | SphereTileScene = isDirectSceneSource(item.source)
      ? materializeDirectScene(item.id, item.source, root, options.resolveAssetUrl, item.timeline)
      : item.source.viewerUrl !== undefined
        ? await loadSceneFromJson(
            resolveResource(root, item.source.viewerUrl),
            {
              ...sceneOptions,
              baseUrl: sourceBase,
              requestInit: {
                ...options.requestInit,
                signal,
              },
            }
          )
        : sceneFromViewerConfig(item.source.viewerConfig, {
            ...sceneOptions,
            baseUrl: sourceBase ?? root,
          });
    aborted(signal);
    if (!isDirectSceneSource(item.source) && item.timeline !== undefined) scene.timeline = item.timeline;
    if (item.blurRegions !== undefined) scene.blurRegions = item.blurRegions;
    if (item.viewLimits !== undefined) scene.viewLimits = item.viewLimits;
    if (item.northYaw !== undefined) scene.northYaw = item.northYaw;
    if (item.levelCorrection !== undefined) scene.levelCorrection = item.levelCorrection;
    if (item.initialHorizontalFov !== undefined) scene.initialHorizontalFov = item.initialHorizontalFov;
    if (item.containCoverage !== undefined) scene.containCoverage = item.containCoverage;
    return {
      scene,
      title: item.title,
      ...(item.playback ? { playback: resolvePlayerAssets(item.playback, root, options.resolveAssetUrl, item.id) } : {}),
      ...(item.floorId === undefined ? {} : { floorId: item.floorId }),
      ...(item.zone === undefined ? {} : { zone: item.zone }),
      initialView: item.initialView
        ? { yaw: 0, pitch: 0, fov: item.playback?.defaultFov ?? projectFov ?? 75, ...item.initialView }
        : undefined,
      hotspots: item.hotspots!.map((h) =>
        resolveHotspotAssets(h, root, item.id, options.resolveAssetUrl)
      ),
    };
  } catch (cause) {
    const error =
      cause instanceof PanoDataError
        ? cause
        : new PanoDataError(
            "INVALID_CONFIG",
            cause instanceof Error
              ? cause.message
              : "Could not load scene",
            { cause }
          );
    const field = `scenes[${index}].${
      error.field ??
      ("viewerUrl" in item.source && item.source.viewerUrl !== undefined
        ? "source.viewerUrl"
        : "viewerConfig" in item.source
          ? "source.viewerConfig"
          : "source")
    }`;
    throw new PanoDataError(
      error.code,
      `Scene ${item.id}: ${error.message}`,
      { status: error.status, sceneId: item.id, field, cause: error }
    );
  }
}

function resolveFloorAssets(
  floors: readonly PanoFloorDefinition[],
  root: string,
  resolveAssetUrl: LoadPanoProjectOptions["resolveAssetUrl"],
): PanoFloorDefinition[] {
  return floors.map((floor) => ({
    ...floor,
    ...(floor.map === undefined
      ? {}
      : { map: resolvePanoMapAssets(floor.map, root, resolveAssetUrl) }),
  }));
}

function resolveSharedProjectAssets(
  definition: Pick<PanoProjectDefinition, "title" | "initialSceneId" | "hotspotSizing" | "popups" | "floors" | "map" | "geoMap" | "tour" | "skin" | "contentStyles" | "player">,
  root: string,
  options: LoadPanoProjectOptions,
): Omit<LoadedPanoProject, "scenes"> {
  return {
    title: definition.title,
    initialSceneId: definition.initialSceneId!,
    ...(definition.hotspotSizing === undefined
      ? {}
      : { hotspotSizing: definition.hotspotSizing }),
    ...(definition.popups === undefined ? {} : { popups: definition.popups.map((popup) => resolveProjectPopupAssets(popup, root, options.resolvePopupAssetUrl)) }),
    ...(definition.floors === undefined
      ? {}
      : { floors: resolveFloorAssets(definition.floors, root, options.resolveAssetUrl) }),
    ...(definition.geoMap === undefined ? {} : {
      geoMap: resolvePanoGeoMapAssets(definition.geoMap, root, options.resolveAssetUrl),
    }),
    ...(definition.map === undefined
      ? {}
      : {
          map: resolvePanoMapAssets(
            definition.map,
            root,
            options.resolveAssetUrl,
          ),
        }),
    ...(definition.tour === undefined ? {} : { tour: definition.tour }),
    ...(definition.skin === undefined ? {} : { skin: definition.skin }),
    ...(definition.contentStyles === undefined ? {} : { contentStyles: definition.contentStyles }),
    ...(definition.player ? { player: resolvePlayerAssets(definition.player, root, options.resolveAssetUrl) } : {}),
  };
}

function assertLeafReference(
  leaf: ReturnType<typeof hotspotLeafActions>[number],
  sceneIds: ReadonlySet<string>,
  popups: ProjectPopupDefinition[] | undefined,
  sceneId: string,
  field: string,
): void {
  if (leaf.type === "popup" && !popups?.some((popup) => popup.id === leaf.popupId)) {
    throw new PanoDataError("INVALID_REFERENCE", "Hotspot target popup does not exist", {
      sceneId,
      field: `${field}.popupId`,
    });
  }
  if (leaf.type === "scene" && !sceneIds.has(leaf.sceneId)) {
    throw new PanoDataError("INVALID_REFERENCE", "Hotspot target scene does not exist", {
      sceneId,
      field: `${field}.sceneId`,
    });
  }
}

function assertActionReferences(
  action: ReturnType<typeof hotspotAction>,
  sceneIds: ReadonlySet<string>,
  popups: ProjectPopupDefinition[] | undefined,
  sceneId: string,
  field: string,
): void {
  if (!action) return;
  if (action.type !== "branch") {
    assertLeafReference(action, sceneIds, popups, sceneId, field);
    return;
  }
  if (action.when.type === "sceneVisited" && !sceneIds.has(action.when.sceneId)) {
    throw new PanoDataError("INVALID_REFERENCE", "Hotspot condition scene does not exist", {
      sceneId,
      field: `${field}.when.sceneId`,
    });
  }
  assertLeafReference(action.then, sceneIds, popups, sceneId, `${field}.then`);
  if (action.else) assertLeafReference(action.else, sceneIds, popups, sceneId, `${field}.else`);
}

async function readProjectSource(
  source: string | PanoProjectDefinition | Record<string, unknown>,
  options: LoadPanoProjectOptions,
): Promise<{ value: unknown; baseUrl: string }> {
  aborted(options.requestInit?.signal);
  if (typeof source === "string") {
    const response = await readJson(documentUrl(source), options);
    return {
      value: response.value,
      baseUrl: options.baseUrl ?? new URL(".", response.url).href,
    };
  }
  if (!options.baseUrl)
    throw new PanoDataError(
      "INVALID_OPTIONS",
      "baseUrl is required for project object input"
    );
  return { value: source, baseUrl: options.baseUrl };
}

function loadedClickTargets(
  hotspots: readonly ProjectHotspotDefinition[],
  sceneId: string,
  sceneIds: ReadonlySet<string>,
): string[] {
  return clickSceneTargets({ hotspots }, sceneId, sceneIds);
}

function sequentialNeighborIds(
  sceneIndex: readonly LazyPanoProjectSceneIndex[],
  sceneId: string,
): string[] {
  const index = sceneIndex.findIndex((entry) => entry.id === sceneId);
  if (index < 0) return [];
  const result: string[] = [];
  if (index > 0) result.push(sceneIndex[index - 1]!.id);
  if (index < sceneIndex.length - 1) result.push(sceneIndex[index + 1]!.id);
  return result.slice(0, 2);
}

function createLazyProject(
  index: ProjectIndex,
  root: string,
  options: LoadPanoProjectOptions,
): LazyPanoProject {
  const shared = resolveSharedProjectAssets(index, root, options);
  return mountLazyProject(shared, index, options, (entry, signal) => {
    const deferred = index.deferred.get(entry.id);
    if (!deferred) {
      return Promise.reject(new PanoDataError("INVALID_REFERENCE", `Scene does not exist: ${entry.id}`, {
        sceneId: entry.id,
        field: "sceneId",
      }));
    }
    const definition = parseDeferredScene(deferred, index.sceneIds, index.popups, index.contentStyles, index.tour);
    return materializeProjectScene(definition, deferred.index, root, options, index.player?.defaultFov, signal);
  });
}

export async function loadPanoProject(
  source: string | PanoProjectDefinition,
  options: LoadPanoProjectOptions & { mode: "lazy" },
): Promise<LazyPanoProject>;
export async function loadPanoProject(
  source: string | PanoProjectDefinition,
  options?: LoadPanoProjectOptions & { mode?: "eager" },
): Promise<LoadedPanoProject>;
export async function loadPanoProject(
  source: string | PanoProjectDefinition,
  options: LoadPanoProjectOptions,
): Promise<LoadedPanoProject | LazyPanoProject>;
export async function loadPanoProject(
  source: string | PanoProjectDefinition,
  options: LoadPanoProjectOptions = {},
): Promise<LoadedPanoProject | LazyPanoProject> {
  const { value, baseUrl } = await readProjectSource(source, options);
  const root = directoryUrl(documentUrl(baseUrl));

  if (options.mode === "lazy") {
    const index = parsePanoProjectIndex(value);
    return createLazyProject(index, root, options);
  }

  const definition = parsePanoProject(value);
  const controller = new AbortController();
  const signal = options.requestInit?.signal;
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  const scenes: LoadedProjectScene[] = new Array(definition.scenes.length);
  let next = 0;
  let failure: PanoDataError | undefined;
  async function worker() {
    while (next < definition.scenes.length && !controller.signal.aborted) {
      const index = next++;
      const item = definition.scenes[index]!;
      try {
        scenes[index] = await materializeProjectScene(
          item,
          index,
          root,
          options,
          definition.player?.defaultFov,
          controller.signal,
        );
      } catch (cause) {
        if (!failure) {
          failure =
            cause instanceof PanoDataError
              ? cause
              : new PanoDataError(
                  "INVALID_CONFIG",
                  cause instanceof Error
                    ? cause.message
                    : "Could not load scene",
                  { cause }
                );
        }
        controller.abort();
      }
    }
  }
  try {
    aborted(signal);
    await Promise.all(
      Array.from({ length: Math.min(4, scenes.length) }, worker)
    );
    aborted(signal);
    if (failure) throw failure;
    return {
      ...resolveSharedProjectAssets(definition, root, options),
      scenes,
    };
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

export function isLazyPanoProject(
  project: LoadedPanoProject | LazyPanoProject,
): project is LazyPanoProject {
  return "sceneIndex" in project && typeof (project as LazyPanoProject).loadScene === "function";
}

/** Route step first, then click targets, otherwise list neighbors. At most two ids. */
export function projectNeighborSceneIds(
  project: LoadedPanoProject | LazyPanoProject,
  sceneId: string,
  preferredIds: readonly string[] = [],
): string[] {
  if (isLazyPanoProject(project)) return project.neighborSceneIds(sceneId, preferredIds);
  const ids = new Set(project.scenes.map((entry) => entry.scene.id));
  const index = project.scenes.map((entry) => catalogEntry(
    entry.scene.id,
    entry.title,
    entry.floorId,
    entry.zone,
  ));
  const entry = project.scenes.find((scene) => scene.scene.id === sceneId);
  const linked = entry ? loadedClickTargets(entry.hotspots, sceneId, ids) : [];
  const preferred = preferredIds.filter((id) => ids.has(id));
  return selectPrefetchSceneIds(sceneId, preferred, linked, sequentialNeighborIds(index, sceneId));
}
