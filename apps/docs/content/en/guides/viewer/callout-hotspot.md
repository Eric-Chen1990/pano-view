# CalloutHotspot

`CalloutHotspot` places a circular marker with an animated leader-line card.
The line draws out from the marker first, then the card reveals. Content can
be a title, body text, an image, or any combination.

```tsx
import { CalloutHotspot } from "@ericchen1990/pano-view";

<CalloutHotspot
  id="info"
  ariaLabel="Default style"
  position={{ yaw: -20, pitch: 6 }}
  trigger="hover"
  content={{
    title: "Default style",
    text: "The default style can be customized in the default settings.",
  }}
  line={{ angle: 45, length: 96, color: "#ffffff", width: 2 }}
  appearance={{
    background: "rgba(16, 20, 24, 0.86)",
    titleBackground: "#8b1e1e",
  }}
/>;
```

`trigger` defaults to `"hover"`. `"click"` toggles the card; clicking empty
panorama closes it. `"look"` opens when the camera forward direction stays
within an FOV-scaled enter angle for `lookDelay` (ms, default `250`).
`lookAngle` (degrees, default `6`) is the enter radius at `referenceFov`
(default `75`); the runtime angle widens at larger FOV and narrows when zoomed
in so the on-screen hit area stays similar. Exit hysteresis uses
`1.5 ×` that effective angle. `"always"` opens on mount. On touch devices,
`"hover"` falls back to tap-to-toggle. Keyboard Enter/Space toggles for every
trigger except `"always"`.

`line.angle` is a screen angle in degrees (`0` right, `90` up). `line.length`
and `line.width` are CSS pixels. Marker size uses `width` / `height` (defaults
`3.2×3.2`); `marker.color` paints the disc and its soft pulsing halo
(`prefers-reduced-motion` keeps a static halo). `appearance.background` defaults
to a dark semi-opaque panel so body text stays readable; set `"transparent"` to
leave the card open. Title and body use separate sizes (`appearance.titleFontSize`
defaults to `15`, `appearance.fontSize` to `13`); `appearance.padding` defaults
to `12`. Optional `appearance.fontFamily` styles both title and body (desktop
inherits the host page when unset; the WebXR raster path falls back to
`system-ui, sans-serif`). Fonts must be available on the device or loaded by the
host page. Callouts do not use the shared `tooltip*` fields.

**Desktop / mobile:** the line and card render as a DOM overlay through
`PanoHtml` (WebGPU and WebGL backends share this path). **WebVR / WebXR:** the
line is a thin mesh and the card is a rasterized texture on a plane, so gaze
dwell and look-at work in stereo. Prefer `meshBasicMaterial` for both so the
feature stays WebGPU-compatible. Rasterized VR text will not reflow like the
DOM card.

Project JSON uses `type: "callout"` with the same fields. See the Playground
`/callouts` example.
