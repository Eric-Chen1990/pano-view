# 球面多分辨率瓦片

`SphereTile` 渲染覆盖完整 2:1 等距圆柱全景的多分辨率瓦片金字塔。组件根据视角、缩放和纹理预算选择瓦片，将每块瓦片作为独立纹理映射到对应的球面区域；尚未加载的区域使用较低分辨率瓦片或预览图显示。

这一方式无需将整个全景加载为单张高分辨率纹理，可降低大图解码和纹理上传的峰值开销；实际内存占用仍取决于瓦片尺寸、可见层级和缓存预算。当前球面渲染在顶部、底部极点附近仍可能出现可见瑕疵。新生成的全景资源优先采用立方体瓦片 [`Tile`](#tile)；已有等距圆柱瓦片可使用 `SphereTile`。

基本用法：

```tsx
import { PanoViewer, SphereTile } from "@ericchen1990/pano-view";

<PanoViewer>
  <SphereTile
    baseUrl="/panoramas/legacy"
    multires="512,257x129,513x257,1025x513,2050x1025,4100x2050"
    urlTemplate="tiles/%l/%h_%v.webp"
    previewUrl="previews/400.webp"
    indexBase={0}
  />
</PanoViewer>;
```

格式对应 Sharp Deep Zoom 的 `size: 512`、`depth: "onetile"`、`layout: "dz"`、
无重叠瓦片。Sharp 原始输出使用 `indexBase={0}`，支持不足一块的边缘瓦片。
默认的 `indexBase={1}` 兼容层级、列、行都从 **1** 开始的存量 krpano 球面资源。
回调与 `resolveTileUrl` 接收的逻辑地址始终从 0 开始，`indexBase` 只作用于 URL 模板。`multires` 也可传 `{ tileSize, levels: [{ width, height }] }`。
应使用资源的真实层级尺寸，奇数尺寸逐级取整，不能简单乘二推导。每级应为完整的
2:1 全景，允许最多两像素的取整误差。

相对路径基于 `baseUrl`，绝对路径与 URL 保持原样。`resolveTileUrl(address)` 优先于
模板。模板支持 `%l`、横向 `%h`/`%x`/`%u`/`%c`、纵向 `%v`/`%y`/`%w`/`%r`，
以及 `%00h` 等补零。`yawOffset` 旋转图像；图像中心为 yaw 0，向右为正 yaw，向上为正 pitch。

`maxTextureMemoryMb`、`maxConcurrentLoads`、`retryCount`（1）控制单个组件的瓦片缓存。
标准设备从 128 MiB 和 4 个并发请求开始。预览图内存单独计算。当可见细节与回退层级超出预算时，
采用较粗层级，预览始终作为底图。`loadMode` 支持 `full`（默认）、`base` 和 `preview`；
`visible={false}` 仅预加载。`onReady` 在一个源的首个可绘制预览或瓦片就绪时触发一次，
预览失败时仍可通过瓦片就绪。错误与进度通过 `onPreviewError`、`onTileError`、
`onLoadProgress`、`onLevelChange` 提供；回调中的层级同样从 0 开始。
卸载时释放组件纹理，丢弃迟到的加载结果。

可以将 `SphereTile` 直接放在 `PanoViewer` 下，也可以在 `Scenes` 中使用
`type: "sphereTile"` 的 `SphereTileScene`。所有过渡预设（包括 `dissolve`）均支持
`sphere`、立方体 `tile` 和球面多级瓦片 `sphereTile` 之间的切换：

```tsx
import { Scenes, type Scene } from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  {
    id: "courtyard",
    type: "sphereTile",
    baseUrl: "/panoramas/courtyard/",
    multires: "512,500x250,1000x500,2000x1000",
    previewUrl: "previews/400.webp",
    urlTemplate: "tiles/%l/%h_%v.webp",
    indexBase: 1,
  },
  // 在此添加 sphere、tile 或其他 sphereTile 场景。
];

<Scenes scenes={scenes} activeSceneId={activeSceneId} transition="dissolve" />;
```

`onSceneReady(sceneId)` 在首个场景可绘制、或旧画面截图完成且新场景接管时触发。
此时过渡可能仍在进行，可在该回调中设置新场景视角而不改变旧画面快照。
高分辨率细节在这次交接之后加载，转场期间也会继续加载。`transitionWaitForDetailMs`
可以在设定时限内保留旧快照，等待当前视野的目标细节层级就绪，但不会改变 `onSceneReady` 的触发时机。
`onTransitionEnd` 表示混合效果播放完成。

`SphereTileScene` 保留 `SphereTile` 的资源选项，包括 `indexBase`、`resolveTileUrl`
和 `yawOffset`。可见性、预加载、就绪判断与过渡由 `Scenes` 管理；通过其
`onTransitionEnd` 和 `onTransitionError` 接收结果。`Scenes` 的共享纹理预算与请求
并发上限同时作用于立方体和球面瓦片。独立使用的 `SphereTile` 仍保留原有缓存、
回调与加载选项。
