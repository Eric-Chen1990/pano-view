# Spherical multiresolution tiles

`SphereTile` renders multiresolution tile pyramids covering a complete 2:1
equirectangular panorama. It selects tiles according to the view, zoom, and
texture budget, mapping each tile as a separate texture onto its corresponding
spherical region. Coarser tiles or the preview cover regions whose detail has
not loaded yet.

This avoids loading the entire panorama as one high-resolution texture and can
reduce peak image-decoding and texture-upload costs. Actual memory use still
depends on tile dimensions, visible levels, and the cache budget. The current
spherical renderer may still show visible artifacts near the top and bottom
poles. Prefer cube tiles ([`Tile`](#tile)) for newly generated panorama assets;
use `SphereTile` for existing equirectangular tile pyramids.

Basic usage:

```tsx
import { PanoViewer, SphereTile } from "@ericchen1990/pano-view";

<PanoViewer>
  <SphereTile
    baseUrl="/panoramas/legacy"
    multires="512,257x129,513x257,1025x513,2050x1025,4100x2050"
    urlTemplate="tiles/%l/%h_%v.webp"
    previewUrl="previews/400.webp"
    indexBase={0}
  />
</PanoViewer>;
```

This layout matches Sharp Deep Zoom with `size: 512`, `depth: "onetile"`,
`layout: "dz"`, and no overlap. Set `indexBase={0}` for that raw Sharp output, including partial edge tiles.
The default `indexBase={1}` matches existing krpano sphere resources whose
level, column and row all start at **1**. Logical addresses passed to callbacks
and `resolveTileUrl` always start at 0; `indexBase` only affects URL templates.
`multires` accepts the string above or `{ tileSize, levels: [{ width, height }] }`.
Copy actual dimensions rather than deriving each level by multiplying by two:
odd dimensions round independently. Each level must describe a full 2:1 image
(with up to two pixels of rounding tolerance).

Relative paths resolve under `baseUrl`; absolute paths/URLs remain absolute.
`resolveTileUrl(address)` overrides the template. Templates support `%l`,
horizontal `%h`/`%x`/`%u`/`%c`, vertical `%v`/`%y`/`%w`/`%r`, and padding such as
`%00h`. `yawOffset` rotates the source; the source image center faces yaw 0,
right is positive yaw, and top is positive pitch.

`maxTextureMemoryMb`, `maxConcurrentLoads`, and `retryCount` (1) configure
the per-component tile cache. Standard devices start with 128 MiB and 4 concurrent loads. The preview uses separate memory. If the
visible detail and its fallback levels exceed the tile budget, the viewer uses a
coarser level; the preview stays underneath. `loadMode` is `full` (default),
`base`, or `preview`. `visible={false}` preloads without drawing.
`onReady` fires once per source when a preview or tile becomes paintable, even
if the preview failed. `onPreviewError`, `onTileError`, `onLoadProgress`, and
`onLevelChange` expose failures/progress; levels in callbacks start at 0.
Unmounting disposes owned textures and ignores late results.

Use `SphereTile` directly as a `PanoViewer` child, or define a `SphereTileScene`
with `type: "sphereTile"` inside `Scenes`. All transition presets, including
`dissolve`, work across `sphere`, cube `tile`, and `sphereTile` scenes:

```tsx
import { Scenes, type Scene } from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  {
    id: "courtyard",
    type: "sphereTile",
    baseUrl: "/panoramas/courtyard/",
    multires: "512,500x250,1000x500,2000x1000",
    previewUrl: "previews/400.webp",
    urlTemplate: "tiles/%l/%h_%v.webp",
    indexBase: 1,
  },
  // Add sphere, tile, or other sphereTile scenes here.
];

<Scenes scenes={scenes} activeSceneId={activeSceneId} transition="dissolve" />;
```

`onSceneReady(sceneId)` fires when the first scene becomes paintable and when an
incoming scene takes over after the outgoing snapshot is captured. The transition
may still be running; use this callback to apply the incoming camera view without
changing the outgoing snapshot. For tiled scenes, detail loading is enabled after that handoff and continues
during the blend. `transitionWaitForDetailMs` can hold the outgoing snapshot within the configured timeout until the current
view's target detail is ready; it does not change when `onSceneReady` fires. `onTransitionEnd` marks
completion of the blend.

`SphereTileScene` accepts the source options of `SphereTile`, including
`indexBase`, `resolveTileUrl`, and `yawOffset`. `Scenes` owns visibility,
preloading, readiness, and transitions. Use `onTransitionEnd` and
`onTransitionError` on `Scenes`; its shared texture budget and request limit
apply to both cube and equirectangular tiles. Standalone `SphereTile` retains
its own cache, callbacks, and loading options.
