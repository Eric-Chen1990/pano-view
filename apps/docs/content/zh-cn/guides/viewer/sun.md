# PanoSun

在 `PanoViewer` 内将 `PanoSun` 与 `Sphere`、`Tile`、`SphereTile`、`PanoVideo` 或 `Scenes` 同级挂载。日盘、泛光和射线固定在全景中的指定方向，支持 WebGPU 和 WebGL。普通视图的镜头光斑随相机移动，太阳出画时逐渐淡出。双目模式显示固定在天空中的三层光效。

```tsx
import { PanoSun, PanoViewer, Sphere } from "@ericchen1990/pano-view";

// 在天空中添加太阳。
export function SunExample() {
  return (
    <PanoViewer style={{ height: 480 }}>
      <Sphere src="/outdoors.webp" previewUrl="/outdoors-preview.webp" />
      <PanoSun position={{ yaw: 140, pitch: 55 }} angularSize={0.55}
        glowAngularSize={22} raysAngularSize={14} />
    </PanoViewer>
  );
}

```

要保留照片中的日盘并增强周围光效，请用下面的元素替换上例中的 `PanoSun`。

```tsx
<PanoSun position={{ yaw: -81, pitch: 63 }} disc={0}
  glowAngularSize={26} glow={0.3} />
```

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `position` | 必填 | 与热点相同的全景 `{ yaw, pitch }` 角度坐标 |
| `angularSize` | `1.2` | 日盘角直径，范围为 `0.2°–6°` |
| `glowAngularSize` | `angularSize × 18`，上限 `42` | 泛光角直径，范围为 `1°–60°` |
| `raysAngularSize` | `angularSize × 13`，上限 `34` | 射线覆盖角直径，范围为 `1°–50°` |
| `disc`、`glow`、`rays`、`flare` | `1`、`0.55`、`0.18`、`0.22` | 各层强度，范围为 `0–1` |
| `enabled`、`intensity` | `true`、`1` | 总开关和整体强度，强度范围为 `0–1` |
| `color` | `"#fff4de"` | 泛光、射线和镜头光斑的十六进制颜色 |
| `lightStyle` | `"classic"` | 经典光效，`"soft"` 为柔和光晕，`"starburst"` 为六向星芒 |
| `flareStyle` | 原有圆形光斑 | `"modern"` 为克制的镜片反射，`"vintage"` 为暖色光雾与残弧，`"cinema"` 为有分色边缘的冷色反射，`"anamorphic"` 为蓝色光带与椭圆残影 |
| `flareScale` | `1` | 镜头光斑大小倍率，范围为 `0.5–2` |

两组样式可独立搭配。可用 `PANO_SUN_LIGHT_STYLES` 和 `PANO_SUN_FLARE_STYLES` 构建选择器。显式选择镜头光斑样式时，会用 RGB 三个波段近似不同波长下的反射与色差，让单个光斑内部也有渐变和分色边缘，可传入 `color` 统一着色。省略 `flareStyle` 或使用无法识别的样式时，会显示原来的单色圆形光斑。设置 `flare={0}` 可隐藏镜头光斑。

在 [太阳光效 Playground](https://www.pano-view.com/sun) 选择「编辑太阳」会打开一套编辑面板，并保留当前视角。拖动中心标记即可移动太阳，也可以勾选「点击画面放置太阳」，点击画面放置并用日轮轮廓对齐。用「显示原图」对比效果，选择「完成」应用设置，再复制生成的参数。多场景项目可在 `Scenes.onSceneReady` 更新太阳参数。照片中的遮挡可通过 `enabled` 或 `intensity` 控制，阴影和反光来自全景源。
