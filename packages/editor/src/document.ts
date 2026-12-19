import {
  actionCopyIssue,
  actionReferencesPopup,
  actionReferencesScene,
  actionWithoutPopup,
  actionWithoutScene,
  hotspotAction,
  projectHotspotTriggers,
  retargetActionScenes,
  setHotspotAction,
  type ProjectHotspotAction,
} from "@ericchen1990/pano-view/data";
import { mapCursorAssets } from "../../../shared/cursor-assets";
import {
  parsePanoProject,
  isPopupMediaBlock,
  PLAYER_ASSET_FIELDS,
  PANO_PROJECT_SCHEMA_VERSION,
  type PanoProjectDefinition,
  type PanoProjectSceneDefinition,
  type ProjectHotspotDefinition,
} from "@ericchen1990/pano-view/data";
import {
  validateHotspotCorners,
  validatePolygonVertices,
  validatePolylineVertices,
  DEFAULT_HOTSPOT_TOOLTIP_OFFSET,
  type HotspotCorners,
  type HotspotPosition,
  type PanoViewerState,
} from "@ericchen1990/pano-view";
import { translator, type Translate } from "./i18n";

export const emptyProject = (): PanoProjectDefinition => ({
  schemaVersion: PANO_PROJECT_SCHEMA_VERSION,
  scenes: [],
});
export const newId = () => crypto.randomUUID();

export function sceneStartingView(scene?: PanoProjectSceneDefinition): PanoViewerState {
  return { yaw: 0, pitch: 0, fov: 75, ...scene?.initialView };
}

/** Keep empty authoring documents separate from the viewer's nonempty-project requirement. */
export function readDocument(value: unknown): PanoProjectDefinition {
  const empty = value && typeof value === "object" && "scenes" in value && Array.isArray(value.scenes) && value.scenes.length === 0;
  const input = empty ? { ...value, title: "title" in value && typeof value.title === "string" && value.title.trim() ? value.title : undefined } : value;
  const parsed = parsePanoProject(input, { draft: true });
  parsed.schemaVersion = PANO_PROJECT_SCHEMA_VERSION;
  if (parsed.title === undefined) delete parsed.title;
  if (parsed.initialSceneId === undefined) delete parsed.initialSceneId;
  return parsed;
}

export type HotspotGeometryPatch = {
  position?: HotspotPosition;
  vertices?: HotspotPosition[];
  corners?: HotspotCorners;
  width?: number;
  height?: number;
  rotation?: number;
};

export function geometryIssue(
  hotspot: ProjectHotspotDefinition,
): string | undefined {
  if ((hotspot.type === "image" || hotspot.type === "video") && hotspot.corners && !validateHotspotCorners(hotspot.corners))
    return "Corners must form a convex, clockwise quadrilateral";
  if (hotspot.type === "polygon")
    return validatePolygonVertices(hotspot.vertices)[0]?.message;
  if (hotspot.type === "polyline")
    return validatePolylineVertices(hotspot.vertices)[0]?.message;
}

export function exportDocument(
  project: PanoProjectDefinition,
  options: { allowEmptyScenes?: boolean } = {},
): string {
  const parsed = parsePanoProject(project, options);
  function check(value: unknown, field: string) {
    if (
      typeof value === "string" &&
      /^(blob:|file:|[a-z]:\\|https:\/\/pano-editor\.invalid(?:\/|$))/i.test(
        value,
      )
    )
      throw new Error(
        `${field}: temporary or local machine URLs cannot be exported`,
      );
    if (Array.isArray(value))
      value.forEach((item, i) => check(item, `${field}[${i}]`));
    else if (value && typeof value === "object")
      Object.entries(value).forEach(([key, item]) =>
        check(item, `${field}.${key}`),
      );
  }
  // Text and labels can contain arbitrary prose; only resource fields are checked.
  for (const field of PLAYER_ASSET_FIELDS) check(parsed.player?.[field], `player.${field}`);
  for (const scene of parsed.scenes) {
    check(scene.playback?.audio, `scenes.${scene.id}.playback.audio`);
    check(scene.source, `scenes.${scene.id}.source`);
    for (const hotspot of scene.hotspots ?? []) {
      const issue = geometryIssue(hotspot);
      if (issue) throw new Error(`${scene.id}/${hotspot.id}: ${issue}`);
      for (const field of ["src", "poster", "icon", "playingIcon"] as const) {
        if (field in hotspot)
          check(
            hotspot[field as keyof typeof hotspot],
            `${hotspot.id}.${field}`,
          );
      }
      if (hotspot.cursor) mapCursorAssets(hotspot.cursor, (path) => { check(path, `${hotspot.id}.cursor`); return path; });
      if (hotspot.tooltipAppearance?.background) mapCursorAssets(hotspot.tooltipAppearance.background, path => { check(path, `${hotspot.id}.tooltipAppearance.background`); return path; });
      if (hotspot.type === "graphic" && hotspot.graphic.kind === "svg")
        check(hotspot.graphic.src, `${hotspot.id}.graphic.src`);
      if (hotspot.type === "portal")
        check(hotspot.frame?.src, `${hotspot.id}.frame.src`);
      if (typeof hotspot.tooltip === "object")
        check(hotspot.tooltip.image, `${hotspot.id}.tooltip.image`);
    }
  }
  for (const asset of parsed.assetLibrary ?? []) check(asset.path, `assetLibrary.${asset.id}.path`);
  for (const popup of parsed.popups ?? []) {
    for (const block of popup.blocks) {
      if (isPopupMediaBlock(block)) check(block.src, `popups.${popup.id}.${block.id}.src`);
      if (block.type === "video" && block.poster) check(block.poster, `popups.${popup.id}.${block.id}.poster`);
      if (block.type === "gallery") block.images.forEach((image, index) => check(image.src, `popups.${popup.id}.${block.id}.images[${index}]`));
    }
  }
  for (const [path, map] of [
    ["map", parsed.map] as const,
    ...(parsed.floors ?? []).map((floor) => [`floors.${floor.id}.map`, floor.map] as const),
  ]) {
    if (!map) continue;
    check(map.image, `${path}.image`);
    for (const spot of map.spots) {
      if (spot.icon) check(spot.icon, `${path}.spots.${spot.id}.icon`);
    }
  }
  for (const spot of parsed.geoMap?.spots ?? []) {
    if (spot.icon) check(spot.icon, `geoMap.spots.${spot.id}.icon`);
  }
  return JSON.stringify({ ...parsed, schemaVersion: PANO_PROJECT_SCHEMA_VERSION }, null, 2) + "\n";
}

export function removeScene(
  project: PanoProjectDefinition,
  id: string,
): PanoProjectDefinition {
  const scenes = project.scenes
    .filter((scene) => scene.id !== id)
    .map((scene) => ({
      ...scene,
      hotspots: scene.hotspots?.map((hotspot) => stripSceneReference(hotspot, id)),
    }));
  const map = project.map
    ? {
        ...project.map,
        spots: project.map.spots.filter((spot) => spot.sceneId !== id),
      }
    : undefined;
  const next: PanoProjectDefinition = {
    ...project,
    scenes,
    ...(project.popups ? { popups: project.popups.map((popup) => ({
      ...popup, blocks: popup.blocks.filter((block) => block.type !== "button" || block.target.kind !== "scene" || block.target.sceneId !== id),
    })) } : {}),
    initialSceneId:
      project.initialSceneId === id ? scenes[0]?.id : project.initialSceneId,
    ...(map === undefined ? {} : { map }),
    ...(project.floors === undefined ? {} : { floors: project.floors.map((floor) => floor.map ? {
      ...floor, map: { ...floor.map, spots: floor.map.spots.filter((spot) => spot.sceneId !== id) },
    } : floor) }),
    ...(project.geoMap === undefined ? {} : {
      geoMap: { ...project.geoMap, spots: project.geoMap.spots.filter((spot) => spot.sceneId !== id) },
    }),
  };
  if (project.tour) {
    const steps = project.tour.steps.filter((step) => step.sceneId !== id);
    if (steps.length) next.tour = { steps };
    else delete next.tour;
  }
  return next;
}

function replaceAction(
  hotspot: ProjectHotspotDefinition,
  current: ProjectHotspotAction | undefined,
  next: ProjectHotspotAction | undefined,
  legacy: boolean,
): ProjectHotspotDefinition {
  if (next === current) return hotspot;
  if (!legacy) return setHotspotAction(hotspot, "click", next);
  const copy = { ...hotspot };
  if (next) copy.action = next;
  else delete copy.action;
  return copy;
}

function stripSceneReference(hotspot: ProjectHotspotDefinition, sceneId: string): ProjectHotspotDefinition {
  let next = hotspot;
  for (const trigger of projectHotspotTriggers) {
    const action = hotspotAction(next, trigger);
    const stripped = actionWithoutScene(action, sceneId);
    if (stripped !== action) next = setHotspotAction(next, trigger, stripped);
  }
  if (next.action && actionReferencesScene(next.action, sceneId)) {
    next = replaceAction(next, next.action, actionWithoutScene(next.action, sceneId), true);
  }
  return next;
}

function stripPopupReference(hotspot: ProjectHotspotDefinition, popupId: string): ProjectHotspotDefinition {
  let next = hotspot;
  for (const trigger of projectHotspotTriggers) {
    const action = hotspotAction(next, trigger);
    const stripped = actionWithoutPopup(action, popupId);
    if (stripped !== action) next = setHotspotAction(next, trigger, stripped);
  }
  if (next.action && actionReferencesPopup(next.action, popupId)) {
    next = replaceAction(next, next.action, actionWithoutPopup(next.action, popupId), true);
  }
  return next;
}

export type HotspotKind = ProjectHotspotDefinition["type"];
export function moveScene(
  project: PanoProjectDefinition,
  id: string,
  beforeId?: string,
): PanoProjectDefinition {
  const sourceIndex = project.scenes.findIndex((scene) => scene.id === id);
  if (sourceIndex < 0 || beforeId === id) return project;
  const scenes = project.scenes.filter((scene) => scene.id !== id);
  const targetIndex = beforeId === undefined
    ? scenes.length
    : scenes.findIndex((scene) => scene.id === beforeId);
  if (targetIndex < 0 || targetIndex === sourceIndex) return project;
  scenes.splice(targetIndex, 0, project.scenes[sourceIndex]!);
  return { ...project, scenes };
}

export const hotspotKinds: HotspotKind[] = [
  "graphic",
  "text",
  "image",
  "sequence",
  "video",
  "audio",
  "iframe",
  "callout",
  "polygon",
  "polyline",
  "portal",
];

export function createHotspot(
  kind: HotspotKind,
  position: HotspotPosition,
  src = "",
  options: { hotspots?: ProjectHotspotDefinition[]; t?: Translate } = {},
): ProjectHotspotDefinition {
  const t = options.t ?? translator("en");
  const typeName = t(kind);
  const name = typeName.charAt(0).toUpperCase() + typeName.slice(1);
  const names = new Set(options.hotspots?.map((hotspot) => hotspot.label));
  let index = 1;
  while (names.has(`${name} ${index}`)) index += 1;
  const label = `${name} ${index}`;
  const metadata = {
    id: newId(),
    label,
    ...(kind === "text" || kind === "callout" ? {} : { tooltip: label }),
    ...(kind === "callout"
      ? {}
      : {
          tooltipTrigger: "always" as const,
          tooltipPlacement: "top" as const,
          tooltipOffset: DEFAULT_HOTSPOT_TOOLTIP_OFFSET,
        }),
  };
  const common = { ...metadata, position, width: 12, height: 12 };
  switch (kind) {
    case "portal":
      return { ...common, type: kind, width: 10, height: 16 };
    case "graphic":
      return {
        ...common,
        type: kind,
        graphic: {
          kind: "arrow",
          fill: "#df6b42",
          stroke: "#ffffff",
          strokeWidth: 5,
        },
      };
    case "text":
      return {
        ...common,
        type: kind,
        text: t("Text"),
        width: 30,
        height: 10,
        fontSize: 32,
        color: "#ffffff",
      };
    case "image":
      return { ...common, type: kind, src };
    case "sequence":
      return { ...common, type: kind, src, frameCount: 1, fps: 12, loop: true };
    case "video":
      return { ...common, type: kind, src, muted: false, loop: false };
    case "audio":
      return { ...common, type: kind, src, marker: true, volume: 1 };
    case "iframe":
      return {
        ...common,
        type: kind,
        src,
        title: "Content",
        sandbox: "",
        pointerPolicy: "hotspot",
      };
    case "callout":
      return {
        ...common,
        type: kind,
        width: 3.2,
        height: 3.2,
        content: { title: label, text: t("Callout description") },
        trigger: "hover" as const,
        line: { angle: 45, length: 96, color: "#ffffff", width: 2 },
        marker: { color: "#ffffff" },
        appearance: { background: "rgba(16, 20, 24, 0.86)" },
      };
    case "polygon":
      return {
        ...metadata,
        type: kind,
        vertices: [],
        fill: "#df6b42",
        fillOpacity: 0.3,
        stroke: "#ffffff",
        strokeWidth: 2,
      };
    case "polyline":
      return {
        ...metadata,
        type: kind,
        vertices: [],
        stroke: "#75cbd3",
        strokeWidth: 2,
      };
  }
}

export function popupReferences(project: PanoProjectDefinition, popupId: string) {
  return project.scenes.flatMap(scene => (scene.hotspots ?? []).flatMap(hotspot => projectHotspotTriggers.flatMap(trigger => {
    const action = hotspotAction(hotspot, trigger);
    return actionReferencesPopup(action, popupId) ? [{ sceneId: scene.id, hotspotId: hotspot.id, trigger, label: `${scene.title ?? scene.id} / ${hotspot.label || hotspot.id} / ${trigger}` }] : [];
  })));
}
function finitePatch(
  patch: Partial<Record<"yaw" | "pitch" | "fov", number>>,
): Partial<Record<"yaw" | "pitch" | "fov", number>> {
  const next: Partial<Record<"yaw" | "pitch" | "fov", number>> = {};
  for (const key of ["yaw", "pitch", "fov"] as const) {
    const value = patch[key];
    if (typeof value === "number" && Number.isFinite(value)) next[key] = value;
  }
  return next;
}

/** Change only the supplied initial-view fields on the selected scenes. */
export function patchSceneViews(
  project: PanoProjectDefinition,
  ids: readonly string[],
  patch: Partial<Record<"yaw" | "pitch" | "fov", number>>,
): PanoProjectDefinition {
  const selected = new Set(ids);
  const view = finitePatch(patch);
  if (!selected.size || !Object.keys(view).length) return project;
  let changed = false;
  const scenes = project.scenes.map((scene) => {
    if (!selected.has(scene.id)) return scene;
    const current = scene.initialView ?? {};
    if ((["yaw", "pitch", "fov"] as const).every((key) => view[key] === undefined || current[key] === view[key]))
      return scene;
    changed = true;
    return { ...scene, initialView: { ...current, ...view } };
  });
  return changed ? { ...project, scenes } : project;
}

function titled(title: string, suffix: string, used: Set<string>): string {
  const first = `${title}${suffix}`;
  if (!used.has(first)) return first;
  let index = 2;
  while (used.has(`${first} ${index}`)) index += 1;
  return `${first} ${index}`;
}

function remapCopiedHotspot(
  hotspot: ProjectHotspotDefinition,
  hotspotIds: ReadonlyMap<string, string>,
  sceneIds: ReadonlyMap<string, string>,
): ProjectHotspotDefinition {
  const next = structuredClone(hotspot);
  const id = hotspotIds.get(hotspot.id);
  if (id) next.id = id;
  if (next.action) next.action = retargetActionScenes(next.action, sceneIds);
  if (next.events) {
    const events = { ...next.events };
    for (const trigger of projectHotspotTriggers) {
      const action = events[trigger];
      if (action) events[trigger] = retargetActionScenes(action, sceneIds);
    }
    next.events = events;
  }
  return next;
}

/**
 * Append copies of the selected scenes.
 * Links between copied scenes follow the copies. Links outside the selection,
 * shared popups, and asset paths stay as they are. Map spots, the initial
 * scene, and tour order are left unchanged.
 */
export function duplicateScenes(
  project: PanoProjectDefinition,
  ids: readonly string[],
  options: { createId?: () => string; suffix?: string } = {},
): PanoProjectDefinition {
  const selected = project.scenes.filter((scene) => ids.includes(scene.id));
  if (!selected.length) return project;
  const createId = options.createId ?? newId;
  const suffix = options.suffix ?? " copy";
  const sceneIds = new Map(selected.map((scene) => [scene.id, createId()]));
  const used = new Set(project.scenes.flatMap((scene) => scene.title ? [scene.title] : []));
  const copies = selected.map((scene) => {
    const hotspotIds = new Map((scene.hotspots ?? []).map((hotspot) => [hotspot.id, createId()]));
    const copy = structuredClone(scene);
    copy.id = sceneIds.get(scene.id)!;
    if (copy.title) {
      copy.title = titled(copy.title, suffix, used);
      used.add(copy.title);
    }
    copy.hotspots = copy.hotspots?.map((hotspot) => remapCopiedHotspot(hotspot, hotspotIds, sceneIds));
    return copy;
  });
  return { ...project, scenes: [...project.scenes, ...copies] };
}

function effectiveFlag(value: boolean | undefined): boolean {
  return value !== false;
}

/** Set visibility or interactivity on selected hotspots in one scene. */
export function patchHotspots(
  project: PanoProjectDefinition,
  sceneId: string,
  ids: readonly string[],
  patch: { visible?: boolean; interactive?: boolean },
): PanoProjectDefinition {
  const selected = new Set(ids);
  if (!selected.size || (patch.visible === undefined && patch.interactive === undefined)) return project;
  let changed = false;
  const scenes = project.scenes.map((scene) => {
    if (scene.id !== sceneId || !scene.hotspots) return scene;
    const hotspots = scene.hotspots.map((hotspot) => {
      if (!selected.has(hotspot.id) || hotspot.locked) return hotspot;
      const next = { ...hotspot };
      if (patch.visible !== undefined && effectiveFlag(hotspot.visible) !== patch.visible) {
        next.visible = patch.visible;
        changed = true;
      }
      if (patch.interactive !== undefined && effectiveFlag(hotspot.interactive) !== patch.interactive) {
        next.interactive = patch.interactive;
        changed = true;
      }
      return next;
    });
    return changed ? { ...scene, hotspots } : scene;
  });
  return changed ? { ...project, scenes } : project;
}

export type HotspotCopySkip = {
  hotspotId: string;
  targetSceneId: string;
  reason: "self-link" | "missing-scene" | "missing-popup";
};

function hotspotCopyIssue(
  hotspot: ProjectHotspotDefinition,
  targetSceneId: string,
  sceneIds: ReadonlySet<string>,
  popupIds: ReadonlySet<string>,
): HotspotCopySkip["reason"] | undefined {
  for (const trigger of projectHotspotTriggers) {
    const reason = actionCopyIssue(hotspotAction(hotspot, trigger), targetSceneId, sceneIds, popupIds);
    if (reason) return reason;
  }
  return undefined;
}

/** Describe copies that can be applied and the hotspot/scene pairs that cannot. */
export function reviewHotspotCopies(
  project: PanoProjectDefinition,
  sceneId: string,
  hotspotIds: readonly string[],
  targetSceneIds: readonly string[],
): { applicable: { hotspotId: string; targetSceneId: string }[]; skipped: HotspotCopySkip[] } {
  const source = project.scenes.find((scene) => scene.id === sceneId);
  const hotspots = source?.hotspots?.filter((hotspot) => hotspotIds.includes(hotspot.id)) ?? [];
  const targets = project.scenes.filter((scene) => targetSceneIds.includes(scene.id));
  const sceneIds = new Set(project.scenes.map((scene) => scene.id));
  const popupIds = new Set(project.popups?.map((popup) => popup.id) ?? []);
  const applicable: { hotspotId: string; targetSceneId: string }[] = [];
  const skipped: HotspotCopySkip[] = [];
  for (const target of targets) {
    for (const hotspot of hotspots) {
      const reason = hotspotCopyIssue(hotspot, target.id, sceneIds, popupIds);
      if (reason) skipped.push({ hotspotId: hotspot.id, targetSceneId: target.id, reason });
      else applicable.push({ hotspotId: hotspot.id, targetSceneId: target.id });
    }
  }
  return { applicable, skipped };
}

/** Copy hotspots onto the target scenes, skipping self-links and broken references. */
export function copyHotspots(
  project: PanoProjectDefinition,
  sceneId: string,
  hotspotIds: readonly string[],
  targetSceneIds: readonly string[],
  options: { createId?: () => string } = {},
): { project: PanoProjectDefinition; skipped: HotspotCopySkip[]; applied: number } {
  const review = reviewHotspotCopies(project, sceneId, hotspotIds, targetSceneIds);
  if (!review.applicable.length) return { project, skipped: review.skipped, applied: 0 };
  const createId = options.createId ?? newId;
  const source = project.scenes.find((scene) => scene.id === sceneId);
  const byId = new Map(source?.hotspots?.map((hotspot) => [hotspot.id, hotspot]) ?? []);
  const additions = new Map<string, ProjectHotspotDefinition[]>();
  for (const copy of review.applicable) {
    const hotspot = byId.get(copy.hotspotId);
    if (!hotspot) continue;
    const next = structuredClone(hotspot);
    next.id = createId();
    const list = additions.get(copy.targetSceneId) ?? [];
    list.push(next);
    additions.set(copy.targetSceneId, list);
  }
  return {
    project: {
      ...project,
      scenes: project.scenes.map((scene) => {
        const extra = additions.get(scene.id);
        return extra ? { ...scene, hotspots: [...(scene.hotspots ?? []), ...extra] } : scene;
      }),
    },
    skipped: review.skipped,
    applied: review.applicable.length,
  };
}

export function removePopup(project: PanoProjectDefinition, popupId: string): PanoProjectDefinition {
  return {
    ...project,
    popups: project.popups?.filter((popup) => popup.id !== popupId),
    scenes: project.scenes.map((scene) => ({
      ...scene,
      hotspots: scene.hotspots?.map((hotspot) => stripPopupReference(hotspot, popupId)),
    })),
  };
}
