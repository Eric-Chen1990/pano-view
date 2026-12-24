# viewer.json 与静态项目

全景转换（CLI 与 Node.js）默认同时输出两份不同用途的 JSON：

| 文件 | 内容与用途 |
| --- | --- |
| `manifest.json` | 完整归档与还原信息，包含源尺寸、瓦片布局和预览引用 |
| `viewer.json` | `viewerDocument(viewerConfig)`，仅包含前端渲染字段 |

两份文件中的资源引用都是相对路径，不含本地目录、云域名或业务 ID。平面图的 `viewerConfig` 为 `null`，不生成 `viewer.json`。

```sh
pano-convert ./entrance.jpg --output ./public/tour/panoramas/entrance
pano-convert ./hall.jpg --output ./public/tour/panoramas/hall
```

保留输出目录内部结构上传到云存储即可。前端只展示时需要瓦片、预览和 `viewer.json`；还原图片时应另行保留 `manifest.json` 及其引用的资源。`viewer.json` 使用 `descriptor` 类型和 `application/json`，加入 `result.assets` 并通过 `onAsset` 回调，库会等待上传完成；最终归档 `manifest.json` 仍不触发该回调。

```tsx
import { PanoViewer, Scenes, loadSceneFromJson } from "@ericchen1990/pano-view";

const scene = await loadSceneFromJson(
  "https://cdn.example.com/tour/panoramas/entrance/viewer.json",
  { id: "entrance" },
);
// 在应用加载流程完成后渲染：
<PanoViewer style={{ height: 600 }}><Scenes scenes={[scene]} /></PanoViewer>;
```

多个场景和热点由应用编写独立 `project.json`，引用各 `viewer.json`，再用 `loadPanoProject` 和 `ProjectScenes` 展示。局部全景请引用生成的外部描述文件。自行保存独立描述文件时，将非空的 `result.viewerConfig` 传给 `viewerDocument`，局部全景会序列化为 `partialSphereTile`。清单 API 与资源分离时传 `baseUrl`；重命名资源时提供同步 URL 映射。

完整的项目 JSON、React 加载/取消示例和路径规则见 [viewer 静态项目说明](../react/README.zh-CN.md#静态项目与-json-数据)，跨域、404、签名和媒体问题见 [FAQ](../react/README.zh-CN.md#常见问题与故障排查)。Node.js 服务端可从 `@ericchen1990/pano-view/data` 导入纯数据方法，无须渲染组件。转换器同时返回 `viewerConfig`；完整 `manifest.json` 不直接交给前端加载器。
