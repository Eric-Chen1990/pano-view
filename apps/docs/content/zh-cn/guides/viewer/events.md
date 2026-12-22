# PanoEvents

`PanoEvents` 对应 krpano 全局 `<events>` 元素的 React 版本。在 `PanoViewer` 内渲染一个或多个实例以订阅查看器级生命周期与交互回调。多个实例可并存（类似 krpano 命名 events）；各自维护 `idleTime`。在自定义子组件内组合时使用 `usePanoEvents`。

## usePanoEvents

```tsx
import {
  AutoRotate,
  PanoEvents,
  PanoViewer,
  Sphere,
} from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <PanoEvents
    idleTime={3000}
    onIdle={() => console.log("idle")}
    onIdleEnd={() => console.log("active again")}
    onViewSettled={(view) => console.log("settled", view)}
    onViewInteractionStart={({ source }) => console.log("drag", source)}
    onClick={({ position }) => console.log("pano click", position)}
    onEnterFullscreen={() => console.log("fullscreen")}
    onAutoRotateOneRound={() => console.log("full turn")}
  />
  <AutoRotate enabled />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>;
```

支持的回调（适用处标注 krpano 名称）：

- 视图：`onViewChange`（`onviewchange`）、`onViewSettled` — 参数均为 `{ yaw, pitch, fov }`。视角变化时发 `viewchange`；惯性/补间首次停稳或指令动画结束时发 `viewsettled`。
- `onViewInteractionStart` / `onViewInteractionEnd` — `{ source }`，`source` 为 `"mouse" | "touch" | "keyboard"`。
- 全景外壳上的指针（非热点）：`onClick`、`onDoubleClick`、`onPointerDown`、`onPointerUp`、`onPointerMove`、`onContextMenu` — 参数为 `PanoramaPointerEvent`（`position`、`nativeEvent`、`button`、`buttons`、`clientX`、`clientY`、可选 `pointerId`）。
- `onWheel` — 仅鼠标滚轮；触控捏合不会合成 wheel 事件。参数 `{ delta, nativeEvent }`，`delta` 与 `WheelEvent.deltaY` 同号。
- 空闲：`onIdle` / `onIdleEnd`，每实例 `idleTime`（毫秒，默认 `2000`）
- 全屏：`onEnterFullscreen` / `onExitFullscreen`（无参数）
- `onResize` — `{ width, height }`，来自画布 content-box 的 `ResizeObserver`
- 自动旋转：`onAutoRotateStart` / `onAutoRotateStop` / `onAutoRotateOneRound`（无参数）
- 陀螺仪：`onGyroAvailable` / `onGyroUnavailable` / `onGyroEnable` / `onGyroDisable` / `onGyroDenied`（无参数）
- VR：`onVRAvailable` / `onVRUnavailable` / `onVREnter` / `onVRExit` / `onVRDenied` / `onVRUnknownDevice`。进入与退出携带模式 `"webxr" | "mobilevr" | "fake"`；`onVRDenied` 可带可选 `error`。

`PanoViewer` 现有的 `onViewChange` / `onPanoramaClick` / `onPanoramaDoubleClick` / `onPanoramaPointerMove` props 仍受支持，共用同一事件总线。`usePanoEvents` 与 `<PanoEvents>` 接受同一组 props，hook 无返回值。

资源加载回调由各组件提供：`Sphere` 使用 `onLoad`、`onError` 和 `onPreviewError`；`Tile` / `SphereTile` 使用 `onLoadProgress`、`onTileError` 和 `onPreviewError`。各源通过 `onReady` 报告首次可绘制状态；`Scenes` 通过 `onSceneReady`、`onTransitionEnd` 和 `onTransitionError` 报告场景状态。本包不逐一实现 krpano 的 XML 加载与逐帧渲染事件；VR 生命周期请使用上方的 `onVR*`。
