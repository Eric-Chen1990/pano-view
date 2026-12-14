import type {
  SceneTransitionPreset,
  PanoViewerState,
  PanoVideoTrack,
  PanoVideoVariant,
  TileLoadProgress,
} from "@ericchen1990/pano-view";
import type { CubemapViewerConfig } from "@ericchen1990/pano-view/data";
import type { EditorHotspot, EditorPolygon } from "./types";

export const INITIAL_VIEW: PanoViewerState = { yaw: 0, pitch: 0, fov: 75 };

export const INITIAL_PROGRESS: TileLoadProgress = {
  requested: 0,
  loaded: 0,
  failed: 0,
  active: 0,
  queued: 0,
};

export const SEQUENCE_SPRITE = "/fixtures/hotspots/sequence-sprite.svg";

const SPACE_WALK_PATH = "/fixtures/360video/space-walk-v1";
export const SPACE_WALK_MP4 = `${SPACE_WALK_PATH}/video-960x512.mp4`;
export const SPACE_WALK_POSTER = `${SPACE_WALK_PATH}/poster.jpg`;

export const SPACE_WALK_VARIANTS: readonly PanoVideoVariant[] = [
  {
    id: "960",
    label: "960 × 512",
    width: 960,
    height: 512,
    poster: SPACE_WALK_POSTER,
    sources: [
      { src: SPACE_WALK_MP4, type: "video/mp4" },
      { src: `${SPACE_WALK_PATH}/video-960x512.webm`, type: "video/webm" },
    ],
  },
  {
    id: "1920",
    label: "1920 × 1024",
    width: 1920,
    height: 1024,
    poster: SPACE_WALK_POSTER,
    sources: [
      { src: `${SPACE_WALK_PATH}/video-1920x1024.mp4`, type: "video/mp4" },
      { src: `${SPACE_WALK_PATH}/video-1920x1024.webm`, type: "video/webm" },
    ],
  },
];

export const SPACE_WALK_TRACKS: readonly PanoVideoTrack[] = [
  {
    src: `${SPACE_WALK_PATH}/captions-en.vtt`,
    srcLang: "en",
    label: "English",
    default: true,
  },
  {
    src: `${SPACE_WALK_PATH}/captions-zh.vtt`,
    srcLang: "zh",
    label: "中文",
  },
];

export const CUBE_VIEWER_CONFIG = {
  type: "tile",
  multires: { tileSize: 512, levels: [1000, 2000] },
  urlTemplate: "tiles/%s/l%l/%v/l%l_%s_%v_%h.webp",
  previewUrl: "previews/cube-vertical.webp",
  previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
} satisfies CubemapViewerConfig;

const { type: cubeProjection, ...cubeProps } = CUBE_VIEWER_CONFIG;

export function cubeTileProps(fixture: 1 | 2 | 3 | 4 = 1) {
  return { baseUrl: `/fixtures/panorama/cube-tiles/${fixture}`, ...cubeProps };
}

export function cubeTileJsx(props = cubeTileProps(), indent = "      ") {
  const attributes = Object.entries(props).map(([name, value]) =>
    typeof value === "string"
      ? `${name}=${JSON.stringify(value)}`
      : `${name}={${JSON.stringify(value)}}`,
  );
  return [
    `${indent}<Tile`,
    ...attributes.map((attribute) => `${indent}  ${attribute}`),
    `${indent}/>`,
  ].join("\n");
}

export const CUBE_SCENES = ([1, 2, 3, 4] as const).map((fixture) => ({
  id: `tile-${fixture}` as const,
  type: cubeProjection,
  ...cubeTileProps(fixture),
}));

export const INITIAL_CUBE_SCENE_ID = "tile-1";

export const TRANSITION_PRESET_GROUPS: Array<{
  label?: string;
  presets: Array<{ value: SceneTransitionPreset; label: string }>;
}> = [
  {
    presets: [{ value: "none", label: "No blend" }],
  },
  {
    label: "Cinematic",
    presets: [
      { value: "dissolve", label: "Dissolve" },
      { value: "shatter", label: "Shatter" },
      { value: "particles", label: "Particles" },
      { value: "glitch", label: "Glitch" },
      { value: "swirl", label: "Swirl" },
      { value: "clockWipe", label: "Clock wipe" },
      { value: "ripple", label: "Ripple" },
      { value: "zoomBlur", label: "Zoom blur" },
      { value: "filmBurn", label: "Film burn" },
    ],
  },
  {
    label: "Grid",
    presets: [
      { value: "pixelate", label: "Pixelate" },
      { value: "gridWipe", label: "Grid wipe" },
      { value: "gridWipeUp", label: "Grid up" },
      { value: "gridWipeRight", label: "Grid right" },
      { value: "gridWipeDiagonal", label: "Grid diagonal" },
      { value: "gridWipeCenter", label: "Grid center" },
      { value: "gridWipeChecker", label: "Grid checker" },
      { value: "hexDissolve", label: "Hex dissolve" },
    ],
  },
  {
    label: "KRpano style",
    presets: [
      { value: "crossfade", label: "Crossfade" },
      { value: "zoom", label: "Zoom blend" },
      { value: "blackout", label: "Black-out" },
      { value: "whiteFlash", label: "White flash" },
      { value: "slideRightToLeft", label: "Right to left" },
      { value: "slideTopToBottom", label: "Top to bottom" },
      { value: "slideDiagonal", label: "Diagonal slide" },
      { value: "circleOpen", label: "Circle open" },
      { value: "verticalOpen", label: "Vertical open" },
      { value: "horizontalOpen", label: "Horizontal open" },
      { value: "ellipticZoomOpen", label: "Elliptic + zoom" },
    ],
  },
];

export const DEMO_POLYGON: EditorPolygon = {
  id: "runtime-polygon-example",
  label: "Courtyard canopy",
  vertices: [
    { yaw: -25, pitch: 18 },
    { yaw: -12, pitch: 15 },
    { yaw: -5, pitch: 21 },
    { yaw: -15, pitch: 26 },
    { yaw: -21, pitch: 23 },
  ],
  fill: "#df6b42",
  fillOpacity: 0.28,
  stroke: "#f5fbfc",
  strokeWidth: 2,
  strokeOpacity: 0.88,
  strokeDashSize: 0,
  strokeGapSize: 0,
  visible: true,
  pointerEvents: "auto",
  tooltip: { text: "Courtyard canopy" },
  tooltipTrigger: "always",
  tooltipPlacement: "top",
  tooltipOffset: 12,
};

export const DEMO_HOTSPOTS: EditorHotspot[] = [
  {
    id: "gallery-card",
    type: "image",
    label: "Open gallery card",
    position: { yaw: 14, pitch: 2 },
    width: 18,
    height: 10,
    rotation: 0,
    scale: 1,
    mode: "surface",
    distance: 10,
    scaleMode: "fov",
    opacity: 1,
    visible: true,
    pointerEvents: "auto",
    src: "/fixtures/hotspots/gallery-card.svg",
    tooltip: { text: "Courtyard gallery" },
    tooltipTrigger: "always",
    tooltipPlacement: "top",
    tooltipOffset: 12,
  },
  {
    id: "signal-marker",
    type: "graphic",
    label: "Explore signal point",
    position: { yaw: -13, pitch: 0 },
    width: 8,
    height: 8,
    rotation: 0,
    scale: 1,
    mode: "billboard",
    distance: 10,
    scaleMode: "fixed",
    opacity: 1,
    visible: true,
    pointerEvents: "auto",
    graphic: {
      kind: "ring",
      fill: "#df6b42",
      stroke: "#f5fbfc",
      strokeWidth: 10,
      innerRadius: 0.66,
    },
    tooltip: { text: "Signal point" },
    tooltipTrigger: "always",
    tooltipPlacement: "top",
    tooltipOffset: 12,
  },
  {
    id: "sequence-marker",
    type: "sequence",
    label: "Play sequence marker",
    position: { yaw: -36, pitch: -21 },
    width: 13,
    height: 7.3,
    rotation: 0,
    scale: 1,
    mode: "billboard",
    distance: 10,
    scaleMode: "fixed",
    opacity: 1,
    visible: true,
    pointerEvents: "auto",
    src: SEQUENCE_SPRITE,
    frameCount: 4,
    frameDirection: "vertical",
    playing: true,
    fps: 3,
    loop: true,
    tooltip: { text: "Animated sequence" },
    tooltipTrigger: "always",
    tooltipPlacement: "top",
    tooltipOffset: 12,
  },
  {
    id: "video-window",
    type: "video",
    label: "Play video window",
    position: { yaw: 36, pitch: 18 },
    width: 18,
    height: 10.1,
    rotation: 0,
    scale: 1,
    mode: "surface",
    distance: 10,
    scaleMode: "fov",
    opacity: 1,
    visible: true,
    pointerEvents: "auto",
    src: "/fixtures/hotspots/loop.webm",
    poster: "/fixtures/hotspots/gallery-card.svg",
    playing: false,
    loop: true,
    muted: false,
    volume: 1,
    tooltip: { text: "Video window" },
    tooltipTrigger: "always",
    tooltipPlacement: "top",
    tooltipOffset: 12,
  },
  {
    id: "fountain-sound",
    type: "audio",
    label: "Play fountain sound",
    position: { yaw: -14, pitch: -14 },
    width: 8,
    height: 8,
    rotation: 0,
    scale: 1,
    mode: "billboard",
    distance: 10,
    scaleMode: "fixed",
    opacity: 1,
    visible: true,
    pointerEvents: "auto",
    src: "/fixtures/hotspots/fountain.mp3",
    playing: false,
    loop: true,
    muted: false,
    volume: 1,
    pauseWhenHidden: true,
    range: 90,
    icon: "",
    playingIcon: "",
    marker: true,
    tooltip: { text: "Fountain sound" },
    tooltipTrigger: "always",
    tooltipPlacement: "top",
    tooltipOffset: 12,
  },
  {
    id: "courtyard-caption",
    type: "text",
    label: "Read courtyard caption",
    position: { yaw: 14, pitch: -15 },
    width: 16,
    height: 6,
    rotation: 0,
    scale: 1,
    mode: "billboard",
    distance: 10,
    scaleMode: "fixed",
    opacity: 1,
    visible: true,
    pointerEvents: "auto",
    text: "Courtyard overlook",
    fontFamily: "system-ui, sans-serif",
    fontSize: 96,
    fontWeight: 600,
    fontStyle: "normal",
    color: "#f8fafc",
    background: "#111827",
    backgroundOpacity: 0.72,
    align: "center",
    verticalAlign: "middle",
    whiteSpace: "normal",
    tooltip: { text: "Courtyard overlook" },
    tooltipTrigger: "always",
    tooltipPlacement: "top",
    tooltipOffset: 12,
  },
  {
    id: "visitor-guide",
    type: "iframe",
    label: "Open visitor guide",
    position: { yaw: -55, pitch: 5 },
    width: 18,
    height: 12,
    rotation: 0,
    scale: 1,
    mode: "billboard",
    distance: 10,
    scaleMode: "fov",
    opacity: 1,
    visible: true,
    pointerEvents: "auto",
    src: "/fixtures/hotspots/embed.html",
    title: "Visitor guide",
    sandbox: "allow-scripts allow-popups allow-forms",
    pointerPolicy: "hotspot",
    tooltip: { text: "Visitor guide" },
    tooltipTrigger: "always",
    tooltipPlacement: "top",
    tooltipOffset: 12,
  },
];
