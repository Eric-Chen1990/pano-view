# PanoFilter

在 `PanoViewer` 内渲染 `PanoFilter` 可对全景源（`Sphere`、`Tile`、`SphereTile`、`PanoVideo`）调色或风格化。内置预设仅作用于全景材质；`colorMatrix` 默认仅作用于全景，设 `colorMatrixScope="all"` 可同时作用于热点纹理。tooltip、视频控件与 iframe 等 DOM 叠加层不受影响。WebXR / MobileVR 使用相同的全景着色器，因此继承相同的滤镜外观。

`intensity` 控制内置预设和颜色矩阵分别与各自输入画面的混合比例（`0`–`1`，默认 `1`）。省略组件或设 `enabled={false}` 可关闭全部滤镜。设置 `preset="none"` 可关闭内置预设。

```tsx
<PanoViewer style={{ height: 560 }}>
  <PanoFilter preset="pencil" intensity={0.85} />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
  <ImageHotspot
    id="door"
    position={{ yaw: 24, pitch: -6 }}
    src="/hotspots/door.webp"
  />
</PanoViewer>
```

| 预设 | 效果 |
|---|---|
| `none` | 恒等（无滤镜） |
| `grayscale` | Rec.709 黑白 |
| `sepia` | 暖棕色复古 |
| `vintage` | 褪色胶片与颗粒 |
| `cool` / `warm` | 冷/暖色温偏移 |
| `pencil` | 纸上石墨素描 |
| `coloredPencil` | 彩色铅笔线条 |
| `crayon` | 海报化蜡笔笔触 |
| `watercolor` | 纸上柔和水彩 |
| `cartoon` | 赛璐珞着色与描边 |
| `crosshatch` | 亮度交叉排线 |
| `oilPainting` | 厚重色块与画布笔触 |
| `inkWash` | 宣纸、墨色与留白 |
| `pointillism` | 不规则彩色点 |
| `woodcut` | 高反差与刀刻线条 |
| `halftone` | 漫画网点与描边 |
| `cyanotype` | 普鲁士蓝晒印 |
| `paperCut` | 纸张色块与投影 |
| `neon` | 彩色发光轮廓 |

## 创意参数和原图对比

`styleParams`（类型为 `PanoFilterStyleParams`）可调节所选风格。连续值为 0–1，`colorLevels` 为 2–12 的整数。省略字段时使用预设默认值，其他风格的参数会被忽略。

| 预设 | 专属参数 |
|---|---|
| `vintage` | `grain` |
| `pencil` / `coloredPencil` | `lineStrength`, `paperGrain` |
| `crayon` | `strokeTexture`, `colorLevels` |
| `crosshatch` | `hatchDensity`, `lineStrength` |
| `watercolor` | `colorBlocks`, `paperGrain` |
| `cartoon` | `colorLevels`, `outlineStrength` |
| `oilPainting` | `brushSize`, `thickness`, `canvasTexture` |
| `inkWash` | `inkDensity`, `bleed`, `whiteSpace` |
| `pointillism` | `dotSize`, `dotDensity` |
| `woodcut` | `threshold`, `hatchDensity` |
| `halftone` | `dotSize`, `outlineStrength` |
| `cyanotype` | `blueDepth`, `paperGrain` |
| `paperCut` | `colorLevels`, `shadowStrength` |
| `neon` | `glowStrength`, `outlineWidth`, `hue` |

```tsx
import { useState } from "react";
import { PanoFilter, PanoViewer, Sphere, type PanoFilterProps } from "@ericchen1990/pano-view";
import { PanoFilterControls } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

export function FilterExample() {
  const [filter, setFilter] = useState<PanoFilterProps>({
    preset: "oilPainting",
    styleParams: { brushSize: 0.65, thickness: 0.8, canvasTexture: 0.35 },
    compare: true,
  });

  return (
    <>
      <PanoViewer style={{ height: 560 }}>
        <PanoFilter {...filter} />
        <Sphere src="/panorama.webp" previewUrl="/panorama-preview.webp" />
      </PanoViewer>
      <PanoFilterControls value={filter} onChange={setFilter} />
    </>
  );
}
```

`compare` 在查看器内显示可拖动的分割线，左侧为未调色的全景，右侧为最终效果。两侧共用同一视角和视频帧。进入 VR 时暂停分割，退出后恢复。使用 `PanoCompare` 比较两份全景源时，以该组件的分割线为准。

可选的 `PanoFilterControls` 支持通过 `thumbnails` 按预设 ID 提供预览图，通过 `translate` 本地化文案，以及通过 `className` 和 `--pano-filter-*` CSS 变量定制外观。可通过 `showPreviewModes={false}` 隐藏面板内的预览按钮，再将 `PanoFilterPreviewModes` 放在查看器旁边。查看 [Playground 创意滤镜](https://www.pano-view.com/filters)。

## 实时调色

通过 `adjustments`（类型为 `PanoColorAdjustments`）实时调节全景图、瓦片和视频。
各字段均可省略，默认值为 `0`。有限数值超出范围时取边界值，非有限值按 `0` 处理。

| 字段 | 范围 | 效果 |
|---|---|---|
| `exposure` | `-2` 到 `2` EV | 调节线性曝光，增加一档使亮度加倍。 |
| `saturation` | `-1` 到 `1` | 从灰度画面到增强色彩。 |
| `contrast` | `-1` 到 `1` | 以显示空间的中灰为中心，减弱或增强对比度。 |
| `clarity` | `-1` 到 `1` | 柔化或增强中间调的局部对比。 |
| `sharpen` | `0` 到 `1` | 增强细边缘。 |
| `blur` | `0` 到 `1` | 对全景应用高斯模糊，从轻微柔化到明显背景虚化。 |

```tsx
<PanoViewer style={{ height: 560 }}>
  <PanoFilter adjustments={{ exposure: 0.3, saturation: 0.15, contrast: 0.1, clarity: 0.25, sharpen: 0.2 }} />
  <PanoVideo src="/panoramas/room-360.mp4" />
</PanoViewer>
```

需要轻微增强中间调清晰度、又不改色彩时，可选用导出的 `NATURAL_PANO_LOOK`（`clarity: 0.08`，其余为 `0`）。它不会默认启用：请先与原片对照，并确认移动端帧时间可接受后再接入。非零 `clarity` 会多一次亮度缓冲绘制。

调色参数只作用于全景源，在艺术预设和颜色矩阵之前生效，并独立于 `intensity`。
清晰度从每个视图的低分辨率全景缓冲中取样；缓冲不可用时，曝光、饱和度与对比度仍可使用。
清晰度在同一线性亮度域比较中间调样本，以减少整体亮度变化。高斯模糊对拼好的全景进行横向和纵向两遍卷积，
强模糊使用较小的缓冲控制 GPU 开销。启用模糊后，清晰度和锐化从模糊后的全景取样。热点和控件保持清晰。
素材已经在转换阶段锐化时，可从较低的强度开始对照。
将参数保存到 `project.json` 的 `player.adjustments` 后，`PanoPlayer` 会将同一组参数应用到整个项目。

内置艺术效果使用屏幕空间边缘与世界空间颗粒，避免立方体瓦片出现滤镜接缝。启用滤镜时，场景过渡快照会捕获带滤镜的全景。
