# PanoFilter

Render `PanoFilter` inside `PanoViewer` to color-grade or stylize the panorama
source (`Sphere`, `Tile`, `SphereTile`, and `PanoVideo`). Built-in presets affect
only panorama materials. `colorMatrix` defaults to the panorama; set
`colorMatrixScope="all"` to include hotspot textures. DOM overlays such as
tooltips, video controls, and iframes are unaffected. WebXR / MobileVR use the
same panorama shader and inherit its filter appearance.

`intensity` blends the built-in preset and color matrix with their respective
inputs (`0`–`1`, default `1`). Omit the component or set `enabled={false}` to
disable all filtering. `preset="none"` disables the built-in preset.

```tsx
<PanoViewer style={{ height: 560 }}>
  <PanoFilter preset="pencil" intensity={0.85} />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
  <ImageHotspot
    id="door"
    position={{ yaw: 24, pitch: -6 }}
    src="/hotspots/door.webp"
  />
</PanoViewer>
```

| Preset | Look |
|---|---|
| `none` | Identity (no filter) |
| `grayscale` | Rec.709 black and white |
| `sepia` | Warm brown antique print |
| `vintage` | Faded film with grain |
| `cool` / `warm` | Blue or amber temperature shift |
| `pencil` | Graphite sketch on paper |
| `coloredPencil` | Tinted pencil lines |
| `crayon` | Posterized wax strokes |
| `watercolor` | Soft pigment on paper |
| `cartoon` | Cel shading with outlines |
| `crosshatch` | Luminance hatching |
| `oilPainting` | Painted color blocks and canvas strokes |
| `inkWash` | Ink, paper fibers, and white space |
| `pointillism` | Irregular pigment dots |
| `woodcut` | High contrast and carved lines |
| `halftone` | Comic-book dots and ink outlines |
| `cyanotype` | Prussian-blue print |
| `paperCut` | Layered paper colors and shadows |
| `neon` | Colored luminous contours |

## Creative parameters and original comparison

Use `styleParams` (`PanoFilterStyleParams`) to tune the selected look. Continuous
values range from 0 to 1. `colorLevels` takes integers from 2 to 12. Omitted values
use the preset defaults. Parameters for other looks are ignored.

| Preset | Style parameters |
|---|---|
| `vintage` | `grain` |
| `pencil` / `coloredPencil` | `lineStrength`, `paperGrain` |
| `crayon` | `strokeTexture`, `colorLevels` |
| `crosshatch` | `hatchDensity`, `lineStrength` |
| `watercolor` | `colorBlocks`, `paperGrain` |
| `cartoon` | `colorLevels`, `outlineStrength` |
| `oilPainting` | `brushSize`, `thickness`, `canvasTexture` |
| `inkWash` | `inkDensity`, `bleed`, `whiteSpace` |
| `pointillism` | `dotSize`, `dotDensity` |
| `woodcut` | `threshold`, `hatchDensity` |
| `halftone` | `dotSize`, `outlineStrength` |
| `cyanotype` | `blueDepth`, `paperGrain` |
| `paperCut` | `colorLevels`, `shadowStrength` |
| `neon` | `glowStrength`, `outlineWidth`, `hue` |

```tsx
import { useState } from "react";
import { PanoFilter, PanoViewer, Sphere, type PanoFilterProps } from "@ericchen1990/pano-view";
import { PanoFilterControls } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

export function FilterExample() {
  const [filter, setFilter] = useState<PanoFilterProps>({
    preset: "oilPainting",
    styleParams: { brushSize: 0.65, thickness: 0.8, canvasTexture: 0.35 },
    compare: true,
  });

  return (
    <>
      <PanoViewer style={{ height: 560 }}>
        <PanoFilter {...filter} />
        <Sphere src="/panorama.webp" previewUrl="/panorama-preview.webp" />
      </PanoViewer>
      <PanoFilterControls value={filter} onChange={setFilter} />
    </>
  );
}
```

Set `compare` to show a draggable divider with the untreated panorama on
the left and the finished look on the right. Both sides share one camera and
video frame. Comparison pauses in VR and resumes on exit. When `PanoCompare` is
showing two panorama sources, its divider takes precedence.

The optional `PanoFilterControls` accepts preview URLs keyed by preset in
`thumbnails`, a `translate` callback for localizing labels, and a `className` for
styling the panel with `--pano-filter-*` CSS variables. Pass
`showPreviewModes={false}` and place `PanoFilterPreviewModes` near the viewer
if you want the preview actions beside the panorama. Try the
[Playground filter demo](https://www.pano-view.com/filters).

## Real-time color adjustments

Pass `adjustments` (type `PanoColorAdjustments`) to grade images, tiles, and video.
Each field is optional. Zero is neutral, finite values are clamped to the
listed ranges, and non-finite values are treated as zero.

| Field | Range | Effect |
|---|---|---|
| `exposure` | `-2` to `2` EV | Changes linear exposure. One stop doubles the light. |
| `saturation` | `-1` to `1` | Ranges from grayscale to more saturated color. |
| `contrast` | `-1` to `1` | Reduces or increases contrast around display-space middle gray. |
| `clarity` | `-1` to `1` | Softens or enhances local midtone contrast. |
| `sharpen` | `0` to `1` | Enhances fine edges. |
| `blur` | `0` to `1` | Applies Gaussian blur, from a soft look to strong background blur. |

```tsx
<PanoViewer style={{ height: 560 }}>
  <PanoFilter adjustments={{ exposure: 0.3, saturation: 0.15, contrast: 0.1, clarity: 0.25, sharpen: 0.2 }} />
  <PanoVideo src="/panoramas/room-360.mp4" />
</PanoViewer>
```

For a subtle midtone clarity boost without shifting color, use the exported
`NATURAL_PANO_LOOK` (`clarity: 0.08`, everything else `0`). It is not enabled by
default: A/B against the source first, and skip it if the clarity pass regresses
mobile frame time. Any non-zero `clarity` adds one luminance buffer draw.

Color adjustments apply to the panorama source before the preset and color
matrix, independently of `intensity`. Clarity samples the assembled panorama
in a low-resolution GPU pass per view. It compares midtone-weighted linear
luminance samples to limit changes in overall brightness. Gaussian blur runs
two screen-space passes over the assembled panorama. Strong blur uses a smaller
target to bound GPU cost. When blur is enabled, sharpening and clarity sample
the blurred image. Hotspots and controls stay sharp.
Exposure, saturation, and contrast still apply if a detail buffer is unavailable. Start with a low sharpening value on sources
that already have sharpening baked in. To apply the same adjustments through
a tour, save the object as `player.adjustments` in `project.json` and load it
with `PanoPlayer`.

Built-in artistic looks use screen-space edges and world-space grain so cube
tiles do not show filter seams. Scene-transition snapshots capture the filtered
panorama when a filter is active.
