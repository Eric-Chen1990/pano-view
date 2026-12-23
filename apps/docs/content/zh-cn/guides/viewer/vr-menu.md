# WebVRMenu

在 `PanoViewer` 内与 `WebVR` 并列挂载 `WebVRMenu`。查看器在 VR 中定位并渲染菜单，应用负责动作和状态。

```tsx
import { WebVRMenu, WebVRMenuButton, WebVRMenuLabel } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<WebVRMenu aria-label="导览操作">
  <WebVRMenuLabel>导览操作</WebVRMenuLabel>
  <WebVRMenuButton pressed={showMarkers} onClick={toggleMarkers}>
    显示标记
  </WebVRMenuButton>
  <WebVRMenuButton disabled={!canReset} onClick={resetProgress}>
    重置进度
  </WebVRMenuButton>
</WebVRMenu>
```

- 按任一 WebXR 手柄的握把键打开或关闭菜单，用射线瞄准后扣扳机确认。凝视模式下，快速低头打开、抬头关闭，凝视按钮即可确认。
- 从完全隐藏状态打开时，菜单定位在当前视野下方，并固定在场景中。Tab 聚焦也会打开菜单，并高亮当前控件。
- 文字和按钮可以直接挂载，也可放在 Fragment 或数组中。文字独占一行，按钮每行最多三个。按钮支持 `pressed`、`disabled` 和可选的 `aria-label`。
- 每个查看器在此位置使用一个菜单。视频页面可设置 `<PanoVideo vr={{ controls: false }} />` 来使用自定义菜单，普通播放栏和字幕继续按各自配置工作。WebXR 设备没有握把动作时，可用 `interactionMode="gaze"` 选择凝视。

在 Playground 的 `/webvr` 体验菜单示例。
