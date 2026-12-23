# 无障碍颜色矩阵与标签排版

`PanoFilter.colorMatrix` 接收只读的行优先 4×5 RGBA 矩阵（20 个有限数值，与 SVG
`feColorMatrix` 一致），在预设滤镜之后、显示/sRGB 颜色空间中应用。`intensity`
控制各效果与其输入颜色的混合比例，`enabled={false}` 关闭预设和矩阵。`colorMatrixScope="all"`
将矩阵同时应用于热点纹理；默认 `"panorama"` 保持原有行为。艺术预设始终仅作用于
全景。HTML 标签、iframe 和其他 DOM 界面仍由宿主设置样式。

热点的 `tooltipAppearance` 支持 `fontFamily`、`lineHeight`、`letterSpacing`，
配合 `fontSize` 使用。数字 `lineHeight` 为无单位倍数，数字 `letterSpacing` 为 CSS 像素。

回归验证：`pnpm --filter @ericchen1990/pano-view test`（Node 22+）。
