import { isRecord } from "../../../../shared/viewer-config";
import { PANO_ADJUSTMENT_RANGES, type PanoColorAdjustments } from "../pano-filter/adjustments";
import { mapResource, resolveResource, type AssetUrlResolver } from "./viewer";
import type { PanoPlayerDevice } from "../player-skin";

export const PLAYER_BUTTONS = ["previous", "next", "zoomOut", "zoomIn", "reset", "left", "right", "up", "down", "rotate", "audio", "gyro", "vr", "fullscreen"] as const;
export const PLAYER_EDGES = ["top", "bottom", "left", "right"] as const;
export const PLAYER_CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export const PLAYER_TRANSITIONS = ["none", "crossfade", "dissolve", "blackout", "zoom", "slideRightToLeft", "circleOpen", "filmBurn"] as const;
export const PLAYER_LOAD_STYLES = ["bar", "ring", "spinner", "dots", "wave", "pulse"] as const;
export const PLAYER_FONTS = ["system", "sans-serif", "serif", "monospace"] as const;

export type PlayerButton = (typeof PLAYER_BUTTONS)[number];
export type PlayerAppearance = {
  font?: (typeof PLAYER_FONTS)[number];
  panelColor?: string;
  panelOpacity?: number;
  panelRadius?: number;
  panelBlur?: number;
  panelShadow?: boolean;
  toolbar?: boolean;
  navigationControls?: boolean;
  viewingControls?: boolean;
  audioControls?: boolean;
  buttons?: PlayerButton[];
  toolbarEdge?: (typeof PLAYER_EDGES)[number];
  buttonSize?: number;
  buttonGap?: number;
  toolbarBackground?: string;
  toolbarRadius?: number;
  groupToolbar?: boolean;
  toolbarAutoHideMs?: number;
  brandVisible?: boolean;
  brandAnchor?: (typeof PLAYER_CORNERS)[number];
  logoWidth?: number;
  mapVisible?: boolean;
  mapAnchor?: (typeof PLAYER_CORNERS)[number];
  mapPresentation?: "panel" | "dialog";
  mapWidth?: number;
  mapHeight?: number;
  mapExpanded?: boolean;
  tourVisible?: boolean;
  tourEdge?: "top" | "bottom";
  tourProgress?: boolean;
  tourStepNavigation?: boolean;
  tourProgressBar?: boolean;
  loader?: boolean;
  loaderStyle?: (typeof PLAYER_LOAD_STYLES)[number];
  loaderPercent?: boolean;
  loaderWidth?: number;
  loaderBackground?: string;
  hintsVisible?: boolean;
  hintPosition?: "top" | "center" | "bottom";
  introPosition?: "top" | "center" | "bottom";
  coverOpacity?: number;
};

export type PanoPlaybackSettings = {
  autoRotate?: boolean;
  rotationSpeed?: number;
  rotationStartMs?: number;
  rotationResumeMs?: number;
  audio?: string;
  audioVolume?: number;
  audioLoop?: boolean;
  audioFadeMs?: number;
  audioDuckVolume?: number;
  transition?: (typeof PLAYER_TRANSITIONS)[number];
  transitionDuration?: number;
  defaultFov?: number;
  dragSpeed?: number;
};

export type PanoPlayerSettings = PanoPlaybackSettings & {
  /** Project-wide SDR panorama adjustments. Omit for the original image. */
  adjustments?: PanoColorAdjustments;
  brandTitle?: string;
  brandSubtitle?: string;
  copyright?: string;
  logo?: string;
  brandUrl?: string;
  cover?: string;
  introTitle?: string;
  introButton?: string;
  startScreen?: boolean;
  introAnimation?: boolean;
  startTour?: boolean;
  hint?: string;
  gyro?: boolean;
  vr?: boolean;
  audioAutoplay?: boolean;
  zoomStep?: number;
  directionStep?: number;
  loopNavigation?: boolean;
  pauseTourWithPopup?: boolean;
  loadDelay?: number;
  loadLabel?: string;
  appearance?: PlayerAppearance;
  devices?: Partial<Record<"tablet" | "phone", PlayerAppearance>>;
};

type Rule = "text" | "boolean" | "asset" | "link" | "color" | "buttons" | { range: readonly [number, number] } | { choices: readonly string[] };
const bounded = (min: number, max: number): Rule => ({ range: [min, max] });
const choices = (...choices: string[]): Rule => ({ choices });
const appearanceRules: Record<keyof PlayerAppearance, Rule> = {
  font: choices(...PLAYER_FONTS), panelColor: "color", panelOpacity: bounded(0, 1),
  panelRadius: bounded(0, 40), panelBlur: bounded(0, 32), panelShadow: "boolean",
  toolbar: "boolean", navigationControls: "boolean", viewingControls: "boolean", audioControls: "boolean",
  buttons: "buttons", toolbarEdge: choices(...PLAYER_EDGES), buttonSize: bounded(28, 80),
  buttonGap: bounded(0, 32), toolbarBackground: "color", toolbarRadius: bounded(0, 40),
  groupToolbar: "boolean", toolbarAutoHideMs: bounded(0, 30000),
  brandVisible: "boolean", brandAnchor: choices(...PLAYER_CORNERS), logoWidth: bounded(24, 320),
  mapVisible: "boolean", mapAnchor: choices(...PLAYER_CORNERS), mapPresentation: choices("panel", "dialog"),
  mapWidth: bounded(40, 640), mapHeight: bounded(40, 560), mapExpanded: "boolean", tourVisible: "boolean", tourEdge: choices("top", "bottom"),
  tourProgress: "boolean", tourStepNavigation: "boolean", tourProgressBar: "boolean",
  loader: "boolean", loaderStyle: choices(...PLAYER_LOAD_STYLES), loaderPercent: "boolean",
  loaderWidth: bounded(120, 640), loaderBackground: "color", hintsVisible: "boolean", hintPosition: choices("top", "center", "bottom"),
  introPosition: choices("top", "center", "bottom"), coverOpacity: bounded(0, 1),
};
const playbackRules: Record<keyof PanoPlaybackSettings, Rule> = {
  autoRotate: "boolean", rotationSpeed: bounded(-90, 90), rotationStartMs: bounded(0, 30000),
  rotationResumeMs: bounded(0, 30000), audio: "asset", audioVolume: bounded(0, 1), audioLoop: "boolean",
  audioFadeMs: bounded(0, 10000), audioDuckVolume: bounded(0, 1), transition: choices(...PLAYER_TRANSITIONS), transitionDuration: bounded(0, 10),
  defaultFov: bounded(5, 175), dragSpeed: bounded(0.1, 3),
};
const settingsRules: Record<Exclude<keyof PanoPlayerSettings, "devices" | "appearance" | "adjustments">, Rule> = {
  ...playbackRules,
  brandTitle: "text", brandSubtitle: "text", logo: "asset", brandUrl: "link", copyright: "text", cover: "asset",
  introTitle: "text", introButton: "text", startScreen: "boolean", introAnimation: "boolean", startTour: "boolean",
  hint: "text", gyro: "boolean", vr: "boolean", audioAutoplay: "boolean", zoomStep: bounded(1, 40), directionStep: bounded(1, 90),
  loopNavigation: "boolean", pauseTourWithPopup: "boolean", loadDelay: bounded(0, 10000), loadLabel: "text",
};
const adjustmentRules = {
  exposure: bounded(...PANO_ADJUSTMENT_RANGES.exposure),
  saturation: bounded(...PANO_ADJUSTMENT_RANGES.saturation),
  contrast: bounded(...PANO_ADJUSTMENT_RANGES.contrast),
  clarity: bounded(...PANO_ADJUSTMENT_RANGES.clarity),
  sharpen: bounded(...PANO_ADJUSTMENT_RANGES.sharpen),
  blur: bounded(...PANO_ADJUSTMENT_RANGES.blur),
} satisfies Record<keyof PanoColorAdjustments, Rule>;

function parseRule(value: unknown, rule: Rule, path: string, draft: boolean): unknown {
  const fail = (): never => { throw new Error(`${path}: invalid player setting`); };
  if (typeof rule === "object") {
    if ("range" in rule) {
      if (typeof value !== "number" || !Number.isFinite(value) || value < rule.range[0] || value > rule.range[1]) fail();
    } else if (typeof value !== "string" || !rule.choices.includes(value)) fail();
  } else if (rule === "boolean") {
    if (typeof value !== "boolean") fail();
  } else if (rule === "buttons") {
    if (!Array.isArray(value) || value.some((item) => !PLAYER_BUTTONS.includes(item)) || new Set(value).size !== value.length) fail();
    return [...value as PlayerButton[]];
  } else {
    if (typeof value !== "string") return fail();
    if (!value.trim()) return undefined;
    if (rule === "asset" && !draft) resolveResource("https://project.invalid/", value);
    if (rule === "link" && !draft) {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol)) fail();
    }
    if (rule === "color" && !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) fail();
  }
  return value;
}

function parseFields(value: unknown, rules: Record<string, Rule>, path: string, draft: boolean, skip: readonly string[] = []) {
  if (!isRecord(value)) throw new Error(`${path}: expected an object`);
  const result: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (raw === undefined || skip.includes(key)) continue;
    const rule = Object.prototype.hasOwnProperty.call(rules, key) ? rules[key] : undefined;
    if (!rule) throw new Error(`${path}: unsupported field ${key}`);
    const parsed = parseRule(raw, rule, `${path}.${key}`, draft);
    if (parsed !== undefined) result[key] = parsed;
  }
  return result;
}

export function parsePlaybackSettings(value: unknown, path: string, draft = false): PanoPlaybackSettings | undefined {
  if (value === undefined) return undefined;
  const result = parseFields(value, playbackRules, path, draft);
  return Object.keys(result).length ? result as PanoPlaybackSettings : undefined;
}

export function parsePlayerSettings(value: unknown, draft = false): PanoPlayerSettings | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("player: expected an object");
  const settings: PanoPlayerSettings = parseFields(value, settingsRules, "player", draft, ["appearance", "devices", "adjustments"]);
  if (value.adjustments !== undefined) {
    const adjustments = parseFields(value.adjustments, adjustmentRules, "player.adjustments", draft);
    if (Object.keys(adjustments).length) settings.adjustments = adjustments;
  }
  if (value.appearance !== undefined) {
    const general = parseFields(value.appearance, appearanceRules, "player.appearance", draft);
    if (Object.keys(general).length) settings.appearance = general;
  }
  if (value.devices !== undefined) {
    if (!isRecord(value.devices) || Object.keys(value.devices).some((key) => key !== "phone" && key !== "tablet")) {
      throw new Error("player.devices: expected tablet and phone layouts");
    }
    for (const device of ["tablet", "phone"] as const) {
      if (value.devices[device] === undefined) continue;
      const layout = parseFields(value.devices[device], appearanceRules, `player.devices.${device}`, draft);
      if (Object.keys(layout).length) (settings.devices ??= {})[device] = layout;
    }
  }
  return Object.keys(settings).length ? settings : undefined;
}

export function resolvePlayerAppearance(settings: PanoPlayerSettings | undefined, device: PanoPlayerDevice): PlayerAppearance {
  return { ...settings?.appearance, ...(device === "desktop" ? undefined : settings?.devices?.[device]) };
}

export const PLAYER_ASSET_FIELDS = ["audio", "logo", "cover"] as const;

export function resolvePlayerAssets<T extends PanoPlayerSettings | PanoPlaybackSettings>(
  settings: T, root: string, resolver?: AssetUrlResolver, sceneId = "",
): T {
  const result: PanoPlayerSettings = { ...settings };
  for (const field of PLAYER_ASSET_FIELDS) {
    const path = result[field];
    if (path) result[field] = mapResource(path, { kind: "player", sceneId, defaultUrl: resolveResource(root, path) }, resolver);
  }
  return result as T;
}
