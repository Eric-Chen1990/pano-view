# 示例

为 `PanoViewer` 指定明确尺寸，并在其中渲染一个全景源。下面是每种源的基本用法。完整 props、热点、控件与 Hook 见包 README。

## 等距圆柱图像

`Sphere` 需要 2:1 图像。`previewUrl` 为必填，在 `src` 加载期间显示低分辨率 2:1 图像。相对预览路径相对于 `src` 所在目录解析。

高分辨率全景优先使用[立方体瓦片](#立方体瓦片)，按视野加载以降低单张超大纹理的开销。`Sphere` 加载完整图像，受设备纹理尺寸与可用内存限制；当前球面渲染在极点附近仍可能出现可见瑕疵。应提供尺寸较小的 `previewUrl` 以加快首次显示。详见 [Sphere](./packages/react/README.zh-CN.md#sphere)。

~~~tsx
import "@ericchen1990/pano-view/styles.css";
import { PanoViewer, Sphere } from "@ericchen1990/pano-view";

export function Panorama() {
  return (
    <PanoViewer style={{ height: 560 }}>
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
  );
}
~~~

## 立方体瓦片

从 krpano XML 复制 `url`、`multires` 与预览路径。本包默认瓦片路径与 krpano 的磁盘命名不同。

~~~tsx
import { PanoViewer, Tile } from "@ericchen1990/pano-view";

export function TilePanorama() {
  return (
    <PanoViewer style={{ height: 560 }}>
      <Tile
        baseUrl="/panoramas/room"
        urlTemplate="tiles/%s/l%l/%v/l%l_%s_%v_%h.jpg"
        multires="512,1000,2000"
        previewUrl="preview.jpg"
      />
    </PanoViewer>
  );
}
~~~

把 `Sphere` 换成 `Tile` 之前，请阅读[krpano 迁移指南](./docs/krpano-migration.zh-CN.md)。占位符、预览面顺序与自定义解析器见 [Tile 参考](./packages/react/README.zh-CN.md#tile)。[@ericchen1990/pano-converter](./packages/converter/README.zh-CN.md) 可以生成这套金字塔，并在 `viewerConfig` 上返回相同的 `urlTemplate`、`multires` 与 `previewUrl`。

## 360 视频

`PanoVideo` 将 2:1 等距圆柱视频映射到全景球面。`muted` 默认为 `true`，以提高自动播放的兼容性；实际播放仍受浏览器策略约束。

~~~tsx
import { PanoViewer, PanoVideo } from "@ericchen1990/pano-view";

export function TourVideo() {
  return (
    <PanoViewer style={{ height: 560 }}>
      <PanoVideo autoPlay muted src="/tour.mp4" />
    </PanoViewer>
  );
}
~~~

多档画质、字幕与自定义控件见[360 视频指南](./docs/react-360-video.zh-CN.md)与 [PanoVideo 参考](./packages/react/README.zh-CN.md#panovideo)。可在 [Playground](https://pano-view-playground.vercel.app/video?utm_source=github&utm_medium=readme&utm_campaign=repository&utm_content=video) 中试用。

## 多场景

`Scenes` 通过 GPU 快照混合切换单张图像、立方体瓦片与等距圆柱瓦片场景。宿主界面需要读取当前场景 ID 时，使用受控的 `activeSceneId`。

~~~tsx
import { useState } from "react";
import { PanoViewer, Scenes, type Scene } from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  { id: "lobby", type: "sphere", src: "/lobby.webp", previewUrl: "/lobby-preview.webp" },
  { id: "roof", type: "sphere", src: "/roof.webp", previewUrl: "/roof-preview.webp" },
];

export function Tour() {
  const [activeSceneId, setActiveSceneId] = useState("lobby");

  return (
    <PanoViewer style={{ height: 560 }}>
      <Scenes
        activeSceneId={activeSceneId}
        onActiveSceneIdChange={setActiveSceneId}
        scenes={scenes}
        transition="dissolve"
      />
    </PanoViewer>
  );
}
~~~

场景字段、过渡预设与热点见 [Scenes 参考](./packages/react/README.zh-CN.md#scenes)。[场景过渡 Playground](https://pano-view-playground.vercel.app/scene-transitions?utm_source=github&utm_medium=readme&utm_campaign=repository&utm_content=scenes) 运行的是同一组件。
