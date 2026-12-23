# TextHotspot

`TextHotspot` rasterizes plain text onto a canvas texture. It does not accept
HTML or Markdown. `\n` is a hard line break; `whiteSpace="normal"` (default)
wraps words to the hotspot's angular width; `"nowrap"` is also accepted.
Dimensions stay in degrees like the other point hotspots; the default panel is
`16×6`. Typography uses the same names as CSS (`fontFamily`, `fontSize`,
`fontWeight`, `fontStyle`) but is painted onto the canvas, not applied as DOM
style. `fontSize` is canvas pixels (default 96) and does not scale with panel
height. `fontWeight` defaults to `600` and `fontStyle` to `"normal"`. `align`
defaults to `"center"` (`left` | `center` | `right`); `verticalAlign` defaults
to `"middle"` (`top` | `middle` | `bottom`). `color` defaults to `#f8fafc`;
`background` defaults to `#111827` (empty string skips the panel fill);
`backgroundOpacity` defaults to `0.72`. `padding` defaults to `0.08` and
`borderRadius` to `0.08` (fractions of the shorter side, `0`–`0.5`).
`lineHeight` defaults to `1.25` (multiple of font size). `stroke` /
`strokeWidth` draw an outline when `strokeWidth > 0` (default width `0`).

```tsx
import { TextHotspot } from "@ericchen1990/pano-view";

<TextHotspot
  id="caption"
  ariaLabel="Courtyard overlook"
  position={{ yaw: 0, pitch: -16 }}
  width={16}
  height={6}
  mode="billboard"
  scaleMode="fixed"
  text={"Courtyard overlook\nNorth terrace"}
  fontFamily="system-ui, sans-serif"
  fontSize={96}
  fontWeight={600}
  fontStyle="normal"
  align="center"
  verticalAlign="middle"
  color="#f8fafc"
  background="#111827"
  backgroundOpacity={0.72}
/>;
```

Load a custom `fontFamily` on the page before the hotspot paints. The hotspot
waits on `document.fonts.load` when that API exists, then draws with whatever
faces the document has. `onLoad(texture)` and `onError(error)` match
`ImageHotspot`.
