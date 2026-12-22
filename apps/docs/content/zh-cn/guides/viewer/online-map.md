# 在线场景地图

安装 `@ericchen1990/pano-view` 并导入样式。将 `PanoGeoMap` 放在高度明确的容器中，或在 `PanoOverlay` 内挂载 `PanoGeoMapOverlay`。与 `ProjectScenes` 共享当前场景 ID，通过 `onSelectScene` 切换场景。地图保持北向上，雷达随全景朝向和水平视场角变化。

```tsx
import { PanoGeoMapOverlay, PanoOverlay, PanoViewer, ProjectScenes } from "@ericchen1990/pano-view";
import type { LoadedPanoProject, PanoGeoMapSource } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";
import { useState } from "react";

const sources: PanoGeoMapSource[] = [{
  kind: "xyz", id: "osm", label: "OpenStreetMap",
  urlTemplate: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: "© OpenStreetMap contributors",
  attributionUrl: "https://www.openstreetmap.org/copyright",
}];

export function Tour({ project }: { project: LoadedPanoProject }) {
  const [sceneId, setSceneId] = useState(project.initialSceneId);
  const titles = Object.fromEntries(project.scenes.map(({ scene, title }) => [scene.id, title ?? scene.id]));
  return <PanoViewer style={{ width: "100%", height: 480 }}>
    <ProjectScenes project={project} activeSceneId={sceneId} onActiveSceneIdChange={setSceneId} />
    <PanoOverlay>
      {project.geoMap && <PanoGeoMapOverlay geoMap={project.geoMap} sources={sources}
        activeSceneId={sceneId} sceneTitles={titles} onSelectScene={setSceneId} />}
    </PanoOverlay>
  </PanoViewer>;
}
```

将设置保存到 `project.json` 的顶层 `geoMap` 字段。`initialSourceId` 从运行时 `sources` 或 `geoMapSources` 选取初始底图。供应商密钥和瓦片 URL 由宿主传入。编辑器可在 OpenStreetMap、Google、高德和百度之间切换，浏览器密钥仅用于当前编辑会话。`loadPanoProject` 按工程地址解析点位图标。`controlsLayout` 默认是 `horizontal`，可设为 `vertical`，组件属性可覆盖保存值。四个按钮用于放大、缩小、居中到当前场景及适配当前底图上可用的点位。需要脱离地图查找或导航时，可加独立场景菜单。

```json
{
  "initialSourceId": "osm",
  "presentation": { "mode": "panel", "width": "40%", "height": 230 },
  "controlsLayout": "vertical",
  "minZoom": 3,
  "maxZoom": 18,
  "initialZoom": 14,
  "spots": [
    { "id": "deck", "sceneId": "bridge", "positions": { "wgs84": { "lat": 37.81993, "lng": -122.47831 } }, "heading": 90 }
  ]
}
```

`minZoom` 与 `maxZoom` 限制滚轮、捏合、按钮、适配和定位操作，范围为 Web Mercator 的 0–24 层，与底图自身限制取交集。`initialZoom` 只在底图首次打开时指定层级，中心仍按点位、定位或默认视图计算。省略该值会自动适配。

标签依次使用 `spot.label`、`sceneTitles[sceneId]`、场景 ID。默认 `markerLabels="hover"` 在悬停或聚焦时显示名称。触摸设备需要聚焦或设置 `markerLabels="always"`。通过点位 `icon`、组件 `iconSize` 或 `renderMarker({ spot, active, selected })` 定制内容。`fontFamily` 影响地图标签、状态、底图选择器及署名，默认使用 `system-ui, sans-serif`。

将面向正北时的全景 yaw 保存为 `northYaw`。查看器内地图从 `Scenes` 或 `ProjectScenes` 读取并使用 `yaw - northYaw`，独立地图可以传入该值。没有场景校准时使用点位的可选 `heading`，表示 yaw 为零时的顺时针方位角。`sector` 复用平面图扇形样式，也可以设置为 `false`。

`presentation.width` 和 `height` 接受 CSS 像素数或相对于查看器的百分比。对话框模式的尺寸应用于正文。`title` 指定标题，默认是 `Online map`。通过 `openLabel`、`closeLabel` 提供按钮的无障碍名称，可传入 `launcher` 或 `close` 自定义内容。

## 底图

每种样式都有稳定的 `id` 和可读的 `label`。路网和卫星样式使用不同 ID。

| 类型 | 运行时配置 | 坐标系 |
| --- | --- | --- |
| `xyz` | 含 `{z}/{x}/{y}` 的 `urlTemplate`、署名、可选的署名链接和缩放限制 | WGS84 |
| `google` | 浏览器 `apiKey`、可选区域、坐标系和路网或卫星类型 | 默认 WGS84，也可指定 GCJ-02 |
| `amap` | Web `apiKey`、以 `/_AMapService` 结尾的 `serviceHost`、可选地图类型 | GCJ-02 |
| `baidu` | JSAPI 4.0 浏览器 `ak`、可选地图类型 | BD-09 |

在供应商控制台限制浏览器密钥的域名及 API。高德安全密钥在宿主代理配置，参见[高德 JS API 指南](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)。使用公开 OpenStreetMap 瓦片时遵守[瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)。

将手工定位写入 `positions.wgs84`、`positions.gcj02` 或 `positions.bd09`。地图优先使用保存的同坐标系位置。高德可将 WGS84 或 BD-09 转为 GCJ-02，百度可将 WGS84 或 GCJ-02 转为 BD-09。缺少位置且无法转换时不显示该点。编辑器中可选择已有点位并补充当前底图位置。

[Playground 在线地图](https://pano-view-playground.vercel.app/geo-map)可用于验证。商业底图本地测试使用 `VITE_GEO_GOOGLE_KEY`、`VITE_GEO_AMAP_KEY`、`VITE_GEO_AMAP_SERVICE_HOST` 和 `VITE_GEO_BAIDU_AK`。
