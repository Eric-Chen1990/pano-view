import { isRecord, requiredString } from "../../../../shared/viewer-config";
import { PanoDataError } from "./errors";
import { resolveResource } from "./viewer";
import { parsePopupAppearance, parsePopupDevices, type PopupAppearance, type PopupAppearanceDevices } from "./popup-layout";

export type PopupGalleryImage = { src: string; alt?: string };
type PopupPlayback = { autoplay?: boolean; loop?: boolean; muted?: boolean; volume?: number };

export type ProjectPopupBlock = { id: string } & (
  | { type: "text" | "heading" | "richText"; text: string }
  | { type: "separator" }
  | { type: "gallery"; images: PopupGalleryImage[]; thumbnails?: boolean; intervalMs?: number }
  | { type: "button"; label: string; target: { kind: "url"; href: string } | { kind: "scene"; sceneId: string } }
  | { type: "image"; src: string; alt?: string }
  | ({ type: "video"; src: string; poster?: string } & PopupPlayback)
  | ({ type: "audio"; src: string } & PopupPlayback)
);
export type ProjectPopupDefinition = {
  id: string;
  title: string;
  blocks: ProjectPopupBlock[];
  styleId?: string;
  appearance?: PopupAppearance;
  devices?: PopupAppearanceDevices;
  dismissOnBackdrop?: boolean;
  showCloseButton?: boolean;
  pauseTour?: boolean;
};
export type PopupAssetUrlContext = {
  defaultUrl: string;
  popupId: string;
  blockId: string;
  field: "src" | "poster";
  imageIndex?: number;
};
export type PopupAssetUrlResolver = (path: string, context: PopupAssetUrlContext) => string;

export function isPopupMediaBlock(block: ProjectPopupBlock): block is Extract<ProjectPopupBlock, { type: "image" | "video" | "audio" }> {
  return block.type === "image" || block.type === "video" || block.type === "audio";
}

function linkUrl(href: string, path: string) {
  if (!href) return;
  const url = new URL(href);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error(`${path}: expected an HTTP(S) URL`);
}

function parsePopupPlayback(block: Record<string, unknown>, path: string): PopupPlayback {
  const playback: PopupPlayback = {};
  for (const key of ["autoplay", "loop", "muted"] as const) {
    const value = block[key];
    if (value === undefined) continue;
    if (typeof value !== "boolean") throw new Error(`${path}.${key}: expected a boolean`);
    playback[key] = value;
  }
  if (block.volume !== undefined) {
    if (typeof block.volume !== "number" || !Number.isFinite(block.volume) || block.volume < 0 || block.volume > 1) {
      throw new Error(`${path}.volume: expected a number from 0 to 1`);
    }
    playback.volume = block.volume;
  }
  return playback;
}

export function parsePopups(value: unknown, draft = false): ProjectPopupDefinition[] | undefined {
  if (value === undefined) return undefined;
  try {
    if (!Array.isArray(value)) throw new Error("popups: expected an array");
    const ids = new Set<string>();
    const string = (input: unknown, field: string, allowEmpty = false) => {
      if (typeof input !== "string" || (!allowEmpty && !input.trim()))
        throw new Error(`${field}: expected a ${allowEmpty ? "string" : "nonempty string"}`);
      return input;
    };
    return value.map((entry, index) => {
      const field = `popups[${index}]`;
      if (!isRecord(entry)) throw new Error(`${field}: expected an object`);
      const id = requiredString(entry.id, `${field}.id`);
      if (ids.has(id)) throw new Error(`${field}.id: duplicate popup ID`);
      ids.add(id);
      const title = string(entry.title, `${field}.title`, draft);
      if (!Array.isArray(entry.blocks)) throw new Error(`${field}.blocks: expected an array`);
      const blockIds = new Set<string>();
      const blocks = entry.blocks.map((block, i): ProjectPopupBlock => {
        const path = `${field}.blocks[${i}]`;
        if (!isRecord(block)) throw new Error(`${path}: expected an object`);
        const id = requiredString(block.id, `${path}.id`);
        if (blockIds.has(id)) throw new Error(`${path}.id: duplicate block ID`);
        blockIds.add(id);
        if (block.type === "text" || block.type === "heading" || block.type === "richText") {
          return { id, type: block.type, text: string(block.text, `${path}.text`, true) };
        }
        if (block.type === "separator") return { id, type: "separator" };
        if (block.type === "gallery") {
          if (!Array.isArray(block.images) || (!draft && !block.images.length)) {
            throw new Error(`${path}.images: expected gallery images`);
          }
          const { thumbnails, intervalMs } = block;
          if (thumbnails !== undefined && typeof thumbnails !== "boolean") throw new Error(`${path}.thumbnails: expected a boolean`);
          if (intervalMs !== undefined && (typeof intervalMs !== "number" || !Number.isFinite(intervalMs) || intervalMs < 1000 || intervalMs > 30000)) {
            throw new Error(`${path}.intervalMs: expected a number from 1000 to 30000`);
          }
          return { id, type: "gallery", ...(thumbnails === undefined ? {} : { thumbnails }),
            ...(intervalMs === undefined ? {} : { intervalMs }), images: block.images.map((image, index) => {
            const item = `${path}.images[${index}]`;
            if (!isRecord(image)) throw new Error(`${item}: expected an image`);
            const src = string(image.src, `${item}.src`, draft);
            if (src && !draft) resolveResource("https://popup.invalid/", src);
            const alt = image.alt === undefined ? undefined : string(image.alt, `${item}.alt`, true);
            return { src, ...(alt ? { alt } : {}) };
          }) };
        }
        if (block.type === "button") {
          const label = string(block.label, `${path}.label`, draft);
          if (!isRecord(block.target)) throw new Error(`${path}.target: expected a button target`);
          if (block.target.kind === "scene") return {
            id, type: "button", label, target: { kind: "scene", sceneId: string(block.target.sceneId, `${path}.target.sceneId`, draft) },
          };
          if (block.target.kind === "url") {
            const href = string(block.target.href, `${path}.target.href`, draft);
            if (!draft) linkUrl(href, `${path}.target.href`);
            return { id, type: "button", label, target: { kind: "url", href } };
          }
          throw new Error(`${path}.target: invalid button target`);
        }
        const src = string(block.src, `${path}.src`, draft);
        if (src) resolveResource("https://popup.invalid/", src);
        if (block.type === "image") return {
          id, type: "image", src,
          ...(block.alt === undefined ? {} : { alt: string(block.alt, `${path}.alt`, true) }),
        };
        if (block.type === "audio") return { id, type: "audio", src, ...parsePopupPlayback(block, path) };
        if (block.type === "video") {
          const poster = block.poster === undefined ? undefined : string(block.poster, `${path}.poster`, true);
          if (poster) resolveResource("https://popup.invalid/", poster);
          return { id, type: "video", src, ...(poster ? { poster } : {}), ...parsePopupPlayback(block, path) };
        }
        throw new Error(`${path}.type: unsupported content block`);
      });
      const appearance = parsePopupAppearance(entry.appearance, `${field}.appearance`);
      const devices = parsePopupDevices(entry.devices, `${field}.devices`);
      for (const key of ["dismissOnBackdrop", "pauseTour", "showCloseButton"] as const) {
        if (entry[key] !== undefined && typeof entry[key] !== "boolean") throw new Error(`${field}.${key}: expected a boolean`);
      }
      const styleId = entry.styleId === undefined ? undefined : requiredString(entry.styleId, `${field}.styleId`);
      return {
        id, title, blocks,
        ...(styleId ? { styleId } : {}),
        ...(appearance ? { appearance } : {}),
        ...(devices ? { devices } : {}),
        ...(typeof entry.dismissOnBackdrop === "boolean" ? { dismissOnBackdrop: entry.dismissOnBackdrop } : {}),
        ...(typeof entry.pauseTour === "boolean" ? { pauseTour: entry.pauseTour } : {}),
        ...(typeof entry.showCloseButton === "boolean" ? { showCloseButton: entry.showCloseButton } : {}),
      };
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Invalid popup content";
    throw new PanoDataError("INVALID_PROJECT", message, { field: message.split(":")[0], cause });
  }
}

export function resolveProjectPopupAssets(
  popup: ProjectPopupDefinition,
  baseUrl: string,
  resolver?: PopupAssetUrlResolver,
): ProjectPopupDefinition {
  return { ...popup, blocks: popup.blocks.map((block) => {
    const resolve = (path: string, field: "src" | "poster", imageIndex?: number) => {
      if (!path) throw new PanoDataError("INVALID_PROJECT", `${popup.id}/${block.id}.${field}: choose a resource`);
      const context = { defaultUrl: resolveResource(baseUrl, path), popupId: popup.id, blockId: block.id, field, ...(imageIndex === undefined ? {} : { imageIndex }) };
      const result = resolver ? resolver(path, context) : context.defaultUrl;
      if (typeof result !== "string" || (!result.startsWith("/") && !/^(https?:|blob:|data:)/i.test(result)))
        throw new PanoDataError("INVALID_CONFIG", "resolvePopupAssetUrl must return an absolute URL or a site-root path");
      return result;
    };
    if (block.type === "gallery") return {
      ...block, images: block.images.map((image, index) => ({ ...image, src: resolve(image.src, "src", index) })),
    };
    if (!isPopupMediaBlock(block)) return { ...block };
    return { ...block, src: resolve(block.src, "src"), ...(block.type === "video" && block.poster ? { poster: resolve(block.poster, "poster") } : {}) };
  }) };
}
