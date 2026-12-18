import {
  array, boolean, choice, draft, nonblank, nonnegative, number, object,
  positive, range, ref, safeInteger, string, tagged, unit, version,
} from "./common.mjs";
import { hotspotDefinitions } from "./hotspots.mjs";
import { viewerConfig } from "./viewer.mjs";

const length = {
  anyOf: [positive, {
    ...string,
    pattern: "^\\s*0*(?:100(?:\\.0+)?|[1-9]\\d?(?:\\.\\d+)?|0\\.\\d*[1-9]\\d*)%\\s*$",
  }],
  description: "Positive CSS pixels or a percentage in (0, 100], such as 40%.",
};
const insetLength = { anyOf: [number, nonblank] };
const latitudeLongitude = object({ lat: range(-90, 90), lng: range(-180, 180) }, ["lat", "lng"]);
const zoom = range(0, 24);
const viewRange = (limit) => object({ min: limit, max: limit }, ["min", "max"]);
const resource = { ...nonblank, description: "An existing asset path or URL. Relative paths use the project directory." };

const blurPosition = object({ yaw: range(-180, 180), pitch: range(-90, 90) }, ["yaw", "pitch"]);
const blurBase = { id: nonblank, strength: choice("low", "medium", "high") };
const blurShape = {
  ...blurBase,
  center: blurPosition,
  width: { ...positive, exclusiveMaximum: 180 },
  height: { ...positive, exclusiveMaximum: 180 },
  rotation: range(-180, 180),
};
const blurShapeRequired = ["id", "strength", "center", "width", "height", "rotation"];

const coverage = object({
  fullWidth: safeInteger,
  fullHeight: safeInteger,
  width: safeInteger,
  height: safeInteger,
  x: nonnegative,
  y: nonnegative,
}, ["fullWidth", "fullHeight", "width", "height", "x", "y"]);
const keyframe = object({
  time: nonnegative,
  yaw: number,
  pitch: range(-90, 90),
  fov: { ...number, exclusiveMinimum: 0, exclusiveMaximum: 180 },
}, ["time", "yaw", "pitch"]);
const videoFile = object({ src: resource, type: nonblank }, ["src"]);
const definitions = {
  BlurRegion: {
    oneOf: [
      tagged("rectangle", blurShape, blurShapeRequired),
      tagged("ellipse", blurShape, blurShapeRequired),
      tagged("brush", {
        ...blurBase, path: array(blurPosition, { minItems: 1 }),
        radius: { ...positive, exclusiveMaximum: 90 },
      }, ["id", "strength", "path", "radius"]),
    ],
  },
  ...hotspotDefinitions,
  ViewerConfig: viewerConfig(),
  VideoVariant: object({
    id: nonblank,
    label: nonblank,
    width: positive,
    height: positive,
    poster: resource,
    decoding: object({ bitrate: positive, framerate: positive }, ["bitrate", "framerate"]),
    sources: array(videoFile, { minItems: 1 }),
  }, ["id", "label", "sources"]),
  VideoTrack: object({
    id: nonblank,
    src: resource,
    srcLang: nonblank,
    label: nonblank,
    kind: choice("subtitles", "captions"),
    default: boolean,
  }, ["src", "srcLang", "label"]),
  SceneTimeline: object({
    duration: positive,
    keyframes: array(keyframe, { minItems: 1 }),
  }, ["keyframes"]),
  TourStep: object({ sceneId: nonblank, duration: positive }, ["sceneId"]),
  Tour: object({ steps: array(ref("TourStep"), { minItems: 1 }) }, ["steps"]),
  PlayerSkin: object({
    template: choice("classic-dark", "simple-light"),
    overrides: object({
      accent: { ...string, pattern: "^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$" },
      radius: range(0, 32),
      menuEdge: choice("top", "bottom", "left", "right"),
      menuExpanded: boolean,
    }),
  }, ["template"]),
  Scene: object({
    id: { ...nonblank, description: "Unique scene ID within the project." },
    title: nonblank,
    source: {
      oneOf: [
        object({
          viewerUrl: { ...nonblank, description: "Existing viewer.json URL, relative to the project document or absolute." },
          baseUrl: nonblank,
        }, ["viewerUrl"]),
        object({ viewerConfig: ref("ViewerConfig"), baseUrl: nonblank }, ["viewerConfig"]),
        object({
          type: { const: "sphere" },
          src: resource,
          previewUrl: resource,
          baseUrl: nonblank,
          yawOffset: number,
          coverage,
        }, ["type", "src", "previewUrl"]),
        object({
          type: { const: "video" },
          src: resource,
          poster: resource,
          variants: array(ref("VideoVariant"), { minItems: 1 }),
          defaultVariantId: nonblank,
          autoQuality: boolean,
          fallbackVariantId: nonblank,
          tracks: array(ref("VideoTrack")),
          loop: boolean,
          muted: boolean,
          volume: unit,
          autoPlay: boolean,
          preload: choice("none", "metadata", "auto"),
          crossOrigin: choice("", "anonymous", "use-credentials"),
          baseUrl: nonblank,
          yawOffset: number,
          coverage,
        }, ["type"]),
      ],
    },
    initialView: ref("InitialView"),
    viewLimits: object({
      yaw: { ...viewRange(range(-180, 180)), description: "A min greater than max crosses ±180 degrees." },
      pitch: viewRange(range(-90, 90)),
      fov: viewRange(range(1, 179)),
    }),
    initialHorizontalFov: {
      ...positive,
      maximum: 360,
      description: "Initial horizontal field of view in degrees. Ignored when initialView.fov is set; the viewer converts it with the viewport aspect.",
    },
    containCoverage: { ...boolean, description: "Keep the viewport inside a cropped panorama when it fits. WebXR keeps the device pose." },
    northYaw: { ...number, description: "Viewer yaw when facing true north, in degrees." },
    levelCorrection: object({ pitch: range(-90, 90), roll: range(-180, 180) }),
    hotspots: array(ref("Hotspot")),
    timeline: {
      ...ref("SceneTimeline"),
      description: "Camera keyframes in seconds. A video scene samples them from the media clock.",
    },
    blurRegions: array(ref("BlurRegion")),
    floorId: { ...nonblank, description: "ID of a floor declared in floors. Omit to leave the scene off a specific floor." },
    zone: { ...nonblank, description: "Search label. A zone does not create its own map." },
  }, ["id", "source"]),
  Floor: object({
    id: { ...nonblank, description: "Unique floor ID within the project." },
    title: nonblank,
    map: ref("Map"),
  }, ["id"]),
  Popup: object({ id: nonblank, title: nonblank, blocks: array(ref("PopupBlock")) }, ["id", "title", "blocks"]),
  PopupBlock: {
    oneOf: [
      tagged("text", { id: nonblank, text: string }, ["id", "text"]),
      tagged("image", { id: nonblank, src: resource, alt: string }, ["id", "src"]),
      tagged("video", { id: nonblank, src: resource, poster: string }, ["id", "src"]),
      tagged("audio", { id: nonblank, src: resource }, ["id", "src"]),
    ],
  },
  MapPresentation: object({
    mode: choice("panel", "dialog"),
    width: length,
    height: length,
    anchor: object({
      align: choice("top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"),
      axis: choice("horizontal", "vertical"),
      inset: { anyOf: [insetLength, object({ top: insetLength, right: insetLength, bottom: insetLength, left: insetLength })] },
    }),
  }, ["mode"]),
  MapSector: object({
    angle: { ...positive, exclusiveMaximum: 360 },
    radius: positive,
    followFov: boolean,
    color: nonblank,
    opacity: unit,
    strokeColor: nonblank,
    strokeWidth: nonnegative,
    strokeOpacity: unit,
    gradient: object({
      type: choice("radial", "linear"),
      stops: array(object({ offset: unit, color: nonblank, opacity: unit }, ["offset", "color"]), { minItems: 2 }),
    }, ["type", "stops"]),
  }, ["angle", "radius"]),
  Map: object({
    image: resource,
    interaction: choice("fixed", "zoom"),
    presentation: ref("MapPresentation"),
    controls: object({ collapse: boolean, zoom: boolean }),
    iconSize: positive,
    maxScale: { ...number, minimum: 1 },
    dragMotion: { anyOf: [{ const: false }, object({ inertia: boolean, bounce: boolean })] },
    sector: ref("MapSector"),
    spots: array(object({
      id: nonblank,
      sceneId: nonblank,
      x: { ...unit, description: "Normalized horizontal coordinate measured from the left edge." },
      y: { ...unit, description: "Normalized vertical coordinate measured from the top edge." },
      heading: { ...number, description: "Clockwise degrees from image up when viewer yaw is zero." },
      icon: resource,
    }, ["id", "sceneId", "x", "y", "heading"])),
  }, ["image", "spots"]),
  GeoMap: object({
    initialSourceId: { ...nonblank, description: "ID of a basemap source supplied by the host application." },
    presentation: ref("MapPresentation"),
    iconSize: positive,
    controlsLayout: choice("horizontal", "vertical"),
    sector: { anyOf: [{ const: false }, ref("MapSector")] },
    minZoom: zoom,
    maxZoom: zoom,
    initialZoom: zoom,
    spots: array(object({
      id: nonblank,
      sceneId: nonblank,
      positions: { ...object({ wgs84: latitudeLongitude, gcj02: latitudeLongitude, bd09: latitudeLongitude }), minProperties: 1 },
      label: nonblank,
      icon: resource,
      heading: { ...number, description: "Clockwise degrees from true north when viewer yaw is zero." },
    }, ["id", "sceneId", "positions"])),
  }, ["spots"]),
};

export const projectSchema = {
  $schema: draft,
  title: "Pano View project.json",
  description: "A loadable static panorama tour. Run parsePanoProject after schema validation to check references and semantics.",
  ...object({
    schemaVersion: version,
    title: nonblank,
    initialSceneId: { ...nonblank, description: "ID of an existing scene. Defaults to the first scene." },
    hotspotSizing: {
      ...ref("HotspotSizing"),
      description: "Default cross-device floating hotspot size compensation for every scene. Individual hotspots may override with sizing.",
    },
    scenes: array(ref("Scene"), { minItems: 1 }),
    popups: array(ref("Popup")),
    floors: array(ref("Floor"), { minItems: 1 }),
    map: { ...ref("Map"), description: "Legacy single floor plan. Used when the active floor has no map of its own." },
    geoMap: ref("GeoMap"),
    tour: {
      ...ref("Tour"),
      description: "Explicit scene order for an automatic tour. Static steps require duration. Video steps play to the end unless duration ends them early.",
    },
    skin: {
      ...ref("PlayerSkin"),
      description: "Optional player appearance. Stores a built-in template id and only the values that differ from that template.",
    },
  }, ["schemaVersion", "scenes"]),
  $defs: definitions,
};
