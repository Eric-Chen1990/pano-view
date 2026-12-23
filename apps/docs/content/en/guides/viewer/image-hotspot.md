# ImageHotspot

`ImageHotspot` renders an image at a controlled spherical position. Dimensions
are angular degrees, so they remain independent of the canvas resolution.

```tsx
import { ImageHotspot, PanoViewer, Sphere } from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
  <ImageHotspot
    id="gallery"
    ariaLabel="Open gallery"
    position={{ yaw: 28, pitch: -4 }}
    width={18}
    height={10}
    mode="surface"
    src="/hotspots/gallery.webp"
    onClick={({ position }) => console.log("gallery", position)}
  />
</PanoViewer>;
```

Set `draggable` and update the controlled position from `onPositionChange` to
move a selected hotspot. Clickable hotspots need `ariaLabel`: PanoViewer creates
an internal semantic control for Tab, Enter, and Space activation, with a
visible WebGL focus outline.

`ImageHotspot` calls `onLoad(texture)` and `onError(error)`. When size is
omitted, defaults are `width={12}` and `height={8}`.

Use `anchor={{ x, y }}` to keep an image point at `position` while size
changes. `(0, 0)` is the top-left of the full image (including transparent
padding); omit `anchor` for the geometric center. Built-in looped motion is
optional:

```tsx
<ImageHotspot
  id="pin"
  ariaLabel="Map pin"
  position={{ yaw: 12, pitch: -8 }}
  src="/hotspots/pin.webp"
  anchor={{ x: 0.5, y: 1 }}
  animation={{ preset: "breathe", periodMs: 2400, intensity: 0.5 }}
/>
```

Presets are `breathe`, `swing`, `pulse`, and `shake`. Omit `animation` to keep
the image still. Motion scales after mobile size compensation and always
pivots around `anchor`, so the selected point does not drift. Corner placement
(`corners`) ignores `anchor` and `animation`. System `prefers-reduced-motion:
reduce` disables the presets. In project JSON the same fields appear on
`type: "image"` hotspots; callout hotspots keep a different `animation` shape
for reveal timing.
