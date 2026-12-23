# pano-view

[@ericchen1990/pano-view](../react/README.zh-CN.md) 是本仓库中的另一个包，用于渲染 [`convertImage`](#nodejs) 所返回 `viewerConfig` 的 React 查看器。立方体输出对应 `Tile`（`type: "tile"`）；等距圆柱输出对应 `SphereTile`（`type: "sphereTile"`）。把该配置加上应用自己的 `id` 与 `baseUrl` 后传给 `Scenes`。详见[前端使用](#前端使用)。

为 pano-view 生成新的全景资源时，优先使用默认的 `cubemap` 投影。`equirectangular` 适用于需要保留等距圆柱瓦片格式的场景；当前查看器的球面渲染在极点附近仍可能出现可见瑕疵。
