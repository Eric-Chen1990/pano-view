# API 返回值

`convertImage(input, options): Promise<ConversionResult>`

| 字段           | 类型                   | 含义                                                                             |
| -------------- | ---------------------- | -------------------------------------------------------------------------------- |
| `outputDir`    | `string`               | 转换成功后的最终绝对输出目录。                                                         |
| `manifest`     | `ConversionManifest`   | 完整清单，与输出目录中的 `manifest.json` 内容一致。                              |
| `viewerConfig` | `ViewerConfig \| null` | 全景的精简查看器参数；普通大图为 `null`。                                        |
| `calibration` | 可选 PanoramaCalibration | GPano 姿态和初始视角，有数据时也写入 calibration.json。 |
| `assets`       | `OutputAsset[]`        | 所有已生成文件的元数据，包含 `manifest.json`。并发产生的数组顺序不作为业务约定。 |

`restoreImage(descriptionPath, options): Promise<RestorationResult>`

| 字段               | 类型                            | 含义                                                                 |
| ------------------ | ------------------------------- | -------------------------------------------------------------------- |
| `outputDir`        | `string`                        | 还原结果的最终绝对目录。                                             |
| `width` / `height` | `number`                        | 实际还原主图尺寸，由所选层级和立方体的 `outputWidth` 决定。          |
| `projection`       | `"equirectangular" \| "planar"` | 主图投影；立方体输入还原后主图为球面，额外导出的六面在 `assets` 中。 |
| `assets`           | `OutputAsset[]`                 | 还原主图和可选六面文件；此返回值没有 `manifest` 或 `viewerConfig`。  |

## 文件与进度元数据

`assets[]` 与 `onAsset(asset, signal)` 使用相同的 `OutputAsset` 字段：

| 字段                       | 含义                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `kind`                     | `tile`、`preview`、`thumbnail`、`descriptor`、`manifest`、`image` 或 `cube-face`。 |
| `absolutePath`             | 本地绝对路径：回调期间为临时文件路径，成功返回后为最终路径。                       |
| `relativePath`             | 相对输出根目录的 POSIX 路径，用于拼接云存储 key；不含域名。                        |
| `contentType` / `bytes`    | MIME 类型和实际编码后字节数。                                                      |
| `width` / `height`         | 可选，图片文件的实际尺寸；描述文件和清单通常没有。                                 |
| `face`                     | 可选，立方体瓦片或导出面的 `f/r/b/l/u/d` 标识。                                    |
| `level` / `row` / `column` | 可选，瓦片文件的实际层级、行、列；编号遵循清单的 `indexBase`，不是数组偏移。           |

注意：`assets` 包含最终清单，但 `onAsset` 不回调 `manifest.json`。共享缩略图与预览只对应一个文件事件，上传逻辑应按 `relativePath` 和清单引用组织。

`onProgress` 提供 `{ stage, completedAssets }`。阶段为 `decode / project / tiles / previews / restore / complete`；`completedAssets` 表示已登记写出的文件数，可以包含仍在等待业务回调的文件，不是上传成功数或进度百分比。阶段通知不替代 `await convertImage(...)` / `await restoreImage(...)` 的最终成功结果。

## 清单辅助方法

| 方法                                   | 返回及边界                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `validateManifest(value, pixelLimit?)` | 接受 `unknown`，校验结构后返回 `ConversionManifest`；默认像素上限为 268402689。不会读取文件或确认瓦片存在。 |
| `toViewerConfig(manifest)`             | 从已知合法的清单提取 `ViewerConfig`，平面为 `null`。外部 JSON 应先经过 `JSON.parse` 和 `validateManifest`。 |
