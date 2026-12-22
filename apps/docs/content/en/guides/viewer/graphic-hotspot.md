# GraphicHotspot

`GraphicHotspot` accepts built-in `circle`, `triangle`, `diamond`, `star`,
`arrow`, `rectangle`, and `ring` graphics, an SVG URL, or safe SVG path data
with an explicit viewBox. Built-in graphics support `fill`, `stroke`, and
`strokeWidth`; rectangles support a relative `cornerRadius` from `0` to `0.5`;
rings support `innerRadius` (fraction of the outer radius, default `0.58`).
Canvas `strokeWidth` is line width on the **512** texture (default `8`), not
the CSS-pixel stroke used by polygons. `kind: "path"` needs `path` and
`viewBox: [x, y, width, height]`.

```tsx
import { GraphicHotspot } from "@ericchen1990/pano-view";

<GraphicHotspot
  id="wayfinding"
  ariaLabel="Open wayfinding point"
  position={{ yaw: -18, pitch: 9 }}
  width={8}
  height={8}
  graphic={{
    kind: "ring",
    fill: "#df6b42",
    stroke: "#f5fbfc",
    strokeWidth: 8,
    innerRadius: 0.64,
  }}
  onClick={({ position }) => console.log("wayfinding", position)}
/>
```

Triangle, diamond, star, and arrow graphics use the same paint properties. The
triangle and arrow point upward at `rotation={0}`; use the hotspot's `rotation`
property to orient them in another direction.

```tsx
<GraphicHotspot
  id="direction"
  ariaLabel="Open next scene"
  position={{ yaw: 8, pitch: 2 }}
  rotation={45}
  width={8}
  height={8}
  graphic={{
    kind: "arrow",
    fill: "#df6b42",
    stroke: "#f5fbfc",
    strokeWidth: 8,
  }}
/>
```

`cornerRadius` is relative to the rendered graphic's shorter side: `0` keeps
square corners and `0.5` produces the maximum rounded corners. The value is a
relative proportion, not a texture-pixel measurement.

`GraphicHotspot` uses the same `onLoad(texture)` and `onError(error)` callbacks
as `ImageHotspot`. Built-in paths are rasterized locally; only an SVG URL
or SVG `path` data plus an explicit `viewBox` is accepted, never arbitrary SVG
markup. Canvas graphics default to angular size `10×10`; `kind: "svg"` image
loads default to `12×8`.
