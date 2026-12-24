# 在 React 中播放 360° 视频

## 安装查看器

<!-- viewer-install -->

## 播放带字幕的 360° 视频

准备 2:1 视频、预览海报和 WebVTT 字幕，并替换示例中的路径。

<!-- videoExample -->

用 `PanoViewer` 和 `PanoVideo` 播放等距柱状视频。视频、预览海报和字幕可分别使用不同地址。完整示例见 [React 360° 视频专题](/@lang/guides/viewer/video-integration)。

## 播放与排查

把 MP4、海报和 WebVTT 字幕放到稳定路径。给播放器容器设置明确高度。测试 iOS 和 Android 的首触播放，带声音的自动播放可能受浏览器限制。跨域时检查 CORS 和 MIME 类型。拖动 MP4 进度条时，确认托管方对有效 Range 请求返回 `206 Partial Content`。

可在 [Playground 视频示例](https://www.pano-view.com/video)试用控制项。
