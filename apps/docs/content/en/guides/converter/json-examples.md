# JSON examples

The following `manifest.json` describes a 4096×2048 input using default cubemap conversion. A URL template and grid dimensions identify the tiles without listing each tile URL.

```json
{
  "schemaVersion": 1,
  "projection": "cubemap",
  "source": {
    "width": 4096,
    "height": 2048
  },
  "tiles": {
    "layout": "custom",
    "format": "webp",
    "tileSize": 512,
    "overlap": 0,
    "indexBase": 1,
    "urlTemplate": "tiles/%s/l%l/%v/l%l_%s_%v_%h.webp",
    "levels": [
      {
        "width": 512,
        "height": 512,
        "level": 1,
        "columns": 1,
        "rows": 1
      },
      {
        "width": 1024,
        "height": 1024,
        "level": 2,
        "columns": 2,
        "rows": 2
      }
    ],
    "faces": ["f", "r", "b", "l", "u", "d"]
  },
  "previews": [
    {
      "role": "viewer",
      "projection": "cubemap",
      "layout": "vertical-strip",
      "path": "previews/cube-vertical.webp",
      "width": 256,
      "height": 1536,
      "faceOrder": ["l", "f", "r", "b", "u", "d"]
    },
    {
      "path": "previews/200.webp",
      "width": 400,
      "height": 200,
      "role": "image",
      "projection": "equirectangular"
    },
    {
      "path": "previews/400.webp",
      "width": 800,
      "height": 400,
      "role": "image",
      "projection": "equirectangular"
    },
    {
      "path": "previews/800.webp",
      "width": 1600,
      "height": 800,
      "role": "image",
      "projection": "equirectangular"
    }
  ],
  "thumbnail": {
    "path": "previews/200.webp",
    "width": 400,
    "height": 200
  }
}
```

`source` records EXIF-oriented input dimensions. Cube level `width`/`height` describe one face; equirectangular/planar levels describe the complete image at that level. `columns`/`rows` are calculated by dividing by `tileSize` and rounding up, so edge tiles can be partial. Previews with `role: "viewer"` provide the viewer background; `role: "image"` is for ordinary image presentation. `thumbnail` may reference an existing small preview.

The `viewerConfig` returned by that cubemap conversion:

```json
{
  "type": "tile",
  "multires": {
    "tileSize": 512,
    "levels": [512, 1024]
  },
  "urlTemplate": "tiles/%s/l%l/%v/l%l_%s_%v_%h.webp",
  "previewUrl": "previews/cube-vertical.webp",
  "previewFaceOrder": ["l", "f", "r", "b", "u", "d"]
}
```

For the same input dimensions with `projection: "equirectangular"`, the `viewerConfig` is:

```json
{
  "type": "sphereTile",
  "multires": {
    "tileSize": 512,
    "levels": [
      {
        "width": 512,
        "height": 256
      },
      {
        "width": 1024,
        "height": 512
      },
      {
        "width": 2048,
        "height": 1024
      },
      {
        "width": 4096,
        "height": 2048
      }
    ]
  },
  "urlTemplate": "tiles/%l/%h_%v.webp",
  "previewUrl": "previews/400.webp",
  "indexBase": 1
}
```

The application adds `id` and `baseUrl` before passing `viewerConfig` to `Scenes`. A full manifest is not a scene configuration. Planar output returns `viewerConfig: null`.

Manifest differences for other modes:

| Mode               | Differences from the full example                                                                                                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Custom sphere      | `projection: "equirectangular"`; no `tiles.faces`; explicit width/height levels, `tiles/%l/%h_%v.webp` and an equirectangular viewer preview.                                                                                     |
| Custom planar      | `projection: "planar"`; no `tiles.faces`; levels describe the planar image; `thumbnail` references its separate thumbnail file.                                                                                                    |
| Standard Deep Zoom | `projection: "planar"`, `tiles.layout: "deepzoom"`, `indexBase: 0`, `tiles.descriptor: "image.dzi"`, template `image_files/%l/%h_%v.jpeg`, and a complete standard pyramid starting at 1×1. PNG/WebP change the extension accordingly. |
