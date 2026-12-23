# VideoHotspot

为 `VideoHotspot` 或 `ImageHotspot` 传入 `corners`，可将源画面的左上、右上、右下、左下固定到四个全景 yaw/pitch 角度。锚点需按顺时针顺序组成凸四边形，平移或缩放视角时仍贴在同一场景位置。省略 `corners` 时，使用 `position`、尺寸、放置方式和 `rotation` 定义矩形。调用 `rotateHotspotCorners(corners, degrees)` 可绕中心顺时针旋转四角。启用 `draggable` 后，使用 `onCornersChange` 提供的四角更新整个热点。viewer handle 的 `getHotspotCorners(id)` 可读取已挂载的矩形图片或视频热点在当前画面中的四角。

`VideoHotspot` 使用 `HTMLVideoElement` 与 `VideoTexture`。其 `playing` prop 同样受控：手动播放时初始化为 `false`，在点击处理或应用状态中切换。源变更或卸载时元素暂停并释放纹理。`playsInline` 默认 `true`，并使用与 `PanoVideo` 相同的内联播放属性。元素会隐藏挂在查看器内，以便移动端浏览器把它留在页面中。`muted` 默认 `false`，`loop` 默认 `false`，`preload` 默认 `"metadata"`（另可 `"none"` | `"auto"`），`volume` 默认 `1`（0–1）。省略尺寸时默认 `16×9`。非同源资源可设 `crossOrigin`（`""` | `"anonymous"` | `"use-credentials"`）。`showPlaybackIcon` 默认 `true`，视频暂停时在画面中央显示播放图标；播放中隐藏该图标。传入 `showPlaybackIcon={false}` 可保持画面无遮挡。项目视频热点接受同一字段。

```tsx
import { VideoHotspot } from "@ericchen1990/pano-view";

<VideoHotspot
  id="clip"
  ariaLabel="Play room video"
  position={{ yaw: 48, pitch: 6 }}
  width={18}
  height={10.125}
  mode="surface"
  src="/hotspots/room.webm"
  poster="/hotspots/room-poster.webp"
  playing={isClipPlaying}
  volume={0.8}
  onClick={() => setClipPlaying((playing) => !playing)}
  onEnded={() => setClipPlaying(false)}
  onPlaybackStateChange={(state) => console.log(state)}
  onPlaybackError={(error) => console.error(error)}
/>;
```

加载或进入 VR 不会自动开始播放。就绪事件和跳转不会重置通过 controller 设置的静音与音量；修改对应 prop 或切换源时才应用新的配置。需要静音播放时显式传入 `muted`。浏览器可能拒绝非静音或非手势播放。此时 `onPlaybackStateChange` 收到 `"blocked"`，`onPlaybackError` 收到浏览器错误；宿主仍控制 `playing` 并提供显式用户操作。

视频通过 `onError` 报告媒体与 poster 失败，参数含 `source: "poster" | "video"`。与 `SequenceHotspot` 相同，不会自行改变 `playing`，以保证源变更、卸载与 React StrictMode 生命周期可预测。

## 色键抠像

在图片或视频热点上设置 `chromaKey={{ color: "#00B140", threshold: 0.12, smoothing: 0.08 }}`，可将选中的背景色变为透明。项目 schema v1 中的图片与视频热点定义也接受同样的 `chromaKey` 对象。颜色使用六位 sRGB HEX 值。阈值和平滑度的范围是 0–1，默认分别为 0.12 和 0.08。阈值控制透明范围，平滑度控制过渡宽度，设为 0 时边缘为硬切。

WebGL 和 WebGPU 都支持矩形热点、四角热点和视频封面的抠像。图片和封面按可见像素响应指针，播放中的视频按矩形响应指针。`@ericchen1990/pano-view/ui` 提供 `ChromaKeyColorSampler`，可传入 `src`、`kind`、可选 `crossOrigin` 和 `onPick(color)`。远程素材需允许跨域读取纹理及像素。可在 [Playground](https://pano-view-playground.vercel.app/chroma-key) 试用。
