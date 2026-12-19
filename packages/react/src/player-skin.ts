import type { PanoOverlayAlign, PanoOverlayAnchor } from "./overlay/align";
import type { PanoSceneMenuAppearance } from "./pano-scene-menu";

export const PANO_PLAYER_SKIN_TEMPLATES = ["classic-dark", "simple-light"] as const;
export type PanoPlayerSkinTemplateId = (typeof PANO_PLAYER_SKIN_TEMPLATES)[number];
export const PANO_PLAYER_MENU_EDGES = ["top", "bottom", "left", "right"] as const;
export type PanoPlayerMenuEdge = (typeof PANO_PLAYER_MENU_EDGES)[number];

export const PANO_PLAYER_DEVICES = ["desktop", "tablet", "phone"] as const;
export type PanoPlayerDevice = (typeof PANO_PLAYER_DEVICES)[number];

export function playerDeviceForSize(width: number, height: number): PanoPlayerDevice {
  if (width <= 0 || height <= 0) return "desktop";
  if (width < 600 || Math.min(width, height) < 480) return "phone";
  return width < 1024 ? "tablet" : "desktop";
}

export type PanoPlayerMenuSettings = {
  menuEdge?: PanoPlayerMenuEdge;
  menuExpanded?: boolean;
  menuItemWidth?: number;
  menuItemHeight?: number;
  menuLabelAlign?: PanoSceneMenuAppearance["labelAlign"];
  menuShowArrows?: boolean;
  menuShowVisited?: boolean;
};

export type PanoPlayerSkinOverrides = PanoPlayerMenuSettings & {
  /** `#RGB` or `#RRGGBB`. */
  accent?: string;
  /** Corner radius in CSS pixels, from 0 through 32. */
  radius?: number;
};

/** Optional player chrome. Only the template id and explicit overrides are stored. */
export type PanoPlayerSkin = {
  template: PanoPlayerSkinTemplateId;
  overrides?: PanoPlayerSkinOverrides;
  devices?: Partial<Record<Exclude<PanoPlayerDevice, "desktop">, PanoPlayerMenuSettings>>;
};

export type PlayerChromeStyle = Record<`--${string}`, string>;

export type ResolvedPlayerChrome = {
  menuKey: string;
  menuExpanded: boolean;
  menuShowArrows: boolean;
  menuShowVisited: boolean;
  menuAnchor?: PanoOverlayAnchor;
  menuAppearance?: PanoSceneMenuAppearance;
  tourAnchor: "top" | "bottom";
  style?: PlayerChromeStyle;
};

const ACCENT = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

type SkinTemplate = {
  menuBackground: string;
  labelBackground: string;
  labelColor: string;
  controlColor: string;
  controlBackground: string;
  selection: string;
  accent: string;
  dialogBackground: string;
  dialogColor: string;
  dialogBorder: string;
  dialogMuted: string;
  tourBackground: string;
  tourColor: string;
  radius: number;
};

const TEMPLATES: Record<PanoPlayerSkinTemplateId, SkinTemplate> = {
  "classic-dark": {
    menuBackground: "rgba(16, 16, 16, 0.72)",
    labelBackground: "rgba(0, 0, 0, 0.55)",
    labelColor: "#ffffff",
    controlColor: "#ffffff",
    controlBackground: "rgba(255, 255, 255, 0.12)",
    selection: "#ffffff",
    accent: "#df6b42",
    dialogBackground: "#161b22",
    dialogColor: "#f4f4f4",
    dialogBorder: "1px solid #39424e",
    dialogMuted: "#a7b4c4",
    tourBackground: "rgb(8 20 24 / 82%)",
    tourColor: "#e7f2f5",
    radius: 8,
  },
  "simple-light": {
    menuBackground: "rgba(255, 255, 255, 0.94)",
    labelBackground: "rgba(255, 255, 255, 0.82)",
    labelColor: "#1c2430",
    controlColor: "#1c2430",
    controlBackground: "rgba(20, 32, 48, 0.08)",
    selection: "#1d6fbf",
    accent: "#1d6fbf",
    dialogBackground: "#f7f8fa",
    dialogColor: "#1c2430",
    dialogBorder: "1px solid #d5dbe3",
    dialogMuted: "#5c6b7a",
    tourBackground: "rgb(255 255 255 / 94%)",
    tourColor: "#1c2430",
    radius: 16,
  },
};

function accentInk(accent: string): string {
  const hex = accent.length === 4
    ? `#${accent[1]}${accent[1]}${accent[2]}${accent[2]}${accent[3]}${accent[3]}`
    : accent;
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance > 0.62 ? "#102018" : "#ffffff";
}

function isTemplate(value: unknown): value is PanoPlayerSkinTemplateId {
  return PANO_PLAYER_SKIN_TEMPLATES.some((template) => template === value);
}

function isMenuEdge(value: unknown): value is PanoPlayerMenuEdge {
  return PANO_PLAYER_MENU_EDGES.some((edge) => edge === value);
}

const MENU_KEYS = [
  "menuEdge", "menuExpanded", "menuItemWidth", "menuItemHeight", "menuLabelAlign",
  "menuShowArrows", "menuShowVisited",
] as const;

function skinRecord(value: unknown, path: string, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${path}: expected an object`);
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) throw new Error(`${path}: unsupported field ${key}`);
  }
  return record;
}

function skinNumber(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${path}: expected a number from ${min} to ${max}`);
  }
  return value;
}

function parseMenu(record: Record<string, unknown>, path: string): PanoPlayerMenuSettings {
  const parsed: PanoPlayerMenuSettings = {};
  if (record.menuEdge !== undefined) {
    if (!isMenuEdge(record.menuEdge)) throw new Error(`${path}.menuEdge: invalid menu position`);
    parsed.menuEdge = record.menuEdge;
  }
  for (const key of ["menuExpanded", "menuShowArrows", "menuShowVisited"] as const) {
    const value = record[key];
    if (value === undefined) continue;
    if (typeof value !== "boolean") throw new Error(`${path}.${key}: expected a boolean`);
    parsed[key] = value;
  }
  for (const key of ["menuItemWidth", "menuItemHeight"] as const) {
    if (record[key] !== undefined) parsed[key] = skinNumber(record[key], `${path}.${key}`, 32, 320);
  }
  const align = record.menuLabelAlign;
  if (align !== undefined) {
    if (align !== "start" && align !== "center" && align !== "end") {
      throw new Error(`${path}.menuLabelAlign: invalid label alignment`);
    }
    parsed.menuLabelAlign = align;
  }
  return parsed;
}

/** Undefined leaves the built-in player appearance unchanged. */
export function parsePlayerSkin(value: unknown): PanoPlayerSkin | undefined {
  if (value === undefined) return undefined;
  const record = skinRecord(value, "skin", ["template", "overrides", "devices"]);
  if (!isTemplate(record.template)) throw new Error("skin.template: expected classic-dark or simple-light");
  const result: PanoPlayerSkin = { template: record.template };
  if (record.overrides !== undefined) {
    const overrides = skinRecord(record.overrides, "skin.overrides", [...MENU_KEYS, "accent", "radius"]);
    const parsed: PanoPlayerSkinOverrides = parseMenu(overrides, "skin.overrides");
    const accent = overrides.accent;
    if (accent !== undefined) {
      if (typeof accent !== "string" || !ACCENT.test(accent)) {
        throw new Error("skin.overrides.accent: expected a #RGB or #RRGGBB color");
      }
      parsed.accent = accent;
    }
    if (overrides.radius !== undefined) parsed.radius = skinNumber(overrides.radius, "skin.overrides.radius", 0, 32);
    if (Object.keys(parsed).length) result.overrides = parsed;
  }
  if (record.devices !== undefined) {
    const devices = skinRecord(record.devices, "skin.devices", ["tablet", "phone"]);
    for (const device of ["tablet", "phone"] as const) {
      if (devices[device] === undefined) continue;
      const path = `skin.devices.${device}`;
      const parsed = parseMenu(skinRecord(devices[device], path, MENU_KEYS), path);
      if (Object.keys(parsed).length) (result.devices ??= {})[device] = parsed;
    }
  }
  return result;
}

/** Map a saved skin onto scene-menu props and viewer CSS variables. */
export function resolvePlayerChrome(
  skin: PanoPlayerSkin | undefined,
  device: PanoPlayerDevice = "desktop",
): ResolvedPlayerChrome {
  if (!skin) return {
    menuKey: "default", menuExpanded: true, menuShowArrows: true, menuShowVisited: false, tourAnchor: "top",
  };
  const overrides = { ...skin.overrides, ...(device === "desktop" ? undefined : skin.devices?.[device]) };
  const template = TEMPLATES[skin.template];
  const accent = skin.overrides?.accent ?? template.accent;
  const radius = skin.overrides?.radius ?? template.radius;
  const edge: PanoOverlayAlign = overrides.menuEdge ?? "bottom";
  const menuExpanded = overrides.menuExpanded ?? true;
  const buttonRadius = Math.max(0, radius - 2);
  return {
    menuKey: `${skin.template}:${accent}:${radius}:${edge}:${menuExpanded}`,
    menuExpanded,
    menuShowArrows: overrides.menuShowArrows ?? true,
    menuShowVisited: overrides.menuShowVisited ?? false,
    menuAnchor: { align: edge },
    tourAnchor: edge === "top" ? "bottom" : "top",
    menuAppearance: {
      background: template.menuBackground,
      ...(overrides.menuItemWidth === undefined ? {} : { itemWidth: overrides.menuItemWidth }),
      ...(overrides.menuItemHeight === undefined ? {} : { itemHeight: overrides.menuItemHeight }),
      ...(overrides.menuLabelAlign === undefined ? {} : { labelAlign: overrides.menuLabelAlign }),
      borderRadius: radius,
      selectionColor: skin.overrides?.accent ? accent : template.selection,
      focusColor: accent,
      labelBackground: template.labelBackground,
      labelColor: template.labelColor,
      controlColor: template.controlColor,
      controlBackground: template.controlBackground,
    },
    style: {
      "--pano-dialog-background": template.dialogBackground,
      "--pano-dialog-color": template.dialogColor,
      "--pano-dialog-border": template.dialogBorder,
      "--pano-dialog-muted-color": template.dialogMuted,
      "--pano-dialog-radius": `${radius}px`,
      "--pano-dialog-focus-color": accent,
      "--pano-tour-background": template.tourBackground,
      "--pano-tour-color": template.tourColor,
      "--pano-tour-radius": `${radius}px`,
      "--pano-tour-button-radius": `${buttonRadius}px`,
      "--pano-tour-accent": accent,
      "--pano-tour-accent-color": accentInk(accent),
      "--pano-scene-menu-radius": `${radius}px`,
    },
  };
}
