# 复用既有 krpano 瓦片输出

Pano View 可在 React 应用中渲染 krpano 风格立方体瓦片金字塔。请从 krpano XML
复制实际值，不要假设它使用本包的默认路径布局：

| krpano XML | Pano View prop |
| --- | --- |
| cube url | urlTemplate |
| cube multires | multires |
| preview url | previewUrl |
| preview striporder | previewFaceOrder |

阅读[英文 krpano 迁移指南](./docs/krpano-migration.md)或[中文迁移指南](./docs/krpano-migration.zh-CN.md)。
Pano View 支持这种瓦片输出格式，但不是 krpano 的插件、包装器、替代品或关联项目。
