# ImageHotspot

`ImageHotspot` 在受控球面位置渲染图像。尺寸为角度（度），与画布分辨率无关。

```tsx
import { ImageHotspot, PanoViewer, Sphere } from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
  <ImageHotspot
    id="gallery"
    ariaLabel="Open gallery"
    position={{ yaw: 28, pitch: -4 }}
    width={18}
    height={10}
    mode="surface"
    src="/hotspots/gallery.webp"
    onClick={({ position }) => console.log("gallery", position)}
  />
</PanoViewer>;
```

设 `draggable` 并在 `onPositionChange` 中更新受控位置以移动选中热点。可点击热点需要 `ariaLabel`：PanoViewer 会创建内部语义控件以支持 Tab、Enter 与 Space，并显示 WebGL 焦点轮廓。

`ImageHotspot` 调用 `onLoad(texture)` 与 `onError(error)`。省略尺寸时默认 `width={12}`、`height={8}`。

用 `anchor={{ x, y }}` 指定尺寸变化时对准 `position` 的图片点。`(0, 0)` 是完整图片（含透明留白）的左上角；省略 `anchor` 时使用几何中心。可选循环动画：

```tsx
<ImageHotspot
  id="pin"
  ariaLabel="Map pin"
  position={{ yaw: 12, pitch: -8 }}
  src="/hotspots/pin.webp"
  anchor={{ x: 0.5, y: 1 }}
  animation={{ preset: "breathe", periodMs: 2400, intensity: 0.5 }}
/>
```

预设为 `breathe`（呼吸）、`swing`（轻摆）、`pulse`（双脉冲）、`shake`（轻抖）。省略 `animation` 保持静止。动画在移动端尺寸补偿之后缩放，并始终绕 `anchor` 变换，选定点不会漂移。四角定位（`corners`）会忽略 `anchor` 与 `animation`。系统开启 `prefers-reduced-motion: reduce` 时关闭预设。项目 JSON 中同一字段写在 `type: "image"` 热点上；callout 热点的 `animation` 仍表示展开时长，语义不同。
