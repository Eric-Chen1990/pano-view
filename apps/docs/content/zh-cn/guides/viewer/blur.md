# 全景模糊区域

在 `project.json` 的 `scenes[].blurRegions` 中保存显示用模糊区域。`ProjectScenes` 会渲染已保存的区域。独立图源可将同一组 `PanoBlurRegion[]` 传入 `Sphere`、`SphereTile` 或 `Tile`。坐标和尺寸按原始全景的角度计。区域支持 `rectangle`、`ellipse`、`brush`，以及 `low`、`medium`、`high` 三种强度。

从 `@ericchen1990/pano-view/blur-editor` 导入 `PanoBlurEditor`，并导入 `@ericchen1990/pano-view/blur-editor/styles.css`。将组件放在 `PanoOverlay` 中，传入场景 ID、查看器引用、图源校准和播放器使用的区域列表，再在 `onChange` 中更新该列表。宿主负责编辑权限和保存。在 `PanoEditor` 上使用 `blurRegionEditor={PanoBlurEditor}`，可沿用工程编辑流程。

[Playground 模糊示例](https://pano-view-playground.vercel.app/blur)提供两种接入方式。显示模糊不会修改预览图或瓦片文件。工程包仍包含原始素材。
