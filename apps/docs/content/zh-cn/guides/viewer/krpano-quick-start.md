# 在 React 中复用 krpano 多分辨率瓦片

## 安装查看器

<!-- viewer-install -->

## 将 krpano 瓦片配置映射到 React

将示例中的 URL 模板、预览地址和 multires 替换为原 XML 中的配置。

<!-- tileExample -->

从 krpano 的 `cube` 元素获取 URL 模板、`multires` 和预览图地址。将它们映射为 `Tile` 属性。`multires` 首项为瓦片尺寸，后续项依次记录立方体面分辨率。保留原模板的行、列变量顺序，预览条的面序可用 `previewFaceOrder` 设置。

可先在 [Playground 瓦片示例](https://www.pano-view.com/basics) 切换到立方体瓦片，观察预览及加载状态。先核对预览和每一级瓦片地址，再在 React 中重建热点动作。转换热点坐标时将 `ath` 用作 yaw，将 `atv` 取反作为 pitch。完整示例及参数见 [krpano 迁移专题](/@lang/guides/viewer/krpano-migration)。
