import {
  panoPositionToVector3,
  vector3ToPanoPosition,
  type HotspotCorners,
  type HotspotPosition,
} from "@ericchen1990/pano-view";
import type { HotspotKind } from "./document";

const hotspotMediaKinds = ["image", "video", "audio"] as const;
type HotspotMediaKind = (typeof hotspotMediaKinds)[number];
export type LocalMediaKind = HotspotMediaKind | "svg";

export const mediaAccept: Record<LocalMediaKind, string> = {
  image: "image/*",
  video: "video/*",
  audio: "audio/*,.mp3,.wav,.ogg,.oga,.opus,.m4a,.m4b,.aac,.flac,.weba,.caf",
  svg: "image/svg+xml,.svg",
};

const mimeByExtension: Record<string, string> = {
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  ico: "image/x-icon",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
  m4v: "video/mp4",
  mov: "video/quicktime",
  mp4: "video/mp4",
  ogv: "video/ogg",
  webm: "video/webm",
  aac: "audio/aac",
  caf: "audio/x-caf",
  flac: "audio/flac",
  m4a: "audio/mp4",
  m4b: "audio/mp4",
  mp3: "audio/mpeg",
  oga: "audio/ogg",
  ogg: "audio/ogg",
  opus: "audio/opus",
  wav: "audio/wav",
  weba: "audio/webm",
};

type AssetPickerDetails = { title: string; mediaKind?: LocalMediaKind };

export function hotspotAssetPicker(field: string, type?: HotspotKind): AssetPickerDetails {
  switch (field) {
    case "graphic.src": return { title: "Choose SVG graphic", mediaKind: "svg" };
    case "tooltip.image": return { title: "Choose tooltip image", mediaKind: "image" };
    case "content.image": return { title: "Choose callout image", mediaKind: "image" };
    case "frame.src": return { title: "Choose portal frame image", mediaKind: "image" };
    case "poster": return { title: "Choose hotspot video poster", mediaKind: "image" };
    case "icon": return { title: "Choose audio icon", mediaKind: "image" };
    case "playingIcon": return { title: "Choose audio playing icon", mediaKind: "image" };
    case "src":
      switch (type) {
        case "image": return { title: "Choose hotspot image", mediaKind: "image" };
        case "sequence": return { title: "Choose sprite sheet", mediaKind: "image" };
        case "video": return { title: "Choose hotspot video", mediaKind: "video" };
        case "audio": return { title: "Choose hotspot audio", mediaKind: "audio" };
        case "iframe": return { title: "Choose iframe document" };
      }
  }
  return { title: "Browse assets" };
}

export function popupAssetPicker(
  field: "src" | "poster",
  type: "image" | "video" | "audio",
): AssetPickerDetails {
  if (field === "poster") return { title: "Choose popup video poster", mediaKind: "image" };
  const titles = { image: "Choose popup image", video: "Choose popup video", audio: "Choose popup audio" };
  return { title: titles[type], mediaKind: type };
}

export function audioExtension(type: string) {
  switch (type.split(";")[0]) {
    case "audio/mp3":
    case "audio/mpeg": return "mp3";
    case "application/ogg":
    case "audio/ogg": return "ogg";
    case "audio/x-wav":
    case "audio/wave":
    case "audio/wav": return "wav";
    case "audio/mp4":
    case "audio/x-m4a": return "m4a";
    case "audio/caf":
    case "audio/x-caf": return "caf";
    case "audio/flac":
    case "audio/x-flac": return "flac";
    case "audio/webm": return "weba";
    case "audio/aac": return "aac";
    case "audio/opus": return "opus";
  }
}

function mediaType(file: File) {
  if (file.type === "application/ogg") return "audio/ogg";
  if (file.type && file.type !== "application/octet-stream") return file.type;
  const extension = file.name.match(/\.([a-z\d]+)$/i)?.[1]?.toLowerCase();
  return extension && Object.prototype.hasOwnProperty.call(mimeByExtension, extension)
    ? mimeByExtension[extension]
    : undefined;
}

function matchesMediaType(mime: string, kind: LocalMediaKind) {
  return kind === "svg" ? mime === "image/svg+xml" : mime.startsWith(`${kind}/`);
}

export function matchesLocalMedia(file: File, kind: LocalMediaKind) {
  const mime = mediaType(file);
  return file.size > 0 && mime !== undefined && matchesMediaType(mime, kind);
}

export function selectDroppedMedia(files: readonly File[], directory: boolean): {
  kind: HotspotMediaKind;
  file: File;
} {
  if (directory) throw new Error("Drop a media file instead of a folder.");
  const [file] = files;
  if (files.length !== 1 || !file) throw new Error("Choose one file at a time.");
  if (!file.size) throw new Error("The dropped file is empty.");
  const kind = hotspotMediaKinds.find((kind) => matchesLocalMedia(file, kind));
  if (!kind) throw new Error("Drop an image, video, or audio file.");
  return { kind, file: selectLocalMedia(files, kind) };
}

export async function readDroppedMediaSize(
  file: File,
  kind: "image" | "video",
  signal: AbortSignal,
): Promise<{ width: number; height: number }> {
  const media = kind === "image" ? new Image() : document.createElement("video");
  if (media instanceof HTMLVideoElement) media.preload = "metadata";
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const readyEvent = kind === "image" ? "load" : "loadedmetadata";
      const failure = new Error("Could not read the dimensions of this media file.");
      function cleanup() {
        clearTimeout(timeout);
        media.removeEventListener(readyEvent, ready);
        media.removeEventListener("error", fail);
        signal.removeEventListener("abort", abort);
      }
      function ready() {
        cleanup();
        const [width, height] = media instanceof HTMLVideoElement
          ? [media.videoWidth, media.videoHeight]
          : [media.naturalWidth, media.naturalHeight];
        if (width > 0 && height > 0) resolve({ width, height });
        else reject(failure);
      }
      function fail() {
        cleanup();
        reject(failure);
      }
      function abort() {
        cleanup();
        reject(signal.reason);
      }
      const timeout = setTimeout(fail, 8_000);
      if (signal.aborted) {
        abort();
        return;
      }
      media.addEventListener(readyEvent, ready);
      media.addEventListener("error", fail);
      signal.addEventListener("abort", abort);
      media.src = url;
    });
  } finally {
    media.removeAttribute("src");
    if (media instanceof HTMLVideoElement) media.load();
    URL.revokeObjectURL(url);
  }
}

const initialMediaViewportFraction = 0.34;

export function mediaHotspotSize(
  media: { width: number; height: number },
  viewport: { width: number; height: number },
  verticalFov: number,
) {
  const longest = Math.max(media.width, media.height);
  // Convert the target screen size into angles using the camera's vertical FOV.
  const viewportFraction = initialMediaViewportFraction *
    (Math.min(viewport.width, viewport.height) / viewport.height);
  const halfSize = viewportFraction * Math.tan(verticalFov * Math.PI / 360);
  const angle = (pixels: number) => Math.atan(halfSize * (pixels / longest)) * 360 / Math.PI;
  return { width: angle(media.width), height: angle(media.height) };
}

export function mediaHotspotCorners(
  center: HotspotPosition,
  view: HotspotPosition,
  { width, height }: { width: number; height: number },
  toSource: (point: HotspotPosition) => HotspotPosition,
): HotspotCorners {
  const direction = panoPositionToVector3(center);
  const forward = panoPositionToVector3(view);
  const right = panoPositionToVector3({ yaw: view.yaw + 90, pitch: 0 });
  const up = right.clone().cross(forward);
  // Parallel to the camera plane, with equal on-screen size at the center and edges.
  const depth = direction.dot(forward);
  const halfWidth = depth * Math.tan(width * Math.PI / 360);
  const halfHeight = depth * Math.tan(height * Math.PI / 360);
  const corner = (x: number, y: number) => toSource(vector3ToPanoPosition(
    direction.clone().addScaledVector(right, x).addScaledVector(up, y),
  ));
  return [
    corner(-halfWidth, halfHeight),
    corner(halfWidth, halfHeight),
    corner(halfWidth, -halfHeight),
    corner(-halfWidth, -halfHeight),
  ];
}

export function selectLocalMedia(files: readonly File[], kind: LocalMediaKind, directory = false): File {
  const file = files[0];
  if (directory || files.length !== 1 || !file) {
    throw new Error("Choose one file at a time.");
  }
  const mime = mediaType(file);
  const error = {
    image: "Choose an image file.",
    video: "Choose a video file, such as MP4 or WebM.",
    audio: "Choose an audio file, such as MP3 or WAV.",
    svg: "Choose an SVG image.",
  }[kind];
  if (!file.size || !mime || !matchesMediaType(mime, kind)) {
    throw new Error(error);
  }
  return mime === file.type ? file : new File([file], file.name, {
    type: mime, lastModified: file.lastModified,
  });
}
