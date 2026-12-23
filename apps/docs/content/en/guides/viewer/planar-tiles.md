# PlanarTileViewer

Use `PlanarTileViewer` to pan and zoom one flat image. Generate the tiles once
with the converter and serve the complete output directory over HTTP.

```sh
pano-convert scan.png --projection planar -o ./public/scan
```

```tsx
import { PlanarTileViewer } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PlanarTileViewer
  manifestUrl="/scan/manifest.json"
  alt="A scanned architectural drawing"
  minScale={1.25}
  maxScale={3}
  dragMotion={{ bounce: false }}
  showMinimap
  style={{ height: 480 }}
/>;
```

Give the component a height through `style`, `className`, or its parent.
The viewer accepts the converter's default Deep Zoom and custom planar
`manifest.json` layouts with zero tile overlap. Keep asset paths relative to the
manifest. For a cross-origin CDN, enable CORS for the manifest, thumbnail, and tiles.

Drag with a mouse or one finger to pan. Use the wheel, pinch gesture, or zoom
buttons to zoom. Move the pointer outside the viewer to scroll the page with
the wheel. With the image focused, use the arrow keys to pan, `+` or `-`
to zoom, and `Home` or `0` to center the image at the minimum scale. The viewer
shows a thumbnail during progressive loading and requests detail tiles for the viewport and the zoom destination.
Panning frees download slots for newly visible tiles. The comparison viewer shares decoded tiles and download slots across both panes.
Devices with sufficient hardware and pixel density can use a larger backing canvas while keeping the same automatic zoom range.
Scales use the fitted image as `1×`.

| Prop | Default | Behavior |
| --- | --- | --- |
| `minScale` | `1` | Explicit lower limit for all inputs, including pinch and momentum. Omit it to allow pinch bounce below the fitted scale. |
| `maxScale` | Automatic | The automatic upper limit uses the highest tile resolution and effective screen pixel density, with at least `2×` zoom. An explicit limit applies to all inputs, including pinch and momentum. Set `1` for fit-only viewing. |
| `initialScale` | `1` | Centered zoom when a source first opens, clamped to the effective range. |
| `onAutoMaxScaleChange` | — | Receives the automatic upper limit once the manifest and viewport dimensions are available and when that limit changes, including when `maxScale` is set. |
| `dragMotion` | `{ inertia: true, bounce: true }` | Disable either effect independently. `{ bounce: false }` clamps the image at the edges while retaining inertia. Pass `false` to disable both. |
| `zoomDamping` | About `18.2` | How fast wheel and button zoom follow their target, in seconds⁻¹. Use a smaller positive value for a slower response or `0` for an immediate response. |
| `showZoomControls` | `true` | Shows the zoom buttons and a button that centers the image at the minimum scale. Its label is Fit at `1×` and Reset view above `1×`. Wheel, touch, and keyboard controls remain available when the buttons are hidden. |
| `showMinimap` | `false` | Shows a thumbnail of the whole image with a rectangle marking the visible area. Drag the rectangle or focus the minimap and use the arrow keys to pan. The wheel zooms around the point under the cursor in the thumbnail. A point outside the rectangle is brought toward the nearest edge of the main view. Toggling it preserves the current view. |
| `fontFamily` | Host / `system-ui` | Optional CSS font-family for status and scene-picker text. Zoom control chrome keeps `system-ui`. |

`inertiaStrength` multiplies panning speed on release (`0`–`3`, default `1`;
`0` disables coasting). `inertiaDamping` sets the deceleration inside the pan
bounds (`1`–`32` per second, default `12`). Use `zoomInertiaStrength` and
`zoomInertiaDamping` inside `dragMotion` to tune wheel and pinch zoom independently.
Zoom strength inherits the pan strength when omitted. Zoom damping defaults to
`6` for the wheel and inherits the pan damping for pinch. Finite values are
clamped to their ranges and non-finite values use the defaults.

Finite limits below `1` are clamped to `1`, and non-finite limits are treated as
omitted. The automatic maximum is raised to the minimum when needed. If an
explicit maximum is lower than the minimum, the maximum takes precedence.
Equal limits fix the zoom while allowing panning. Limit changes constrain the
current view in place. Wheel and button zoom ease toward the target. The
system's reduced-motion preference disables animated movement.

## PlanarTileCompare

Use the same planar manifests to compare one or more image pairs in a standalone viewer.

```tsx
import { PlanarTileCompare } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PlanarTileCompare
  scenes={[{
    id: "scan",
    title: "Restoration",
    before: { manifestUrl: "/original/manifest.json", alt: "Original scan" },
    after: { manifestUrl: "/restored/manifest.json", alt: "Restored scan" },
  }]}
  style={{ height: 480 }}
/>;
```

Pan and zoom from either side. The default `presentation="wipe"` uses a draggable
divider. Use `"split-view"` for two equal panes that each fit the whole image
at `1×`. Both presentations support `layout="left-right"` (default) and
`"top-bottom"`. Use `split` and `onSplitChange` to control the wipe from 0 to 1,
or set its starting position with `defaultSplit` (default `0.5`).
In either presentation, `dividerColor` accepts a CSS color and `dividerWidth`
sets the visible thickness in CSS pixels. The defaults are white and `2`;
non-positive or non-finite widths use the default. Set `showDividerHandle` to
show a centered drag hint on the wipe divider. The handle is decorative; the
whole divider remains the drag target. Split view never shows the handle.

Each image retains its aspect ratio. For pixel-aligned wipes, prepare images
with the same aspect ratio and register their contents before generating tiles.
`minScale` controls the minimum zoom for both images. Omit it to keep the
default `1×` floor with pinch bounce. A finite value is raised to at least `1`
and enforced during pinch and inertia. A non-finite value behaves like omission.
Automatic zoom uses the lower of the two resolution-based limits, raised to
the minimum if needed. An explicit `maxScale` takes precedence if it falls
below `minScale`. With equal limits, the zoom is fixed and panning remains available.

`initialScale` defaults to `1` and is clamped to the range on first open. Pair
switches carry the current view forward within the range. The Fit button and
the `Home` and `0` keys center the images at their minimum scale. The button
reads Reset view when that scale is greater than `1×`. `dragMotion` and
`showZoomControls` work as with `PlanarTileViewer`. Optional `fontFamily` styles
status and scene-picker text the same way.

Use unique scene IDs. Set `defaultActiveSceneId` to start at a different pair,
or control selection with `activeSceneId` and `onActiveSceneIdChange`. Set
`showScenePicker={false}` to hide the picker. The visible pair stays on screen
until both incoming images can be drawn. `onSceneReady(id)` reports when the
pair first appears, and `onSceneError({ sceneId, side, error })` reports a load
failure. The viewer offers a retry for the requested pair.

[Open the Playground flat image comparison](https://pano-view-playground.vercel.app/planar-compare).
