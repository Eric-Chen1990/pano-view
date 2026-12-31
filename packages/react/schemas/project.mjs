import {
  array, boolean, choice, draft, nonblank, nonnegative, number, object,
  positive, range, ref, safeInteger, string, tagged, unit,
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
  easing: {
    ...choice("linear", "easeIn", "easeOut", "easeInOut", "hold"),
    description: "Transition from this keyframe to the next. Missing values stay linear. The last keyframe ignores this field.",
  },
}, ["time", "yaw", "pitch"]);
const videoFile = object({ src: resource, type: nonblank }, ["src"]);
const playerMenuFields = {
  menuEdge: choice("top", "bottom", "left", "right"),
  menuExpanded: boolean,
  menuItemWidth: range(32, 320),
  menuItemHeight: range(32, 320),
  menuLabelAlign: choice("start", "center", "end"),
  menuShowArrows: boolean,
  menuShowVisited: boolean,
};

const hexColor = { ...string, pattern: "^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$" };
const playbackSettings = {
  autoRotate: boolean, rotationSpeed: range(-90, 90), rotationStartMs: range(0, 30000), rotationResumeMs: range(0, 30000),
  audio: resource, audioVolume: unit, audioLoop: boolean, audioFadeMs: range(0, 10000), audioDuckVolume: unit,
  transition: choice("none", "crossfade", "dissolve", "blackout", "zoom", "slideRightToLeft", "circleOpen", "filmBurn"),
  transitionDuration: range(0, 10), defaultFov: range(5, 175), dragSpeed: range(0.1, 3),
};
const playerCorners = choice("top-left", "top-right", "bottom-left", "bottom-right");
const popupPlayback = { autoplay: boolean, loop: boolean, muted: boolean, volume: unit };
const definitions = {
  PlayerAppearance: object({
    font: choice("system", "sans-serif", "serif", "monospace"), panelColor: hexColor, panelOpacity: unit,
    panelRadius: range(0, 40), panelBlur: range(0, 32), panelShadow: boolean,
    toolbar: boolean, navigationControls: boolean, viewingControls: boolean, audioControls: boolean,
    buttons: array({ type: "string", ...choice("previous", "next", "zoomOut", "zoomIn", "reset", "left", "right", "up", "down", "rotate", "audio", "gyro", "vr", "fullscreen") }, { uniqueItems: true }),
    toolbarEdge: choice("top", "bottom", "left", "right"), buttonSize: range(28, 80), buttonGap: range(0, 32),
    toolbarBackground: hexColor, toolbarRadius: range(0, 40), groupToolbar: boolean, toolbarAutoHideMs: range(0, 30000),
    brandVisible: boolean, brandAnchor: playerCorners, logoWidth: range(24, 320),
    mapVisible: boolean, mapAnchor: playerCorners, mapPresentation: choice("panel", "dialog"), mapWidth: range(40, 640), mapHeight: range(40, 560), mapExpanded: boolean,
    tourVisible: boolean, tourEdge: choice("top", "bottom"), tourProgress: boolean, tourStepNavigation: boolean, tourProgressBar: boolean, loader: boolean,
    loaderStyle: choice("bar", "ring", "spinner", "dots", "wave", "pulse"), loaderPercent: boolean,
    loaderWidth: range(120, 640), loaderBackground: hexColor, hintsVisible: boolean,
    hintPosition: choice("top", "center", "bottom"), introPosition: choice("top", "center", "bottom"), coverOpacity: unit,
  }),
  Player: object({
    adjustments: object({
      exposure: range(-2, 2), saturation: range(-1, 1), contrast: range(-1, 1),
      clarity: range(-1, 1), sharpen: unit, blur: unit,
    }),
    ...playbackSettings, brandTitle: nonblank, brandSubtitle: nonblank, logo: resource, brandUrl: nonblank, copyright: nonblank,
    cover: resource, introTitle: nonblank, introButton: nonblank, startScreen: boolean, introAnimation: boolean,
    startTour: boolean, hint: nonblank, gyro: boolean, vr: boolean, audioAutoplay: boolean, zoomStep: range(1, 40), directionStep: range(1, 90),
    loopNavigation: boolean, pauseTourWithPopup: boolean, loadDelay: range(0, 10000), loadLabel: nonblank,
    appearance: ref("PlayerAppearance"), devices: object({ tablet: ref("PlayerAppearance"), phone: ref("PlayerAppearance") }),
  }),
  ContentStyleValues: object({
    width: range(0.01, 1600), height: range(0.01, 180), opacity: unit, fillOpacity: unit,
    backdropColor: hexColor, backdropBlur: range(0, 32), maxHeight: range(120, 1200), openFadeMs: range(0, 2000),
    color: hexColor, background: hexColor, fill: hexColor, stroke: hexColor,
    fontSize: range(1, 256), borderRadius: range(0, 128), strokeWidth: range(0, 128),
    iconSize: range(8, 128), padding: range(0, 64), radius: range(0, 64), backdropOpacity: unit,
    layout: choice("stack", "media-left", "media-right", "gallery"),
    presentation: choice("center", "drawer", "side", "fullscreen"),
  }),
  ContentStyleDevices: object({ tablet: ref("ContentStyleValues"), phone: ref("ContentStyleValues") }),
  ContentStyle: object({
    id: nonblank, name: nonblank, default: boolean, values: ref("ContentStyleValues"), devices: ref("ContentStyleDevices"),
    target: choice("text", "graphic", "polygon", "polyline", "callout", "portal", "image", "video", "audio", "sequence", "iframe", "popup", "mapMarker"),
  }, ["id", "name", "target", "values"]),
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
  SceneTimeline: {
    ...object({
      duration: {
        ...positive,
        description: "Optional authored scene length in seconds. Empty keyframes are allowed only when this duration is set.",
      },
      keyframes: array(keyframe),
    }, ["keyframes"]),
    if: { properties: { keyframes: { type: "array", maxItems: 0 } }, required: ["keyframes"] },
    then: { required: ["duration"], properties: { duration: positive } },
  },
  TourStep: object({
    sceneId: nonblank,
    duration: positive,
    camera: array(keyframe),
    hotspotTimes: array(object({
      hotspotId: nonblank,
      range: { anyOf: [object({
        start: nonnegative,
        end: positive,
        enter: object({ effect: choice("none", "fade", "scale"), duration: nonnegative }, ["effect", "duration"]),
        exit: object({ effect: choice("none", "fade", "scale"), duration: nonnegative }, ["effect", "duration"]),
      }, ["start", "end"]), { type: "null" }] },
    }, ["hotspotId", "range"])),
    transition: choice("none", "crossfade", "dissolve", "blackout", "zoom"),
  }, ["sceneId"]),
  Tour: object({ steps: array(ref("TourStep"), { minItems: 1 }) }, ["steps"]),
  PlayerMenuSettings: object(playerMenuFields),
  PlayerSkin: object({
    template: choice("classic-dark", "simple-light"),
    overrides: object({
      accent: { ...string, pattern: "^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$" },
      radius: range(0, 32),
      ...playerMenuFields,
    }),
    devices: object({ tablet: ref("PlayerMenuSettings"), phone: ref("PlayerMenuSettings") }),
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
      description: "Camera keyframes in seconds. A video scene samples them from the media clock. duration can stand alone with an empty keyframes array.",
    },
    blurRegions: array(ref("BlurRegion")),
    playback: object(playbackSettings),
    floorId: { ...nonblank, description: "ID of a floor declared in floors. Omit to leave the scene off a specific floor." },
    zone: { ...nonblank, description: "Search label. A zone does not create its own map." },
  }, ["id", "source"]),
  Floor: object({
    id: { ...nonblank, description: "Unique floor ID within the project." },
    title: nonblank,
    map: ref("Map"),
  }, ["id"]),
  PopupAppearance: object({
    layout: choice("stack", "media-left", "media-right", "gallery"),
    presentation: choice("center", "drawer", "side", "fullscreen"),
    width: range(160, 1600), padding: range(0, 64), radius: range(0, 64),
    background: { ...string, pattern: "^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$" }, backdropOpacity: unit,
    backdropColor: hexColor, backdropBlur: range(0, 32), maxHeight: range(120, 1200), openFadeMs: range(0, 2000),
  }),
  Popup: object({
    id: nonblank, title: nonblank, blocks: array(ref("PopupBlock")),
    appearance: ref("PopupAppearance"),
    devices: object({ tablet: ref("PopupAppearance"), phone: ref("PopupAppearance") }),
    dismissOnBackdrop: boolean, pauseTour: boolean, showCloseButton: boolean, styleId: nonblank,
  }, ["id", "title", "blocks"]),
  PopupBlock: {
    oneOf: [
      tagged("text", { id: nonblank, text: string }, ["id", "text"]),
      tagged("heading", { id: nonblank, text: string }, ["id", "text"]),
      tagged("richText", { id: nonblank, text: string }, ["id", "text"]),
      tagged("separator", { id: nonblank }, ["id"]),
      tagged("gallery", { id: nonblank, images: array(object({ src: resource, alt: string }, ["src"]), { minItems: 1 }),
        thumbnails: boolean, intervalMs: range(1000, 30000) }, ["id", "images"]),
      tagged("button", { id: nonblank, label: nonblank, target: { oneOf: [
        object({ kind: { const: "url" }, href: { ...nonblank, pattern: "^https?://" } }, ["kind", "href"]),
        object({ kind: { const: "scene" }, sceneId: nonblank }, ["kind", "sceneId"]),
      ] } }, ["id", "label", "target"]),
      tagged("image", { id: nonblank, src: resource, alt: string }, ["id", "src"]),
      tagged("video", { id: nonblank, src: resource, poster: string, ...popupPlayback }, ["id", "src"]),
      tagged("audio", { id: nonblank, src: resource, ...popupPlayback }, ["id", "src"]),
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
      icon: resource, iconSize: range(8, 128), color: hexColor, styleId: nonblank, styleDevices: ref("ContentStyleDevices"),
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
      icon: resource, iconSize: range(8, 128), color: hexColor, styleId: nonblank, styleDevices: ref("ContentStyleDevices"),
      heading: { ...number, description: "Clockwise degrees from true north when viewer yaw is zero." },
    }, ["id", "sceneId", "positions"])),
  }, ["spots"]),
};

export const projectSchema = {
  $schema: draft,
  title: "Pano View project.json",
  description: "A loadable static panorama tour. Run parsePanoProject after schema validation to check references and semantics.",
  ...object({
    schemaVersion: { enum: [1, 2] },
    title: nonblank,
    initialSceneId: { ...nonblank, description: "ID of an existing scene. Defaults to the first scene." },
    hotspotSizing: {
      ...ref("HotspotSizing"),
      description: "Default cross-device floating hotspot size compensation for every scene. Individual hotspots may override with sizing.",
    },
    scenes: array(ref("Scene"), { minItems: 1 }),
    popups: array(ref("Popup")),
    floors: array(ref("Floor"), { minItems: 1 }),
    contentStyles: array(ref("ContentStyle")),
    player: ref("Player"),
    assetLibrary: array(object({
      id: nonblank,
      name: nonblank,
      path: resource,
      kind: choice("image", "video", "audio", "document"),
      folder: nonblank,
    }, ["id", "name", "path", "kind"])),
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
