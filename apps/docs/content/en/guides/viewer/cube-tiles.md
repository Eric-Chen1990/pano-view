# Tile

`Tile` renders six inward-facing cube faces and loads only tiles around the current view. When `urlTemplate` is omitted, paths relative to `baseUrl` use this package default:

```text
tiles/%s/l%l/%v/l%l_%s_%h_%v.webp
```

which expands to `tiles/{face}/l{level}/{row}/l{level}_{face}_{col}_{row}.webp`. Faces are `f`, `r`, `b`, `l`, `u`, and `d`; rows and columns are 1-based.

```tsx
import { PanoViewer, Tile } from "@ericchen1990/pano-view";

export function TileExample() {
  return (
    <PanoViewer style={{ width: "100%", height: 560 }}>
      <Tile
        baseUrl="https://cdn.example.com/panoramas/room"
        multires="512,500,1000,2000"
        previewUrl="previews/cube-vertical.webp"
      />
    </PanoViewer>
  );
}
```

krpano cube-tile output does not follow that default. Read `url`, `multires`,
and the preview path from the krpano XML
([`<cube>`](https://krpano.com/docu/xml/#image.cube),
[`<preview>`](https://krpano.com/docu/xml/#preview)) and pass them through. If
those values are missing or do not match the files on disk, tiles resolve to
the wrong face, level, or row/column and the panorama looks scrambled.

| krpano | `Tile` / `TileScene` prop |
|---|---|
| `<cube url>` | `urlTemplate` |
| `<cube multires>` | `multires` |
| `<preview url>` | `previewUrl` |
| `<preview striporder>` | `previewFaceOrder` |

`Sphere` uses the same `<preview url>` → `previewUrl` mapping; that file must be a 2:1 equirectangular image, not a cube strip.

krpano's documented short syntax:

```xml
<preview url="preview.jpg" />
<image>
  <cube url="pano_%s_%l_%v_%h.jpg"
        multires="512,1024,2048,4096"
  />
</image>
```

maps to:

```tsx
<Tile
  baseUrl="/panoramas/room"
  urlTemplate="pano_%s_%l_%v_%h.jpg"
  multires="512,1024,2048,4096"
  previewUrl="preview.jpg"
/>
```

A MAKE PANO (MULTIRES) folder layout is often
`tiles/%s/l%l/%v/l%l_%s_%v_%h.jpg` with `preview.jpg` at the scene root. That
filename is `%v_%h` (row then column). This package's default tile template is
`%h_%v` (column then row). Copy the XML values instead of assuming the two
conventions match.

The first `multires` value is the tile size. Remaining values are ascending cube-face sizes for `l1`, `l2`, and later levels. `previewUrl` is required. Relative paths resolve against `baseUrl`; root-absolute and `http(s)` URLs are used as-is. A typical krpano MAKE PANO (MULTIRES) scene looks like this:

```tsx
<Tile
  baseUrl="/panoramas/room"
  urlTemplate="tiles/%s/l%l/%v/l%l_%s_%v_%h.jpg"
  multires="512,1000,2000"
  previewUrl="preview.jpg"
  previewFaceOrder={["l", "f", "r", "b", "u", "d"]}
/>
```

`previewFaceOrder` must list all six face codes in the preview atlas's actual top-to-bottom order. The default is `l`, `f`, `r`, `b`, `u`, `d`. The preview image is a vertical 1×6 cubestrip. krpano `thumb.jpg` is a small thumbnail and is not this atlas.

During rapid rotation or zoom, loaded tiles remain visible while newly visible tiles use their parent level or the preview as a local fallback.

For layouts that are not krpano XML, override the default with a placeholder
template or a resolver. Both accept paths relative to `baseUrl` or absolute URLs:

```tsx
<Tile
  baseUrl="/panoramas/room"
  multires={{ tileSize: 512, levels: [500, 1000, 2000] }}
  previewUrl="previews/cube-vertical.webp"
  urlTemplate="assets/%s/%l/%v_%h.webp"
  resolveTileUrl={({ face, level, row, col }) =>
    `api/tile/${face}/${level}/${row}/${col}`
  }
/>
```

`resolveTileUrl` takes precedence over `urlTemplate`.

For krpano cube-tile templates, `%s` is the cube face and `%l` is the multires
level. Horizontal tile indices support the equivalent `%h`, `%x`, `%u`, and
`%c` placeholders; vertical tile indices support `%v`, `%y`, `%w`, and `%r`.
Prefix an index placeholder with zeroes for padding: `%0h` produces a two-digit
horizontal index and `%00v` produces a three-digit vertical index. The stereo
`%t` and frame `%f` placeholders are not applicable to `Tile`, which represents
a single non-stereo cube panorama.

## Props

- `baseUrl` / `multires` / `previewUrl` — required. `multires` may be a string or `{ tileSize, levels }`.
- `previewFaceOrder` — default `["l", "f", "r", "b", "u", "d"]`; must list exactly six faces.
- `urlTemplate` — package default when omitted; `resolveTileUrl` wins over the template.
- `maxTextureMemoryMb` — standalone `Tile` texture budget in MiB. The automatic budget starts at 128 MiB on standard devices.
- `maxConcurrentLoads` — standalone `Tile` concurrency. The automatic limit starts at 8 on standard devices and adapts to sustained frame pressure.
- `retryCount` — retries after the first failure, default `1`.
- `loadMode` — `"full"` (default), `"preview"`, or `"base"`.
- `visible` — default `true`; `false` preloads only.
- `onReady` — when the preview is paintable (tiles may still report ready if the preview failed).
- `onPreviewError` — preview load failure.
- `onLoadProgress` — `{ requested, loaded, failed, active, queued }`.
- `onTileError` — `{ address, url, error }`.
- `onLevelChange` — current cube level, **1-based** (`SphereTile` logical levels are 0-based).

Inside `Scenes` with `type: "tile"`, the shared texture cache overrides per-scene `maxTextureMemoryMb`, `maxConcurrentLoads`, and `retryCount` (the shared provider fixes retry at `1`). Visibility, `loadMode`, and the callbacks above are owned by `Scenes` and should not be set on the scene object.
