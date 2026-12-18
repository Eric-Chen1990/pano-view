import type { PanoOverlayAlign, PanoOverlayAnchor } from "./overlay/align";
import type { PanoSceneMenuAppearance } from "./pano-scene-menu";

export const PANO_PLAYER_SKIN_TEMPLATES = ["classic-dark", "simple-light"] as const;
export type PanoPlayerSkinTemplateId = (typeof PANO_PLAYER_SKIN_TEMPLATES)[number];
export const PANO_PLAYER_MENU_EDGES = ["top", "bottom", "left", "right"] as const;
export type PanoPlayerMenuEdge = (typeof PANO_PLAYER_MENU_EDGES)[number];

export type PanoPlayerSkinOverrides = {
  /** `#RGB` or `#RRGGBB`. */
  accent?: string;
  /** Corner radius in CSS pixels, from 0 through 32. */
  radius?: number;
  menuEdge?: PanoPlayerMenuEdge;
  /** Initial expanded state of the scene menu. The visitor can still collapse it. */
  menuExpanded?: boolean;
};

/** Optional player chrome. Only the template id and explicit overrides are stored. */
export type PanoPlayerSkin = {
  template: PanoPlayerSkinTemplateId;
  overrides?: PanoPlayerSkinOverrides;
};

export type PlayerChromeStyle = Record<`--${string}`, string>;

export type ResolvedPlayerChrome = {
  menuKey: string;
  menuExpanded: boolean;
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

/** Parse a project skin. Undefined leaves the built-in player appearance unchanged. */
export function parsePlayerSkin(value: unknown): PanoPlayerSkin | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("skin: expected an object");
  const record = value as Record<string, unknown>;
  if (!isTemplate(record.template)) throw new Error("skin.template: expected classic-dark or simple-light");
  const known = new Set(["template", "overrides"]);
  for (const key of Object.keys(record)) {
    if (!known.has(key)) throw new Error(`skin: unsupported field ${key}`);
  }
  if (record.overrides === undefined) return { template: record.template };
  if (!record.overrides || typeof record.overrides !== "object" || Array.isArray(record.overrides)) {
    throw new Error("skin.overrides: expected an object");
  }
  const overrides = record.overrides as Record<string, unknown>;
  const overrideKeys = new Set(["accent", "radius", "menuEdge", "menuExpanded"]);
  for (const key of Object.keys(overrides)) {
    if (!overrideKeys.has(key)) throw new Error(`skin.overrides: unsupported field ${key}`);
  }
  const parsed: PanoPlayerSkinOverrides = {};
  if (overrides.accent !== undefined) {
    if (typeof overrides.accent !== "string" || !ACCENT.test(overrides.accent)) {
      throw new Error("skin.overrides.accent: expected a #RGB or #RRGGBB color");
    }
    parsed.accent = overrides.accent;
  }
  if (overrides.radius !== undefined) {
    if (typeof overrides.radius !== "number" || !Number.isFinite(overrides.radius) || overrides.radius < 0 || overrides.radius > 32) {
      throw new Error("skin.overrides.radius: expected a number from 0 to 32");
    }
    parsed.radius = overrides.radius;
  }
  if (overrides.menuEdge !== undefined) {
    if (!isMenuEdge(overrides.menuEdge)) throw new Error("skin.overrides.menuEdge: expected top, bottom, left, or right");
    parsed.menuEdge = overrides.menuEdge;
  }
  if (overrides.menuExpanded !== undefined) {
    if (typeof overrides.menuExpanded !== "boolean") throw new Error("skin.overrides.menuExpanded: expected a boolean");
    parsed.menuExpanded = overrides.menuExpanded;
  }
  return Object.keys(parsed).length ? { template: record.template, overrides: parsed } : { template: record.template };
}

/** Map a saved skin onto scene-menu props and viewer CSS variables. */
export function resolvePlayerChrome(skin: PanoPlayerSkin | undefined): ResolvedPlayerChrome {
  if (!skin) return { menuKey: "default", menuExpanded: true, tourAnchor: "top" };
  const template = TEMPLATES[skin.template];
  const accent = skin.overrides?.accent ?? template.accent;
  const radius = skin.overrides?.radius ?? template.radius;
  const edge: PanoOverlayAlign = skin.overrides?.menuEdge ?? "bottom";
  const menuExpanded = skin.overrides?.menuExpanded ?? true;
  const buttonRadius = Math.max(0, radius - 2);
  return {
    menuKey: `${skin.template}:${accent}:${radius}:${edge}:${menuExpanded}`,
    menuExpanded,
    menuAnchor: { align: edge },
    tourAnchor: edge === "top" ? "bottom" : "top",
    menuAppearance: {
      background: template.menuBackground,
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
