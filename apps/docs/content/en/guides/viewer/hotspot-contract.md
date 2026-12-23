# Shared hotspot contract and saved definitions

Every hotspot has an `id`, optional shared fields, and semantic interaction
callbacks. Point hotspots additionally use a controlled `position`, angular
`width`/`height`, hotspot mode, and the zoom options described below.
`interactive={false}` keeps a hotspot visible while letting a drawing tool
receive the panorama pointer events beneath it. `pointerEvents="none"` ignores
mouse, touch, and pen so those events pass through to the panorama even when
the hotspot stays keyboard-interactive. Interactive hotspots set the canvas
cursor to `pointer` while hovered, or to the hotspot's `cursor` prop when that
is set.

Shared field defaults and usage:

- `visible` — default `true`.
- `renderOrder` — default `0` for point hotspots; `10` for polygons / polylines.
- `opacity` — default `1`; applies to point-hotspot textures / iframes.
- `selected` — default `false`; when `true`, draws an ~3px selection outline (common in authoring).
- `interactive` — default `true`; `pointerEvents` defaults to `"auto"`.
- `onHoverChange(hovered, event)` — boolean hover state, then the interaction event.
- `onClick` — position and input source (`"pointer"` or `"keyboard"`).
- Point-hotspot drag: with `draggable`, `onDragStart` fires at the start,
  `onPositionChange` reports the new position while moving (the host must write
  it back), and `onDragEnd` fires on release. Polygon / polyline callbacks with
  the same names carry vertex sets — see those sections.

Default angular size when `width` / `height` are omitted: `ImageHotspot` /
`SequenceHotspot` `12×8`; canvas `GraphicHotspot` `10×10` (`12×8` when
`kind: "svg"` loads as an image); `VideoHotspot` `16×9`; `AudioHotspot` `8×8`;
`TextHotspot` `16×6`; `IframeHotspot` `18×12`.

```tsx
<TextHotspot
  id="caption"
  pointerEvents="none"
  position={{ yaw: 12, pitch: -8 }}
  text="Decorative label"
/>
```

Point hotspots can use `draggable`, `onDragStart`, `onPositionChange`, and
`onDragEnd`; the host must write the reported position back to its state.
Polygon and polyline hotspots report controlled `vertices` through
`onVerticesChange`.

Every hotspot can show a tooltip at its anchor. Pass a string or
`{ text?, image?, imageAlt? }` as `tooltip`. The default `tooltipTrigger` is
`"always"`: if content is present and the hotspot is visible, the bubble stays
on screen. Clicking the hotspot does not toggle it. Optional
`tooltipTrigger="hover"` shows the bubble on pointer hover or keyboard focus;
`"click"` pins it until the hotspot is clicked again or the empty panorama is
clicked. Hover and click triggers need `interactive` and `pointerEvents`
other than `"none"`.

`tooltipMode` defaults to `"billboard"` and supports `"surface"`. `tooltipScaleMode` defaults to `"inherit"`, following the hotspot’s effective zoom behavior. Floating tooltips also support `"fov"` and `"fixed"`; surface tooltips always scale with FOV. Styling is measured at the hotspot’s `referenceFov` (default `75`), while the gap remains in screen pixels. Polygon and polyline geometry always follows the sphere, without floating, distance or scale-mode controls; their tooltips remain independently configurable and default to floating with FOV scaling. Omitted settings in existing projects use these new defaults too.

`tooltipPlacement` is `"top"` (default), `"bottom"`, `"left"`, or `"right"`.
These are screen directions: the bubble sits outside the hotspot's projected
screen bounds on that edge, so rotated graphics such as arrows are not covered.
`tooltipOffset` is the screen-space gap in CSS pixels (default `12` /
`DEFAULT_HOTSPOT_TOOLTIP_OFFSET`).

In VR, the tooltip follows the hotspot edge as projected from the center of
the two eyes. Fixed sizes and gaps use the viewer height from before entering
VR. The bubble is rendered at the hotspot depth in both eyes, with an inward
facing surface when using `tooltipMode="surface"`. Text wraps when the bubble
would exceed 80% of the common eye width. Hover follows the active VR input.

Optional `tooltipAppearance` overrides the bubble paint. Unset fields keep the
library default theme (`DEFAULT_HOTSPOT_TOOLTIP_APPEARANCE`): background, text
color, border, corner radius, shadow, padding, and font size.

```tsx
<ImageHotspot
  id="gallery"
  ariaLabel="Open gallery"
  position={{ yaw: 28, pitch: -4 }}
  src="/hotspots/gallery.webp"
  tooltip={{ text: "Courtyard gallery", image: "/hotspots/gallery-thumb.webp" }}
  tooltipPlacement="top"
  tooltipOffset={16}
  tooltipAppearance={{
    background: "rgba(12, 28, 36, 0.88)",
    color: "#e7f2f5",
    border: "1px solid rgba(56, 84, 91, 0.9)",
    borderRadius: 10,
    shadow: "0 10px 28px rgba(0, 0, 0, 0.42)",
    padding: 10,
    fontSize: 13,
  }}
/>
```

For a hover-triggered tooltip:

```tsx
<GraphicHotspot
  id="marker"
  ariaLabel="Signal"
  position={{ yaw: -18, pitch: 9 }}
  graphic={{ kind: "ring" }}
  tooltip="Hover for details"
  tooltipTrigger="hover"
  tooltipPlacement="right"
/>
```

For persistence or a host-owned editor, use the exported discriminated
`HotspotDefinition` union. Render each variant according to `type`; an exhaustive
`switch` must cover every hotspot category in the union:

```ts
import type { HotspotDefinition } from "@ericchen1990/pano-view";

const hotspots: HotspotDefinition[] = [
  { type: "image", id: "gallery", position: { yaw: 24, pitch: -5 }, src: "/hotspots/card.webp" },
  { type: "graphic", id: "marker", position: { yaw: -18, pitch: 9 }, graphic: { kind: "ring" } },
  { type: "sequence", id: "pulse", position: { yaw: -42, pitch: -7 }, src: "/hotspots/pulse.png", frameCount: 20 },
  { type: "video", id: "clip", position: { yaw: 48, pitch: 6 }, src: "/hotspots/clip.webm" },
  { type: "audio", id: "fountain", position: { yaw: -30, pitch: -8 }, src: "/hotspots/fountain.mp3", range: 90 },
  { type: "text", id: "caption", position: { yaw: 0, pitch: -16 }, text: "Courtyard overlook" },
  { type: "iframe", id: "guide", position: { yaw: -62, pitch: 4 }, src: "/hotspots/embed.html" },
  { type: "polygon", id: "zone", vertices: [{ yaw: 12, pitch: 4 }, { yaw: 22, pitch: 4 }, { yaw: 18, pitch: 14 }] },
  { type: "polyline", id: "route", vertices: [{ yaw: -8, pitch: 1 }, { yaw: 4, pitch: 8 }] },
];
```

Definitions intentionally contain data only. Render them with a switch in the
host, where application-specific click actions, controlled media state, and
error reporting belong. Project JSON `label` is not a component prop;
`ProjectScenes` uses `hotspot.label || hotspot.id` as the accessible name
(`ariaLabel`). `selected` exists only on runtime props and is not part of the
saved definition.
