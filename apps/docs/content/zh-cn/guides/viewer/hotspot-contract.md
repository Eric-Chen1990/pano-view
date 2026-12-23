# 共享热点约定与可序列化定义

每个热点有 `id`，以及可选的共享字段与语义交互回调。点热点此外还使用受控 `position`、角度 `width`/`height`、热点 `mode` 与下文缩放选项。`interactive={false}` 保持热点可见，同时让绘制工具接收其下方的全景指针事件。`pointerEvents="none"` 忽略鼠标、触控与笔，事件穿透到全景，热点仍可键盘交互。可交互热点悬停时画布光标为 `pointer`；若设置了热点 `cursor` 则使用该值。

共享字段默认与用法：

- `visible` — 默认 `true`。
- `renderOrder` — 点热点默认 `0`；多边形 / 折线默认 `10`。
- `opacity` — 默认 `1`；作用于点热点纹理 / iframe 等。
- `selected` — 默认 `false`；为 `true` 时画出约 3px 选中框（创作态常用）。
- `interactive` — 默认 `true`；`pointerEvents` 默认 `"auto"`。
- `onHoverChange(hovered, event)` — 第一个参数为布尔悬停态，第二个为交互事件。
- `onClick` — 位置与输入源（`"pointer"` 或 `"keyboard"`）。
- 点热点拖拽：`draggable` 开启后，`onDragStart` 在开始拖动时触发，`onPositionChange` 在移动中报告新位置（宿主须写回状态），`onDragEnd` 在释放时触发。多边形 / 折线的同名回调携带顶点集合，见对应组件节。

各点热点省略 `width` / `height` 时的默认角尺寸：`ImageHotspot` / `SequenceHotspot` `12×8`；画布 `GraphicHotspot` `10×10`（`kind: "svg"` 走图像路径时为 `12×8`）；`VideoHotspot` `16×9`；`AudioHotspot` `8×8`；`TextHotspot` `16×6`；`IframeHotspot` `18×12`。

```tsx
<TextHotspot
  id="caption"
  pointerEvents="none"
  position={{ yaw: 12, pitch: -8 }}
  text="Decorative label"
/>
```

点热点可使用 `draggable`、`onDragStart`、`onPositionChange`、`onDragEnd`；宿主须将报告的位置写回状态。多边形与折线热点通过 `onVerticesChange` 报告受控 `vertices`。

每个热点可在锚点显示 tooltip。将字符串或 `{ text?, image?, imageAlt? }` 作为 `tooltip` 传入。默认 `tooltipTrigger` 为 `"always"`：有内容且热点可见时气泡常驻屏幕。点击热点不会切换显示。可选 `tooltipTrigger="hover"` 在指针悬停或键盘焦点时显示；`"click"` 固定显示直至再次点击热点或点击空白全景。hover 与 click 触发需要 `interactive` 且 `pointerEvents` 不为 `"none"`。

`tooltipPlacement` 为 `"top"`（默认）、`"bottom"`、`"left"`、`"right"`。均为屏幕方向：气泡位于热点投影边界该侧之外，避免遮挡旋转后的图形（如箭头）。`tooltipOffset` 为屏幕空间间距（CSS 像素，默认 `12` / `DEFAULT_HOTSPOT_TOOLTIP_OFFSET`）。

VR 中，气泡沿双眼中心视图里的热点投影边缘定位。固定尺寸和间距以进入 VR 前的查看器高度为基准。气泡在双眼中使用同一空间位置，`tooltipMode="surface"` 使用朝向球心的贴面姿态。气泡超过两眼共同可用宽度的 80% 时换行，悬停跟随当前启用的 VR 输入。

`tooltipMode` 默认 `"billboard"`（悬浮），可设为 `"surface"`（贴合球面）。`tooltipScaleMode` 默认 `"inherit"`，跟随热点实际缩放规则；悬浮提示可独立设为 `"fov"` 或 `"fixed"`，贴合提示始终随 FOV 缩放。气泡字号和样式以热点 `referenceFov`（默认 `75`）为基准，间距继续使用屏幕像素。多边形、折线本体始终贴合球面，不支持悬浮、距离或缩放模式；其提示默认悬浮并随 FOV 缩放，也支持独立配置。新旧项目省略配置均采用这些默认值。

可选 `tooltipAppearance` 覆盖气泡绘制。未设字段保留库默认主题（`DEFAULT_HOTSPOT_TOOLTIP_APPEARANCE`）：背景、文字色、边框、圆角、阴影、内边距与字号。

```tsx
<ImageHotspot
  id="gallery"
  ariaLabel="Open gallery"
  position={{ yaw: 28, pitch: -4 }}
  src="/hotspots/gallery.webp"
  tooltip={{ text: "Courtyard gallery", image: "/hotspots/gallery-thumb.webp" }}
  tooltipPlacement="top"
  tooltipOffset={16}
  tooltipAppearance={{
    background: "rgba(12, 28, 36, 0.88)",
    color: "#e7f2f5",
    border: "1px solid rgba(56, 84, 91, 0.9)",
    borderRadius: 10,
    shadow: "0 10px 28px rgba(0, 0, 0, 0.42)",
    padding: 10,
    fontSize: 13,
  }}
/>
```

按悬停触发的提示框示例：

```tsx
<GraphicHotspot
  id="marker"
  ariaLabel="Signal"
  position={{ yaw: -18, pitch: 9 }}
  graphic={{ kind: "ring" }}
  tooltip="Hover for details"
  tooltipTrigger="hover"
  tooltipPlacement="right"
/>
```

持久化或宿主编辑器可使用导出的判别联合类型 `HotspotDefinition`。渲染时按 `type` 区分各变体；使用穷尽检查的 `switch` 时，应覆盖联合类型中的全部热点类别：

```ts
import type { HotspotDefinition } from "@ericchen1990/pano-view";

const hotspots: HotspotDefinition[] = [
  { type: "image", id: "gallery", position: { yaw: 24, pitch: -5 }, src: "/hotspots/card.webp" },
  { type: "graphic", id: "marker", position: { yaw: -18, pitch: 9 }, graphic: { kind: "ring" } },
  { type: "sequence", id: "pulse", position: { yaw: -42, pitch: -7 }, src: "/hotspots/pulse.png", frameCount: 20 },
  { type: "video", id: "clip", position: { yaw: 48, pitch: 6 }, src: "/hotspots/clip.webm" },
  { type: "audio", id: "fountain", position: { yaw: -30, pitch: -8 }, src: "/hotspots/fountain.mp3", range: 90 },
  { type: "text", id: "caption", position: { yaw: 0, pitch: -16 }, text: "Courtyard overlook" },
  { type: "iframe", id: "guide", position: { yaw: -62, pitch: 4 }, src: "/hotspots/embed.html" },
  { type: "polygon", id: "zone", vertices: [{ yaw: 12, pitch: 4 }, { yaw: 22, pitch: 4 }, { yaw: 18, pitch: 14 }] },
  { type: "polyline", id: "route", vertices: [{ yaw: -8, pitch: 1 }, { yaw: 4, pitch: 8 }] },
];
```

定义仅含数据。在宿主中用 switch 渲染，应用特定的点击行为、受控媒体状态与错误报告属于宿主职责。项目 JSON 里的 `label` 不是组件 prop；`ProjectScenes` 会用 `hotspot.label || hotspot.id` 作为无障碍名称（`ariaLabel`）。`selected` 只存在于运行时 props，不会写入定义。
