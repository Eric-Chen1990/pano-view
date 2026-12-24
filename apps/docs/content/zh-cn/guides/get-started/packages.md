# 包

[可嵌入的漫游编辑器](./packages/editor/README.zh-CN.md) 支持读取本地项目目录、编辑场景、热点与平面图并导出 JSON。运行 `pnpm dev` 后访问 `/editor`，源文件留在本机，演示的 [IndexedDB 草稿](/@lang/guides/editor/local-editor)可在刷新后恢复；嵌入时通过回调接入宿主的保存、素材库和转换服务。

| 包 | 作用 |
| --- | --- |
| [@ericchen1990/pano-editor](./packages/editor/README.zh-CN.md) | 可嵌入的场景、热点与平面图编辑器，支持本地目录预览、JSON 导出和宿主转换、保存回调。 |
| [@ericchen1990/pano-view](./packages/react/README.zh-CN.md) | 用于等距圆柱图像、360 视频与 krpano 风格多分辨率立方体瓦片的可组合 React 组件。 |
| [@ericchen1990/pano-converter](./packages/converter/README.zh-CN.md) | Node.js 库与 `pano-convert` CLI。生成瓦片金字塔、预览图，以及 React 包渲染所用的 `viewerConfig`。不依赖 React、云存储或数据库。 |

下文示例使用查看器。用转换器生成新的瓦片金字塔，再把它的 `viewerConfig` 交给 `Tile`、`SphereTile` 或 `Scenes`。
