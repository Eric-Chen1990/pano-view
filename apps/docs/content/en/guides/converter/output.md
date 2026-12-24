# Output and options

| Option                            | Default / behavior                                                              |
| --------------------------------- | ------------------------------------------------------------------------------- |
| `projection`                      | `cubemap`; also `equirectangular`, `planar`                                     |
| `layout`                          | `custom` for panoramas, standard `deepzoom` for planar                          |
| `outputDir`                       | Required; nonexistent or empty, exclusive per running job                       |
| `tileSize`                        | 512; integer 1–8192                                                             |
| `format`                          | WebP for custom; JPEG for Deep Zoom; also PNG                                   |
| `quality`                         | 95; 1–100, JPEG/WebP only; previews use 90                                      |
| `levels`                          | Exact ascending cube edges (`number[]`) or sizes (`{width,height}[]`)           |
| `pyramidDownscale`                | 2; finite >1, mutually exclusive with `levels`                                  |
| `tilePathTemplate`                | Cube: `tiles/%s/l%l/%v/l%l_%s_%v_%h.%e`; others: `tiles/%l/%h_%v.%e`            |
| `faceSize`                        | Even cube edge approximately source width /4, capped at 12288 and FFmpeg limits |
| `concurrency`                     | 4, range 1–32; bounds active image tasks, no global Sharp changes               |
| `limitInputPixels`                | 268402689; positive override also bounds reconstruction canvases                |
| `timeoutMs`                       | 600000; positive milliseconds                                                   |
| `ignoreGPano` | Defaults to false. Skip GPano metadata when enabled. |
| `lens` | Optional calibrated single or dual fisheye. See [lens settings](/@lang/guides/converter/fisheye). |
| `signal`, `onAsset`, `onProgress` | Cancellation, awaited file callback, synchronous progress                       |

Custom levels do not upscale beyond processed source dimensions, use 1-based indices, zero overlap, and preserve the source aspect ratio. Automatic pyramids divide by `pyramidDownscale` (default 2), round upward, and normally stop when the image fits one tile. Sphere pyramids keep both dimensions strictly changing between levels, so a minimal-height base level may still span multiple tiles. Output is limited to 64 levels and 100000 tiles. Path placeholders support `%s`, `%l`, `%h`, `%v`, `%e` and `%0h`/`%00v` padding. Extensions must match the selected format; JPEG also accepts `.jpg`. Unsafe, duplicate, case-colliding and reserved output paths fail explicitly.

```ts
await convertImage("./large.png", {
  projection: "planar",
  layout: "custom",
  outputDir: "./custom",
  format: "png",
  levels: [
    { width: 1024, height: 512 },
    { width: 4096, height: 2048 },
  ],
  tilePathTemplate: "tiles/%l/%0v_%0h.%e",
});
```

Standard Deep Zoom uses Sharp's `tile({layout:"dz",depth:"onepixel",overlap:0,skipBlanks:-1})`, writes `image.dzi`/`image_files/`, and retains the complete grid including blank tiles. It rejects custom levels, scale factors and templates; select `layout: "custom"` for those. Standard Deep Zoom uses a planar layout and cannot be passed directly to `SphereTile` as panorama configuration.

Default WebP panorama previews retain `previews/200.webp`, `400.webp`, `800.webp`; their actual dimensions are recorded and small sources are not enlarged. Cubemap previews additionally include `previews/cube-vertical.webp` with top-to-bottom order `l,f,r,b,u,d`. Panorama `thumbnail.path` references the 200-height preview. Planar thumbnails fit within 400×400. Choosing another format changes extensions and requires consuming the recorded paths.

The full manifest includes `schemaVersion: 1`, projection, EXIF-oriented source dimensions, actual level sizes/grids, encoding format, template, index base, previews and thumbnail. Paths are relative POSIX paths, with no cloud hosts or local source filenames. `toViewerConfig(manifest)` derives the compact viewer DTO; `validateManifest(unknown)` validates supported JSON before use. Unknown schema versions fail rather than falling back to guessed layouts.
