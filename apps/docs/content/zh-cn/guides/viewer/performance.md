# 性能监视器

将 `PanoPerformanceMonitor` 放在 `PanoOverlay` 中，并导入包的样式。展开后的读数不接收指针事件，因此不会挡住全景。收起按钮和精简块本身可以点击。沉浸式 VR 期间面板会随 DOM 叠加层一并隐藏。

```tsx
import {
  PanoOverlay,
  PanoPerformanceMonitor,
  PanoViewer,
  Tile,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PanoViewer style={{ height: 480 }}>
  <Tile {...tile} />
  <PanoOverlay>
    <PanoPerformanceMonitor anchor={{ align: "top-left" }} />
  </PanoOverlay>
</PanoViewer>;
```

监视器显示 FPS、平均/最大帧时间、近期帧时间图、Fiber 帧的近似 CPU 耗时、绘制调用、三角面、几何体、纹理、当前后端（`webgpu` 或 `webgl`）、帧循环模式、设备像素比，以及绘制缓冲区尺寸。图中每根柱对应最近一帧：越高表示该帧越快，横线是 16.7ms / 60fps 预算。纵轴范围是 8ms 到 34ms，因此 60fps 附近的抖动仍然看得见。20ms 以内为绿色，34ms 以内为琥珀色，更慢为红色。

仅在至少挂载一个监视器时才会采样，因此其他页面没有每帧开销。快照默认每 `updateIntervalMs` 毫秒发布一次（默认 `500`）。设 `showGraph={false}` 可隐藏图表。收起后保留 FPS、平均帧时间和帧时间图；点击该块或按钮可再展开。`collapsible` 默认为 true，`defaultExpanded` 默认为 true。用 `expanded` 与 `onExpandedChange` 受控，设 `collapsible={false}` 则始终显示完整读数。`anchor` 与 `PanoSceneMenu` 使用同一套八向定位。

说明：

- `cpuTimeMs` 是从 Fiber 帧开始到绘制结束后的 JavaScript 时间，不是 GPU 耗时。
- 在 `frameloop="demand"` 下，每次采样的 FPS 统计前一秒实际渲染的帧数。画布空闲时，监视器可能保留最后一次读数。拖动全景可恢复绘制并采集新数据。超过 1 秒的间隔不计入平均或最大帧时间。见[如何选择帧循环模式](#如何选择帧循环模式)。
- 监视器在 WebGL 激活时会临时将 `renderer.info.autoReset` 设为 `false`，并在每个 Fiber 帧开始时重置一次，使小行星、传送门、对比等多通道绘制累加为整帧总量。WebGPU 本身已按动画帧重置。最后一个监视器卸载后会恢复原来的 `autoReset`。
- 可用 `viewer.getRendererBackend()` 核对实际后端；面板标签与该值一致。

需要比较首帧与清晰帧时，创建 `createPanoQualityTrace()` 并传给 `PanoViewer` 的 `qualityTrace`。调用 `begin` 后，当前可见的 `Sphere`、`Tile` 或 `SphereTile` 会在即将绘制的 Fiber 帧里记录首次可见提交，以及当前视口目标层级完整提交。时间从 `begin` 或 `request` 起算，是渲染提交时间，不是屏幕呈现时间。预取、隐藏场景和转场快照不计入。单张全景的清晰帧指原图，瓦片的清晰帧指期望层级的可见瓦片；内存预算停留在更低层级时记为未达标，而不是更快的清晰帧。`finish` 给出交互期间的 FPS、帧时间 P95 和超过 50 ms 的帧占比，并排除后台与超过 1 秒的空闲间隔。纹理值是 RGBA8 mip 链估算；`performance.memory` 不可用时进程内存为 `unmeasurable`。`clearPanoTextureCache()` 只清除 Three.js 图像缓存。Playground 性能页可对启动、拖动缩放、停手回清和切场各重复运行，并导出中位数与范围。

低端设备（内存不超过 4GB，或逻辑核心不超过 4）在自动内存预算下缩小瓦片预取，并限制同时解码的像素与每帧新提交的纹理字节。显式内存、并发和 `dpr` 配置保持不变。

[打开 Playground 性能监视器示例](https://pano-view-playground.vercel.app/performance)。
