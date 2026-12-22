# PolygonHotspot

`PolygonHotspot` 用三个及以上受控 yaw/pitch 顶点渲染局部球面区域。支持凹多边形与 `-180°/180°` 接缝。组件会报告（而非渲染）自相交、包含极点或无法放入单半球的多边形。

```tsx
import { PolygonHotspot } from "@ericchen1990/pano-view";

<PolygonHotspot
  id="exhibit-zone"
  ariaLabel="Open exhibit zone"
  vertices={[
    { yaw: 16, pitch: 8 },
    { yaw: 31, pitch: 7 },
    { yaw: 27, pitch: 19 },
    { yaw: 19, pitch: 16 },
  ]}
  fill="#df6b42"
  fillOpacity={0.32}
  stroke="#f5fbfc"
  strokeWidth={2}
  strokeOpacity={0.8}
  strokeDashSize={8}
  strokeGapSize={4}
  draggable
  onVerticesChange={({ vertices }) => setZoneVertices(vertices)}
  onInvalid={(issues) => console.error(issues)}
/>
```

`strokeWidth` 为屏幕空间 CSS 像素，FOV 变化时视觉一致。`strokeDashSize` 与 `strokeGapSize` 同为 CSS 像素；省略或设 `strokeDashSize` 为 `0` 为实线。拖拽整体平移所有顶点，同时归一化 yaw、钳制 pitch。单顶点编辑由创作工作流提供，非运行时热点组件职责。

默认：`fill` `#df6b42`，`fillOpacity` `0.34`，`stroke` `#f5fbfc`，`strokeWidth` `2`，`strokeOpacity` `1`，`renderOrder` `10`。`onDragStart` / `onDragEnd` / `onVerticesChange` 的载荷是顶点事件（`vertices`、`startVertices`、`position`、`startPosition`），不是点热点的位置拖拽事件。`onInvalid` 的 `code` 为 `too_few_vertices`、`self_intersection`、`contains_pole`、`outside_hemisphere`。

设 `fillOpacity={0}` 可得仅轮廓闭合多边形。填充与轮廓共用相同球面边界采样，使轮廓沿填充区域的边界绘制。
