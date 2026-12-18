import type { CSSProperties } from "react";
import type { HotspotSizing } from "../../../../shared/hotspot-rendering";

export type { HotspotSizing, HotspotSizingOptions, ResolvedHotspotSizing } from "../../../../shared/hotspot-rendering";
export type {
  HotspotAnimationSample,
  ImageHotspotAnimation,
  ImageHotspotAnimationPreset,
} from "./image-animation";

export const MAX_HOTSPOT_PITCH = 90;

export type HotspotPosition = {
  /** Horizontal panorama angle in degrees. Positive values look right. */
  yaw: number;
  /** Vertical panorama angle in degrees. Positive values look up. */
  pitch: number;
};

/** Texture corners in source order: top-left, top-right, bottom-right, bottom-left. */
export type HotspotCorners = readonly [HotspotPosition, HotspotPosition, HotspotPosition, HotspotPosition];

/**
 * A safe point-hotspot rendering mode.
 *
 * `surface` attaches the visual to the panorama shell. `billboard` floats it
 * in front of the shell and keeps it facing the camera.
 */
export type HotspotMode = "surface" | "billboard";

/** Whether a hotspot grows with panorama zoom or preserves its screen size. */
export type HotspotScaleMode = "fov" | "fixed";
export type HotspotTooltipScaleMode = "inherit" | HotspotScaleMode;

/**
 * Normalized point on the hotspot image that stays at `position`.
 * `(0, 0)` is the top-left corner; `(1, 1)` is the bottom-right. Defaults to center.
 */
export type HotspotImageAnchor = {
  x?: number;
  y?: number;
};

export type HotspotInputSource = "pointer" | "keyboard";

export type HotspotInteractionEvent = {
  id: string;
  position: HotspotPosition;
  source: HotspotInputSource;
  nativeEvent: MouseEvent | PointerEvent | KeyboardEvent;
};

export type HotspotDragEvent = HotspotInteractionEvent & {
  source: "pointer";
  startPosition: HotspotPosition;
};

export type HotspotCornersChangeEvent = HotspotDragEvent & {
  corners: HotspotCorners;
  startCorners: HotspotCorners;
};

export type HotspotCornerProps = {
  /** Absolute panorama anchors. When set, these determine position, shape and orientation. */
  corners?: HotspotCorners;
  /** With draggable enabled, receives the proposed four anchors during a body drag. */
  onCornersChange?: (event: HotspotCornersChangeEvent) => void;
};

/** When a hotspot tooltip is shown. Defaults to `"always"`. */
export type HotspotTooltipTrigger = "always" | "hover" | "click";

/**
 * Pointer hit-testing for a hotspot. `"none"` ignores mouse, touch, and pen
 * so events pass through to the panorama. Defaults to `"auto"`.
 */
export type HotspotPointerEvents = "auto" | "none";

export function acceptsHotspotPointerEvents(
  interactive: boolean,
  pointerEvents: HotspotPointerEvents,
): boolean {
  switch (pointerEvents) {
    case "auto":
      return interactive;
    case "none":
      return false;
    default: {
      const exhaustive: never = pointerEvents;
      return exhaustive;
    }
  }
}

/** Where the tooltip sits relative to the hotspot. Defaults to `"top"`. */
export type HotspotTooltipPlacement = "top" | "bottom" | "left" | "right";

/** Plain-text and/or image content for a hotspot tooltip. */
export type HotspotTooltipContent = {
  text?: string;
  image?: string;
  imageAlt?: string;
};

/** Visual styling for a hotspot tooltip bubble. */
export type HotspotTooltipAppearance = {
  background?: string;
  color?: string;
  border?: string;
  borderRadius?: number | string;
  shadow?: string;
  padding?: number | string;
  fontSize?: number | string;
  fontFamily?: CSSProperties["fontFamily"];
  /** Unitless line-height, or a CSS length. */
  lineHeight?: CSSProperties["lineHeight"];
  /** Numbers are CSS pixels. */
  letterSpacing?: CSSProperties["letterSpacing"];
};

export type HotspotCommonProps = {
  id: string;
  position: HotspotPosition;
  /**
   * Tooltip shown at the hotspot anchor. A string is treated as `{ text }`.
   * Defaults to always visible when content is present.
   */
  tooltip?: string | HotspotTooltipContent;
  /** Defaults to `"always"`. `"hover"` and `"click"` require `interactive` and `pointerEvents` other than `"none"`. */
  tooltipTrigger?: HotspotTooltipTrigger;
  /** Screen direction for the tooltip. Defaults to `"top"`. */
  tooltipPlacement?: HotspotTooltipPlacement;
  /** Defaults to billboard, independently of the hotspot orientation. */
  tooltipMode?: HotspotMode;
  /** Defaults to inherit. Surface tooltips always scale with FOV. */
  tooltipScaleMode?: HotspotTooltipScaleMode;
  /**
   * Screen-space gap in CSS pixels between the hotspot edge and the tooltip.
   * Defaults to 12.
   */
  tooltipOffset?: number;
  /** Optional bubble paint overrides. Unset fields use the library default theme. */
  tooltipAppearance?: HotspotTooltipAppearance;
  /** Angular width in degrees. Defaults to 12. */
  width?: number;
  /** Angular height in degrees. Defaults to 8. */
  height?: number;
  /** Overall multiplier for the hotspot's angular width and height. Defaults to 1. */
  scale?: number;
  /**
   * Multiplier applied after cross-device size compensation. Use this for pulse
   * and similar animations so mobile sizing does not cancel the motion.
   * Defaults to 1. Built-in `animation` presets multiply on top of this value.
   */
  animationScale?: number;
  /**
   * Image point kept at `position` while size or `animationScale` changes.
   * `(0, 0)` is top-left; omit for the geometric center.
   */
  anchor?: HotspotImageAnchor;
  /** Defaults to "billboard". */
  mode?: HotspotMode;
  /**
   * World-space distance for `mode="billboard"`. Defaults to 10 and is capped
   * when needed so the full hotspot remains inside the panorama shell.
   */
  distance?: number;
  /** Billboard defaults to fixed. Surface always uses fov, ignoring fixed. */
  scaleMode?: HotspotScaleMode;
  /** Reference FOV for fixed hotspot size and tooltip styling. Defaults to 75. */
  referenceFov?: number;
  /**
   * Cross-device size compensation for floating point hotspots.
   * Omit to inherit project / viewer / built-in defaults. `false` restores
   * the uncompensated size. An object re-enables and overrides options.
   */
  sizing?: HotspotSizing;
  /** Clockwise rotation around the hotspot normal in degrees. */
  rotation?: number;
  opacity?: number;
  renderOrder?: number;
  visible?: boolean;
  /** Show a 3px selection border outside a point hotspot. Defaults to false. */
  selected?: boolean;
  /** Whether the hotspot accepts pointer and keyboard interaction. Defaults to true. */
  interactive?: boolean;
  /**
   * Pointer hit-testing. `"none"` ignores mouse, touch, and pen so events
   * pass through to the panorama. Defaults to `"auto"`.
   * `interactive={false}` also disables pointer hits.
   */
  pointerEvents?: HotspotPointerEvents;
  /**
   * Canvas cursor while this hotspot is hovered. Defaults to the viewer's
   * `cursors.hotspot` value (`"pointer"`).
   */
  cursor?: CSSProperties["cursor"];
  draggable?: boolean;
  /** Required for keyboard-accessible clickable hotspots. */
  ariaLabel?: string;
  onClick?: (event: HotspotInteractionEvent) => void;
  onContextMenu?: (event: HotspotInteractionEvent) => void;
  onHoverChange?: (hovered: boolean, event: HotspotInteractionEvent) => void;
  onDragStart?: (event: HotspotDragEvent) => void;
  onPositionChange?: (event: HotspotDragEvent) => void;
  onDragEnd?: (event: HotspotDragEvent) => void;
};

export type PanoramaDropEvent = {
  position: HotspotPosition;
  nativeEvent: DragEvent;
};

export type PanoramaPointerEvent = {
  position: HotspotPosition;
  nativeEvent: MouseEvent | PointerEvent;
  pointerId?: number;
  button: number;
  buttons: number;
  clientX: number;
  clientY: number;
};
