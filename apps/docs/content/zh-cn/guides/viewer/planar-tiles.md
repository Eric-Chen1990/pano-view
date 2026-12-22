# PlanarTileViewer

使用 `PlanarTileViewer` 浏览单张平面图片。先用转换器生成瓦片，再通过
HTTP 提供完整输出目录。

```sh
pano-convert scan.png --projection planar -o ./public/scan
```

```tsx
import { PlanarTileViewer } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PlanarTileViewer
  manifestUrl="/scan/manifest.json"
  alt="扫描的建筑图纸"
  minScale={1.25}
  maxScale={3}
  dragMotion={{ bounce: false }}
  showMinimap
  style={{ height: 480 }}
/>;
```

通过 `style`、`className` 或父容器指定高度。组件接受转换器生成的
默认 Deep Zoom 和自定义平面 `manifest.json`，瓦片须无重叠。部署时保留
清单与资源的相对路径。使用跨域 CDN 时，清单、缩略图和瓦片均需允许 CORS。

用鼠标或单指拖拽平移，通过滚轮、双指捏合或按钮缩放。将鼠标移到查看器外即可用滚轮滚动页面。图片获得焦点时，
可用方向键平移、`+` 或 `-` 缩放，按 `Home` 或 `0` 回到最小倍率并居中。
加载期间显示缩略图，高清瓦片按当前视口和缩放目标请求。快速平移会释放已远离视口的下载。双图对比共享解码缓存和下载并发。具备较高硬件能力且像素密度足够的设备可使用更大的画布，自动缩放范围沿用原有计算。
以适应容器的全图为 `1×`，缩放倍率都相对于这个尺寸。

| 属性 | 默认值 | 行为 |
| --- | --- | --- |
| `minScale` | `1` | 显式下限适用于所有输入，包括捏合和惯性。省略时允许捏合回弹暂时低于整图倍率。 |
| `maxScale` | 自动 | 根据最高层瓦片的分辨率和有效屏幕像素密度计算上限，至少可放大到 `2×`。显式上限适用于所有输入，包括捏合和惯性。设为 `1` 时只允许全图倍率。 |
| `initialScale` | `1` | 图片首次打开时居中使用的倍率，限制在有效范围内。 |
| `onAutoMaxScaleChange` | — | 清单和视口尺寸可用时报告自动上限，之后在数值变化时再次报告。设置显式 `maxScale` 时也会报告自动值。 |
| `dragMotion` | `{ inertia: true, bounce: true }` | 可分别关闭惯性和回弹。`{ bounce: false }` 让图片在边界处直接停住，同时保留惯性。传 `false` 可关闭两种效果。 |
| `zoomDamping` | 约 `18.2` | 滚轮和按钮缩放跟随目标的速度，单位为秒⁻¹。较小的正值跟随较慢，设为 `0` 立即生效。 |
| `showZoomControls` | `true` | 显示缩放按钮及回到最小倍率并居中的按钮。下限为 `1×` 时显示「适应窗口」，大于 `1×` 时显示「重置视角」。隐藏按钮后仍可用滚轮、触控和键盘操作。 |
| `showMinimap` | `false` | 显示整图缩略图和标出可见区域的矩形框。拖动矩形框，或聚焦小地图后按方向键，即可平移主视图。在小地图上滚动滚轮会以鼠标指向的图像位置为锚点。若鼠标在矩形框外，该位置会移向主视图最近的边缘。切换开关会保留当前视图。 |
| `fontFamily` | 宿主 / `system-ui` | 可选 CSS 字体族，作用于状态与场景选择文字。缩放控件仍使用 `system-ui`。 |

`inertiaStrength` 是平移松手速度的倍数，范围为 `0` 到 `3`，默认 `1`，设为 `0` 可关闭滑行。
`inertiaDamping` 控制平移范围内的减速速率，范围为每秒 `1` 到 `32`，默认 `12`，数值越大停得越快。
在 `dragMotion` 中使用 `zoomInertiaStrength` 和 `zoomInertiaDamping` 可单独调节滚轮和捏合缩放。缩放惯性强度默认继承平移强度。滚轮减速阻尼默认 `6`，捏合减速阻尼默认继承平移阻尼。
有限值会限制在对应范围内，非有限值使用默认值。

小于 `1` 的有限边界值按 `1` 处理，非有限值按省略处理。自动上限必要时
抬高到下限。显式上限低于下限时，以上限为准。上下限相同时倍率固定，仍可
平移。调整边界时，当前视图会就地限制在有效范围内。滚轮和按钮缩放使用
平滑过渡。开启系统的减少动态效果后，查看器会直接响应。

## PlanarTileCompare

使用现有平面瓦片清单，在独立查看器中对比一组或多组图片。

```tsx
import { PlanarTileCompare } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PlanarTileCompare
  scenes={[{
    id: "scan",
    title: "修复对比",
    before: { manifestUrl: "/original/manifest.json", alt: "修复前扫描图" },
    after: { manifestUrl: "/restored/manifest.json", alt: "修复后扫描图" },
  }]}
  style={{ height: 480 }}
/>;
```

从任意一侧平移或缩放，两张图都会跟随。默认 `presentation="wipe"`，
可拖动分割线。用 `"split-view"` 可以把图片放进两个等分区域，在 `1×`
时各显示整图。两种模式都支持 `layout="left-right"`（默认）和
`"top-bottom"`。用 `split` 和 `onSplitChange` 控制 0 到 1 之间的擦拭位置，
或用 `defaultSplit` 设置起点（默认 `0.5`）。
两种模式都可通过 `dividerColor` 设置分隔线的 CSS 颜色，通过 `dividerWidth`
设置以 CSS 像素计的粗度。默认是白色、`2px`。非正数或非有限线宽使用默认值。
设置 `showDividerHandle` 可在擦拭分隔线中央显示拖动提示。手柄仅作视觉引导，
整条分隔线仍可拖动。分屏模式不显示手柄。

两张图各自保留宽高比。需要擦拭时逐像素对应，请在生成瓦片前让两张图的宽高比一致，
并对齐图像内容。`minScale` 设置两侧共用的最小倍率。省略时沿用 `1×` 下限和捏合回弹。
有限值至少按 `1` 处理，并在捏合和惯性阶段生效。非有限值按省略处理。
自动上限取两侧计算值中的较小值，必要时抬高至最小倍率。显式 `maxScale` 低于
`minScale` 时以上限为准。上下限相等时倍率固定，仍可平移。

`initialScale` 默认是 `1`，首次打开时限制在有效范围内。切换图片组时，在范围内保留当前视图。
适配按钮和 `Home`、`0` 键会回到最小倍率并居中。最小倍率高于 `1×` 时，按钮显示
`Reset view`。`dragMotion` 和 `showZoomControls` 的用法与 `PlanarTileViewer` 相同。可选 `fontFamily` 同样作用于状态与场景选择文字。

每组使用唯一的 ID。用 `defaultActiveSceneId` 设置默认组，或用
`activeSceneId` 和 `onActiveSceneIdChange` 控制选择。设置
`showScenePicker={false}` 可隐藏组件内的选择器。新组两张图都可绘制后才切换，
由 `onSceneReady(id)` 通知显示成功。加载失败时触发
`onSceneError({ sceneId, side, error })`，并提供重试。

[打开 Playground 平面图片对比示例](https://pano-view-playground.vercel.app/planar-compare)。
