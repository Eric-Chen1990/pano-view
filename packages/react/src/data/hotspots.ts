import { parseStyleBinding, type ContentStyleBinding } from "./content-styles";
import { parseHotspotChromaKey } from "../../../../shared/chroma-key";
import { mapCursorAssets } from "../../../../shared/cursor-assets";
import type { HotspotSizing, HotspotSizingOptions } from "../../../../shared/hotspot-rendering";
import { isRecord, requiredString } from "../../../../shared/viewer-config";
import type { HotspotDefinition } from "../hotspot/definitions";
import type { PanoHotspotTimeRange } from "../tour/timeline";
import { parseHotspotTimeRange } from "../tour/timeline";
import type { PanoViewerState } from "../types";
import { validateHotspotCorners } from "../hotspot/corner-geometry";
import type { HotspotCorners, HotspotPosition } from "../hotspot/types";
import { PanoDataError } from "./errors";
import { mapResource, resolveResource, type AssetUrlResolver } from "./viewer";

export type { HotspotSizing, HotspotSizingOptions };

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };
export const projectHotspotTriggers = ["click", "pointerenter", "pointerleave"] as const;
export type ProjectHotspotTrigger = typeof projectHotspotTriggers[number];
export type ProjectCustomHotspotAction = { type: "custom"; actionId: string; params?: JsonObject };
export function hotspotAction(hotspot: ProjectHotspotDefinition, trigger: ProjectHotspotTrigger) {
  return hotspot.events?.[trigger] ?? (trigger === "click" ? hotspot.action : undefined);
}
export function setHotspotAction(hotspot: ProjectHotspotDefinition, trigger: ProjectHotspotTrigger, action?: ProjectHotspotAction): ProjectHotspotDefinition {
  const events = { ...hotspot.events };
  const next: ProjectHotspotDefinition = { ...hotspot, events };
  if (trigger === "click") delete next.action;
  if (action) events[trigger] = action;
  else delete events[trigger];
  if (!Object.keys(events).length) delete next.events;
  return next;
}
function jsonValue(value: unknown, seen = new Set<object>()): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "object" || !value || seen.has(value)) throw new Error("params: expected JSON data");
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new Error("params: expected JSON data");
  seen.add(value);
  const result: JsonValue = Array.isArray(value) ? value.map(item => jsonValue(item, seen)) : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jsonValue(item, seen)]));
  seen.delete(value);
  return result;
}
function parseLeaf(action: unknown, field: string): ProjectHotspotLeafAction {
  if (!isRecord(action)) throw new Error(`${field}: expected an object`);
  if (action.type === "branch") throw new Error(`${field}: nested conditions are not supported`);
  if (action.type === "scene") return { type: "scene", sceneId: requiredString(action.sceneId, `${field}.sceneId`) };
  if (action.type === "popup") return { type: "popup", popupId: requiredString(action.popupId, `${field}.popupId`) };
  if (action.type === "custom") {
    if (action.params !== undefined && (!isRecord(action.params) || Array.isArray(action.params))) throw new Error(`${field}.params: expected an object`);
    return { type: "custom", actionId: requiredString(action.actionId, `${field}.actionId`), ...(action.params === undefined ? {} : { params: jsonValue(action.params) as JsonObject }) };
  }
  if (action.type === "view") {
    const view = parseView(action.view, `${field}.view`);
    const duration = action.duration === undefined ? undefined : finite(action.duration, `${field}.duration`);
    if (duration !== undefined && duration < 0) throw new Error(`${field}.duration: expected a nonnegative number`);
    return { type: "view", view, ...(duration === undefined ? {} : { duration }) };
  }
  throw new Error(`${field}.type: unsupported action`);
}

function parseCondition(value: unknown, field: string): ProjectHotspotCondition {
  if (!isRecord(value)) throw new Error(`${field}: expected an object`);
  if (value.type === "sceneVisited") return { type: "sceneVisited", sceneId: requiredString(value.sceneId, `${field}.sceneId`) };
  if (value.type === "tourPlaying") return { type: "tourPlaying" };
  throw new Error(`${field}.type: unsupported condition`);
}

function parseAction(action: unknown): ProjectHotspotAction {
  if (!isRecord(action)) throw new Error("action: expected an object");
  if (action.type !== "branch") return parseLeaf(action, "action");
  const otherwise = action.else === undefined ? undefined : parseLeaf(action.else, "action.else");
  return {
    type: "branch",
    when: parseCondition(action.when, "action.when"),
    then: parseLeaf(action.then, "action.then"),
    ...(otherwise === undefined ? {} : { else: otherwise }),
  };
}

export type ProjectHotspotLeafAction =
  | ProjectCustomHotspotAction
  | { type: "scene"; sceneId: string }
  | { type: "view"; view: PanoViewerState; duration?: number }
  | { type: "popup"; popupId: string };

export type ProjectHotspotCondition =
  | { type: "sceneVisited"; sceneId: string }
  | { type: "tourPlaying" };

/** One condition with a required result and an optional alternative. Nesting is rejected. */
export type ProjectHotspotBranchAction = {
  type: "branch";
  when: ProjectHotspotCondition;
  then: ProjectHotspotLeafAction;
  else?: ProjectHotspotLeafAction;
};

export type ProjectHotspotAction = ProjectHotspotLeafAction | ProjectHotspotBranchAction;

export type HotspotActionContext = {
  visitedSceneIds: ReadonlySet<string>;
  tourPlaying: boolean;
};

export function hotspotLeafActions(action: ProjectHotspotAction | undefined): ProjectHotspotLeafAction[] {
  if (!action) return [];
  if (action.type !== "branch") return [action];
  return action.else ? [action.then, action.else] : [action.then];
}

export function hotspotCustomActions(action: ProjectHotspotAction | undefined): ProjectCustomHotspotAction[] {
  return hotspotLeafActions(action).flatMap((leaf) => leaf.type === "custom" ? [leaf] : []);
}

function conditionMatches(when: ProjectHotspotCondition, context: HotspotActionContext): boolean {
  switch (when.type) {
    case "sceneVisited":
      return context.visitedSceneIds.has(when.sceneId);
    case "tourPlaying":
      return context.tourPlaying;
    default: {
      const exhaustive: never = when;
      return exhaustive;
    }
  }
}

/** Choose the leaf to run. A missed condition without an alternative runs nothing. */
export function resolveHotspotAction(
  action: ProjectHotspotAction | undefined,
  context: HotspotActionContext,
): ProjectHotspotLeafAction | undefined {
  if (!action || action.type !== "branch") return action;
  return conditionMatches(action.when, context) ? action.then : action.else;
}

export function actionReferencesScene(action: ProjectHotspotAction | undefined, sceneId: string): boolean {
  if (!action) return false;
  if (action.type === "branch" && action.when.type === "sceneVisited" && action.when.sceneId === sceneId) return true;
  return hotspotLeafActions(action).some((leaf) => leaf.type === "scene" && leaf.sceneId === sceneId);
}

export function actionReferencesPopup(action: ProjectHotspotAction | undefined, popupId: string): boolean {
  return hotspotLeafActions(action).some((leaf) => leaf.type === "popup" && leaf.popupId === popupId);
}

/** Scene ids a click can navigate to. A visited-scene condition is not a destination. */
export function actionSceneTargets(action: ProjectHotspotAction | undefined): string[] {
  return hotspotLeafActions(action).flatMap((leaf) => leaf.type === "scene" ? [leaf.sceneId] : []);
}

/**
 * Remove references to a deleted scene.
 * Losing the condition or the required branch clears the event.
 * Losing only the optional branch removes that branch.
 */
export function actionWithoutScene(
  action: ProjectHotspotAction | undefined,
  sceneId: string,
): ProjectHotspotAction | undefined {
  if (!action) return undefined;
  if (action.type !== "branch") return action.type === "scene" && action.sceneId === sceneId ? undefined : action;
  if (action.when.type === "sceneVisited" && action.when.sceneId === sceneId) return undefined;
  if (action.then.type === "scene" && action.then.sceneId === sceneId) return undefined;
  if (action.else?.type === "scene" && action.else.sceneId === sceneId) {
    const next: ProjectHotspotBranchAction = { type: "branch", when: action.when, then: action.then };
    return next;
  }
  return action;
}

/** Same retention rules as `actionWithoutScene`, for a deleted popup. */
export function actionWithoutPopup(
  action: ProjectHotspotAction | undefined,
  popupId: string,
): ProjectHotspotAction | undefined {
  if (!action) return undefined;
  if (action.type !== "branch") return action.type === "popup" && action.popupId === popupId ? undefined : action;
  if (action.then.type === "popup" && action.then.popupId === popupId) return undefined;
  if (action.else?.type === "popup" && action.else.popupId === popupId) {
    return { type: "branch", when: action.when, then: action.then };
  }
  return action;
}

export function retargetActionScenes(
  action: ProjectHotspotAction,
  sceneIds: ReadonlyMap<string, string>,
): ProjectHotspotAction {
  const retarget = (id: string) => sceneIds.get(id) ?? id;
  if (action.type === "scene") {
    const sceneId = retarget(action.sceneId);
    return sceneId === action.sceneId ? action : { ...action, sceneId };
  }
  if (action.type !== "branch") return action;
  const when = action.when.type === "sceneVisited" && sceneIds.has(action.when.sceneId)
    ? { type: "sceneVisited" as const, sceneId: sceneIds.get(action.when.sceneId)! }
    : action.when;
  const then = retargetActionScenes(action.then, sceneIds);
  const otherwise = action.else ? retargetActionScenes(action.else, sceneIds) : undefined;
  if (when === action.when && then === action.then && otherwise === action.else) return action;
  if (then.type === "branch" || otherwise?.type === "branch") return action;
  return {
    type: "branch",
    when,
    then,
    ...(otherwise ? { else: otherwise } : {}),
  };
}

export function actionCopyIssue(
  action: ProjectHotspotAction | undefined,
  targetSceneId: string,
  sceneIds: ReadonlySet<string>,
  popupIds: ReadonlySet<string>,
): "self-link" | "missing-scene" | "missing-popup" | undefined {
  if (!action) return undefined;
  if (action.type === "branch" && action.when.type === "sceneVisited" && !sceneIds.has(action.when.sceneId)) return "missing-scene";
  for (const leaf of hotspotLeafActions(action)) {
    if (leaf.type === "scene" && leaf.sceneId === targetSceneId) return "self-link";
    if (leaf.type === "scene" && !sceneIds.has(leaf.sceneId)) return "missing-scene";
    if (leaf.type === "popup" && !popupIds.has(leaf.popupId)) return "missing-popup";
  }
  return undefined;
}

export type ProjectHotspotDefinition = HotspotDefinition & ContentStyleBinding & {
  /** Legacy click fallback. events.click takes precedence. */
  action?: ProjectHotspotAction;
  events?: Partial<Record<ProjectHotspotTrigger, ProjectHotspotAction>>;
  /** Inclusive start and exclusive end, in seconds. Omitted hotspots stay available. */
  timeRange?: PanoHotspotTimeRange;
  /** Protect the object from direct editing. Playback is unaffected. */
  locked?: boolean;
};

const tooltipCommon = [
  "tooltip",
  "tooltipTrigger",
  "tooltipPlacement",
  "tooltipMode",
  "tooltipScaleMode",
  "tooltipOffset",
  "tooltipAppearance",
] as const;
const commonBase = [
  "label",
  "visible",
  "interactive",
  "pointerEvents",
  "cursor",
  "renderOrder",
] as const;
const common = [...commonBase, ...tooltipCommon];
const calloutCommon = [...commonBase];
const point = [
  "position",
  "width",
  "height",
  "scale",
  "animationScale",
  "anchor",
  "mode",
  "distance",
  "scaleMode",
  "referenceFov",
  "sizing",
  "rotation",
  "opacity",
];
const fields = {
  image: ["src", "corners", "chromaKey", "animation", "hitArea"],
  portal: ["shape", "frame", "enterOnZoom", "arrivalView"],
  graphic: ["graphic"],
  sequence: ["src", "frameCount", "frameDirection", "playing", "fps", "loop"],
  video: [
    "src",
    "corners",
    "chromaKey",
    "poster",
    "playing",
    "loop",
    "muted",
    "volume",
    "playsInline",
    "preload",
    "crossOrigin",
    "showPlaybackIcon",
  ],
  audio: [
    "src",
    "format",
    "playing",
    "loop",
    "muted",
    "volume",
    "pauseWhenHidden",
    "range",
    "spatialAudio",
    "soundDistance",
    "icon",
    "playingIcon",
    "marker",
    "crossOrigin",
  ],
  text: [
    "text",
    "fontFamily",
    "fontSize",
    "fontWeight",
    "fontStyle",
    "color",
    "background",
    "backgroundOpacity",
    "padding",
    "align",
    "verticalAlign",
    "whiteSpace",
    "lineHeight",
    "borderRadius",
    "stroke",
    "strokeWidth",
  ],
  iframe: [
    "src",
    "title",
    "sandbox",
    "allow",
    "referrerPolicy",
    "loading",
    "pointerPolicy",
    "background",
  ],
  callout: [
    "content",
    "trigger",
    "line",
    "appearance",
    "animation",
    "marker",
    "lookAngle",
    "lookDelay",
  ],
  polygon: [
    "vertices",
    "fill",
    "fillOpacity",
    "stroke",
    "strokeWidth",
    "strokeOpacity",
    "strokeDashSize",
    "strokeGapSize",
  ],
  polyline: [
    "vertices",
    "stroke",
    "strokeWidth",
    "strokeOpacity",
    "strokeDashSize",
    "strokeGapSize",
  ],
} satisfies Record<HotspotDefinition["type"], string[]>;
const booleanFields = new Set([
  "enterOnZoom",
  "visible",
  "interactive",
  "playing",
  "loop",
  "muted",
  "playsInline",
  "showPlaybackIcon",
  "pauseWhenHidden",
  "marker",
  "spatialAudio",
]);
const numberFields = new Set([
  "renderOrder",
  "tooltipOffset",
  "width",
  "height",
  "scale",
  "animationScale",
  "distance",
  "referenceFov",
  "rotation",
  "opacity",
  "frameCount",
  "fps",
  "volume",
  "range",
  "soundDistance",
  "fontSize",
  "backgroundOpacity",
  "padding",
  "lineHeight",
  "borderRadius",
  "strokeWidth",
  "fillOpacity",
  "strokeOpacity",
  "strokeDashSize",
  "strokeGapSize",
  "lookAngle",
  "lookDelay",
]);
const positiveFields = new Set([
  "width",
  "height",
  "scale",
  "animationScale",
  "distance",
  "soundDistance",
  "referenceFov",
  "frameCount",
  "fps",
  "fontSize",
  "lineHeight",
]);
const enums: Record<string, readonly string[]> = {
  shape: ["rectangle", "circle", "ellipse"],
  pointerEvents: ["auto", "none"],
  tooltipTrigger: ["always", "hover", "click"],
  tooltipPlacement: ["top", "bottom", "left", "right"],
  tooltipMode: ["surface", "billboard"],
  tooltipScaleMode: ["inherit", "fov", "fixed"],
  mode: ["surface", "billboard"],
  scaleMode: ["fov", "fixed"],
  frameDirection: ["horizontal", "vertical"],
  preload: ["none", "metadata", "auto"],
  crossOrigin: ["", "anonymous", "use-credentials"],
  fontStyle: ["normal", "italic"],
  align: ["left", "center", "right"],
  verticalAlign: ["top", "middle", "bottom"],
  whiteSpace: ["normal", "nowrap"],
  loading: ["eager", "lazy"],
  pointerPolicy: ["hotspot", "content"],
  hitArea: ["alpha", "content"],
  trigger: ["click", "hover", "look", "always"],
  referrerPolicy: [
    "",
    "no-referrer",
    "no-referrer-when-downgrade",
    "origin",
    "origin-when-cross-origin",
    "same-origin",
    "strict-origin",
    "strict-origin-when-cross-origin",
    "unsafe-url",
  ],
};

function finite(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error(`${field}: expected a finite number`);
  return value;
}

export function parseHotspotSizing(value: unknown, field: string): HotspotSizing {
  if (value === false) return false;
  if (!isRecord(value) || Array.isArray(value))
    throw new Error(`${field}: expected false or an object`);
  const result: HotspotSizingOptions = {};
  if (value.targetSizePx !== undefined) {
    const n = finite(value.targetSizePx, `${field}.targetSizePx`);
    if (!(n > 0)) throw new Error(`${field}.targetSizePx: expected a positive number`);
    result.targetSizePx = n;
  }
  if (value.maxScale !== undefined) {
    const n = finite(value.maxScale, `${field}.maxScale`);
    if (n < 1) throw new Error(`${field}.maxScale: expected a number >= 1`);
    result.maxScale = n;
  }
  return result;
}

function parsePortalFrame(value: unknown) {
  if (!isRecord(value) || Array.isArray(value)) throw new Error("frame: expected an object");
  const { color, src, thickness: rawThickness } = value;
  const thickness = rawThickness === undefined ? undefined : finite(rawThickness, "frame.thickness");
  if (thickness !== undefined && (thickness < 0 || thickness > 0.25))
    throw new Error("frame.thickness: expected 0 to 0.25");
  return {
    ...(color === undefined ? {} : { color: requiredString(color, "frame.color") }),
    ...(src === undefined ? {} : { src: requiredString(src, "frame.src") }),
    ...(thickness === undefined ? {} : { thickness }),
  };
}

export function parsePosition(value: unknown, field: string): HotspotPosition {
  if (!isRecord(value)) throw new Error(`${field}: expected yaw and pitch`);
  const yaw = finite(value.yaw, `${field}.yaw`);
  const pitch = finite(value.pitch, `${field}.pitch`);
  if (Math.abs(pitch) > 90)
    throw new Error(`${field}.pitch: expected -90 to 90`);
  return { yaw, pitch };
}

function parseView(value: unknown, field: string): PanoViewerState {
  const position = parsePosition(value, field);
  const fov = finite((value as Record<string, unknown>).fov, `${field}.fov`);
  if (fov <= 0 || fov >= 180) throw new Error(`${field}.fov: expected 0 < fov < 180`);
  return { ...position, fov };
}

function parseGraphic(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error("graphic: expected an object");
  const kind = requiredString(value.kind, "graphic.kind");
  if (
    ![
      "circle",
      "triangle",
      "diamond",
      "star",
      "arrow",
      "rectangle",
      "ring",
      "svg",
      "path",
    ].includes(kind)
  )
    throw new Error("graphic.kind: unsupported graphic");
  const result: Record<string, unknown> = { kind };
  for (const key of ["fill", "stroke"]) {
    if (value[key] !== undefined)
      result[key] = requiredString(value[key], `graphic.${key}`);
  }
  for (const key of ["strokeWidth", "cornerRadius", "innerRadius"]) {
    if (value[key] !== undefined)
      result[key] = finite(value[key], `graphic.${key}`);
  }
  if (kind === "svg") result.src = requiredString(value.src, "graphic.src");
  if (kind === "path") {
    result.path = requiredString(value.path, "graphic.path");
    if (!Array.isArray(value.viewBox) || value.viewBox.length !== 4)
      throw new Error("graphic.viewBox: expected four numbers");
    const viewBox = value.viewBox.map((n, i) =>
      finite(n, `graphic.viewBox[${i}]`)
    );
    if (viewBox[2]! <= 0 || viewBox[3]! <= 0)
      throw new Error("graphic.viewBox: width and height must be positive");
    result.viewBox = viewBox;
  }
  return result;
}

function parseTooltip(value: unknown): unknown {
  if (typeof value === "string") return value;
  if (!isRecord(value)) throw new Error("tooltip: expected text or an object");
  const result: Record<string, string> = {};
  for (const key of ["text", "image", "imageAlt"]) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== "string")
        throw new Error(`tooltip.${key}: expected a string`);
      result[key] = value[key];
    }
  }
  return result;
}

function parseAppearance(value: unknown): Record<string, string | number> {
  if (!isRecord(value))
    throw new Error("tooltipAppearance: expected an object");
  const result: Record<string, string | number> = {};
  for (const key of [
    "background",
    "color",
    "border",
    "borderRadius",
    "shadow",
    "padding",
    "fontSize",
    "fontFamily",
    "lineHeight",
    "letterSpacing",
  ]) {
    const item = value[key];
    if (item === undefined) continue;
    if (
      ["background", "color", "border", "shadow", "fontFamily"].includes(key) &&
      typeof item !== "string"
    )
      throw new Error(`tooltipAppearance.${key}: expected a string`);
    if (
      typeof item !== "string" &&
      (typeof item !== "number" || !Number.isFinite(item))
    )
      throw new Error(
        `tooltipAppearance.${key}: expected a string or finite number`
      );
    result[key] = item;
  }
  return result;
}

function parseCalloutContent(value: unknown): Record<string, string> {
  if (!isRecord(value)) throw new Error("content: expected an object");
  const result: Record<string, string> = {};
  for (const key of ["title", "text", "image", "imageAlt"]) {
    if (value[key] === undefined) continue;
    if (typeof value[key] !== "string")
      throw new Error(`content.${key}: expected a string`);
    result[key] = value[key];
  }
  if (!result.title?.trim() && !result.text?.trim() && !result.image?.trim()) {
    throw new Error("content: expected title, text, or image");
  }
  return result;
}

function parseCalloutLine(value: unknown): Record<string, string | number> {
  if (!isRecord(value)) throw new Error("line: expected an object");
  const result: Record<string, string | number> = {};
  if (value.color !== undefined) {
    if (typeof value.color !== "string")
      throw new Error("line.color: expected a string");
    result.color = value.color;
  }
  for (const key of ["angle", "length", "width"] as const) {
    if (value[key] === undefined) continue;
    const n = finite(value[key], `line.${key}`);
    if ((key === "length" || key === "width") && n <= 0)
      throw new Error(`line.${key}: expected a positive number`);
    result[key] = n;
  }
  return result;
}

function parseCalloutAppearance(
  value: unknown,
): Record<string, string | number> {
  if (!isRecord(value)) throw new Error("appearance: expected an object");
  const result: Record<string, string | number> = {};
  for (const key of [
    "background",
    "color",
    "titleBackground",
    "titleColor",
    "accentColor",
    "fontFamily",
  ]) {
    if (value[key] === undefined) continue;
    if (typeof value[key] !== "string")
      throw new Error(`appearance.${key}: expected a string`);
    result[key] = value[key];
  }
  for (const key of [
    "width",
    "fontSize",
    "titleFontSize",
    "padding",
    "borderRadius",
  ] as const) {
    if (value[key] === undefined) continue;
    const n = finite(value[key], `appearance.${key}`);
    if (
      (key === "width" || key === "fontSize" || key === "titleFontSize") &&
      n <= 0
    )
      throw new Error(`appearance.${key}: expected a positive number`);
    if ((key === "padding" || key === "borderRadius") && n < 0)
      throw new Error(`appearance.${key}: expected a nonnegative number`);
    result[key] = n;
  }
  return result;
}

function parseCalloutAnimation(
  value: unknown,
): Record<string, number> {
  if (!isRecord(value)) throw new Error("animation: expected an object");
  const result: Record<string, number> = {};
  for (const key of ["lineDuration", "contentDuration"] as const) {
    if (value[key] === undefined) continue;
    const n = finite(value[key], `animation.${key}`);
    if (n < 0) throw new Error(`animation.${key}: expected a nonnegative number`);
    result[key] = n;
  }
  return result;
}

const IMAGE_ANIMATION_PRESETS = ["breathe", "swing", "pulse", "shake"] as const;

function parseUnitCoordinate(value: unknown, field: string): number {
  const n = finite(value, field);
  if (n < 0 || n > 1) throw new Error(`${field}: expected 0 to 1`);
  return n;
}

function parseImageAnchor(value: unknown): { x?: number; y?: number } {
  if (!isRecord(value)) throw new Error("anchor: expected an object");
  const result: { x?: number; y?: number } = {};
  if (value.x !== undefined) result.x = parseUnitCoordinate(value.x, "anchor.x");
  if (value.y !== undefined) result.y = parseUnitCoordinate(value.y, "anchor.y");
  return result;
}

function parseImageHotspotAnimation(value: unknown): {
  preset: (typeof IMAGE_ANIMATION_PRESETS)[number];
  periodMs?: number;
  intensity?: number;
} {
  if (!isRecord(value)) throw new Error("animation: expected an object");
  const preset = requiredString(value.preset, "animation.preset");
  if (!(IMAGE_ANIMATION_PRESETS as readonly string[]).includes(preset)) {
    throw new Error("animation.preset: unsupported value");
  }
  const result: {
    preset: (typeof IMAGE_ANIMATION_PRESETS)[number];
    periodMs?: number;
    intensity?: number;
  } = { preset: preset as (typeof IMAGE_ANIMATION_PRESETS)[number] };
  if (value.periodMs !== undefined) {
    const periodMs = finite(value.periodMs, "animation.periodMs");
    if (periodMs <= 0) throw new Error("animation.periodMs: expected a positive number");
    result.periodMs = periodMs;
  }
  if (value.intensity !== undefined) {
    result.intensity = parseUnitCoordinate(value.intensity, "animation.intensity");
  }
  return result;
}

function parseCalloutMarker(value: unknown): Record<string, string> {
  if (!isRecord(value)) throw new Error("marker: expected an object");
  const result: Record<string, string> = {};
  if (value.color !== undefined) {
    if (typeof value.color !== "string")
      throw new Error("marker.color: expected a string");
    result.color = value.color;
  }
  return result;
}

export function parseHotspot(
  value: unknown,
  sceneId: string,
  field: string
): ProjectHotspotDefinition {
  try {
    if (!isRecord(value)) throw new Error("expected a hotspot object");
    const type = requiredString(value.type, "type");
    if (!Object.prototype.hasOwnProperty.call(fields, type))
      throw new Error("type: unsupported hotspot type");
    const kind = type as HotspotDefinition["type"];
    const result: Record<string, unknown> = {
      type,
      id: requiredString(value.id, "id"),
    };
    const isPath = kind === "polygon" || kind === "polyline";
    const placement = kind === "portal" ? ["position", "width", "height", "scale", "rotation"] : point;
    const shared = kind === "callout" ? calloutCommon : common;
    const allowed = [...shared, ...(isPath ? [] : placement), ...fields[kind]];
    for (const key of allowed) {
      const item = value[key];
      if (item === undefined) continue;
      if (key === "position") result[key] = parsePosition(item, key);
      else if (key === "corners") {
        if (!Array.isArray(item) || item.length !== 4)
          throw new Error("corners: expected four points");
        const corners: HotspotCorners = [
          parsePosition(item[0], "corners[0]"),
          parsePosition(item[1], "corners[1]"),
          parsePosition(item[2], "corners[2]"),
          parsePosition(item[3], "corners[3]"),
        ];
        if (!validateHotspotCorners(corners))
          throw new Error("corners: expected a convex, clockwise quadrilateral");
        result[key] = corners;
      } else if (key === "vertices") {
        if (!Array.isArray(item) || item.length < (kind === "polygon" ? 3 : 2))
          throw new Error("vertices: not enough points");
        result[key] = item.map((p, i) => parsePosition(p, `vertices[${i}]`));
      } else if (key === "chromaKey") result[key] = parseHotspotChromaKey(item);
      else if (key === "graphic") result[key] = parseGraphic(item);
      else if (key === "frame") result[key] = parsePortalFrame(item);
      else if (key === "arrivalView") result[key] = parseView(item, key);
      else if (key === "tooltip") result[key] = parseTooltip(item);
      else if (key === "tooltipAppearance") result[key] = parseAppearance(item);
      else if (key === "content" && kind === "callout")
        result[key] = parseCalloutContent(item);
      else if (key === "line" && kind === "callout")
        result[key] = parseCalloutLine(item);
      else if (key === "appearance" && kind === "callout")
        result[key] = parseCalloutAppearance(item);
      else if (key === "animation" && kind === "callout")
        result[key] = parseCalloutAnimation(item);
      else if (key === "animation" && kind === "image")
        result[key] = parseImageHotspotAnimation(item);
      else if (key === "anchor") result[key] = parseImageAnchor(item);
      else if (key === "marker" && kind === "callout")
        result[key] = parseCalloutMarker(item);
      else if (key === "sizing") result[key] = parseHotspotSizing(item, key);
      else if (booleanFields.has(key)) {
        if (typeof item !== "boolean")
          throw new Error(`${key}: expected a boolean`);
        result[key] = item;
      } else if (numberFields.has(key)) {
        const n = finite(item, key);
        if (positiveFields.has(key) && n <= 0)
          throw new Error(`${key}: expected a positive number`);
        if (key === "frameCount" && !Number.isSafeInteger(n))
          throw new Error("frameCount: expected an integer");
        if (
          [
            "opacity",
            "fillOpacity",
            "strokeOpacity",
            "volume",
            "backgroundOpacity",
          ].includes(key) &&
          (n < 0 || n > 1)
        )
          throw new Error(`${key}: expected 0 to 1`);
        result[key] = n;
      } else if (key === "fontWeight" && typeof item === "number")
        result[key] = finite(item, key);
      else if (
        (key === "src" || key === "format") &&
        kind === "audio" &&
        Array.isArray(item)
      ) {
        if (!item.length)
          throw new Error(`${key}: expected audio ${key === "src" ? "sources" : "formats"}`);
        result[key] = item.map((entry, i) => requiredString(entry, `${key}[${i}]`));
      } else {
        if (typeof item !== "string")
          throw new Error(`${key}: expected a string`);
        if (enums[key] && !enums[key].includes(item))
          throw new Error(`${key}: unsupported value`);
        result[key] = item;
      }
    }
    if (!isPath && !result.position) throw new Error("position: required");
    if (isPath && !result.vertices) throw new Error("vertices: required");
    if (
      ["image", "sequence", "video", "audio", "iframe"].includes(kind) &&
      !(typeof result.src === "string"
        ? result.src.trim()
        : Array.isArray(result.src))
    )
      throw new Error("src: required");
    if (kind === "graphic" && !result.graphic)
      throw new Error("graphic: required");
    if (kind === "text" && typeof result.text !== "string")
      throw new Error("text: required");
    if (kind === "callout" && !result.content)
      throw new Error("content: required");
    if (kind === "sequence" && !result.frameCount)
      throw new Error("frameCount: required");
    if (value.action !== undefined) result.action = parseAction(value.action);
    if (value.events !== undefined) {
      if (!isRecord(value.events)) throw new Error("events: expected an object");
      const events: Partial<Record<ProjectHotspotTrigger, ProjectHotspotAction>> = {};
      for (const key of Object.keys(value.events)) {
        if (!projectHotspotTriggers.includes(key as ProjectHotspotTrigger)) throw new Error(`events.${key}: unsupported trigger`);
        try { events[key as ProjectHotspotTrigger] = parseAction(value.events[key]); }
        catch (error) { throw new Error(`events.${key}.${error instanceof Error ? error.message : "invalid action"}`); }
      }
      result.events = events;
    }
    const timeRange = parseHotspotTimeRange(value.timeRange);
    if (timeRange) result.timeRange = timeRange;
    if (value.locked !== undefined && typeof value.locked !== "boolean") throw new Error("locked: expected a boolean");
    return { ...result, ...(value.locked ? { locked: true } : {}), ...parseStyleBinding(value, kind, field) } as ProjectHotspotDefinition;
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "Invalid hotspot";
    throw new PanoDataError("INVALID_PROJECT", `${field}.${detail}`, {
      sceneId,
      field: `${field}.${detail.split(":")[0]}`,
      cause,
    });
  }
}

export function resolveHotspotAssets(
  hotspot: ProjectHotspotDefinition,
  baseUrl: string,
  sceneId: string,
  resolver?: AssetUrlResolver
): ProjectHotspotDefinition {
  const resolve = (path: string) =>
    path
      ? mapResource(
          path,
          {
            kind: "hotspot",
            sceneId,
            hotspotId: hotspot.id,
            defaultUrl: resolveResource(baseUrl, path),
          },
          resolver
        )
      : path;
  const result = { ...hotspot };
  if (result.cursor) result.cursor = mapCursorAssets(result.cursor, resolve);
  if (
    result.type !== "callout" &&
    result.tooltipAppearance?.background
  ) {
    result.tooltipAppearance = {
      ...result.tooltipAppearance,
      background: mapCursorAssets(result.tooltipAppearance.background, resolve),
    };
  }
  if ("src" in result)
    result.src = Array.isArray(result.src)
      ? result.src.map(resolve)
      : resolve(result.src);
  if ("poster" in result && result.poster)
    result.poster = resolve(result.poster);
  if (result.type === "audio") {
    if (result.icon) result.icon = resolve(result.icon);
    if (result.playingIcon) result.playingIcon = resolve(result.playingIcon);
  }
  if (result.type === "graphic" && result.graphic.kind === "svg")
    result.graphic = { ...result.graphic, src: resolve(result.graphic.src) };
  if (result.type === "portal" && result.frame?.src)
    result.frame = { ...result.frame, src: resolve(result.frame.src) };
  if (result.type !== "callout" && typeof result.tooltip === "object") {
    result.tooltip = {
      ...result.tooltip,
      ...(result.tooltip.image ? { image: resolve(result.tooltip.image) } : {}),
    };
  }
  if (result.type === "callout" && result.content.image) {
    result.content = {
      ...result.content,
      image: resolve(result.content.image),
    };
  }
  return result;
}
