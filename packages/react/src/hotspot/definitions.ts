import type { HotspotChromaKey } from "../../../../shared/chroma-key";
import type { CSSProperties } from "react";
import type { PanoViewerState } from "../types";
import type {
  CalloutAnimation,
  CalloutAppearance,
  CalloutContent,
  CalloutLine,
  CalloutMarker,
  CalloutTrigger,
} from "./callout-layout";
import type { GraphicDefinition } from "./graphic-hotspot";
import type {
  ImageHotspotAnimation,
} from "./image-animation";
import type { IframePointerPolicy } from "./iframe-hotspot";
import type { PortalHotspotFrame, PortalHotspotShape } from "./portal-geometry";
import type { TextHotspotStyle } from "./text-hotspot";
import type {
  HotspotCorners,
  HotspotMode,
  HotspotPointerEvents,
  HotspotPosition,
  HotspotScaleMode,
  HotspotSizing,
  HotspotTooltipAppearance,
  HotspotTooltipContent,
  HotspotTooltipPlacement,
  HotspotTooltipTrigger,
  HotspotTooltipScaleMode,
} from "./types";

export type {
  HotspotAnimationSample,
  ImageHotspotAnimation,
  ImageHotspotAnimationPreset,
} from "./image-animation";

/** Shared serializable fields for every saved hotspot definition. */
export type HotspotDefinitionBase = {
  id: string;
  /** Human-readable label; use it as the source for the rendered ariaLabel. */
  label?: string;
  visible?: boolean;
  interactive?: boolean;
  /** Pointer hit-testing. `"none"` ignores mouse, touch, and pen. */
  pointerEvents?: HotspotPointerEvents;
  /** Canvas cursor while this hotspot is hovered. */
  cursor?: CSSProperties["cursor"];
  renderOrder?: number;
  tooltip?: string | HotspotTooltipContent;
  tooltipTrigger?: HotspotTooltipTrigger;
  tooltipPlacement?: HotspotTooltipPlacement;
  /** Defaults to billboard, independently of the hotspot orientation. */
  tooltipMode?: HotspotMode;
  /** Defaults to inherit. Surface tooltips always scale with FOV. */
  tooltipScaleMode?: HotspotTooltipScaleMode;
  tooltipOffset?: number;
  tooltipAppearance?: HotspotTooltipAppearance;
};

/** Shared serializable fields for a hotspot anchored at one yaw/pitch point. */
export type PointHotspotDefinitionBase = HotspotDefinitionBase & {
  position: HotspotPosition;
  width?: number;
  height?: number;
  scale?: number;
  /**
   * Multiplier applied after cross-device size compensation.
   * Prefer this over `scale` for pulse-style animation.
   */
  animationScale?: number;
  /**
   * Image point kept at `position`. `(0, 0)` is top-left; omit for center.
   */
  anchor?: { x?: number; y?: number };
  mode?: HotspotMode;
  distance?: number;
  scaleMode?: HotspotScaleMode;
  referenceFov?: number;
  /**
   * Cross-device size compensation. Omit to inherit project / viewer defaults.
   * `false` disables for this hotspot; an object re-enables with overrides.
   */
  sizing?: HotspotSizing;
  rotation?: number;
  opacity?: number;
};

export type ImageHotspotDefinition = PointHotspotDefinitionBase & {
  type: "image";
  src: string;
  corners?: HotspotCorners;
  chromaKey?: HotspotChromaKey;
  /**
   * Looped motion for single-point image hotspots. Omitted or ignored when
   * `corners` are set. Callout uses a different `animation` shape.
   */
  animation?: ImageHotspotAnimation;
  /**
   * Pointer hit shape. `"content"` uses the padded opaque bounding box.
   * Defaults to `"alpha"`.
   */
  hitArea?: "alpha" | "content";
};

export type PortalHotspotDefinition = Omit<
  PointHotspotDefinitionBase, "mode" | "distance" | "scaleMode" | "referenceFov" | "opacity"
> & {
  type: "portal";
  shape?: PortalHotspotShape;
  frame?: PortalHotspotFrame;
  enterOnZoom?: boolean;
  arrivalView?: PanoViewerState;
};

export type GraphicHotspotDefinition = PointHotspotDefinitionBase & {
  type: "graphic";
  graphic: GraphicDefinition;
};

export type SequenceHotspotDefinition = PointHotspotDefinitionBase & {
  type: "sequence";
  src: string;
  frameCount: number;
  frameDirection?: "horizontal" | "vertical";
  playing?: boolean;
  fps?: number;
  loop?: boolean;
};

export type VideoHotspotDefinition = PointHotspotDefinitionBase & {
  type: "video";
  src: string;
  corners?: HotspotCorners;
  chromaKey?: HotspotChromaKey;
  poster?: string;
  playing?: boolean;
  loop?: boolean;
  muted?: boolean;
  volume?: number;
  playsInline?: boolean;
  preload?: "none" | "metadata" | "auto";
  crossOrigin?: "" | "anonymous" | "use-credentials";
  /** Show a centered play icon while paused. Defaults to true. */
  showPlaybackIcon?: boolean;
};

export type AudioHotspotDefinition = PointHotspotDefinitionBase & {
  type: "audio";
  src: string | string[];
  format?: string | string[];
  playing?: boolean;
  loop?: boolean;
  muted?: boolean;
  volume?: number;
  pauseWhenHidden?: boolean;
  range?: number;
  spatialAudio?: boolean;
  soundDistance?: number;
  icon?: string;
  playingIcon?: string;
  marker?: boolean;
  crossOrigin?: "" | "anonymous" | "use-credentials";
};

export type TextHotspotDefinition = PointHotspotDefinitionBase &
  TextHotspotStyle & {
    type: "text";
    text: string;
  };

export type IframeHotspotDefinition = PointHotspotDefinitionBase & {
  type: "iframe";
  src: string;
  title?: string;
  sandbox?: string;
  allow?: string;
  referrerPolicy?: string;
  loading?: "eager" | "lazy";
  pointerPolicy?: IframePointerPolicy;
  background?: string;
};

/**
 * A marker with an animated leader-line callout card.
 * Shared `tooltip*` fields are ignored; use `content`, `trigger`, and `line`.
 */
export type CalloutHotspotDefinition = PointHotspotDefinitionBase & {
  type: "callout";
  content: CalloutContent;
  trigger?: CalloutTrigger;
  line?: CalloutLine;
  appearance?: CalloutAppearance;
  animation?: CalloutAnimation;
  marker?: CalloutMarker;
  /**
   * Angular radius in degrees for look-at open at `referenceFov` (default 75).
   * The effective enter angle scales with the current FOV so screen-space size
   * stays stable. Defaults to 6.
   */
  lookAngle?: number;
  /** Hold time in ms before look-at opens. Defaults to 250. */
  lookDelay?: number;
};

export type PolygonHotspotDefinition = HotspotDefinitionBase & {
  type: "polygon";
  vertices: HotspotPosition[];
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  strokeDashSize?: number;
  strokeGapSize?: number;
};

/** An open path. This extends the original point and polygon hotspot categories. */
export type PolylineHotspotDefinition = HotspotDefinitionBase & {
  type: "polyline";
  vertices: HotspotPosition[];
  stroke?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  strokeDashSize?: number;
  strokeGapSize?: number;
};

export type PointHotspotDefinition =
  | ImageHotspotDefinition
  | PortalHotspotDefinition
  | GraphicHotspotDefinition
  | SequenceHotspotDefinition
  | VideoHotspotDefinition
  | AudioHotspotDefinition
  | TextHotspotDefinition
  | IframeHotspotDefinition
  | CalloutHotspotDefinition;

/** A serializable, discriminated hotspot collection item. */
export type HotspotDefinition =
  | PointHotspotDefinition
  | PolygonHotspotDefinition
  | PolylineHotspotDefinition;
