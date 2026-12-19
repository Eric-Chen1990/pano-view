import { isRecord, requiredString } from "../../../../shared/viewer-config";
import type { ProjectHotspotDefinition } from "./hotspots";
import { parsePopupAppearance, type PopupAppearance } from "./popup-layout";
import type { ProjectPopupDefinition } from "./popups";
import type { PanoMapSpotDefinition } from "./map";
import type { PanoGeoMapSpot } from "./geo-map";
import type { PanoPlayerDevice } from "../player-skin";

export type HotspotStyleValues = {
  width?: number;
  height?: number;
  opacity?: number;
  color?: string;
  background?: string;
  fontSize?: number;
  borderRadius?: number;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  fillOpacity?: number;
};
export type MarkerStyleValues = { iconSize?: number; color?: string };
export type ContentStyleValues = HotspotStyleValues & PopupAppearance & MarkerStyleValues;
export type ContentStyleDevices = Partial<Record<"tablet" | "phone", ContentStyleValues>>;
export type ContentStyleBinding = { styleId?: string; styleDevices?: ContentStyleDevices };
export type ContentStyleTarget = ProjectHotspotDefinition["type"] | "popup" | "mapMarker";
export type ProjectContentStyle = {
  id: string;
  name: string;
  target: ContentStyleTarget;
  default?: boolean;
  values: ContentStyleValues;
  devices?: ContentStyleDevices;
};

const point = ["width", "height", "opacity"] as const;
const path = ["stroke", "strokeWidth"] as const;
export const CONTENT_STYLE_FIELDS = {
  text: [...point, "color", "background", "fontSize", "borderRadius", ...path],
  graphic: [...point, "fill", ...path],
  polygon: ["fill", "fillOpacity", ...path],
  polyline: path,
  callout: [...point, "background", "color", "fontSize", "borderRadius", ...path],
  portal: ["width", "height", ...path],
  image: point, video: point, audio: point, sequence: point,
  iframe: [...point, "background"],
  popup: ["width", "padding", "radius", "background", "backdropOpacity", "backdropColor", "backdropBlur", "maxHeight", "openFadeMs", "layout", "presentation"],
  mapMarker: ["iconSize", "color"],
} as const satisfies Record<ContentStyleTarget, readonly (keyof ContentStyleValues)[]>;

export const CONTENT_STYLE_TARGETS = Object.keys(CONTENT_STYLE_FIELDS) as ContentStyleTarget[];

type Field = keyof ContentStyleValues;
const hex = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
const numericLimits: Partial<Record<Field, readonly [number, number]>> = {
  opacity: [0, 1], fillOpacity: [0, 1], width: [0.01, 360], height: [0.01, 180],
  fontSize: [1, 256], borderRadius: [0, 128], strokeWidth: [0.01, 128], iconSize: [8, 128],
};

export function contentStyleRange(target: ContentStyleTarget, field: Field): readonly [number, number] | undefined {
  if (target === "popup") {
    if (field === "width") return [160, 1600];
    if (field === "padding" || field === "radius") return [0, 64];
    if (field === "backdropOpacity") return [0, 1];
    if (field === "backdropBlur") return [0, 32];
    if (field === "maxHeight") return [120, 1200];
    if (field === "openFadeMs") return [0, 2000];
  }
  if (target === "portal" && field === "strokeWidth") return [0, 0.25];
  return numericLimits[field];
}

export function parseContentValues(value: unknown, target: ContentStyleTarget, path: string): ContentStyleValues {
  if (target === "popup") return parsePopupAppearance(value, path) ?? {};
  if (!isRecord(value)) throw new Error(`${path}: expected an object`);
  const allowed: readonly Field[] = CONTENT_STYLE_FIELDS[target];
  const result: Record<string, string | number> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    if (!allowed.includes(key as Field)) throw new Error(`${path}: invalid style property ${key}`);
    const range = contentStyleRange(target, key as Field);
    if (range) {
      if (typeof item !== "number" || !Number.isFinite(item) || item < range[0] || item > range[1]) {
        throw new Error(`${path}.${key}: expected a number from ${range[0]} to ${range[1]}`);
      }
    } else if (typeof item !== "string" || !hex.test(item)) {
      throw new Error(`${path}.${key}: expected a hex color`);
    }
    result[key] = item as string | number;
  }
  return result;
}

export function parseContentStyleDevices(value: unknown, target: ContentStyleTarget, path: string): ContentStyleDevices | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || Object.keys(value).some((key) => key !== "tablet" && key !== "phone")) {
    throw new Error(`${path}: expected tablet and phone overrides`);
  }
  const result: ContentStyleDevices = {};
  for (const device of ["tablet", "phone"] as const) {
    if (value[device] === undefined) continue;
    const parsed = parseContentValues(value[device], target, `${path}.${device}`);
    if (Object.keys(parsed).length) result[device] = parsed;
  }
  return Object.keys(result).length ? result : undefined;
}

export function parseStyleBinding(record: Record<string, unknown>, target: ContentStyleTarget, path: string): ContentStyleBinding {
  const styleId = record.styleId === undefined ? undefined : requiredString(record.styleId, `${path}.styleId`);
  const styleDevices = parseContentStyleDevices(record.styleDevices, target, `${path}.styleDevices`);
  return { ...(styleId ? { styleId } : {}), ...(styleDevices ? { styleDevices } : {}) };
}

export function parseContentStyles(value: unknown): ProjectContentStyle[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("contentStyles: expected an array");
  const ids = new Set<string>();
  const defaults = new Set<ContentStyleTarget>();
  return value.map((entry, index) => {
    const path = `contentStyles[${index}]`;
    if (!isRecord(entry)) throw new Error(`${path}: expected an object`);
    const id = requiredString(entry.id, `${path}.id`);
    const name = requiredString(entry.name, `${path}.name`);
    const target = CONTENT_STYLE_TARGETS.find((target) => target === entry.target);
    if (!target) throw new Error(`${path}.target: unsupported type`);
    if (ids.has(id)) throw new Error(`${path}.id: duplicate style ID`);
    ids.add(id);
    if (entry.default !== undefined && typeof entry.default !== "boolean") throw new Error(`${path}.default: expected a boolean`);
    if (entry.default) {
      if (defaults.has(target)) throw new Error(`${path}.default: one default per type`);
      defaults.add(target);
    }
    const values = parseContentValues(entry.values, target, `${path}.values`);
    const devices = parseContentStyleDevices(entry.devices, target, `${path}.devices`);
    return { id, name, target, values, ...(entry.default ? { default: true } : {}), ...(devices ? { devices } : {}) };
  });
}

function valuesForDevice(base: ContentStyleValues | undefined, devices: ContentStyleDevices | undefined, device: PanoPlayerDevice) {
  return { ...base, ...(device === "desktop" ? undefined : devices?.[device]) };
}

export function inheritedContentStyle(
  styles: readonly ProjectContentStyle[] | undefined,
  target: ContentStyleTarget,
  styleId: string | undefined,
  device: PanoPlayerDevice,
): ContentStyleValues {
  const defaultStyle = styles?.find((style) => style.target === target && style.default);
  const named = styleId ? styles?.find((style) => style.id === styleId && style.target === target) : undefined;
  return { ...valuesForDevice(defaultStyle?.values, defaultStyle?.devices, device), ...valuesForDevice(named?.values, named?.devices, device) };
}

type HotspotFields = { nested?: string; key: string };
function hotspotStyleField(target: ProjectHotspotDefinition["type"], field: Field): HotspotFields {
  if (target === "graphic" && (field === "fill" || field === "stroke" || field === "strokeWidth")) return { nested: "graphic", key: field };
  if (target === "callout") {
    if (field === "background" || field === "color" || field === "fontSize" || field === "borderRadius") return { nested: "appearance", key: field };
    if (field === "stroke") return { nested: "line", key: "color" };
    if (field === "strokeWidth") return { nested: "line", key: "width" };
  }
  if (target === "portal" && (field === "stroke" || field === "strokeWidth")) return { nested: "frame", key: field === "stroke" ? "color" : "thickness" };
  return { key: field };
}

export function applyHotspotStyleFields(
  hotspot: ProjectHotspotDefinition, values: ContentStyleValues, remove?: readonly Field[],
): ProjectHotspotDefinition {
  const result = { ...hotspot } as Record<string, unknown>;
  const allowed: readonly Field[] = CONTENT_STYLE_FIELDS[hotspot.type];
  for (const field of allowed) {
    if (!(field in values) && !remove?.includes(field)) continue;
    const { nested, key } = hotspotStyleField(hotspot.type, field);
    const source = nested ? result[nested] : result;
    if (nested && hotspot.type === "graphic" && isRecord(source) && source.kind === "svg") continue;
    const target = nested ? { ...(isRecord(source) ? source : {}) } : result;
    const value = values[field];
    if (value === undefined) delete target[key];
    else target[key] = value;
    if (nested) result[nested] = target;
  }
  return result as ProjectHotspotDefinition;
}

export function hotspotStyleFields(hotspot: ProjectHotspotDefinition): ContentStyleValues {
  const result: Record<string, string | number> = {};
  const record = hotspot as Record<string, unknown>;
  for (const field of CONTENT_STYLE_FIELDS[hotspot.type]) {
    const { nested, key } = hotspotStyleField(hotspot.type, field);
    const value = nested ? record[nested] : record;
    const own = isRecord(value) ? value[key] : undefined;
    if (typeof own === "number" || typeof own === "string") result[field] = own;
  }
  return result;
}

export function resolveContentHotspot(
  hotspot: ProjectHotspotDefinition, styles: readonly ProjectContentStyle[] | undefined, device: PanoPlayerDevice,
): ProjectHotspotDefinition {
  const overrides = device === "desktop" ? undefined : hotspot.styleDevices?.[device];
  const inherited = inheritedContentStyle(styles, hotspot.type, hotspot.styleId, device);
  if (!Object.keys(inherited).length && !overrides) return hotspot;
  return applyHotspotStyleFields(hotspot, { ...inherited, ...hotspotStyleFields(hotspot), ...overrides });
}

export function resolveContentPopup(
  popup: ProjectPopupDefinition, styles: readonly ProjectContentStyle[] | undefined, device: PanoPlayerDevice,
): PopupAppearance {
  return { ...inheritedContentStyle(styles, "popup", popup.styleId, device), ...valuesForDevice(popup.appearance, popup.devices, device) };
}

export function resolveContentMarker<T extends PanoMapSpotDefinition | PanoGeoMapSpot>(
  marker: T, styles: readonly ProjectContentStyle[] | undefined, device: PanoPlayerDevice,
): T {
  const { iconSize, color } = inheritedContentStyle(styles, "mapMarker", marker.styleId, device);
  const own = device === "desktop" ? undefined : marker.styleDevices?.[device];
  const size = own?.iconSize ?? marker.iconSize ?? iconSize;
  const tint = own?.color ?? marker.color ?? color;
  return size === marker.iconSize && tint === marker.color ? marker : { ...marker, iconSize: size, color: tint };
}
