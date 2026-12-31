# 配置和输出

| 参数                            | 默认值或规则                                                           |
| ------------------------------- | ---------------------------------------------------------------------- |
| `projection`                    | `cubemap`，也支持 `equirectangular`、`planar`                          |
| `layout`                        | 全景默认 `custom`，普通大图默认标准 `deepzoom`                         |
| `outputDir`                     | 必填，只允许不存在或空目录；同目录只允许一个任务                       |
| `tileSize`                      | 512，整数 1–8192                                                       |
| `format`                        | 自定义模式默认 WebP，Deep Zoom 默认 JPEG，也支持 PNG                   |
| `quality`                       | 95，范围 1–100，仅 JPEG/WebP 生效；预览质量固定为 90                   |
| `levels`                        | 精确递增的立方体面边长 `number[]`；其他自定义模式为 `{width,height}[]` |
| `pyramidDownscale`              | 2，有限且 >1，与精确 `levels` 互斥                                     |
| `tilePathTemplate`              | 立方体 `tiles/%s/l%l/%v/l%l_%s_%v_%h.%e`；其他模式 `tiles/%l/%h_%v.%e` |
| `faceSize`                      | 偶数面边长，默认约输入宽度 /4，上限 12288，同时受 FFmpeg 尺寸约束      |
| `sharpen`                       | 默认 `0`（关闭）。有限数值 `0–1`。建议起步 `0.10–0.30`                 |
| `clarity`                       | 默认 `0`（关闭）。有限数值 `0–1`。建议起步 `0.05–0.15`                 |
| `concurrency`                   | 4，范围 1–32，限制活跃图片任务，不修改全局 Sharp 设置                  |
| `limitInputPixels`              | 268402689，可显式提高，也限制还原画布                                  |
| `timeoutMs`                     | 600000，正整数毫秒                                                     |
| `signal / onAsset / onProgress` | 取消、异步文件回调、同步进度回调                                       |

`sharpen` 增强细节边缘，`clarity` 增强中间调局部对比。两者可单独或一起使用，省略或设为 `0` 时不改变像素。启用后会写入所有投影的瓦片、预览图和缩略图；还原不会再次增强。请在 100% 比例下对照原图和最高层瓦片，并检查缩小后的预览。两者同时启用时，从各自建议范围的下限开始。锐化过强会放大噪点和压缩痕迹，并在边缘留下白边；清晰度过强会出现较宽的光晕，纹理也会显得生硬。已经锐化或暗部噪点较多的素材应降低强度，或保持关闭。若查看器再开启 `clarity`，效果会叠加。

```ts
await convertImage("./room.jpg", {
  outputDir: "./output/room",
  sharpen: 0.2,
  clarity: 0.1,
});
```

自定义层级保持投影比例，不超过处理后的源尺寸；编号从 1 开始，无重叠。自动金字塔按 `pyramidDownscale`（默认 2）递减并向上取整，通常到完整图片可放入一块瓦片时停止。球面要求相邻层级的宽高均严格变化，因此高度极小时最小层可能仍跨多块瓦片。最多 64 层、100000 块瓦片。模板支持 `%s` 面、`%l` 层、`%h` 列、`%v` 行、`%e` 扩展名及 `%0h` / `%00v` 补零；扩展名须与格式匹配，JPEG 也接受 `.jpg`。不安全路径、重复路径、大小写冲突和保留名会报错。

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

标准 Deep Zoom 使用原生 `tile({layout:"dz",depth:"onepixel",overlap:0,skipBlanks:-1})`，输出 `image.dzi` 和 `image_files/`，包含空白瓦片的完整网格。此模式不接受自定义层级、比例或模板，需要时请改用 `layout: "custom"`。标准 DZI 使用平面图像布局，不能直接作为 `SphereTile` 的全景配置。

默认 WebP 全景生成预览路径 `previews/200.webp`、`400.webp`、`800.webp`，记录实际尺寸，小图不放大。立方体额外提供 `previews/cube-vertical.webp`，从上到下面顺序为 `l,f,r,b,u,d`。全景的 `thumbnail.path` 直接引用 200 高度预览；普通大图的独立缩略图限制在 400×400 内。选择其他格式后扩展名会改变，应按清单路径读取。

完整清单包含 `schemaVersion: 1`、投影、校正方向后的源尺寸、各级实际尺寸和网格、编码格式、模板、编号起点、预览和缩略图。所有路径为相对 POSIX 路径，不含云地址和本机源文件名。前端优先读取单独的 `viewer.json`。`toViewerConfig(manifest)` 提取精简配置，`validateManifest(unknown)` 校验清单；未知版本明确失败，不猜测旧布局。
