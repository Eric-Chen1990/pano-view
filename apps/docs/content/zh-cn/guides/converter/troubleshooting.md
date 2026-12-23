# 错误码与故障排查

根据稳定的 `code` 分支处理错误，`stage` 定位处理阶段，`message` 提供可读诊断。`cause` 保留原始错误供本地排查；`toJSON()` 和 CLI 的 `--json-errors` 只输出下列公开字段，不序列化原始 `cause`：

```json
{
  "name": "ConverterError",
  "code": "OUTPUT_CONFLICT",
  "stage": "output",
  "message": "outputDir must not exist or must be an empty directory."
}
```

| 错误码                       | 含义与处理方式                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| `INVALID_OPTIONS`            | 参数、模式组合、尺寸或模板不合法；按参数表修正，自定义规则使用 `layout: "custom"`。                    |
| `INPUT_NOT_FOUND`            | 输入图片或描述文件不存在、不是普通文件或无法读取；检查路径和权限，描述文件需小于 8 MiB。               |
| `INVALID_IMAGE`              | 无法识别或解码图片头；检查文件是否完整、格式是否可解码，并查看 `cause`。                               |
| `UNSUPPORTED_IMAGE`          | 格式不受支持，或输入为动画/多页图片；先转换为支持的单帧栅格图。                                        |
| `INVALID_PROJECTION`         | 全景输入不满足完整 2:1 比例及容差；使用正确的等距圆柱全景，普通图片选择 `planar`。                     |
| `PIXEL_LIMIT_EXCEEDED`       | 输入或还原画布超过像素上限；缩小输入、选择较低还原层级，或按可用内存显式提高上限。                     |
| `SHARP_UNAVAILABLE`          | Sharp 包或原生二进制无法加载；在目标 OS/CPU/libc 安装依赖并保留可选依赖，不跨系统复制 `node_modules`。 |
| `FFMPEG_UNAVAILABLE`         | 无法启动 FFmpeg；安装带 `v360` 的可执行程序并检查 `ffmpegPath` / `FFMPEG_PATH`。                       |
| `FFMPEG_FAILED`              | FFmpeg 已启动但转换失败；读取 `message` 中的退出状态和有限长度诊断，检查滤镜及尺寸。                   |
| `OUTPUT_CONFLICT`            | 目录非空、被其他任务占用，或输出路径冲突；使用新的空目录并确保模板能唯一定位瓦片。                     |
| `IO_ERROR`                   | 文件系统、编码或其他处理失败；结合 `stage` 和 `cause` 检查父路径、权限、磁盘空间及编码器限制。         |
| `CALLBACK_FAILED`            | `onAsset` 或 `onProgress` 抛出异常；检查业务回调、上传凭据和上传客户端超时。                           |
| `ABORTED`                    | 取消信号已触发；按业务取消状态处理，需要继续时创建新任务。                                             |
| `TIMEOUT`                    | 任务超过 `timeoutMs`；定位耗时阶段，调整资源或期限；上传回调仍需自身响应取消及超时。                   |
| `INVALID_MANIFEST`           | JSON 语法或结构、网格、预览等信息不合法；保留原始清单，校验后再消费，不手工猜测字段。                  |
| `UNSUPPORTED_SCHEMA_VERSION` | 当前库不支持该 `schemaVersion`；使用兼容版本读取，不手工改版本号绕过校验。                             |
| `INVALID_DZI`                | DZI XML 不合法，或含不支持的 DTD/实体、稀疏结构；提供完整规则的标准 DZI。                              |
| `LEVEL_NOT_FOUND`            | 指定层号不存在；从 `tiles.levels[].level` 选择实际层号，标准 DZI 使用其真实编号。                      |
| `TILE_MISSING`               | 瓦片缺失、不可读取或路径逃出输入目录；检查完整下载、相对布局、权限和符号链接。                         |
| `INVALID_TILE`               | 瓦片损坏或尺寸与网格/重叠参数不符；重新获取或生成正确瓦片，核对描述文件。                              |

```ts
import { convertImage, ConverterError } from "@ericchen1990/pano-converter";

try {
  await convertImage("./room.jpg", { outputDir: "./output/room" });
} catch (error) {
  if (error instanceof ConverterError) {
    console.error(error.toJSON());
    // 由业务代码按 error.code 更新失败/取消状态，并清理本次上传前缀。
  }
  throw error;
}
```

常见接入问题：

| 现象                   | 优先检查                                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| 前端瓦片错位、请求 404 | 使用返回的 `viewerConfig`，核对模板的行列顺序、等距圆柱瓦片的 `indexBase` 和云端相对目录；完整 `manifest.json` 不直接传给 `Scenes`。 |
| CMS 缩略图缺失         | 默认 WebP 保留旧预览路径；自定义格式或路径需要 CMS 读取新的 `thumbnail.path`，应避免硬编码旧路径。              |
| 还原内存占用高         | 选择较低 `level`；立方体可减小 `outputWidth`。并发数只限制正在处理的任务，不能消除完整 RGBA 画布的内存。              |
| 任务长时间不结束       | 检查上传回调是否真正结束，并为上传客户端传递信号和设置超时；库需要等待活跃回调后才能安全清理。                  |
| 还原目标尺寸被拒绝     | WebP 每边上限 16383，JPEG 为 65535，FFmpeg v360 输出每边为 32767；选择 PNG、较低层级或更小的投影尺寸。          |
| Shell 找不到命令       | 在命令行章节展开你的包管理器对应的命令，或全局安装。 |
