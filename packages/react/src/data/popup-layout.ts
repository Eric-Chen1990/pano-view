import { isRecord } from "../../../../shared/viewer-config";
import type { PanoPlayerDevice } from "../player-skin";

export const POPUP_LAYOUTS = ["stack", "media-left", "media-right", "gallery"] as const;
export const POPUP_PRESENTATIONS = ["center", "drawer", "side", "fullscreen"] as const;
export type PopupAppearance = {
  layout?: (typeof POPUP_LAYOUTS)[number];
  presentation?: (typeof POPUP_PRESENTATIONS)[number];
  width?: number;
  padding?: number;
  radius?: number;
  background?: string;
  backdropOpacity?: number;
  backdropColor?: string;
  backdropBlur?: number;
  maxHeight?: number;
  openFadeMs?: number;
};
export type PopupAppearanceDevices = Partial<Record<Exclude<PanoPlayerDevice, "desktop">, PopupAppearance>>;

export function parsePopupAppearance(value: unknown, path: string): PopupAppearance | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error(`${path}: expected an object`);
  const result: PopupAppearance = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    if (key === "layout") {
      const layout = POPUP_LAYOUTS.find((entry) => entry === item);
      if (!layout) throw new Error(`${path}.layout: invalid layout`);
      result.layout = layout;
    } else if (key === "presentation") {
      const presentation = POPUP_PRESENTATIONS.find((entry) => entry === item);
      if (!presentation) throw new Error(`${path}.presentation: invalid presentation`);
      result.presentation = presentation;
    } else if (key === "background" || key === "backdropColor") {
      if (typeof item !== "string" || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(item)) {
        throw new Error(`${path}.${key}: expected a hex color`);
      }
      result[key] = item;
    } else if (key === "width" || key === "padding" || key === "radius" || key === "backdropOpacity" ||
      key === "backdropBlur" || key === "maxHeight" || key === "openFadeMs") {
      const [min, max] = key === "width" ? [160, 1600] : key === "maxHeight" ? [120, 1200] : key === "openFadeMs" ? [0, 2000]
        : key === "backdropOpacity" ? [0, 1] : key === "backdropBlur" ? [0, 32] : [0, 64];
      if (typeof item !== "number" || !Number.isFinite(item) || item < min || item > max) {
        throw new Error(`${path}.${key}: expected a number from ${min} to ${max}`);
      }
      result[key] = item;
    } else {
      throw new Error(`${path}: unsupported field ${key}`);
    }
  }
  return Object.keys(result).length ? result : undefined;
}

export function parsePopupDevices(value: unknown, path: string): PopupAppearanceDevices | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || Object.keys(value).some((key) => key !== "phone" && key !== "tablet")) {
    throw new Error(`${path}: expected tablet and phone overrides`);
  }
  const tablet = parsePopupAppearance(value.tablet, `${path}.tablet`);
  const phone = parsePopupAppearance(value.phone, `${path}.phone`);
  return tablet || phone ? { ...(tablet ? { tablet } : {}), ...(phone ? { phone } : {}) } : undefined;
}
