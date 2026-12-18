import { assertEquirectCoverage, type EquirectCoverage } from "../../../../shared/equirect-coverage";
import { isRecord, requiredString } from "../../../../shared/viewer-config";
import type { SphereScene, VideoScene } from "../scenes";
import type { PanoSceneTimeline } from "../tour/timeline";
import type { PanoVideoTrack, PanoVideoVariant } from "../video/types";
import type { AssetUrlResolver } from "./viewer";
import { resolveResource } from "./viewer";

export type PanoSphereSceneSource = {
  type: "sphere";
  src: string;
  previewUrl: string;
  yawOffset?: number;
  coverage?: EquirectCoverage;
  baseUrl?: string;
};

export type PanoVideoSceneSource = {
  type: "video";
  src?: string;
  poster?: string;
  variants?: PanoVideoVariant[];
  defaultVariantId?: string;
  autoQuality?: boolean;
  fallbackVariantId?: string;
  tracks?: PanoVideoTrack[];
  loop?: boolean;
  muted?: boolean;
  volume?: number;
  autoPlay?: boolean;
  preload?: "none" | "metadata" | "auto";
  crossOrigin?: "" | "anonymous" | "use-credentials";
  yawOffset?: number;
  coverage?: EquirectCoverage;
  baseUrl?: string;
};

export type PanoDirectSceneSource = PanoSphereSceneSource | PanoVideoSceneSource;

function finite(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${field}: expected a finite number`);
  return value;
}

function optionalString(source: Record<string, unknown>, field: string): string | undefined {
  if (source[field] === undefined) return undefined;
  return requiredString(source[field], field);
}

function parseCoverage(value: unknown): EquirectCoverage | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("coverage: expected an object");
  return assertEquirectCoverage({
    fullWidth: finite(value.fullWidth, "coverage.fullWidth"),
    fullHeight: finite(value.fullHeight, "coverage.fullHeight"),
    width: finite(value.width, "coverage.width"),
    height: finite(value.height, "coverage.height"),
    x: finite(value.x, "coverage.x"),
    y: finite(value.y, "coverage.y"),
  });
}

function parseVariants(value: unknown): PanoVideoVariant[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0) throw new Error("variants: expected a nonempty array");
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const field = `variants[${index}]`;
    if (!isRecord(entry)) throw new Error(`${field}: expected an object`);
    const id = requiredString(entry.id, `${field}.id`);
    if (ids.has(id)) throw new Error(`${field}.id: duplicate variant ID`);
    ids.add(id);
    if (!Array.isArray(entry.sources) || entry.sources.length === 0) {
      throw new Error(`${field}.sources: expected a nonempty array`);
    }
    const sources = entry.sources.map((source, sourceIndex) => {
      if (!isRecord(source)) throw new Error(`${field}.sources[${sourceIndex}]: expected an object`);
      const type = optionalString(source, "type");
      return {
        src: requiredString(source.src, `${field}.sources[${sourceIndex}].src`),
        ...(type === undefined ? {} : { type }),
      };
    });
    const width = entry.width === undefined ? undefined : finite(entry.width, `${field}.width`);
    const height = entry.height === undefined ? undefined : finite(entry.height, `${field}.height`);
    if ((width === undefined) !== (height === undefined) || (width !== undefined && (width <= 0 || height! <= 0))) {
      throw new Error(`${field}: width and height must be positive together`);
    }
    let decoding: PanoVideoVariant["decoding"];
    if (entry.decoding !== undefined) {
      if (!isRecord(entry.decoding)) throw new Error(`${field}.decoding: expected an object`);
      const bitrate = finite(entry.decoding.bitrate, `${field}.decoding.bitrate`);
      const framerate = finite(entry.decoding.framerate, `${field}.decoding.framerate`);
      if (bitrate <= 0 || framerate <= 0) throw new Error(`${field}.decoding: expected positive numbers`);
      decoding = { bitrate, framerate };
    }
    const poster = optionalString(entry, "poster");
    return {
      id,
      label: requiredString(entry.label, `${field}.label`),
      ...(width === undefined ? {} : { width, height }),
      ...(poster === undefined ? {} : { poster }),
      ...(decoding === undefined ? {} : { decoding }),
      sources,
    };
  });
}

function parseTracks(value: unknown): PanoVideoTrack[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("tracks: expected an array");
  return value.map((entry, index) => {
    const field = `tracks[${index}]`;
    if (!isRecord(entry)) throw new Error(`${field}: expected an object`);
    const kind = entry.kind;
    if (kind !== undefined && kind !== "subtitles" && kind !== "captions") {
      throw new Error(`${field}.kind: expected subtitles or captions`);
    }
    if (entry.default !== undefined && typeof entry.default !== "boolean") {
      throw new Error(`${field}.default: expected a boolean`);
    }
    const id = optionalString(entry, "id");
    return {
      src: requiredString(entry.src, `${field}.src`),
      srcLang: requiredString(entry.srcLang, `${field}.srcLang`),
      label: requiredString(entry.label, `${field}.label`),
      ...(id === undefined ? {} : { id }),
      ...(kind === undefined ? {} : { kind }),
      ...(entry.default === undefined ? {} : { default: entry.default }),
    };
  });
}

export function isDirectSceneSource(source: object): source is PanoDirectSceneSource {
  return "type" in source && (source.type === "sphere" || source.type === "video");
}

export function parseDirectSceneSource(source: Record<string, unknown>): PanoDirectSceneSource {
  if (source.viewerUrl !== undefined || source.viewerConfig !== undefined) {
    throw new Error("source: sphere and video sources cannot include viewerUrl or viewerConfig");
  }
  const baseUrl = optionalString(source, "baseUrl");
  const yawOffset = source.yawOffset === undefined ? undefined : finite(source.yawOffset, "yawOffset");
  const coverage = parseCoverage(source.coverage);
  const shared = {
    ...(baseUrl === undefined ? {} : { baseUrl }),
    ...(yawOffset === undefined ? {} : { yawOffset }),
    ...(coverage === undefined ? {} : { coverage }),
  };
  if (source.type === "sphere") {
    return {
      type: "sphere",
      src: requiredString(source.src, "src"),
      previewUrl: requiredString(source.previewUrl, "previewUrl"),
      ...shared,
    };
  }
  if (source.type !== "video") throw new Error("type: expected sphere or video");
  const variants = parseVariants(source.variants);
  const src = optionalString(source, "src");
  if (!src && !variants) throw new Error("source: video requires src or variants");
  const volume = source.volume === undefined ? undefined : finite(source.volume, "volume");
  if (volume !== undefined && (volume < 0 || volume > 1)) throw new Error("volume: expected 0 to 1");
  for (const field of ["autoQuality", "loop", "muted", "autoPlay"] as const) {
    if (source[field] !== undefined && typeof source[field] !== "boolean") {
      throw new Error(`${field}: expected a boolean`);
    }
  }
  const autoQuality = typeof source.autoQuality === "boolean" ? source.autoQuality : undefined;
  const loop = typeof source.loop === "boolean" ? source.loop : undefined;
  const muted = typeof source.muted === "boolean" ? source.muted : undefined;
  const autoPlay = typeof source.autoPlay === "boolean" ? source.autoPlay : undefined;
  const preload = source.preload;
  if (preload !== undefined && preload !== "none" && preload !== "metadata" && preload !== "auto") {
    throw new Error("preload: expected none, metadata, or auto");
  }
  const crossOrigin = source.crossOrigin;
  if (crossOrigin !== undefined && crossOrigin !== "" && crossOrigin !== "anonymous" && crossOrigin !== "use-credentials") {
    throw new Error("crossOrigin: expected an empty string, anonymous, or use-credentials");
  }
  const poster = optionalString(source, "poster");
  const defaultVariantId = optionalString(source, "defaultVariantId");
  const fallbackVariantId = optionalString(source, "fallbackVariantId");
  const tracks = parseTracks(source.tracks);
  return {
    type: "video",
    ...shared,
    ...(src === undefined ? {} : { src }),
    ...(poster === undefined ? {} : { poster }),
    ...(variants === undefined ? {} : { variants }),
    ...(defaultVariantId === undefined ? {} : { defaultVariantId }),
    ...(autoQuality === undefined ? {} : { autoQuality }),
    ...(fallbackVariantId === undefined ? {} : { fallbackVariantId }),
    ...(tracks === undefined ? {} : { tracks }),
    ...(loop === undefined ? {} : { loop }),
    ...(muted === undefined ? {} : { muted }),
    ...(volume === undefined ? {} : { volume }),
    ...(autoPlay === undefined ? {} : { autoPlay }),
    ...(preload === undefined ? {} : { preload }),
    ...(crossOrigin === undefined ? {} : { crossOrigin }),
  };
}

export function materializeDirectScene(
  id: string,
  source: PanoDirectSceneSource,
  root: string,
  resolveAssetUrl: AssetUrlResolver | undefined,
  timeline: PanoSceneTimeline | undefined,
): SphereScene | VideoScene {
  const base = source.baseUrl === undefined ? root : resolveResource(root, source.baseUrl);
  const resolve = (path: string) => {
    const defaultUrl = resolveResource(base, path);
    return resolveAssetUrl?.(path, { defaultUrl, kind: "preview", sceneId: id }) ?? defaultUrl;
  };
  const placement = {
    ...(source.yawOffset === undefined ? {} : { yawOffset: source.yawOffset }),
    ...(source.coverage === undefined ? {} : { coverage: source.coverage }),
    ...(timeline === undefined ? {} : { timeline }),
  };
  if (source.type === "sphere") {
    return { id, type: "sphere", src: resolve(source.src), previewUrl: resolve(source.previewUrl), ...placement };
  }
  const variants = source.variants?.map((variant) => ({
    ...variant,
    ...(variant.poster === undefined ? {} : { poster: resolve(variant.poster) }),
    sources: variant.sources.map((entry) => ({ ...entry, src: resolve(entry.src) })),
  }));
  const tracks = source.tracks?.map((track) => ({ ...track, src: resolve(track.src) }));
  return {
    id,
    type: "video",
    ...placement,
    ...(source.src === undefined ? {} : { src: resolve(source.src) }),
    ...(source.poster === undefined ? {} : { poster: resolve(source.poster) }),
    ...(variants === undefined ? {} : { variants }),
    ...(source.defaultVariantId === undefined ? {} : { defaultVariantId: source.defaultVariantId }),
    ...(source.autoQuality === undefined ? {} : { autoQuality: source.autoQuality }),
    ...(source.fallbackVariantId === undefined ? {} : { fallbackVariantId: source.fallbackVariantId }),
    ...(tracks === undefined ? {} : { tracks }),
    ...(source.loop === undefined ? {} : { loop: source.loop }),
    ...(source.muted === undefined ? {} : { muted: source.muted }),
    ...(source.volume === undefined ? {} : { volume: source.volume }),
    ...(source.autoPlay === undefined ? {} : { autoPlay: source.autoPlay }),
    ...(source.preload === undefined ? {} : { preload: source.preload }),
    ...(source.crossOrigin === undefined ? {} : { crossOrigin: source.crossOrigin }),
  };
}
