# Sphere

`Sphere` 需要 2:1 等距圆柱图像。当源图像的前向需要水平调整时，使用 `yawOffset`。

`Sphere` 将完整的 `src` 图像加载为单张纹理。高分辨率图像会增加下载、解码和 GPU 纹理内存开销；超出设备纹理尺寸或内存限制时，可能加载失败或导致 WebGL 上下文丢失，内存不足时也可能导致页面崩溃。当前球面渲染在顶部、底部极点附近仍可能出现可见瑕疵。

高分辨率全景优先使用立方体瓦片 [`Tile`](#tile)，通过 [@ericchen1990/pano-converter](../converter/README.zh-CN.md) 生成资源。查看器会按视野加载所需层级的瓦片，避免使用单张超大纹理。已有等距圆柱瓦片可使用 [`SphereTile`](#球面多分辨率瓦片)。

`previewUrl` 为必填项，在 `src` 加载期间显示低分辨率 2:1 图像。应提供尺寸较小的预览图，以减少首次显示的下载、解码和纹理内存开销。相对路径相对于 `src` 所在目录解析；根绝对路径与 `http(s)`、`blob:`、`data:` URL 原样使用。对于 krpano 球面场景，将 [`<preview url>`](https://krpano.com/docu/xml/#preview) 复制到 `previewUrl`。该预览必须是等距圆柱，而非立方体条带。

```tsx
"use client";

import { PanoViewer, Sphere } from "@ericchen1990/pano-view";

export function SphereExample() {
  return (
    <PanoViewer style={{ width: "100%", height: 560 }}>
      <Sphere
        src="/panoramas/room.webp"
        previewUrl="preview.webp"
      />
    </PanoViewer>
  );
}
```

## 属性

- `src` — 必填，完整 2:1 等距圆柱图像。
- `previewUrl` — 必填，加载期间显示的低分辨率 2:1 预览。
- `yawOffset` — 水平旋转，单位为度，默认 `0`。源图前向与查看器 yaw `0` 不一致时设置。
- `visible` — 默认 `true`。`false` 时保持挂载并预加载，但不绘制到球面。
- `onReady` — 首个可绘制纹理（预览或 `src`）就绪时触发一次。
- `onLoad` — `src` 纹理加载完成，参数为 Three.js `Texture`。
- `onError` — `src` 加载失败。
- `onPreviewError` — 预览加载失败；`src` 仍会继续加载。
