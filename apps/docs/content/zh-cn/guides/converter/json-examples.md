# JSON 清单示例

下面是 4096×2048 输入、默认立方体转换的完整 `manifest.json` 示例；没有省略字段，也不包含逐块瓦片地址列表。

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

`source` 是输入经 EXIF 方向校正后的尺寸；立方体 `tiles.levels[].width/height` 是单个面的尺寸，球面或平面模式则是完整图片层级的尺寸。`columns/rows` 按瓦片尺寸向上取整，边缘瓦片可以不足一块。`previews` 的 `role: "viewer"` 指定查看器底图，`role: "image"` 用于普通图片展示；`thumbnail` 可以引用同一张小预览。

同一次立方体转换返回的完整 `viewerConfig`：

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

同尺寸输入改用 `projection: "equirectangular"` 后，完整 `viewerConfig` 为：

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

`viewerConfig` 不含业务 ID 和访问域名，由业务接口添加 `id`、`baseUrl` 后交给 `Scenes`。不要把完整清单直接当作场景配置。普通大图的 `viewerConfig` 为 `null`。

其他模式的清单差异：

| 模式           | 与上述完整清单的差异                                                                                                                                                                                            |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 球面自定义     | `projection: "equirectangular"`；去掉 `tiles.faces`，使用宽高层级、`tiles/%l/%h_%v.webp` 和球面查看器预览。                                                                                                     |
| 平面自定义     | `projection: "planar"`；去掉 `tiles.faces`，各级宽高按平面图片记录，`thumbnail` 指向独立缩略图。                                                                                                                |
| 标准 Deep Zoom | `projection: "planar"`、`tiles.layout: "deepzoom"`、`indexBase: 0`；增加 `tiles.descriptor: "image.dzi"`，模板为 `image_files/%l/%h_%v.jpeg`，记录从 1×1 开始的完整标准金字塔。选择 PNG/WebP 时扩展名相应改变。 |
