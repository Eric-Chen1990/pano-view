# @ericchen1990/pano-view · [![许可证](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE) [![npm 版本](https://img.shields.io/npm/v/%40ericchen1990%2Fpano-view.svg?style=flat)](https://www.npmjs.com/package/@ericchen1990/pano-view) [![CI](https://github.com/Eric-Chen1990/pano-view/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Eric-Chen1990/pano-view/actions/workflows/ci.yml) [![欢迎 PR](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/Eric-Chen1990/pano-view/pulls)

[English](./README.md) | **简体中文**

[在 React 中显示 360° 全景图](https://www.pano-view.com/zh-cn/guides/react-360-panorama-viewer) · [AI 快速入门（英文）](https://www.pano-view.com/ai-docs/react.md)

用于等距圆柱（equirectangular）与 krpano 风格多分辨率全景查看器的可组合 React 组件。

在[在线 playground](https://www.pano-view.com/?utm_source=github&utm_medium=readme&utm_campaign=package-readme&utm_content=playground) 中试用这些组件。

## 目录

- [pano-converter](#pano-converter)
- [数据来源与选型](#数据来源与选型)
- [静态项目与 JSON 数据](#静态项目与-json-数据)
- [平面图地图](#平面图地图)
- [常见问题与故障排查](#常见问题与故障排查)
- [兼容 krpano 的瓦片输出](#兼容-krpano-的瓦片输出)
- [安装](#安装)
- [示例](#示例)
- [PlanarTileViewer](#planartileviewer)
- [导出组件](#导出组件)
- [PanoViewer](#panoviewer)
  - [如何选择帧循环模式](#如何选择帧循环模式)
- [DOM Overlay 与弹窗](#dom-overlay-与弹窗)
- [Sphere](#sphere)
- [PanoVideo](#panovideo)
- [Tile](#tile)
- [Scenes](#scenes)
- [PanoCompare](#panocompare)
- [PanoSceneMenu](#panoscenemenu)
- [PanoFilter](#panofilter)
- [PanoWeather](#panoweather)
- [PanoSun](#panosun)
- [PanoGrid](#panogrid)
- [AutoRotate](#autorotate)
- [BackgroundAudio](#backgroundaudio)
- [Gyro](#gyro)
- [WebVR](#webvr)
- [鼠标、触控与键盘控件](#鼠标触控与键盘控件)
- [全景坐标事件](#全景坐标事件)
- [PanoEvents](#panoevents)
- [PanoContextMenu](#panocontextmenu)
- [共享热点约定与可序列化定义](#共享热点约定与可序列化定义)
- [ImageHotspot](#imagehotspot)
- [GraphicHotspot](#graphichotspot)
- [热点模式与缩放行为](#热点模式与缩放行为)
- [PolygonHotspot](#polygonhotspot)
- [PolylineHotspot](#polylinehotspot)
- [SequenceHotspot](#sequencehotspot)
- [VideoHotspot](#videohotspot)
- [AudioHotspot](#audiohotspot)
- [TextHotspot](#texthotspot)
- [IframeHotspot](#iframehotspot)
- [CalloutHotspot](#callouthotspot)
- [Next.js 与 SSR](#nextjs-与-ssr)
- [球面多分辨率瓦片](#球面多分辨率瓦片)
- [无障碍颜色矩阵与标签排版](#无障碍颜色矩阵与标签排版)

## pano-converter

[@ericchen1990/pano-converter](../converter/README.zh-CN.md) 是本仓库中的另一个包。它在 Node.js 中，以及通过 `pano-convert` CLI，生成立方体与等距圆柱瓦片金字塔，并返回可供 [`Tile`](#tile)、[`SphereTile`](#球面多分辨率瓦片) 与 [`Scenes`](#scenes) 使用的 `viewerConfig`。转换器不依赖 React。

## 数据来源与选型

查看器接收配置对象，或通过 HTTP 加载 JSON，不直接连接数据库。数据库连接、查询、鉴权和响应映射由宿主后端负责。数据库 API 也可以返回 JSON；这里比较的是静态文件和动态提供的配置，而不是 JSON 格式本身。两种方式的预览图、瓦片和媒体都可以使用对象存储/CDN。

| 维度 | 静态 JSON + CDN | 数据库 + 后端 API |
| --- | --- | --- |
| 配置读取 | 无需查询数据库；仍有存储、请求和流量成本 | 到达后端的请求需要处理，可能查询数据库；缓存可以减少这些开销 |
| 更新 | 生成并发布文件，再管理入口引用和缓存 | 无需发布静态文件；生效时间仍取决于后端和客户端缓存 |
| 权限与个性化 | 公开文件适合公开内容；私有分发需要托管/CDN 访问控制 | 后端可按用户、组织鉴权并返回不同配置 |
| 可用性与维护 | 依赖静态托管/CDN；维护发布及缓存更新流程 | 依赖 API 及其数据库/缓存服务；维护查询、鉴权及缓存失效 |
| 适用场景 | 公开、已发布的漫游；更新较少；读取流量大 | 编辑预览、私有内容、频繁更新和个性化 |

**公开、已发布的漫游优先使用 JSON + CDN；编辑预览、私有和个性化内容优先使用数据库 + API。** 同时需要两者时，以数据库作为编辑来源，发布时生成 JSON 快照。这种混合方式需要应用自己的发布流程；包不会自动生成或同步快照。

两条路径均不会自动轮询或订阅配置变化。更新已打开的页面时，宿主应用需要重新加载配置，并将新数据传给查看器。未命中缓存的 API 读取可以返回当前数据库值，但不会让已有查看器自动更新。

### 数据库配置接入

后端先查询漫游并完成鉴权，再将需要公开给查看器的配置字段映射为项目。下例的 `readAuthorizedTour` 由宿主应用实现，负责数据库读取和访问检查，不是包提供的 API。它返回的场景记录包含转换时保存的精简 `viewerConfig`、资源目录、视角和热点定义：

```ts
import { loadPanoProject } from "@ericchen1990/pano-view/data";
import { readAuthorizedTour } from "./tour-repository";

export async function loadTourFromDatabase(tourId: string) {
  const tour = await readAuthorizedTour(tourId);
  return loadPanoProject({
    schemaVersion: 1,
    initialSceneId: tour.initialSceneId,
    scenes: tour.scenes.map((scene) => ({
      id: scene.id,
      title: scene.title,
      source: {
        viewerConfig: scene.viewerConfig,
        baseUrl: scene.assetBaseUrl,
      },
      initialView: scene.initialView,
      hotspots: scene.hotspots,
    })),
  }, { baseUrl: tour.assetBaseUrl });
}
```

对象入口必须提供 `baseUrl`：这里的 `tour.assetBaseUrl` 是绝对目录 URL，例如 `https://cdn.example.com/tours/123/v12/`。项目中相对的热点地址基于该目录解析；每个场景可用 `source.baseUrl` 覆盖全景瓦片/预览图目录。全部场景内嵌 `source.viewerConfig` 时，该调用不会请求项目或 viewer JSON；渲染时仍会加载预览图、瓦片和媒体。服务端数据工具从 `@ericchen1990/pano-view/data` 导入。

将返回的 `LoadedPanoProject` 传给查看器组件；在 Next.js 中，查看器需位于客户端边界：

```tsx
"use client";

import {
  PanoViewer, ProjectScenes, type LoadedPanoProject,
} from "@ericchen1990/pano-view";

export function DatabaseTour({ project }: { project: LoadedPanoProject }) {
  return <PanoViewer style={{ height: 600 }}>
    <ProjectScenes project={project} transition="dissolve" />
  </PanoViewer>;
}
```

也可以由已鉴权的 JSON 接口返回 `PanoProjectDefinition`，再调用 `loadPanoProject("https://api.example.com/tours/123", { baseUrl: "https://cdn.example.com/tours/123/v12/" })`；地址不必以 `.json` 结尾。单场景可用 `sceneFromViewerConfig` 处理已有配置，或用 `loadSceneFromJson` 加载返回 `schemaVersion: 1` viewer 文档的 API，再通过 `Scenes` 渲染。请求选项与错误处理见 [静态项目与 JSON 数据](#静态项目与-json-数据)。私有图片/媒体需单独保护：JSON 请求的认证信息不会传到纹理请求。

### 缓存与发布更新

`project.json`（场景组织、视角和热点）、各个 `viewer.json`（全景渲染配置）和预览图/瓦片/媒体是分别缓存的资源。只刷新项目文件，不会同步刷新地址不变的场景配置或图片。数据库 API 同样可能被后端、CDN 和客户端缓存，因此两种方式都需要缓存策略。

- **优先使用版本化目录：** 将完整版本发布到新路径，例如 `/tours/123/v12/`，包含 `project.json`、场景配置和资源；全部上传完成后，再切换页面或入口引用。变化的资源也要更新版本，并在旧配置仍可能被使用期间保留旧资源。内容固定的版本化文件可用长期缓存；选择版本的可变页面或入口需要短缓存或重新验证。AWS 也[建议使用版本化文件名或目录](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/UpdatingExistingObjects.html)。
- **覆盖相同 URL 时：** 等待设定的缓存有效期结束、要求重新验证，或上传后对受影响路径执行 CDN 失效。CDN 失效不会清除浏览器已有文件；新配置的响应头也无法追溯替换仍在有效期内的缓存响应。版本化路径可避免依赖这些副本过期。`?v=12` 等查询参数仅在 CDN 将其纳入缓存键时有效；JSON 的查询参数不会自动继承到引用的资源。
- **按资源选择响应头：** `Cache-Control: no-cache` 允许存储，但复用前必须验证；`no-store` 要求缓存不存储响应。可变的公开入口可配合 `ETag` 等验证器重新验证；私有/个性化 API 响应应明确配置策略，例如 `private, no-store`，避免在用户间共享。还需要配置托管/CDN 规则以遵循预期策略。参见 [MDN HTTP 缓存](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)和 [Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control)。

这些响应头和 CDN 操作由托管平台/后端配置。loader 的 `requestInit` 仅支持 `headers`、`credentials` 和 `signal`，不提供 Fetch 的 `cache` 选项，也不会使 CDN 缓存失效或自动刷新已加载的项目。

## 静态项目与 JSON 数据

`PanoPlayer` 按工程配置呈现场景菜单、共享弹窗、地图和导览控件，支持完整和按需加载。宿主提供在线地图时，可传入 `geoMapSources`。

```tsx
import { loadPanoProject } from "@ericchen1990/pano-view/data";
import { PanoPlayer } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

export async function loadTour() {
  const project = await loadPanoProject("/tour/project.json", { mode: "lazy" });
  return <PanoPlayer project={project} style={{ height: 560 }} />;
}
```

加载器支持 v1 和 v2 的 `project.json`。编辑器统一保存为 v2，转换器生成的 `viewer.json` 仍使用 v1。需要自定义 React 界面时，可继续组合 `ProjectScenes` 和宿主控件。

无需数据库。转换器生成的 `manifest.json` 用于归档和还原；`viewer.json` 只保存渲染配置；应用编写 `project.json` 组织场景、视角和热点。不要把完整清单直接传给 `Scenes`。

例如，将下面的 `project.json`、两个转换输出目录和你的 React 应用部署为静态网站：

```json
{
  "schemaVersion": 1,
  "initialSceneId": "entrance",
  "scenes": [
    {
      "id": "entrance",
      "source": { "viewerUrl": "./panoramas/entrance/viewer.json" },
      "initialView": { "yaw": 0, "pitch": 0, "fov": 75 },
      "hotspots": [{
        "id": "to-hall", "type": "graphic", "label": "Enter hall",
        "position": { "yaw": 30, "pitch": -10 },
        "graphic": { "kind": "arrow" },
        "action": { "type": "scene", "sceneId": "hall" }
      }]
    },
    {
      "id": "hall",
      "source": { "viewerUrl": "./panoramas/hall/viewer.json" },
      "hotspots": [{
        "id": "caption", "type": "text",
        "position": { "yaw": 0, "pitch": 5 }, "text": "Welcome"
      }]
    }
  ]
}
```

`source` 必须在 `viewerUrl` 与内嵌 `viewerConfig` 中二选一，可加 `baseUrl` 覆盖该场景的全景资源根目录。`title`、`initialView`、`hotspots` 可省略。未指定 `initialSceneId` 时使用第一项。场景 ID 全项目唯一，热点 ID 在各场景内唯一，跳转目标必须存在。

`loadPanoProject` 读取项目及各场景的轻量配置，以最多四个并发请求加载元数据；任一失败会整体报错，不加载所有纹理。返回的 `LoadedPanoProject` 包含 `initialSceneId` 和 `scenes`；每项保存运行时 `scene`、标题、初始视角和已解析资源地址的热点。可直接传给 `ProjectScenes`。

场景数达到数百或上千时，可传 `{ mode: "lazy" }`。该模式仍会读取完整 `project.json` 并严格校验共享字段（schema、场景 ID、入口、地图、弹窗），但把各场景正文、热点引用和 `viewer.json` 请求推迟到真正需要时。返回 `LazyPanoProject`，提供 `sceneIndex`、`loadScene(id)` 与 `neighborSceneIds(id)`。`ProjectScenes` 同时接受两种项目类型：按需加载当前场景。首个场景失败时可重试或改选其他场景；已有画面时，目标描述失败会保留当前画面。同一 ID 再次请求，或改变 `reloadKey`，都会重试。过期请求不能覆盖更新的选择。场景就绪后最多预取两个相邻描述：`prefetchSceneIds`（通常是路线的下一步）优先，其次是可交互的点击跳转目标，没有目标时才用列表前后项。组件只保留当前、上一个、转场目标和少量相邻描述，其余复用加载器最多 16 条的缓存。取消某个等待者不会中止仍被其他等待者使用的下载。预取不会下载全景纹理。内嵌 `viewerConfig` 仍随 `project.json` 下发，因此超大内嵌配置即使在 lazy 模式下也会让清单保持庞大。

目录可以按标题、ID、楼层和分区查询。`queryProjectScenes` 默认最多返回 50 条，并且不请求 `viewer.json`。可选 `floors` 的每一层使用与原来相同的平面图对象；场景用 `floorId` 和 `zone` 归类。某一层有自己的 `map` 时优先使用它，否则回退到项目顶层的 `map`。`projectFloorMap` 实现这个选择。旧项目不写这些字段时行为不变。

`sceneLinks` 从清单读取可交互的点击跳转，包括传送门，并忽略无效目标；它不合成反向边，也不把场景列表当成路线。`findProjectScenePath` 用广度优先搜索最少跳转次数，返回包含起点和终点的场景 ID，不可达时返回 `null`。`avoid` 可在失败后绕开一个场景。这不是步行距离。宿主应逐步切换，并等 `onSceneReady` 后再前进一步。

这些字段属于 schemaVersion 1，需要比 6.4.0 更新的查看器。更早的版本会因未知字段拒绝文档。当前编辑器只打包顶层 `map` 和 `geoMap`，打开或重新保存带 `floors` 的项目可能丢掉楼层归属，也不会打包各层平面图资源。在编辑器支持该格式前，不要用它往返保存这类项目。

Playground 性能页可对 100、1,000、3,000 场景比较外链与内嵌配置的清单大小和索引时间，并测量两个真实场景在大目录中的首个可见帧与切场时间。索引不产生场景描述请求；可见路线的时间是渲染提交时间，随设备和网络变化。

```tsx
import { useEffect, useState } from "react";
import {
  PanoViewer, ProjectScenes, loadPanoProject, PanoDataError,
  type LoadedPanoProject,
} from "@ericchen1990/pano-view";

export function Tour() {
  const [project, setProject] = useState<LoadedPanoProject>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject("/tour/project.json", {
      requestInit: { signal: controller.signal },
    }).then((result) => {
      if (!controller.signal.aborted) setProject(result);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        setError(cause instanceof PanoDataError
          ? `${cause.code}: ${cause.message}` : String(cause));
      }
    });
    return () => controller.abort();
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!project) return <p role="status">Loading tour…</p>;
  return <PanoViewer style={{ height: 600 }}>
    <ProjectScenes project={project} transition="dissolve" />
  </PanoViewer>;
}
```

`ProjectScenes` 放在 `PanoViewer` 内，复用全部九类现有热点。`action: { type: "scene", sceneId }` 点击后切换场景；没有 action 的音频、视频、序列热点点击切换播放。离开场景时卸载媒体，再次进入恢复 JSON 初始播放配置。浏览器仍可能阻止自动播放。

配置了 `initialView` 的场景在 `onSceneReady` 时应用视角，缺省字段为 yaw 0、pitch 0、fov 75；未配置时保持当前视角。过渡期间热点隐藏。使用 `activeSceneId` / `onActiveSceneIdChange` 可控制当前场景。未受控时内部状态从 `project.initialSceneId` 开始；`project` 引用变化会重置该选择。`onHotspotClick(event)` 中调用 `event.preventDefault()` 可取消默认动作；`onHotspotError` 提供 `sceneId`、热点和原始错误；媒体的原始错误可能是带有 `error` 字段的事件。`renderHotspot(hotspot, context)` 返回 `undefined` 使用默认渲染，返回 `null` 隐藏；context 包含 `sceneId`、`playing`、`onClick`、`onHoverChange`、`togglePlayback`、`reportError` 和 `renderDefault`。

`ProjectScenes` 在项目字段之外继承 `Scenes` 的过渡与缓存属性：`transition`、`onSceneReady`、`transitionWaitForDetailMs`、`onTransitionEnd`、`onTransitionError`、`maxTextureMemoryMb`、`maxConcurrentTileLoads`、`snapshotMaxPixels`（默认 `3686400`）。不能传 `scenes`、`defaultActiveSceneId` 或自行的 `renderHotspots`——场景列表来自 `project`，热点由组件渲染。

### 热点动作与共享弹窗内容

`ProjectHotspotAction` 是可辨别联合类型。场景跳转保持 `{ type: "scene", sceneId }`；`{ type: "view", view: { yaw, pitch, fov }, duration?: number }` 调整当前场景视角，默认按时长自动估算（随角距离与 FOV 变化），`0` 表示立即应用；`{ type: "popup", popupId }` 请求共享内容。读取 `sceneId` 前先判断 `action.type`。显式动作优先于媒体播放，三种动作均可由 `onHotspotClick(event).preventDefault()` 取消。

项目新增可选 `popups: ProjectPopupDefinition[]`。每项包含唯一 `id`、非空 `title` 和有序 `blocks`；内容块 ID 在弹窗内唯一：

```json
{
  "id": "story",
  "title": "About this place",
  "blocks": [
    { "id": "intro", "type": "text", "text": "Plain text, including line breaks." },
    { "id": "photo", "type": "image", "src": "media/photo.webp", "alt": "The main hall" },
    { "id": "film", "type": "video", "src": "media/movie.mp4", "poster": "media/photo.webp" },
    { "id": "voice", "type": "audio", "src": "media/story.mp3" }
  ]
}
```

内容结构存在 `project.json`，媒体保留为独立文件。弹窗路径相对项目目录解析，不跟随各全景的 `viewer.json`。`loadPanoProject` 返回解析后的 `popups`；新增可选 `resolvePopupAssetUrl(path, context)`，上下文是 `{ defaultUrl, popupId, blockId, field }`，field 为 `src` 或 `poster`；返回绝对 URL 或站点根路径。原有 `resolveAssetUrl` 回调继续只处理场景/热点资源。自定义加载器也可使用 `/data` 导出的 `resolveProjectPopupAssets`。JSON 请求的凭证不会自动保护媒体资源。

`ProjectScenes.onPopupRequest({ sceneId, hotspot, popup })` 将展示交给宿主 Overlay。缺少处理器或目标弹窗时通过 `onHotspotError` 报错。独立 UI 入口提供 `ProjectPopupDialog`，查看器主入口不引入 Dialog 依赖：

```tsx
import { useState } from "react";
import { PanoOverlay, PanoViewer, ProjectScenes, type LoadedPanoProject, type ProjectPopupDefinition } from "@ericchen1990/pano-view";
import { ProjectPopupDialog } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/ui/styles.css";

export function Tour({ project }: { project: LoadedPanoProject }) {
  const [popup, setPopup] = useState<ProjectPopupDefinition | null>(null);
  return <PanoViewer>
    <ProjectScenes project={project} onPopupRequest={({ popup }) => setPopup(popup)}
      onActiveSceneIdChange={() => setPopup(null)} />
    <PanoOverlay>
      <ProjectPopupDialog popup={popup} onOpenChange={(open) => { if (!open) setPopup(null); }} />
    </PanoOverlay>
  </PanoViewer>;
}
```

`ProjectPopupDialog` 接收 `popup`（null 关闭）、`onOpenChange`，以及可选 `closeLabel` 和 `onMediaError(block)`。文字按纯文本展示，音视频使用原生控件且不自动播放；关闭或切换内容时释放媒体。全屏、尺寸和焦点行为复用 `PanoDialog`。需要自定义渲染时可替换成自己的 Overlay。

### 在线场景地图

通过 `PanoGeoMap` 或 `PanoGeoMapOverlay` 将导览场景标记在 Google、高德、百度或标准 XYZ 底图上。配置方式见[在线场景地图](docs/geo-map.md)。

### 平面图地图

项目可选字段 `map` 把场景点位放在一张平面图上。没有 `map` 的旧项目仍然有效，v1 和 v2 都支持这个字段。`loadPanoProject` 返回的地图已按项目目录解析平面图和点位图标。自定义加载器也可使用 `/data` 导出的 `parsePanoMap` 与 `resolvePanoMapAssets`。

```json
"map": {
  "image": "assets/map/floor.webp",
  "interaction": "zoom",
  "maxScale": 4,
  "iconSize": 28,
  "presentation": {
    "mode": "panel",
    "anchor": {
      "align": "bottom-left",
      "axis": "horizontal",
      "inset": 16
    },
    "width": 240,
    "height": 180
  },
  "controls": { "collapse": true, "zoom": true },
  "sector": {
    "angle": 70,
    "radius": 56,
    "followFov": false,
    "color": "#38bdf8",
    "opacity": 0.55,
    "strokeColor": "#ffffff",
    "strokeWidth": 1.5,
    "strokeOpacity": 0.9
  },
  "spots": [{
    "id": "entrance-spot",
    "sceneId": "entrance",
    "x": 0.31,
    "y": 0.5,
    "heading": 20,
    "icon": "assets/map/pin.webp"
  }]
}
```

`image` 是相对项目目录的路径或绝对 URL。`spots` 必填。点位 `id` 唯一，每个 `sceneId` 必须指向项目中的场景。`x`、`y` 是归一化图像坐标，范围 [0, 1]，原点在左上角。`heading` 是查看器 yaw 为 0 时、从图像向上方向起算的顺时针角度；扇形实际旋转为 `heading + yaw`。多个点位可以指向同一场景，扇形画在第一个 `sceneId` 与当前场景相同的点位上。`icon` 可选；省略时使用内置标记。

`interaction` 为 `"fixed"`（默认）或 `"zoom"`。固定模式把图像适配进面板，忽略滚轮、拖拽平移和缩放按钮。缩放模式允许滚轮缩放，并在比例大于适配尺寸后拖拽平移。地图上的滚轮不会带动页面滚动。`maxScale` 是相对适配尺寸的最大倍数，至少为 1，默认 8。`dragMotion` 控制放大后的平移惯性与边界回弹（默认均开启）。设为 `false` 可同时关闭，或传 `{ inertia?: boolean; bounce?: boolean }` 分别开关。点位与朝向编辑仍是直接拖动。`controls.zoom` 仅在 `"zoom"` 时显示缩放按钮。`controls.collapse` 显示边缘拉手，把面板滑出屏幕。`iconSize` 是标记边长，单位为 CSS 像素，默认 28。图像缩放时，图标和扇形保持屏幕尺寸。

`sector` 可选。`angle` 是开口角度，大于 0 且小于 360。`radius` 单位为 CSS 像素，不随图像缩放。`followFov` 用查看器视场角和地图面板宽高比换算水平视场，代替 `angle`。没有 `gradient` 时，填充为纯色 `color`（默认 `#ffffff`），不透明度为 `opacity`（默认 0.55）。`gradient.type` 为 `"radial"` 或 `"linear"`，至少两个色标。每个色标包含 [0, 1] 的 `offset`、`color`，以及可选 `opacity`。色标不透明度只描述渐隐形状。`sector.opacity` 在纯色和渐变两种模式下都缩放整块填充。`strokeColor`、`strokeWidth`、`strokeOpacity` 在宽度大于 0 时绘制描边，描边宽度保持 CSS 像素。

`presentation.mode` 为 `"panel"`（默认）或 `"dialog"`。两者都接受 `anchor`，以及 `width` 和 `height`。`width` / `height` 可以是 CSS 像素数字，或相对查看器容器的百分比字符串（如 `"40%"`），百分比必须落在 `(0, 100]`。`anchor` 是场景菜单与地图共用的锚定：`align` 为 `top`、`bottom`、`left`、`right` 或四个角之一（默认 `bottom-left`）；`axis` 为 `"horizontal"` 或 `"vertical"`，只在四角生效（默认 `"horizontal"`）；`inset` 可以是数字、CSS 长度字符串，或 `{ top, right, bottom, left }`（默认 `16`）。计算时会加上安全区。面板默认 220×160。对话框模式放置一个打开按钮（未写宽高时为 48×48），并在查看器内部打开同一张地图。选中点位后关闭对话框。地图界面锚定在整个查看器 overlay 上，父页面滚动不会移动或改变它的尺寸。四边在给定主轴尺寸时沿该边居中。四角贴住相邻两边。收起时面板保持尺寸，沿外侧滑出：四边朝该边，四角在水平轴向时朝上或下，垂直轴向时朝左或右。拉手留在该边内侧。

文档保存默认值（`image`、`spots`、`sector`、`presentation`、`interaction`、`maxScale`、`dragMotion`、`controls`、`iconSize`）。挂载 `PanoMapOverlay` 时可用组件 props 覆盖本次展示的尺寸、位置和缩放，不必克隆整份 `map`。优先级为：内置默认值 → 地图文档 → `presentationOverride`（形状与 `map.presentation` 相同）→ 单独 props。点位几何与扇形样式仍写在文档里。`selectedSpotId` / `onSelectedSpotIdChange` 会向下传给内部 `PanoMap`。面板的收起状态由 overlay 内部管理；对话框模式与 `editorSurface` 会强制关掉边缘拉手。直接使用 `PanoMap` 时，`collapsed` 仍只是在宿主框内藏起图面。

#### 挂载 `PanoMapOverlay`

在 `PanoOverlay` 中挂载，并把交给 `ProjectScenes` 的同一个 `activeSceneId` 传进去。内置 `pano-map-*` 类名来自 `@ericchen1990/pano-view/styles.css`。overlay 从查看器读取 yaw 和视场角，不会自己切换场景：在 `onSelectScene` 里设置当前场景。相机状态来自查看器之外时传入 `view`；查看器外又不传 `view` 时，图面停在 yaw `0`、pitch `0`、fov `75`。`PanoMap` 只负责图面，由宿主自己安排外框。

`PanoMap` 还可受控选中与收起：`selectedSpotId` / `onSelectedSpotIdChange`（省略时内部选中，默认 `null`）；`collapsed` / `onCollapsedChange`（非受控初始为展开，并在宿主框内藏起图面）；`renderChrome` 在图面之上渲染宿主控件。在 `PanoMapOverlay` 上，`showCollapseControl` 显示共用的边缘拉手。`className` / `style` 挂在表面根节点上。

```tsx
import { useState } from "react";
import {
  PanoOverlay, PanoViewer, ProjectScenes, PanoMapOverlay, type LoadedPanoProject,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function Tour({ project }: { project: LoadedPanoProject }) {
  const [activeSceneId, setActiveSceneId] = useState(project.initialSceneId);
  const map = project.map;
  return <PanoViewer style={{ height: 600 }}>
    <ProjectScenes
      project={project}
      activeSceneId={activeSceneId}
      onActiveSceneIdChange={setActiveSceneId}
    />
    {map ? (
      <PanoOverlay>
        <PanoMapOverlay
          map={map}
          activeSceneId={activeSceneId}
          onSelectScene={setActiveSceneId}
        />
      </PanoOverlay>
    ) : null}
  </PanoViewer>;
}
```

#### 尺寸、对齐与边距

- `presentation` — `"panel"` | `"dialog"`（默认取自文档，否则为 `"panel"`）。
- `anchor` — 共用的 `PanoOverlayAnchor`。`align` 是八个位置之一（默认 `"bottom-left"`）。`axis` 用于四角。`inset` 默认 `16`。
- `width` / `height` — 面板尺寸，或对话框打开按钮尺寸，可为 CSS 像素或查看器百分比（如 `"40%"`）。面板默认 220×160；打开按钮默认 48×48。

```tsx
<PanoMapOverlay
  map={map}
  activeSceneId={activeSceneId}
  onSelectScene={setActiveSceneId}
  presentation="panel"
  anchor={{ align: "bottom-right", axis: "vertical", inset: 20 }}
  width={280}
  height={200}
/>
```

#### 对话框模式

对话框模式放置一个打开按钮，并在查看器内部打开地图。打开按钮尺寸使用 `width` / `height`，位置使用同一个 `anchor`。对话框本体使用另一组尺寸：

- `dialogWidth` / `dialogHeight` — 期望的对话框宽高，单位为 CSS 像素（默认 720×520）。两者都会按查看器可用区域夹紧，四周各留 16 像素边距。
- `openLabel` / `closeLabel` / `title` — 打开按钮无障碍名称、关闭按钮无障碍名称与对话框标题（默认分别为 `"Map"`、`"Close"`、`"Map"`）。`title` 可为 `ReactNode`。
- `launcher` / `close` — 可选 `ReactNode`，分别替换打开按钮与关闭按钮的内容。省略时打开按钮显示 `openLabel` 文字，关闭按钮使用内置叉号。

选中点位后关闭对话框。

```tsx
<PanoMapOverlay
  map={map}
  activeSceneId={activeSceneId}
  onSelectScene={setActiveSceneId}
  presentation="dialog"
  anchor={{ align: "bottom-left", inset: 16 }}
  width={52}
  height={52}
  dialogWidth={640}
  dialogHeight={480}
  openLabel="Floor plan"
  title="Floor plan"
  closeLabel="Close"
  launcher={<img src="/map-icon.svg" alt="" width={24} height={24} />}
/>
```

#### 缩放与控件

下列 props 仅覆盖本次挂载，不写回地图文档：

- `interaction` — `"fixed"` | `"zoom"`。
- `maxScale` — 相对适配尺寸的最大倍数；小于 1 时按 1 处理。
- `dragMotion` — `interaction` 为 `"zoom"` 时的平移惯性 / 边界回弹。省略则两者都开；`false` 同时关闭。
- `initialScale` — 打开时的缩放倍数，相对适配尺寸，限制在 `[1, maxScale]`。这是视图状态，不会写回文档。图像测量完成后居中应用。仅在 `initialScale` 或 `interaction` 变化时重置；之后滚轮与拖拽保持用户操作。`maxScale` 变小时只夹紧当前缩放。
- `showZoomControls` / `showCollapseControl` — 强制显示或隐藏缩放、收起控件。
- `iconSize` — 标记边长，单位为 CSS 像素。

```tsx
<PanoMapOverlay
  map={map}
  activeSceneId={activeSceneId}
  onSelectScene={setActiveSceneId}
  interaction="zoom"
  maxScale={4}
  initialScale={1.5}
  showZoomControls
  showCollapseControl
  iconSize={32}
/>
```

面板边缘拉手可用 `toggle` 换图标或改样式。对话框模式没有这条拉手。省略 `toggle` 时仍是默认箭头。`icon` 传元素（`<Icon />`），不要传组件类型。图标要随收起状态变化时传函数，参数为 `{ collapsed }`。`className` 追加到按钮上。`style` 覆盖背景、边框、颜色和尺寸；位置和 `transform` 由贴边布局负责，不要在 `style` 里改。默认箭头使用 `currentColor`，只改 `style.color` 就会变色。

```tsx
<PanoMapOverlay
  map={map}
  activeSceneId={activeSceneId}
  onSelectScene={setActiveSceneId}
  showCollapseControl
  toggle={{ style: { color: "#7dd3fc" } }}
/>
```

```tsx
<PanoMapOverlay
  map={map}
  activeSceneId={activeSceneId}
  onSelectScene={setActiveSceneId}
  showCollapseControl
  toggle={{
    className: "map-tab",
    style: {
      background: "#0c4a6e",
      color: "#7dd3fc",
      border: "1px solid #7dd3fc",
    },
    icon: ({ collapsed }) => (collapsed ? "+" : "–"),
  }}
/>
```

#### 编辑模式

`mode="edit"` 用于编辑：设置 `placementSceneId` 后点击地图会新增点位，其 `heading` 取当前 yaw 的相反数，因此在该 yaw 下扇形指向图像上方；拖动点位改变位置，拖动扇形设置 `heading`。`onEditChange` 返回 `{ spots?, selectedSpotId? }`。访客播放保持默认的 `mode="view"`。`editorSurface` 会放大编辑面板；传入 `width` / `height` 可指定尺寸，否则按查看器比例计算。

运行 `pnpm dev` 并打开 `/map` 可查看示例。同一份文档的编辑方式见[编辑器平面图](../editor/README.zh-CN.md#平面图)。

继续使用 schemaVersion 1，旧项目仍可读取。包含新动作或平面图的项目需使用支持它们的查看器。`parsePanoProject(input, { draft: true })` 仅用于编辑草稿，允许空场景列表、未完成的弹窗标题/媒体，以及空的平面图路径；加载、保存和导出仍严格校验。宿主可将同一份文档存入数据库或映射到表，查看器不直接连接数据库。

单图和已有配置可用纯数据入口；Next.js 的查看器组件需位于客户端边界，服务端加载数据则使用 `/data`：

```ts
import {
  sceneFromViewerConfig, loadSceneFromJson, loadPanoProject,
} from "@ericchen1990/pano-view/data";

// A JSON API and a different asset/CDN origin.
const scene = await loadSceneFromJson(
  "https://api.example.com/rooms/123/viewer",
  { id: "room", baseUrl: "https://cdn.example.com/rooms/123/" },
);

// Existing Node.js conversion results need no extra JSON request.
const inlineScene = sceneFromViewerConfig(result.viewerConfig, {
  id: "room", baseUrl: "https://cdn.example.com/rooms/123/",
});

// Use source.viewerConfig instead of source.viewerUrl to inline scene data.
const project = await loadPanoProject({
  schemaVersion: 1,
  scenes: [{ id: "room", source: { viewerConfig: result.viewerConfig } }],
}, { baseUrl: "https://cdn.example.com/rooms/123/" });
```

### 地址与上传映射

| 引用 | 默认基准 |
| --- | --- |
| 项目中的 `viewerUrl`、热点资源、平面图与点位图标，以及 `source.baseUrl` | 项目根目录 |
| 外部 `viewer.json` 的瓦片与预览 | 该 JSON 的目录 |
| 内嵌配置的瓦片与预览 | 项目根目录 |
| 设置 `source.baseUrl` 的场景资源 | 指定目录 |

URL 入口以重定向后最终地址所在目录为默认根目录；对象入口必须提供 `baseUrl`，可用它覆盖项目根目录。目录末尾斜杠自动统一，域名和云前缀无需写回转换 JSON。浏览器接受相对入口地址，Node.js 需要绝对 HTTP(S) 地址。完整资源 URL 不重新拼接，`/` 开头的地址相对资源基准的 origin 解析。

上传时若改名或打散目录，使用同步 `resolveAssetUrl(path, context)`。context 提供 `defaultUrl`、`kind`（`tile`、`preview`、`hotspot` 或 `map`）、`sceneId` 和可选 `hotspotId`。返回最终的完整 URL 或站点根路径；不会再次拼接。`uploadedUrls` 由业务提供：

```ts
const project = await loadPanoProject("/tour/project.json", {
  resolveAssetUrl(path, context) {
    // Map keys must distinguish scenes and, for hotspot assets, hotspot IDs.
    const key = `${context.sceneId}/${context.hotspotId ?? ""}/${path}`;
    return uploadedUrls[key] ?? context.defaultUrl;
  },
});
```

热点映射涵盖图片、SVG 图片、音频数组、视频 poster、播放图标和 tooltip 图片；文本、CSS 和 SVG path 不作为地址处理。平面图和点位图标走同一个回调，`kind` 为 `"map"`。平面图的 `sceneId` 为空字符串，且没有 `hotspotId`；点位图标的 `sceneId` 和 `hotspotId` 都是点位 id。同一路径会被多种 `kind` 使用时，上传键要带上 `kind`。临时签名应由业务预先取得并通过映射返回，不要在每个瓦片请求中异步签名。

`requestInit` 只接受 `headers`、`credentials`、`signal`，仅用于 JSON 请求。它们不会传到纹理请求，JSON 地址的查询参数也不会自动继承。`parsePanoProject(unknown)` 可单独校验并复制配置。`sceneFromViewerConfig` 接受未包装的精简配置；`loadSceneFromJson` 接受带 `schemaVersion: 1` 的 `viewer.json`。

`PanoDataError` 提供稳定 `code`：`INVALID_OPTIONS`、`FETCH_FAILED`、`HTTP_ERROR`、`INVALID_JSON`、`INVALID_CONFIG`、`UNSUPPORTED_SCHEMA_VERSION`、`UNSUPPORTED_PROJECTION`、`INVALID_PROJECT`、`INVALID_REFERENCE`、`ABORTED`；HTTP 错误带 `status`，项目错误尽可能带 `sceneId` 和 `field`。加载成功仅代表配置就绪，纹理就绪仍由 `onSceneReady` 等回调表示。

完整静态示例见 playground 的 `/project` 页面和[示例 project.json](https://www.pano-view.com/fixtures/projects/tour/project.json)。`/map` 在该漫游上展示平面图 overlay。

### 校验 AI 生成的配置

已安装的包导出两份可独立使用的 Draft 2020-12 Schema。`project.schema.json` 校验整个漫游和内联查看器配置，`viewer.schema.json` 校验转换器生成的独立描述文件。Schema 拒绝未知字段，自定义动作的 `params` 支持任意 JSON 对象。

在应用目录按所用的包管理器选择命令。命令会离线检查 Schema 和 SDK 规则，包括项目内引用或查看器瓦片层级顺序。

<details open>
<summary>pnpm</summary>

```sh
pnpm exec pano-validate project tour/project.json
pnpm exec pano-validate viewer tour/entrance/viewer.json
```

</details>

<details>
<summary>npm</summary>

```sh
npm exec -- pano-validate project tour/project.json
npm exec -- pano-validate viewer tour/entrance/viewer.json
```

</details>

<details>
<summary>Yarn</summary>

```sh
yarn run pano-validate project tour/project.json
yarn run pano-validate viewer tour/entrance/viewer.json
```

</details>

校验失败时，命令返回非零退出码。编辑器可直接关联 `@ericchen1990/pano-view/schemas/project.schema.json` 或 `@ericchen1990/pano-view/schemas/viewer.schema.json`。

让 AI 复用现有转换产物和资源路径。用 `loadPanoProject` 检查已提供的 JSON 和路径解析，再在浏览器中验证预览图和细节瓦片。[两场景示例与 Agent 工作流程](https://github.com/Eric-Chen1990/pano-view/blob/main/skills/pano-view-project/references/quickstart.md)

## 兼容 krpano 的瓦片输出

当你需要围绕等距圆柱图像或现有 krpano 立方体瓦片金字塔构建 React 原生查看器时，请使用本包。将 krpano `<cube>` 的 `url` 与 `multires` 属性复制到 `Tile` 的 `urlTemplate` 与 `multires`，并将 `<preview url>` 复制到 `previewUrl`；krpano 的磁盘命名与本包默认不同，省略这些值会加载错误的瓦片或预览图。渲染、控件、热点与场景过渡仍由你的 React 应用负责。本包兼容该瓦片输出格式，但与 krpano 无隶属关系。

## 安装

### 包

<details name="pano-view-install" open>
<summary>npm</summary>

```bash
npm install @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>pnpm</summary>

```bash
pnpm add @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>yarn</summary>

```bash
yarn add @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>bun</summary>

```bash
bun add @ericchen1990/pano-view
```

</details>

### 对等依赖

**宿主应用**必须提供这些包的兼容版本。对等依赖是否自动安装取决于包管理器及其配置；缺失的依赖应按下列版本范围显式安装。

| 包 | 支持范围 |
| --- | --- |
| `react` | `^19.0.0` |
| `react-dom` | `^19.0.0` |
| `three` | `^0.188.0` |
| `@react-three/fiber` | `^9.7.0` |
| `@react-three/drei` | `^10.0.0` |
| `@react-three/xr` | `^6.6.0` |

在宿主应用中保持 React、Three.js 与 React Three Fiber 相关包的**单一副本**。重复的 `three` 树是空白画布与上下文错误（`R3F: Hooks can only be used within the Canvas component`）的常见原因。若出现该问题，请检查 `npm ls three`、`pnpm why three`、`yarn why three` 或 `bun pm ls` 并去重。

### 样式表（HTML 叠加层）

在宿主应用中导入一次随包样式表。WebGL 全景（`PanoViewer`、`Sphere`、`Tile`、3D 热点）无需该文件即可渲染。内置 **HTML** 叠加层依赖该文件中带 `pano-` 前缀的类名完成布局。

这些叠加层包括视频控件、字幕、默认右键菜单、热点 tooltip、供辅助技术使用的界面元素、WebVR 会话 UI，以及平面图。

```ts
import "@ericchen1990/pano-view/styles.css";
```

或在 CSS 中：

```css
@import "@ericchen1990/pano-view/styles.css";
```

仅当你不使用这些叠加层，或完全通过 `className`、`style` 与外观属性重设样式时，可跳过该导入。若不导入样式表，叠加层仍会挂载，但会无样式显示。

## 示例

为 PanoViewer 提供明确尺寸，并在其内部渲染一个全景源。使用内置 HTML 叠加层
（例如视频控件、字幕、tooltip、右键菜单、WebVR UI 或平面图）时，需导入一次样式表。
下面是每种源的基本用法，完整 props 见对应章节。

### 等距圆柱图像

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

`previewUrl` 须为低分辨率 2:1 图像，用于在完整图像加载期间显示预览。详见 [Sphere](#sphere)。

### 立方体瓦片

从 krpano XML 复制 `url`、`multires` 与预览路径。把 Sphere 换成 Tile 之前，请阅读
[迁移指南](../../docs/krpano-migration.zh-CN.md)。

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

占位符与预览面顺序见 [Tile](#tile)。

### 360 视频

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

多档画质、字幕与自定义控件见 [PanoVideo](#panovideo)。

### 多场景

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

过渡预设与热点渲染见 [Scenes](#scenes)。

## PlanarTileViewer

使用 `PlanarTileViewer` 浏览单张平面图片。先用转换器生成瓦片，再通过
HTTP 提供完整输出目录。

```sh
pano-convert scan.png --projection planar -o ./public/scan
```

```tsx
import { PlanarTileViewer } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PlanarTileViewer
  manifestUrl="/scan/manifest.json"
  alt="扫描的建筑图纸"
  minScale={1.25}
  maxScale={3}
  dragMotion={{ bounce: false }}
  showMinimap
  style={{ height: 480 }}
/>;
```

通过 `style`、`className` 或父容器指定高度。组件接受转换器生成的
默认 Deep Zoom 和自定义平面 `manifest.json`，瓦片须无重叠。部署时保留
清单与资源的相对路径。使用跨域 CDN 时，清单、缩略图和瓦片均需允许 CORS。

用鼠标或单指拖拽平移，通过滚轮、双指捏合或按钮缩放。将鼠标移到查看器外即可用滚轮滚动页面。图片获得焦点时，
可用方向键平移、`+` 或 `-` 缩放，按 `Home` 或 `0` 回到最小倍率并居中。
加载期间显示缩略图，高清瓦片按当前视口和缩放目标请求。快速平移会释放已远离视口的下载。双图对比共享解码缓存和下载并发。具备较高硬件能力且像素密度足够的设备可使用更大的画布，自动缩放范围沿用原有计算。
以适应容器的全图为 `1×`，缩放倍率都相对于这个尺寸。

| 属性 | 默认值 | 行为 |
| --- | --- | --- |
| `minScale` | `1` | 显式下限适用于所有输入，包括捏合和惯性。省略时允许捏合回弹暂时低于整图倍率。 |
| `maxScale` | 自动 | 根据最高层瓦片的分辨率和有效屏幕像素密度计算上限，至少可放大到 `2×`。显式上限适用于所有输入，包括捏合和惯性。设为 `1` 时只允许全图倍率。 |
| `initialScale` | `1` | 图片首次打开时居中使用的倍率，限制在有效范围内。 |
| `onAutoMaxScaleChange` | — | 清单和视口尺寸可用时报告自动上限，之后在数值变化时再次报告。设置显式 `maxScale` 时也会报告自动值。 |
| `dragMotion` | `{ inertia: true, bounce: true }` | 可分别关闭惯性和回弹。`{ bounce: false }` 让图片在边界处直接停住，同时保留惯性。传 `false` 可关闭两种效果。 |
| `zoomDamping` | 约 `18.2` | 滚轮和按钮缩放跟随目标的速度，单位为秒⁻¹。较小的正值跟随较慢，设为 `0` 立即生效。 |
| `showZoomControls` | `true` | 显示缩放按钮及回到最小倍率并居中的按钮。下限为 `1×` 时显示「适应窗口」，大于 `1×` 时显示「重置视角」。隐藏按钮后仍可用滚轮、触控和键盘操作。 |
| `showMinimap` | `false` | 显示整图缩略图和标出可见区域的矩形框。拖动矩形框，或聚焦小地图后按方向键，即可平移主视图。在小地图上滚动滚轮会以鼠标指向的图像位置为锚点。若鼠标在矩形框外，该位置会移向主视图最近的边缘。切换开关会保留当前视图。 |
| `fontFamily` | 宿主 / `system-ui` | 可选 CSS 字体族，作用于状态与场景选择文字。缩放控件仍使用 `system-ui`。 |

`inertiaStrength` 是平移松手速度的倍数，范围为 `0` 到 `3`，默认 `1`，设为 `0` 可关闭滑行。
`inertiaDamping` 控制平移范围内的减速速率，范围为每秒 `1` 到 `32`，默认 `12`，数值越大停得越快。
在 `dragMotion` 中使用 `zoomInertiaStrength` 和 `zoomInertiaDamping` 可单独调节滚轮和捏合缩放。缩放惯性强度默认继承平移强度。滚轮减速阻尼默认 `6`，捏合减速阻尼默认继承平移阻尼。
有限值会限制在对应范围内，非有限值使用默认值。

小于 `1` 的有限边界值按 `1` 处理，非有限值按省略处理。自动上限必要时
抬高到下限。显式上限低于下限时，以上限为准。上下限相同时倍率固定，仍可
平移。调整边界时，当前视图会就地限制在有效范围内。滚轮和按钮缩放使用
平滑过渡。开启系统的减少动态效果后，查看器会直接响应。

### PlanarTileCompare

使用现有平面瓦片清单，在独立查看器中对比一组或多组图片。

```tsx
import { PlanarTileCompare } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PlanarTileCompare
  scenes={[{
    id: "scan",
    title: "修复对比",
    before: { manifestUrl: "/original/manifest.json", alt: "修复前扫描图" },
    after: { manifestUrl: "/restored/manifest.json", alt: "修复后扫描图" },
  }]}
  style={{ height: 480 }}
/>;
```

从任意一侧平移或缩放，两张图都会跟随。默认 `presentation="wipe"`，
可拖动分割线。用 `"split-view"` 可以把图片放进两个等分区域，在 `1×`
时各显示整图。两种模式都支持 `layout="left-right"`（默认）和
`"top-bottom"`。用 `split` 和 `onSplitChange` 控制 0 到 1 之间的擦拭位置，
或用 `defaultSplit` 设置起点（默认 `0.5`）。
两种模式都可通过 `dividerColor` 设置分隔线的 CSS 颜色，通过 `dividerWidth`
设置以 CSS 像素计的粗度。默认是白色、`2px`。非正数或非有限线宽使用默认值。
设置 `showDividerHandle` 可在擦拭分隔线中央显示拖动提示。手柄仅作视觉引导，
整条分隔线仍可拖动。分屏模式不显示手柄。

两张图各自保留宽高比。需要擦拭时逐像素对应，请在生成瓦片前让两张图的宽高比一致，
并对齐图像内容。`minScale` 设置两侧共用的最小倍率。省略时沿用 `1×` 下限和捏合回弹。
有限值至少按 `1` 处理，并在捏合和惯性阶段生效。非有限值按省略处理。
自动上限取两侧计算值中的较小值，必要时抬高至最小倍率。显式 `maxScale` 低于
`minScale` 时以上限为准。上下限相等时倍率固定，仍可平移。

`initialScale` 默认是 `1`，首次打开时限制在有效范围内。切换图片组时，在范围内保留当前视图。
适配按钮和 `Home`、`0` 键会回到最小倍率并居中。最小倍率高于 `1×` 时，按钮显示
`Reset view`。`dragMotion` 和 `showZoomControls` 的用法与 `PlanarTileViewer` 相同。可选 `fontFamily` 同样作用于状态与场景选择文字。

每组使用唯一的 ID。用 `defaultActiveSceneId` 设置默认组，或用
`activeSceneId` 和 `onActiveSceneIdChange` 控制选择。设置
`showScenePicker={false}` 可隐藏组件内的选择器。新组两张图都可绘制后才切换，
由 `onSceneReady(id)` 通知显示成功。加载失败时触发
`onSceneError({ sceneId, side, error })`，并提供重试。

[打开 Playground 平面图片对比示例](https://www.pano-view.com/planar-compare)。

## 导出组件

### 查看器

- [`PanoViewer`](#panoviewer) — 画布容器、相机、默认控件与命令式视图 API
- [`Sphere`](#sphere) — 单张 2:1 等距圆柱图像
- [`SphereTile`](#球面多分辨率瓦片) — 多分辨率等距圆柱瓦片
- [`PanoVideo`](#panovideo) — 全景球面上的 2:1 等距圆柱视频
- [`Tile`](#tile) — krpano 风格多分辨率立方体瓦片
- [`Scenes`](#scenes) — 支持受控与非受控模式的多场景切换
- [`BackgroundAudio`](#backgroundaudio) — 全部场景共用、或按场景切换的背景声
- [`PanoFilter`](#panofilter) — 对全景源应用色彩与艺术滤镜

### 控件

- [`MouseControls`](#mousecontrols) — 拖拽环视与滚轮缩放
- [`TouchControls`](#touchcontrols) — 单指拖拽与双指缩放
- [`KeyboardControls`](#keyboardcontrols) — 方向键环视、FOV 与场景切换
- [`AutoRotate`](#autorotate) — 自动偏航旋转
- [`Gyro`](#gyro) — 可选的设备方向控制
- [`WebVR`](#webvr) — 优先 WebXR 的沉浸式 VR，MobileVR 作为回退

### 事件与界面元素

- [`PanoEvents`](#panoevents) — 查看器级生命周期与交互回调
- [`PanoOverlay`](#dom-overlay-与弹窗) — 查看器平面上的 DOM 包裹，全屏时仍可见
- [`PanoContextMenu`](#panocontextmenu) — 右键重置 / 全屏菜单
- [`PanoSceneMenu`](#panoscenemenu) — 供 `PanoOverlay` 使用的可滚动缩略图场景菜单
- [`PanoSceneLoadProgress`](#场景加载进度) — 供 `PanoOverlay` 使用的加载指示器
- [`PanoPerformanceMonitor`](#性能监视器) — 供 `PanoOverlay` 使用的 FPS 与渲染统计
- [`PanoVideoControls`](#panovideo) — `PanoVideo` 的播放界面（默认挂载）

### 平面图

- [`PanoMap`](#平面图地图) — 平面图、场景点位，以及随水平角转动的扇形
- [`PanoMapOverlay`](#平面图地图) — 供 `PanoOverlay` 使用的停靠面板或对话框按钮

### 热点

- [`ImageHotspot`](#imagehotspot) — 球面位置上的图像纹理
- [`GraphicHotspot`](#graphichotspot) — 内置形状或 SVG
- [`SequenceHotspot`](#sequencehotspot) — 精灵图动画
- [`VideoHotspot`](#videohotspot) — HTML 视频纹理
- [`AudioHotspot`](#audiohotspot) — 球面位置上的定向声源
- [`TextHotspot`](#texthotspot) — 球面位置上的栅格化纯文本
- [`IframeHotspot`](#iframehotspot) — 球面位置上的嵌入文档叠加层
- [`CalloutHotspot`](#callouthotspot) — 带动画引线卡片的圆点标注
- [`PolygonHotspot`](#polygonhotspot) — 闭合球面区域
- [`PolylineHotspot`](#polylinehotspot) — 开放球面路径

### Hook 与辅助工具

- `usePanoViewer` — 将 viewer ref 封装成可复用的父组件侧命令
- `usePanoEvents` — 在自定义子组件内订阅查看器事件（[`PanoEvents`](#panoevents)）
- 坐标辅助函数 — `normalizePanoPosition`、`normalizePanoYaw`、`clampPanoPitch`、`panoPositionToVector3`、`vector3ToPanoPosition`（[全景坐标事件](#全景坐标事件)）
- `cycleSceneId` — 循环上一/下一场景 id（[`KeyboardControls`](#keyboardcontrols)）
- 右键菜单辅助 — `createPanoContextMenuPresets`、`composePanoContextMenuItems` 及相关 API（[`PanoContextMenu`](#panocontextmenu)）
- 多边形 / 折线校验 — `validatePolygonVertices`、`validatePolylineVertices`、`unwrapPolygonVertices`

## 全景课堂标注

在 `<PanoOverlay>` 中挂载 `<PanoAnnotations />`，并导入包的 `styles.css`。视图内工具栏支持文字、箭头、方框、圆圈和手绘。点击笔迹可修改颜色、线宽和透明度。右键点击标注可发起删除确认，右键点击空白处返回浏览。切回浏览后恢复全景控制，标注仍贴在原来的位置。每个场景的标注与历史保留到组件卸载。每个查看器挂载一个实例即可。

选择「文本」后点击场景，在透明的多行输入框内输入。按回车提交，Shift+回车换行，Esc 取消。选中文字后再点击框内或按回车可重编辑，字号、颜色和透明度可在工具栏调整。直接拖动文字框内或用方向键即可移动。各绘制工具共用新建标注的颜色，默认红色，可用 `defaultStroke.color` 设置初始颜色。输入框随内容增大，拖动右边缘或按 Shift 加左右方向键即可调整宽度，让文字自动换行。浏览时文字随场景位置移动，字号保持固定，编辑轮廓会隐藏。

```tsx
<PanoOverlay>
  <PanoAnnotations
    anchor={{ align: "bottom-left", inset: { left: 16, bottom: 56 } }}
    appearance={{ theme: "light", accent: "#096777" }}
    defaultCollapsed
    defaultStroke={{ color: "#40c8ff", width: 6, opacity: 0.85 }}
  />
</PanoOverlay>
```

- `anchor` 默认在左上角（`top-left`），四边各留 8 px。支持四角和每条边的中点，边距可以统一设置，也可以按边分别设置，单位为 CSS 像素。工具栏保持在查看器的可视区域内，修改锚点或边距会重新对齐，即使用户已经移动过工具栏。
- `appearance.theme` 默认是 `dark`，使用 `light` 可获得白色背景。`background`、`color` 和 `accent` 可分别覆盖面板背景色、前景色和交互强调色。
- `defaultCollapsed` 和 `defaultStroke` 在首次挂载时读取。默认展开，笔刷为 `#ff453a`、4 px、完全不透明。颜色使用 `#RRGGBB`，线宽可设为 1–16 px，不透明度可设为 `0.05`–`1`，步长为 `0.05`。

通过 `annotations` 和 `onAnnotationsChange` 可以在多个播放器之间共享已提交的场景标注。由宿主按场景保存快照，并为场景的编辑历史设置独立的 React key。观看端可传入同一份快照并设置 `toolbarVisible={false}`。如果宿主通过 `toolbarVisible` 控制工具栏，可给开关按钮加上 `data-pano-annotation-toggle`，以便关闭工具栏时取消文字草稿。

## DOM Overlay 与弹窗

普通 DOM 界面优先使用 `PanoOverlay`，位于 Three.js 渲染树之外，挂在全屏根节点内的查看器平面上，因此全屏时仍可见。把它作为 `PanoViewer` 的直接子节点（或包在其下的 Fragment 里），与场景内容并列。`renderOverlay` 仍可用，适合回调式挂载：

```tsx
<PanoViewer style={{ height: 560 }}>
  <Sphere src="/pano.jpg" />
  <PanoOverlay>
    <PanoSceneMenu items={items} activeId={id} onSelect={setId} />
    <button
      type="button"
      style={{ position: "absolute", right: 16, bottom: 16, pointerEvents: "auto" }}
      onClick={() => void viewer.toggleFullscreen()}
    >
      Fullscreen
    </button>
  </PanoOverlay>
</PanoViewer>
```

该层已是 `position: absolute; inset: 0; pointer-events: none`。子节点自行定位，可点击节点设置 `pointerEvents: "auto"`。同时使用时，`renderOverlay` 先渲染，其后按出现顺序渲染各个 `PanoOverlay`。`usePanoOverlay()` 必须在 `PanoOverlay`（或 `renderOverlay`）子树内调用，返回 `portalContainer`、`size`（viewer 宽高）、`visibleRect`（可见矩形）与 `isFullscreen`。`usePanoModal(open)` 在 `open === true` 时占用该 viewer 的模态锁（暂停输入与自动旋转、背景 inert、关闭右键菜单）；不负责焦点陷阱。`PanoOverlayPortalProvider` 接收必填的 `container` 与 `children`，只替换后代读到的 `portalContainer`；`size` / `visibleRect` 仍是整个 viewer。字段含义、引用计数与第三方 Dialog 接线见独立的 **[弹窗使用与自定义样式指南](./docs/dialogs.zh-CN.md)**。可选 `/ui` 入口提供 `PanoDialog` 与组成组件。指南随 npm 包分发；在本仓库运行 `pnpm dev`，打开 `/overlays` 可体验示例。

### 默认弹窗

从[快速开始](./docs/dialogs.zh-CN.md#quick-start)接入，再[定制默认外观](./docs/dialogs.zh-CN.md#customize-the-default-appearance)。默认外观单独导入 `@ericchen1990/pano-view/ui/styles.css`，也可不导入。

多个热点使用[场景/热点到内容的完整映射示例](./docs/dialogs.zh-CN.md#choose-content-by-hotspot)：五份内容、一个共享弹窗、对应项目 JSON，以及场景内热点 ID 的处理。

### 组成组件与已有 Dialog 接入

自定义标题栏、内容区和底部操作使用[组成组件](./docs/dialogs.zh-CN.md#compose-a-different-layout)；已有 Dialog 使用本地 Portal 容器与 `usePanoModal(open)` [完成接入](./docs/dialogs.zh-CN.md#use-an-existing-dialog)。全屏功能放在 viewer 全局界面，不放入弹窗内容。

## PanoViewer

### 翻译内置控件

从 `@ericchen1990/pano-view` 导入 `PanoUiTranslationProvider` 并包裹查看器，即可翻译内置控件的标签。传给 `translate` 的函数接收默认英文文案，返回对应译文。没有译文时返回原文，翻译时保留 `{viewer}` 等占位符。支持自定义标签或 `translate` 属性的控件可直接传入对应值。


### 渲染后端

`PanoViewer` 默认使用 `renderer="auto"`。浏览器可用时优先使用原生 WebGPU，
初始化失败或 GPU 设备丢失时回退到 WebGL。原生 WebGPU 支持滤镜（含清晰度调整）、
`PanoCompare`、全部 `Scenes` 转场预设，以及手机双目和桌面模拟 VR。

沉浸式 VR 在浏览器提供 `XRGPUBinding` 且能启动带 `webgpu` 特性的会话时使用
WebGPU，否则使用 WebGL。如果浏览器拒绝 `webgpu` 特性或原生绑定失败，
Viewer 会切换到 WebGL，并通过 `onDenied` 提示可以再次点击进入 VR。本次 Viewer 挂载期间会继续使用 WebGL。
切换后端会重建画布。重建前会保留当前场景、视角，以及全景视频、背景音和音视频热点的播放进度；若浏览器阻止自动继续，现有播放按钮会留在画面上。WebGL 上下文丢失后在原画布恢复，不把当前场景重置回初始视角。WebGPU 设备丢失只回退到 WebGL，本次挂载不会再回到 WebGPU。

原生 WebGPU XR 会话内，`Scenes` 在目标场景可绘制时直接切换，并报告
`preset: "none"`。Three.js r185 在原生 WebGPU XR 中关闭 MSAA 和 multiview，
其投影层也不应用 XR 帧缓冲超采样设置。沉浸式 WebGL 会话会保留配置的
`Scenes` 转场预设，并逐眼捕获快照。宿主使用自定义 GLSL 或调用 WebGL 专用
API 时，可设置 `renderer="webgl"`。WebGPU 路径关闭全帧色调映射以保留全景原始色彩。

```tsx
const viewer = usePanoViewer();

<PanoViewer ref={viewer.ref} renderer="auto" style={{ height: 480 }}>
  <Sphere src="/panorama.webp" previewUrl="/preview.webp" />
</PanoViewer>;

// 在交互处理或加载完成回调中读取当前后端。
const backend = viewer.getRendererBackend(); // "webgpu"、"webgl" 或 null
```

`PanoViewerHandle` 也提供 `getRendererBackend()`。该方法返回画布实际使用的后端，
画布 renderer 尚未就绪时返回 `null`。

`PanoViewer` 负责画布、透视相机与控件。为其容器指定明确尺寸，并在内部放置一个全景源。

公开 API 中的角度以度为单位。偏航（yaw）为正表示向右看，俯仰（pitch）为正表示向上看。

```tsx
import "@ericchen1990/pano-view/styles.css";
import {
  PanoViewer,
  Sphere,
  AutoRotate,
  usePanoViewer,
} from "@ericchen1990/pano-view";

export function ControlledExample() {
  const viewer = usePanoViewer();

  return (
    <>
      <button onClick={() => viewer.setView({ yaw: 90, fov: 55 })}>
        Look right
      </button>
      <button onClick={() => void viewer.lookTo({ yaw: -45, pitch: 8 })}>
        Animate left
      </button>
      <PanoViewer
        ref={viewer.ref}
        controls={{
          inertia: true,
          rotateDamping: 14,
          zoomDamping: 16,
        }}
        initialView={{ yaw: 0, pitch: 0, fov: 75 }}
        minFov={30}
        maxFov={100}
        onViewChange={(view) => console.log(view)}
        style={{ height: 560 }}
      >
        <AutoRotate enabled speed={18} acceleration={18} startDelay={1_000} />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

句柄通过单个 `ref` 提供视图、全屏、场景、VR、视频与背景音乐控制，供宿主构建自定义界面：

**视图** — `getView`、`setView`、`reset`、`lookTo`、`moveTo`、`zoomTo`、`lookToHotspot`。

`setView` 与 `reset` 仍立即生效。导航方法返回
`Promise<{ status: "completed" | "cancelled" | "not-found" }>`；新的导航或用户操作会取消前一个导航。未传 `duration` 时，运行时按角距离与 FOV
估算时长，避免窄 FOV 下转动过快；显式传入 `duration`（含 `0`）可覆盖。默认从静止平滑加速到
巡航速度，再在停止前平滑减速，yaw 沿最短路径变化。`speed` 默认 `0.8` 视口高度/秒。`acceleration` 默认 `1.2`、`deceleration`
默认 `0.8`（视口高度/秒²）；`0` 表示跳过对应的加速或减速。传入
`easing: "linear"` 或 `"easeInOutCubic"` 可改用固定曲线。`lookTo` 与 `lookToHotspot`
未传 `fov` 时保持当前 FOV。单次调用的 `speed` 表示峰值视口高度/秒；`flyOut`
会在长距离窄 FOV 转动中途临时拉远，拉远幅度限制在边缘拉伸约 1.3 倍、水平 FOV 不超过
120°，避免明显畸变。系统开启 `prefers-reduced-motion: reduce`
且未传 `duration` 时直接跳到目标。

```tsx
const result = await viewer.lookToHotspot("visitor-guide", { fov: 55, speed: 1.2 });

if (result.status === "not-found") {
  // 该热点尚未挂载在这个 PanoViewer 中。
}

await viewer.moveTo({ yaw: 170, pitch: 0 }, { shortestPath: false, flyOut: true });
await viewer.zoomTo(48, { duration: 400, easing: "linear" });
```

所有已挂载热点都可作为目标，包括使用球面中心点的多边形与折线。每个 viewer 内的热点 `id` 必须唯一。

**全屏** — `enterFullscreen`、`exitFullscreen`、`toggleFullscreen`、`isFullscreen`。

**场景**（需 `<Scenes />`）— `setScene(id)`、`nextScene`、`previousScene`、`getActiveSceneId`、`getSceneIds`、`isSceneTransitioning`。`Scenes` 支持 `defaultActiveSceneId`（非受控）或 `activeSceneId`（受控）。受控模式下命令式调用会触发 `onActiveSceneIdChange`。

**WebVR**（需 `<WebVR />`）— `enterVR`、`exitVR`、`toggleVR`、`isVRAvailable`、`isVREnabled`、`getVRMode`、`getVRState`、`subscribeVR`、`requestVRPermission`。用 `subscribeVR` 配合 `useSyncExternalStore` 做响应式进入 / 退出按钮；内置 chrome 不再渲染「进入 VR」。

**视频**（需 `<PanoVideo />`）— `getVideo` 返回 `PanoVideoController`，`subscribeVideo` 订阅视频控制器与播放状态变更，另有快捷方法 `playVideo`、`pauseVideo`、`toggleVideo`、`seekVideo`、`setVideoVolume`、`setVideoMuted`、`toggleVideoMuted`。

**背景音乐**（需 `<BackgroundAudio />`）— `getBackgroundAudio` 返回 `BackgroundAudioController`，`subscribeBackgroundAudio` 订阅背景音频控制器与播放状态变更，另有快捷方法 `playBackgroundAudio`、`pauseBackgroundAudio`、`toggleBackgroundAudio`、`setBackgroundAudioVolume`、`setBackgroundAudioMuted`、`toggleBackgroundAudioMuted`。`BackgroundAudio` 支持 `playing`（受控）或 `defaultPlaying`（非受控）。

### 属性

- `initialView` — 省略时 yaw `0`、pitch `0`、fov `75`。只填部分字段时其余用上述默认值。
- `littlePlanetIntro` — 可选的首景镜头开场，默认关闭。详见[小行星开场](#小行星开场)。
- `navigation` — 命令式 `lookTo` / `moveTo` / `zoomTo` / `lookToHotspot` 在省略 `duration` 时的默认值：`speed`（峰值视口高度/秒，默认 `0.8`）、`acceleration` / `deceleration`（视口高度/秒²，默认 `1.2` / `0.8`）、`minDuration` / `maxDuration`（默认 `300` / `5000` 毫秒）、`easing`、`flyOut`（默认 `false`）。单次调用的同名选项会覆盖这些默认值。
- `minFov` / `maxFov` — 默认 `30` / `100`。未单独配置 `viewLimits.fov` 时作为 FOV 上下限。
- `viewLimits` — 相机中心的 yaw / pitch / fov 范围；场景级限制会覆盖对应轴。详见[相机中心范围](#相机中心范围)。
- `resizeFov` — 容器宽高比变化时保持的视角。默认 `"vertical"`，保持垂直视角。`"horizontal"` 尽量保持左右可见范围。`"long-edge"` 保持容器较长一边的视角，适合横竖屏切换。`initialView.fov`、`getView()`、导航、事件和 FOV 限制仍使用垂直角度。只作用于普通透视投影；VR、建筑投影和鱼眼沿用原来的垂直视角。
- `dpr` — 画布像素比。省略时，普通全景会按设备像素比和画布面积选择静止时的目标，最高为 3。视角持续移动且掉帧时，短暂尝试降低 0.25，帧时间改善后才保留这一档。视角稳定后恢复目标。显式传入数值或区间会关闭性能自适应。VR 使用配置值。瓦片层级同时受画布分辨率和纹理预算影响。 绘制缓冲区至少达到 4K 像素量时，持续拖动且触及常规运动下限，可以用较小步幅试探低于 1 的档位。自动旋转保持静止分辨率目标。
- `frameloop` — 支持 `"always"`（默认）和 `"demand"`。见[如何选择帧循环模式](#如何选择帧循环模式)。
- `controls` — `false` 关掉全部用户输入。对象可配置共享项与 `mouse` / `touch` / `keyboard` 通道；通道细节见[鼠标、触控与键盘控件](#鼠标触控与键盘控件)。共享项中：`enabled` 默认 `true`，`inertia` 默认 `true`，`invert` 默认 `false`，`bouncingLimits` 默认 `false`，`frictionStop` 默认 `0.01`，`rotateSpeed` 默认 `0.35`，`zoomSpeed` 默认 `0.08`，`rotateDamping` / `zoomDamping` 默认 `14` / `16`。`fovSpeed` 省略时不额外限速；滚轮每次请求的 FOV 变化限制在 `±fovSpeed`，键盘按键按「度/秒 × 帧时间」再与 `fovSpeed` 比较。
- `cursors` — `true` / 省略使用 grab / grabbing / pointer / move；`false` 不改画布光标；对象可覆盖四个状态。
- `contextMenu` — `true` / 省略挂载「重置视图 + 全屏」；`false` 不挂默认菜单；对象可改外观或 `items` / `prepend` / `append`。详见 [PanoContextMenu](#panocontextmenu)。
- `mediaActivation` — 有播放意图的子组件时默认开启；`false` 关闭自动激活。
- `renderOverlay` — 可选的回调式 DOM UI，在画布外、全屏内渲染；回调收到 `portalContainer`、`size`、`visibleRect`、`isFullscreen`。优先用子组件 `<PanoOverlay>`。
- `onViewChange` — 参数为 `{ yaw, pitch, fov }`（度）。
- `onPanoramaClick` / `onPanoramaDoubleClick` / `onPanoramaPointerMove` — 参数为全景指针事件：`position`（yaw / pitch）、`nativeEvent`、`button`、`buttons`、`clientX`、`clientY`，以及可选的 `pointerId`。
- `onPanoramaDrop` — 在全景画布上放下时返回 `{ position, nativeEvent }`。在 `onDragOver` 中对接受的拖放类型调用 `preventDefault()`，再通过原生事件的 `dataTransfer` 读取数据。
- 其余标准 `div` 属性（如 `className`、`style`、`id`）可原样传入；类型已去掉冲突的 `onChange` 与 `contextMenu`。

### 如何选择帧循环模式

根据用户停下操作后，画布是否还需要更新来选。`frameloop` 是 `PanoViewer` 的属性，同一个查看器中的场景共用这个设置。

| Playground 选项 | 适合的场景 |
| --- | --- |
| **持续渲染（Always render）**，`frameloop="always"`，默认 | 适合用户不操作时也要持续更新的画面，例如循环播放的 360° 视频、持续自动旋转，或自定义 Three.js 动画。查看器在空闲时也会每帧绘制。混合多种内容的导览，如果不确定各动画如何请求新帧，保留默认值。 |
| **按需渲染（On demand）**，`frameloop="demand"` | 适合大部分时间画面静止的内容，例如全景照片或带静态热点的瓦片导览。画面稳定后可以暂停绘制，内置拖拽、镜头移动或场景切换会请求新帧。空闲时间越长，越有机会减少渲染开销和耗电。 |

在按需模式下，浏览器每呈现一帧新的可见全景视频，查看器就会请求绘制。缺少视频帧回调的浏览器会在播放时持续绘制。`AutoRotate`、`PanoWeather` 等持续效果仍可独立请求新帧。自定义 React Three Fiber 代码在画布空闲时直接修改相机、材质或对象，需要调用 `invalidate()` 请求新帧，动画运行期间也要继续请求。`useFrame` 回调只会在已有帧被调度时执行。如果自定义动画停住，拖动全景后才更新，可保留 `"always"`，也可让动画主动请求新帧。

WebVR / XR、Spatial UI 或 Compare 激活时，查看器会使用 `"always"`，即使传入的是 `"demand"`。

### 小行星开场

传入 `littlePlanetIntro` 启用默认动画，也可传入 `PanoLittlePlanetIntroOptions` 对象调整各项参数。

```tsx
<PanoViewer littlePlanetIntro={{ duration: 2200, yawRotation: -120, planetScale: 1.25 }}>
  <Sphere src="/panorama.webp" previewUrl="/preview.webp" />
</PanoViewer>
```

| 参数 | 默认值 | 用途 |
| --- | --- | --- |
| `holdDuration` | `500` | 开场画面停留时间，单位为毫秒 |
| `duration` | `3000` | 过渡时间，单位为毫秒。设为 `0` 时，停留结束后直接进入透视视图 |
| `easing` | `"easeOutQuad"` | 也支持 `"easeInOutCubic"` 和 `"linear"` |
| `yawRotation` | `180` | 开场到落点的旋转角度，范围 −360° 至 360°。正值沿 yaw 增大的方向旋转 |
| `startPitch` | `-90` | 起始俯仰角，范围 −90° 至 90°。−90° 为正下方 |
| `planetScale` | `1` | 开场的小行星大小倍率，范围 0.5 至 2 |

每次挂载只播放一次。完整全景、360° 预览或完整基础瓦片层可绘制时开始，
结束时落到首景配置的透视视角。WebGPU 和 WebGL 都支持 `Sphere`、`Tile`、`SphereTile`，
包括 `Scenes` 与 `ProjectScenes` 的首景。使用 `PanoCompare` 时，首组全景就绪后两侧同步播放开场。
开场会短暂等待原图或完整的基础瓦片层，细节加载较慢时可使用已就绪的预览图。
开场期间忽略视角操作，动画播放完毕后恢复控制。开场期间调用视角导航方法会返回 `cancelled`，
`setView` 和 `reset` 在动画播放期间不会改变视角。系统减少动态效果、视频和 VR 直接使用普通视图。重新挂载播放器即可重播。

### 移动端媒体激活

默认情况下，只要子组件带有初始播放意图（`PanoVideo autoPlay`、播放中的 `BackgroundAudio`、`VideoHotspot` 或 `AudioHotspot`），查看器会在浏览器需要用户手势时于首次交互静默解锁有声播放；若自动播放策略已允许，则立即激活。静音视频仍会内联预览；激活在同一用户手势内恢复 Web Audio，再把播放选择交给宿主，避免视频、BGM 与定点声同时出声。传 `mediaActivation={false}` 可保留 2.x 的无自动激活行为。

```tsx
<PanoViewer
  mediaActivation={{
    onActivate: (media) => {
      // 不要 await；必须在这次点击的同步调用栈内启动有声媒体。
      void media.playVideo({ unmute: true });
    },
  }}
  style={{ height: "min(560px, 68dvh)" }}
>
  <PanoVideo autoPlay src="/tour.mp4" />
</PanoViewer>
```

`onActivate` 的 `media` 提供 `resumeAudio()`、`playVideo({ unmute })` 和 `playBackgroundAudio()`。背景音乐若使用受控 `playing`，仍由宿主在回调内更新该状态；`viewer.activateMedia()` 可供自定义控件复用同一流程。

依赖未挂载子组件的方法（如无 `<WebVR />` 时调 `enterVR`）不会执行相应操作；返回值按方法约定为 `false`、`undefined`、`null` 或对应的 Promise。

### 全屏

```tsx
import { PanoViewer, Sphere, usePanoViewer } from "@ericchen1990/pano-view";

function FullscreenExample() {
  const viewer = usePanoViewer();

  return (
    <>
      <button onClick={() => void viewer.enterFullscreen()}>进入全屏</button>
      <button onClick={() => void viewer.exitFullscreen()}>退出全屏</button>
      <button onClick={() => console.log(viewer.isFullscreen())}>是否全屏？</button>
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

在不支持元素全屏的 iPhone 浏览器中，`enterFullscreen()` 会让查看器铺满可视视口，并允许用户在横屏时上滑收起浏览器工具栏。移动浏览器无法进入原生全屏时，MobileVR 也使用这个回退。在 iPhone 顶层页面，VR 回退期间会临时启用 `viewport-fit=cover`，让全景画面延伸到屏幕两侧。在顶层页面按提示上滑。如果工具栏仍然可见，可以选择「继续观看」使用全景手势。工具栏由浏览器控制，嵌入的查看器无法滚动宿主页面。宿主页面可用以下标签让 VR 之外的页面也覆盖屏幕边缘。

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

### 截图

通过 `PanoViewerHandle` 或 `usePanoViewer()` 返回的对象调用
`captureScreenshot(options?)`。截图保留当前的视角和缩放，返回
`Promise<Blob>`，宿主可以预览、使用自定义文件名下载，或将 Blob 交给后续流程。

| 参数 | 默认值 | 用法 |
| --- | --- | --- |
| `mode` | `"panorama"` | 只截全景，保留滤镜和场景效果。`"hotspots"` 加入可见热点本体、标题和提示。`"viewer"` 还包含 Viewer 内的界面，例如控件、地图和挂载在 `PanoOverlay` 中的弹窗。 |
| `format` | `"png"` | `"png"` 保留透明度。`"jpeg"` 将透明像素合成到黑色背景。Blob 的 MIME 类型为 `image/png` 或 `image/jpeg`。 |
| `outputWidth` | 画布实际像素宽度 | 正整数，以物理像素为单位。截图等比缩放，宽度受此值和源画布限制，单边最多 4096 像素，总计最多 8,294,400 像素。 |
| `quality` | `95` | JPEG 压缩质量，接受 `1–100` 的整数。PNG 忽略此值。 |
| `feedback` | `{ sound: true, focus: "none" }` | 浏览器允许时播放快门声。`sound: false` 静音。`focus: "reticle"` 显示固定的四角标记和中心十字，锁焦时亮绿。`"lens"` 让整幅全景轻微失焦一次，再平滑回到清晰，Viewer 控件保持清晰。`"both"` 同时显示两种效果。`"none"` 关闭对焦动画，传入 `feedback: false` 同时关闭声音和动画。对焦结束后才取帧，动画遵循系统减少动态效果偏好。 |

```ts
await viewer.captureScreenshot(); // 纯全景 PNG，使用默认快门声
await viewer.captureScreenshot({ mode: "hotspots", feedback: false });
await viewer.captureScreenshot({
  mode: "viewer",
  format: "jpeg",
  outputWidth: 1280,
  quality: 85,
  feedback: { sound: true, focus: "lens" },
});
```

自定义截图按钮可订阅 `subscribeSceneLoadProgress()` 并读取
`getSceneLoadProgress()`，在首帧可绘制后启用。直接在点击事件中调用，
便于浏览器授权播放快门声。音频不可用时，图片仍会生成。以下示例通过
对象 URL 预览和下载，在替换图片、关闭预览或卸载时释放 URL。

快门声随包分发，取自 A Clock in the Kingdom 录制的 Olympus E-1 快门声，
使用 themightyglider 的 CC0 版本裁剪而成。[原始录音](https://archive.org/details/CameraShutterSound) · [CC0 剪辑](https://opengameart.org/content/camera)

```jsx
import { useEffect, useState, useSyncExternalStore } from "react";
import { PanoViewer, Sphere, usePanoViewer } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function ScreenshotExample() {
  const viewer = usePanoViewer();
  const progress = useSyncExternalStore(
    viewer.subscribeSceneLoadProgress,
    viewer.getSceneLoadProgress,
    viewer.getSceneLoadProgress,
  );
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    if (image) URL.revokeObjectURL(image.url);
  }, [image]);

  async function capture() {
    setBusy(true);
    setError("");
    try {
      const blob = await viewer.captureScreenshot({ feedback: { focus: "reticle" } });
      setImage({
        url: URL.createObjectURL(blob),
        filename: blob.type === "image/jpeg" ? "main-hall.jpg" : "main-hall.png",
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Screenshot failed.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" onClick={capture} disabled={busy || progress.status !== "ready"}>
      Take screenshot
    </button>
    {error && <p role="alert">{error}</p>}
    <PanoViewer ref={viewer.ref} style={{ height: 480 }}>
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
    {image && <>
      <img src={image.url} alt="Screenshot preview" style={{ maxWidth: "100%" }} />
      <a href={image.url} download={image.filename}>Download image</a>
      <button type="button" onClick={() => setImage(null)}>Close preview</button>
    </>}
  </>;
}
```

普通布局与 Viewer 全屏均可截取。要在全屏时操作，将截图与预览按钮放进
`PanoOverlay`。界面模式的取景范围为 Viewer 根节点。浏览器无法读取跨域 iframe
时保留空白占位。远程图片、字体等资源须允许浏览器读取后才能合成。

每个 Viewer 同时处理一个截图请求。遇到 `InvalidStateError`，可等首帧就绪、
场景切换完成或上一次截图结束后再试。VR 会返回 `NotSupportedError`。
中止或超时分别返回 `AbortError` 或 `TimeoutError`。可在 Playground 的
`/screenshot` 页面试用三种模式、导出设置和拍摄反馈。

### 命令式切换场景

使用 `usePanoViewer()` 可将父组件侧命令缩短为 `viewer.setScene("roof")`。当宿主 UI 需要响应式显示当前场景 id 时，仍建议继续使用受控 `activeSceneId`。若使用非受控模式，`defaultActiveSceneId` 依然允许命令式调用直接更新内部状态。

```tsx
import { useState } from "react";
import {
  PanoViewer,
  Scenes,
  usePanoViewer,
  type Scene,
} from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  { id: "lobby", type: "sphere", src: "/lobby.webp", previewUrl: "/lobby-preview.webp" },
  { id: "roof",  type: "sphere", src: "/roof.webp",  previewUrl: "/roof-preview.webp" },
];

function SceneExample() {
  const viewer = usePanoViewer();
  const [activeSceneId, setActiveSceneId] = useState("lobby");

  return (
    <>
      <button onClick={() => setActiveSceneId("roof")}>去天台</button>
      <button onClick={() => viewer.nextScene()}>下一场景</button>
      <button onClick={() => viewer.previousScene()}>上一场景</button>
      <button onClick={() => viewer.setScene("roof")}>通过 hook 跳转</button>
      <p>当前: {activeSceneId}</p>
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <Scenes
          activeSceneId={activeSceneId}
          onActiveSceneIdChange={setActiveSceneId}
          scenes={scenes}
          transition="dissolve"
        />
      </PanoViewer>
    </>
  );
}
```

### WebVR

`enterVR` 与 `requestVRPermission` 须在用户手势中调用。通过 `getVRState` /
`subscribeVR` 由宿主 UI 驱动进入；会话 chrome 只显示退出 VR 与 MobileVR 设置
（空闲数秒后淡出）。

```tsx
import { useSyncExternalStore } from "react";
import { PanoViewer, Sphere, WebVR, usePanoViewer } from "@ericchen1990/pano-view";

function VRExample() {
  const viewer = usePanoViewer();
  const vr = useSyncExternalStore(
    viewer.subscribeVR,
    viewer.getVRState,
    viewer.getVRState,
  );

  return (
    <>
      <button
        disabled={!vr.available}
        onClick={() => void (vr.enabled ? viewer.exitVR() : viewer.enterVR())}
      >
        {vr.enabled ? "退出 VR" : "进入 VR"}
      </button>
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <WebVR />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

### 自定义视频控件

将 `PanoVideo` 的 `controls` 设为 `false`，通过 `usePanoViewer()` 驱动播放。配合 `useSyncExternalStore` 使用 `subscribeVideo` 获取响应式快照。

```tsx
import { useSyncExternalStore } from "react";
import {
  PanoViewer,
  PanoVideo,
  usePanoViewer,
} from "@ericchen1990/pano-view";

function VideoExample() {
  const viewer = usePanoViewer();

  const snapshot = useSyncExternalStore(
    viewer.subscribeVideo,
    () => viewer.getVideo()?.getSnapshot() ?? null,
    () => null,
  );

  return (
    <>
      <button onClick={() => void viewer.toggleVideo()}>
        {snapshot?.playing ? "暂停" : "播放"}
      </button>
      <button onClick={() => viewer.toggleVideoMuted()}>
        {snapshot?.muted ? "取消静音" : "静音"}
      </button>
      {snapshot && (
        <input
          type="range"
          min={0}
          max={snapshot.duration}
          value={snapshot.currentTime}
          onChange={(e) => viewer.seekVideo(Number(e.target.value))}
        />
      )}
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <PanoVideo controls={false} src="/tour.mp4" />
      </PanoViewer>
    </>
  );
}
```

### 自定义背景音乐控件

`BackgroundAudio` 支持非受控模式 — 省略 `playing`，改用 `defaultPlaying`。通过 `usePanoViewer()` 驱动。

```tsx
import { useSyncExternalStore } from "react";
import {
  PanoViewer,
  Sphere,
  BackgroundAudio,
  usePanoViewer,
} from "@ericchen1990/pano-view";

function BGMExample() {
  const viewer = usePanoViewer();

  const snapshot = useSyncExternalStore(
    viewer.subscribeBackgroundAudio,
    () => viewer.getBackgroundAudio()?.getSnapshot() ?? null,
    () => null,
  );

  return (
    <>
      <button onClick={() => viewer.toggleBackgroundAudio()}>
        {snapshot?.playing ? "暂停 BGM" : "播放 BGM"}
      </button>
      <button onClick={() => viewer.toggleBackgroundAudioMuted()}>
        {snapshot?.muted ? "取消静音" : "静音"}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={snapshot?.volume ?? 1}
        onChange={(e) => viewer.setBackgroundAudioVolume(Number(e.target.value))}
      />
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <BackgroundAudio defaultPlaying src="/bgm.mp3" />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

### 综合示例

```tsx
import {
  PanoViewer,
  Scenes,
  WebVR,
  PanoVideo,
  BackgroundAudio,
  usePanoViewer,
} from "@ericchen1990/pano-view";

function TourPlayer() {
  const viewer = usePanoViewer();

  return (
    <>
      <nav>
        <button onClick={() => viewer.previousScene()}>← 上一场景</button>
        <button onClick={() => viewer.nextScene()}>下一场景 →</button>
        <button onClick={() => void viewer.toggleFullscreen()}>全屏</button>
        <button onClick={() => void viewer.enterVR()}>进入 VR</button>
        <button onClick={() => viewer.toggleBackgroundAudio()}>BGM</button>
      </nav>
      <PanoViewer ref={viewer.ref} style={{ height: "100vh" }}>
        <WebVR />
        <BackgroundAudio defaultPlaying src="/bgm.mp3" />
        <Scenes defaultActiveSceneId="lobby" scenes={scenes} transition="dissolve" />
      </PanoViewer>
    </>
  );
}
```

两个已废弃的自动旋转方法（`startAutoRotate`、`stopAutoRotate`）继续保留以兼容。鼠标、触控与键盘输入默认启用 — 普通浏览无需再渲染控件组件。仅当需要覆盖属性时渲染 `MouseControls`、`TouchControls` 或 `KeyboardControls`（子组件会替换该通道的默认实例）。通过 `controls` 调节共享行为（`inertia`、`invert`、`bouncingLimits`、`fovSpeed`、`frictionStop`、`rotateDamping`、`zoomDamping`，以及顶层的 `rotateSpeed` / `zoomSpeed`）。将 `controls.mouse` / `touch` / `keyboard` 设为 `false` 可关闭某通道，或传入选项对象（含 `enabled`）在不挂载子组件的情况下覆盖默认值。自动旋转在渲染 `AutoRotate` 之前处于关闭状态。默认右键菜单（重置视图 / 进入全屏）也会挂载 — 见 [`PanoContextMenu`](#panocontextmenu)。

鼠标、笔和单指拖拽会锚定按下的全景点。匀速拖动时使用约 10 毫秒的跟随平滑，松手时对齐抓取点。快甩后沿最后一段有效方向滑行，慢拖或停顿后松手几乎立即停止。播放器根据当前投影调整旋转速度，让同样的甩动在不同视角下滑过相近的屏幕距离。视角边界和极点附近可能限制跟随。`rotateSpeed` 默认 `0.35`，表示 1:1 跟随。其他值按比例调整指针位移，`0` 禁止旋转，`invert` 反转方向。旋转滑行中再次按下鼠标，画面会在最多 96 毫秒内平滑减速。再次按下后，鼠标移动不足 1.5 个 CSS 像素时视为抖动。继续同向拖动时，画面会保留余速，等鼠标跟上后平滑接管。改变方向时立即接管。短距离快甩鼠标也会保留短暂惯性。手指或触控笔按下时，画面立即停住。

滚轮和双指捏合围绕画面中心按相对放大倍率缩放。离散滚轮保留短缓动，连续滚轮输入和双指捏合更跟手。滚轮缩放会停住旋转惯性，反向缩放会取消旧方向尚未完成的缩放。设置 `zoomDamping` 可统一指定缩放跟随速度。`rotateDamping` 控制非锚定旋转的目标跟随速度。两者单位为每秒，默认分别为 `16` 和 `14`（连续滚轮输入和捏合默认跟随更快），`0` 表示该轴立即跟随目标。命令式 `setView()` 和 `reset()` 仍即时生效。

全景图片和 `PanoVideo` 都通过 `PanoViewer` 的 `controls` 配置。`inertiaStrength` 和 `inertiaDamping` 调节拖拽松手后的旋转，`zoomInertiaStrength` 和 `zoomInertiaDamping` 调节滚轮停止或捏合松手后的缩放。两种惯性强度都为 `0` 到 `3` 倍，默认 `1`，设为 `0` 可关闭对应手势的滑行。减速阻尼的范围是每秒 `1` 到 `32`，旋转默认 `8`，滚轮缩放默认 `6`，捏合缩放默认 `12`。数值越大停得越快。有限值会限制在对应范围内，非有限值使用默认值。`inertia: false` 同时关闭两种滑行。`zoomDamping` 单独控制相机跟随目标 FOV 的速度。

画布光标默认为 `grab`，鼠标拖拽时为 `grabbing`，悬停在可交互热点上为 `pointer`，拖拽热点时为 `move`。可通过 `cursors`（`default`、`dragging`、`hotspot`、`hotspotDragging`）覆盖，或传 `cursors={false}` 保持画布光标不变。热点可设置 `cursor`，仅替换该热点的悬停光标。

```tsx
<PanoViewer
  cursors={{ default: "grab", dragging: "grabbing", hotspot: "pointer" }}
  style={{ height: 560 }}
>
  <ImageHotspot
    id="door"
    cursor="zoom-in"
    position={{ yaw: 24, pitch: -6 }}
    src="/hotspots/door.webp"
  />
</PanoViewer>
```

## 局部全景与投影

`coverage` 用全幅宽高、裁切宽高和左上角，把一张不完整的等距圆柱图放到整球上。缺少像素的方向显示背景，也不会响应全景拾取。完整 2:1 图不需要这个字段。

带 GPano XMP 的 JPEG 可在 `Sphere` 上设置 `gpano="jpeg"`。显式 `coverage` 优先。姿态会映射为已有的 `northYaw`、`levelCorrection` 和 `initialView`；水平初始视场通过当前视口换算，且不会覆盖已经设置的 `initialView.fov`。EXIF 方向不是 1 的局部图会被拒绝。

转换器把局部图写成 `type: "partialSphereTile"`。旧版查看器会拒绝该类型，而不会把它拉满整球。`parseConfig` 会把它还原成带 `coverage` 的 `sphereTile`。

`viewProjection` 可取 `perspective`、`architectural` 或 `fisheye`。建筑投影保持竖线直立，并在接近天顶和地底时减弱。鱼眼只改变观看投影。进入 WebXR 或手机分屏时使用设备自己的投影。`stereo` 支持左右或上下排列的双眼等距圆柱图和视频，普通屏幕用 `stereoPreview` 选择单眼。

原生 VR180 网格投影和相机运动轨不在当前支持范围内。可以播放已经展开成等距圆柱的 180° 立体素材。

## Sphere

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

### 属性

- `src` — 必填，完整 2:1 等距圆柱图像。
- `previewUrl` — 必填，加载期间显示的低分辨率 2:1 预览。
- `yawOffset` — 水平旋转，单位为度，默认 `0`。源图前向与查看器 yaw `0` 不一致时设置。
- `visible` — 默认 `true`。`false` 时保持挂载并预加载，但不绘制到球面。
- `onReady` — 首个可绘制纹理（预览或 `src`）就绪时触发一次。
- `onLoad` — `src` 纹理加载完成，参数为 Three.js `Texture`。
- `onError` — `src` 加载失败。
- `onPreviewError` — 预览加载失败；`src` 仍会继续加载。

## PanoVideo

`PanoVideo` 将 2:1 等距圆柱视频映射到与 `Sphere` 相同的内表面球体上。可传单个 `src`，或传含多档质量的 `variants`，以便浏览器选择 mp4 / webm，且控制栏可切换分辨率。切换质量时保留当前时间与播放/暂停状态。

页面隐藏时，查看器暂停全景视频、视频热点和内置弹窗的音视频。返回页面后，查看器仅尝试恢复隐藏前正在播放且仍有效的媒体。浏览器可能要求再次交互才能恢复。旧场景退出时释放其媒体，关闭或卸载查看器时也会释放背景音轨。

默认播放栏挂载在查看器叠加层上，包含播放／暂停、进度、时间、音量、倍速、画质、字幕、VR 与全屏。查看器挂载 `WebVR` 且可进入 VR 时，会显示头显图标。当浏览器允许 `HTMLMediaElement.volume` 时，音量使用垂直滑块，iOS Safari 则提供静音按钮。字幕菜单提供字号与背景不透明度设置。查看器较窄时，倍速、画质与字幕会收入「更多」菜单。

传 `controls={false}` 可隐藏整条播放栏。传入对象可同时配置按钮和外观。所有可用按钮默认启用，可在 `controls.buttons` 中将 `play`、`volume`、`playbackRate`、`quality`、`captions`、`vr` 或 `fullscreen` 设为 `false`，同时隐藏它在「更多」中的入口。例如，`controls={{ buttons: { vr: false, fullscreen: false } }}` 会隐藏 VR 与全屏按钮。
也可将 `PanoVideoControls` 作为 `PanoViewer` 子组件以替换默认实例。

同时挂载 `WebVR` 时，按手柄握把键打开或关闭播放栏。凝视模式下，快速低头打开，抬头关闭。播放栏展开时固定在场景中。用扳机或凝视确认，可以播放、暂停、重播、定位进度、静音、开关字幕和切换字幕轨。字幕悬浮在视野下方，平滑跟随视线，并由 `captions` 控制。

VR 默认沿用普通模式的播放栏和字幕设置。用 `vr={{ controls: false }}` 仅隐藏 VR 播放栏，或用 `vr={{ captions: false }}` 仅隐藏 VR 字幕和字幕按钮。字段设为 `true` 时可单独在 VR 中启用对应功能。两种模式共用当前选择的字幕轨。

字幕使用 WebVTT `tracks`。视频元素以透明的 1×1 像素节点挂载在查看器内，字幕提示文本（cue）通过屏幕空间叠加层渲染。`captions={false}` 会隐藏叠加层与语言菜单；对象会与默认外观合并（`color`、`background`、`fontSize`、`fontFamily`、`textShadow`、`padding`、`borderRadius`、`maxWidth`、`bottom`）。这些值作为字幕初始外观；观众仍可在运行时通过默认控制栏菜单调整字幕大小与背景。

```tsx
"use client";

import { PanoViewer, PanoVideo } from "@ericchen1990/pano-view";

export function VideoExample() {
  return (
    <PanoViewer style={{ width: "100%", height: 560 }}>
      <PanoVideo
        defaultVariantId="1024"
        variants={[
          {
            id: "1024",
            label: "1024p",
            poster: "/video/1024-poster.jpg",
            sources: [
              { src: "/video/1024.mp4", type: "video/mp4" },
              { src: "/video/1024.webm", type: "video/webm" },
            ],
          },
          {
            id: "1920",
            label: "1920p",
            poster: "/video/1920-poster.jpg",
            sources: [
              { src: "/video/1920.mp4", type: "video/mp4" },
              { src: "/video/1920.webm", type: "video/webm" },
            ],
          },
        ]}
        tracks={[
          { src: "/video/en.vtt", srcLang: "en", label: "English", default: true },
          { src: "/video/zh.vtt", srcLang: "zh", label: "中文" },
        ]}
        captions={{ fontSize: 16, color: "#fff" }}
        muted
      />
    </PanoViewer>
  );
}
```

`muted` 默认为 `true`，以提高自动播放的兼容性；实际播放仍受浏览器策略约束。`playsInline` 也默认开启，并写入 `playsinline`、`webkit-playsinline` 以及 X5 的 `h5-page` 属性，向 iPhone Safari、微信、QQ 和 UC 请求页内播放；实际行为取决于浏览器及其版本。画中画和远程播放保持关闭，以便该元素持续作为球面纹理。元素会以 1×1 像素挂在查看器内。非静音播放可能需要用户手势；`play()` 被拒绝时 `onPlaybackStateChange` 会收到 `"blocked"`。非同源的远程视频与 VTT 文件应设置 `crossOrigin`（通常为 `"anonymous"`）。移动端请提供 H.264 + AAC 的 MP4 备选源、poster、CORS 与 Range 支持。

### 属性

- `src` — 单个视频文件或 HLS 清单；与 `variants` 二选一。
- `poster` — 封面图。多档时也可写在各 `variants[].poster`。
- `variants` / `defaultVariantId` — 多分辨率列表；找不到 `defaultVariantId` 时回退到第一项。切换档位保留当前时间与播放/暂停状态。
- `autoQuality` — 为同一视频、带 `width` 和 `height` 的 MP4 或 WebM 档位启用自动画质。从最低合格档起播，手机和平板的常规自动上限为 `2048 × 1080`。高档可用 `decoding: { bitrate, framerate }` 和带 codec 的源类型声明编码信息。通过设备解码检查及持续播放检测后，高性能移动设备或 WebXR 头显可以尝试更高档。可手动锁档，或通过 `controller.setAutoQuality?.()` 恢复自动。
- `fallbackVariantId` — 可选。在活动源因解码、格式支持或纹理尺寸错误无法继续时，尝试指定变体一次，并恢复可用的播放进度和播放状态。
- `tracks` — WebVTT 字幕轨。每项可含 `src`、`srcLang`、`label`、`default`、`id`（省略时用 `srcLang`）、`kind`（`"subtitles"` 或 `"captions"`，默认 `"subtitles"`）。
- `captions` — `true` / 省略显示默认字幕层；`false` 隐藏叠加层与语言菜单；对象与默认外观合并。默认外观：`color` `#ffffff`，`background` `rgba(0, 0, 0, 0.55)`，`fontSize` `16`，`fontFamily` Inter / system-ui，`fontWeight` `500`，`textShadow` `0 1px 2px rgba(0, 0, 0, 0.8)`，`padding` `"6px 10px"`，`borderRadius` `6`，`maxWidth` `"min(90%, max(80%, 28em), 48em)"`，`bottom` `72`，`lineHeight` `1.35`。屏幕字幕保留 WebVTT 的手动分行，过长的行会根据可用宽度和所选字幕轨语言自动换行。
- `controls` — `true` 或省略时挂载默认播放栏，`false` 隐藏播放栏。`PanoVideoControlsOptions` 对象支持 `buttons`，以及 `background`（默认 `rgba(16, 16, 16, 0.88)`）、`color`（`#f4f4f4`）、`accent`（`#75cbd3`）、`borderRadius`（`8`）、`fontSize`（`12`）、`fontFamily`（`Inter, ui-sans-serif, system-ui, sans-serif`）和 `padding`（`"8px 10px"`）外观字段。
- `clickToTogglePlayback` — 默认 `true`。在普通观看和全屏时，点击或轻触全景画面可切换播放与暂停。传 `false` 关闭此手势，也可在全景点击回调中调用 `nativeEvent.preventDefault()` 取消本次切换。
- `showCenterPlayButton` — 默认 `true`。在普通观看和全屏时，视频暂停、自动播放受阻或播完时，画面中央显示半透明播放按钮。传 `false` 隐藏。此按钮与 `clickToTogglePlayback` 均独立于 `controls`。
- `yawOffset` — 水平偏移，单位为度，默认 `0`。
- `loop` — 默认 `false`。
- `muted` — 默认 `true`。
- `volume` — 默认 `1`，范围 0–1。
- `autoPlay` — 默认 `false`。为 `true` 时会作为媒体激活的触发条件。
- `playsInline` — 默认 `true`。
- `preload` — `"none"` | `"metadata"` | `"auto"`，默认 `"metadata"`。
- `crossOrigin` — `""` | `"anonymous"` | `"use-credentials"`；原生 HLS 默认匿名。
- `playbackRates` — 倍速菜单列表，默认 `[0.5, 1, 1.25, 1.5, 2]`。
- `visible` — 默认 `true`；`false` 时预加载但不绘制。
- `onLoad` — 视频可播放时。
- `onError` — `{ source: "poster" | "video" | "track", error }`。
- `onPlaybackStateChange` — `"playing" | "paused" | "ended" | "blocked"`。
- `onEnded` — 播放到结尾（未循环时）。
- `onVariantChange` / `onTrackChange` — 当前档位 id，或当前字幕轨 id（无轨时为 `null`）。

### HLS 播放

传入多档 HLS 主清单，即可启用自动清晰度和手动选档。

```tsx
<PanoVideo src="/360/tour/master.m3u8" crossOrigin="anonymous" />
```

`PanoVideo` 在支持的浏览器中按需加载 hls.js，其余支持 HLS 的浏览器走原生播放。自动模式显示视频实际报告的分辨率。URL 无 `.m3u8` 后缀时，可在 `variants[].sources` 里指定 `type: "application/vnd.apple.mpegurl"`。跨域清单、分片、密钥需要 CORS 响应头。原生 HLS 默认使用匿名 CORS。

支持分片内嵌音轨、由 `EXT-X-MEDIA:TYPE=AUDIO` 关联的独立音轨和无音轨视频。独立的音视频地址由宿主在主清单内配对。原生模式下，依赖独立音轨等主清单信息的档位可通过 `variants` 传入各档完整可播的单档主清单。需要同时提供自动选档时，将原始多档主清单作为一个「自动」档位。

原生手动切换适用于时间轴对齐的点播档位。目标档缓冲期间继续播放当前档。有声交接可能需要再次点击，目标档超时则保留当前档。自定义控件可读 `getSnapshot().hlsQuality` 和 `qualitySwitch`，调用 `setHlsLevel?.(index)` 锁定发现的档位，或调用 `setHlsLevel?.("auto")` 返回自动。显式配置的档位仍使用 `setVariantId`。

## Tile

`Tile` 渲染六个朝内的立方体面，并仅加载当前视野附近的瓦片。省略 `urlTemplate` 时，相对于 `baseUrl` 的路径使用本包默认：

```text
tiles/%s/l%l/%v/l%l_%s_%h_%v.webp
```

展开为 `tiles/{face}/l{level}/{row}/l{level}_{face}_{col}_{row}.webp`。面为 `f`、`r`、`b`、`l`、`u`、`d`；行与列从 1 起计。

```tsx
import { PanoViewer, Tile } from "@ericchen1990/pano-view";

export function TileExample() {
  return (
    <PanoViewer style={{ width: "100%", height: 560 }}>
      <Tile
        baseUrl="https://cdn.example.com/panoramas/room"
        multires="512,500,1000,2000"
        previewUrl="previews/cube-vertical.webp"
      />
    </PanoViewer>
  );
}
```

krpano 立方体瓦片输出不遵循该默认。从 krpano XML 读取 `url`、`multires` 与预览路径（[`<cube>`](https://krpano.com/docu/xml/#image.cube)、[`<preview>`](https://krpano.com/docu/xml/#preview)）并传入。若这些值缺失或与磁盘文件不匹配，瓦片会解析到错误的立方体面、层级或行列，导致画面缺失或错位。

| krpano | `Tile` / `TileScene` 属性 |
|---|---|
| `<cube url>` | `urlTemplate` |
| `<cube multires>` | `multires` |
| `<preview url>` | `previewUrl` |
| `<preview striporder>` | `previewFaceOrder` |

`Sphere` 使用相同的 `<preview url>` → `previewUrl` 映射；该文件必须是 2:1 等距圆柱，而非立方体条带。

krpano 文档中的简写语法：

```xml
<preview url="preview.jpg" />
<image>
  <cube url="pano_%s_%l_%v_%h.jpg"
        multires="512,1024,2048,4096"
  />
</image>
```

对应为：

```tsx
<Tile
  baseUrl="/panoramas/room"
  urlTemplate="pano_%s_%l_%v_%h.jpg"
  multires="512,1024,2048,4096"
  previewUrl="preview.jpg"
/>
```

MAKE PANO (MULTIRES) 文件夹布局常为 `tiles/%s/l%l/%v/l%l_%s_%v_%h.jpg`，场景根目录有 `preview.jpg`。该文件名为 `%v_%h`（先行后列）。本包默认瓦片模板为 `%h_%v`（先列后行）。请复制 XML 中的值，不要假设两种约定一致。

`multires` 的第一个值为瓦片尺寸。其余值按 `l1`、`l2` 及更高层级的顺序，指定递增的立方体面边长。`previewUrl` 为必填。相对路径相对于 `baseUrl` 解析；根绝对路径与 `http(s)` URL 原样使用。典型的 krpano MAKE PANO (MULTIRES) 场景如下：

```tsx
<Tile
  baseUrl="/panoramas/room"
  urlTemplate="tiles/%s/l%l/%v/l%l_%s_%v_%h.jpg"
  multires="512,1000,2000"
  previewUrl="preview.jpg"
  previewFaceOrder={["l", "f", "r", "b", "u", "d"]}
/>
```

`previewFaceOrder` 必须按预览图从上到下的实际顺序列出六个面代码。默认顺序为 `l`、`f`、`r`、`b`、`u`、`d`。预览图为竖向 1×6 立方体条带。krpano 的 `thumb.jpg` 通常是独立缩略图，不能替代该预览条带。

快速旋转或缩放时，已加载瓦片保持可见；新进入视野的瓦片会使用其父级或预览作为局部回退。

对于非 krpano XML 的布局，可用占位符模板或解析器覆盖默认。模板与解析器均可提供相对于 `baseUrl` 的路径或绝对 URL：

```tsx
<Tile
  baseUrl="/panoramas/room"
  multires={{ tileSize: 512, levels: [500, 1000, 2000] }}
  previewUrl="previews/cube-vertical.webp"
  urlTemplate="assets/%s/%l/%v_%h.webp"
  resolveTileUrl={({ face, level, row, col }) =>
    `api/tile/${face}/${level}/${row}/${col}`
  }
/>
```

`resolveTileUrl` 优先于 `urlTemplate`。

对于 krpano 立方体瓦片模板，`%s` 为立方体面，`%l` 为多分辨率层级。水平瓦片索引支持等价的 `%h`、`%x`、`%u`、`%c` 占位符；垂直索引支持 `%v`、`%y`、`%w`、`%r`。在索引占位符前加零可填充：例如 `%0h` 为两位水平索引，`%00v` 为三位垂直索引。立体 `%t` 与帧 `%f` 占位符不适用于表示单一非立体立方体全景的 `Tile`。

### 属性

- `baseUrl` / `multires` / `previewUrl` — 必填。`multires` 可为字符串或 `{ tileSize, levels }`。
- `previewFaceOrder` — 默认 `["l", "f", "r", "b", "u", "d"]`，须恰好六个面。
- `urlTemplate` — 省略时用本包默认路径；`resolveTileUrl` 优先于模板。
- `maxTextureMemoryMb` — 独立 `Tile` 的标准纹理预算为 128 MiB，默认会参考设备能力。指定该属性可固定预算。
- `maxConcurrentLoads` — 独立 `Tile` 的标准初始并发为 8，省流量模式和持续的帧耗时压力可降低并发。指定该属性可固定并发。
- `retryCount` — 首次失败后的重试次数，默认 `1`。
- `loadMode` — `"full"`（默认）、`"preview"` 或 `"base"`。
- `visible` — 默认 `true`；`false` 时仅预加载。
- `onReady` — 预览图可绘制时触发（预览失败时仍可能由瓦片就绪触发，见实现）。
- `onPreviewError` — 预览加载失败。
- `onLoadProgress` — `{ requested, loaded, failed, active, queued }`。
- `onTileError` — `{ address, url, error }`。
- `onLevelChange` — 当前立方体层级，**从 1 起计**（`SphereTile` 的逻辑层级从 0 起，不要混用）。

放进 `Scenes` 的 `type: "tile"` 场景后，共享纹理缓存会覆盖场景上的 `maxTextureMemoryMb`、`maxConcurrentLoads`、`retryCount`（共享提供者将 retry 写为 `1`）。可见性、`loadMode` 与上述回调由 `Scenes` 接管，不要写在场景对象上。

## PanoCompare

在 `PanoViewer` 中使用 `PanoCompare` 作为全景来源。每组由两份 `sphere`、`tile` 或 `sphereTile` 来源配置组成，并使用唯一且稳定的 `id`。

```tsx
<PanoViewer viewLimits={{ fov: { min: 35, max: 90 } }} style={{ height: 480 }}>
  <PanoCompare
    scenes={[{ id: "room", before: originalRoom, after: renovatedRoom }]}
    presentation="split-view"
    layout="left-right"
    dividerColor="#38bdf8"
    dividerWidth={4}
  />
</PanoViewer>
```

`presentation="wipe"` 默认使用整窗投影，拖动分隔线露出两张图各自的一部分。`"split-view"` 将窗口等分，两格各自居中并完整取景。两种显示方式都支持 `"left-right"`（默认）和 `"top-bottom"`。用 `split` 与 `onSplitChange` 受控更新擦拭比例，或通过 `defaultSplit` 设置初始值。范围为 0 到 1，默认 0.5。切到完整双画面时，两侧的取景中心向外分开；切回擦拭时再向中间合拢。切换摆放方向时会短暂淡入淡出。两种过渡都遵循系统的减少动态效果偏好。

`activeSceneId`、`defaultActiveSceneId` 和 `onActiveSceneIdChange` 沿用 `Scenes` 约定。每组的 ID 可用于查看器场景切换方法和 `PanoSceneMenu`。当前组保留到下一组两侧都可显示时，瓦片来源使用预览完成交接。`onSceneReady(id)` 在新组显示时触发，`onSceneError({ sceneId, side, error })` 报告导致切换失败的来源。切组默认保留当前视角，新组的 `initialView` 可覆盖指定字段。

在外层 `PanoViewer` 上通过 `viewLimits.fov` 设置两侧共用的垂直视角范围。单位为度，
角度越小画面越近。两种模式都支持 `dividerColor` 和 `dividerWidth`，默认白色、
`2px`。非正数或非有限线宽使用默认值。设置 `showDividerHandle` 可在擦拭分隔线
中央显示拖动提示。手柄仅作视觉引导，整条分隔线仍可拖动。分屏模式不显示手柄。

`renderHotspots(scene)` 挂载一套共享热点，在完整双画面的两格各投影一次。操作、浮层和弹窗共用。内嵌 iframe 在两格各有独立文档。进入 WebVR 时整窗显示当前组的 `before` 来源，退出后恢复对比。

[打开 Playground 对比示例](https://www.pano-view.com/compare)。

## 场景加载进度

将 `PanoSceneLoadProgress` 放在 `PanoOverlay` 中，并导入包的样式。默认文案为 `Loading...`，可用 `label` 自定义可见文字和无障碍名称。

```tsx
import { PanoOverlay, PanoSceneLoadProgress, PanoViewer, Scenes } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PanoViewer style={{ height: 480 }}>
  <Scenes scenes={scenes} />
  <PanoOverlay>
    <PanoSceneLoadProgress label="正在加载全景" />
  </PanoOverlay>
</PanoViewer>;
```

`Scenes` 和 `ProjectScenes` 跟踪即将进入的场景，直到 `onSceneReady` 对应的画面交接。直接挂载的 `Sphere`、`Tile`、`SphereTile` 和 `PanoVideo` 跟踪首张可绘制的画面，视频封面也算首张画面。组件在加载中显示，有固定的必需瓦片总量时显示百分比，就绪时报告 100%。高清细化、转场和视频后续缓冲有各自的生命周期。

指示器在查看器内居中显示，进入全屏时也会居中。`variant` 支持 `bar`（默认横向进度条）、`ring`（环形进度）、`spinner`（旋转圆环）、`dots`（跳动圆点）、`wave`（波形）和 `pulse`（脉冲）。横条和环形会反映已知进度，其余样式在加载期间持续播放动画。所有样式都可以通过 `showPercentage={false}` 隐藏数字。内置动画遵循浏览器的减少动态效果设置。

指示器默认等待 300 毫秒才显示，更快完成的加载会直接跳过提示。可以通过 `showDelayMs` 调整延迟，设为 `0` 则立即显示。延迟只作用于显示，进度接口仍实时更新。默认背景为浅淡的半透明底色，可用 `appearance={{ background: "transparent" }}` 设为完全透明。

用 `appearance` 调整 `background`、`color`、`accentColor`、`trackColor`、`width`、`barHeight`、`indicatorSize` 和可选的 `fontFamily`，三个尺寸字段均以 CSS 像素为单位。未设置 `fontFamily` 时保持 `system-ui, sans-serif`。也可用 `className` 或 `style` 进一步调整面板。

```tsx
<PanoSceneLoadProgress
  variant="ring"
  showPercentage={false}
  appearance={{ accentColor: "#ffd28f", indicatorSize: 64 }}
/>
```

`accentColor` 控制动画和百分比的颜色，`color` 控制加载标签，`trackColor` 和 `background` 分别控制轨道和面板底色。Playground 的 Scene transitions 页面提供配色、文案控件和 **Simulate loading** 按钮，无需请求场景资源，即可依次预览不定进度和百分比增长效果。

如需预览或显示其他来源的进度，可传入快照，例如 `progress={{ status: "loading", sceneId: null, percent: 42 }}`。传入的快照在 `loading` 状态下立即显示，查看器的进度接口仍报告实际场景加载。

用 `renderIndicator={(progress) => <MyAnimation percent={progress.percent} />}` 可以替换中间的装饰动画。面板会继续提供加载标签、百分比开关和无障碍进度信息。

也可以独立订阅进度。将 `viewer.ref` 传给 `PanoViewer`。

```tsx
import { useEffect } from "react";
import { usePanoViewer, type SceneLoadProgress } from "@ericchen1990/pano-view";

const viewer = usePanoViewer();
useEffect(() => {
  const onProgress = (progress: SceneLoadProgress) => {
    console.log(progress.sceneId, progress.status, progress.percent);
  };
  const unsubscribe = viewer.subscribeSceneLoadProgress(onProgress);
  onProgress(viewer.getSceneLoadProgress());
  return unsubscribe;
}, [viewer]);
```

这两个方法也可与 `useSyncExternalStore` 或 `PanoViewerHandle` ref 一起使用。单独挂载全景时，`sceneId` 为 `null`。`percent: null` 表示当前没有可用的百分比。`status === "error"` 时可从 `progress.error` 读取错误原因。沉浸式 VR 中查看器会隐藏 DOM 叠加层，进度仍可读取和订阅。

## 性能监视器

将 `PanoPerformanceMonitor` 放在 `PanoOverlay` 中，并导入包的样式。展开后的读数不接收指针事件，因此不会挡住全景。收起按钮和精简块本身可以点击。沉浸式 VR 期间面板会随 DOM 叠加层一并隐藏。

```tsx
import {
  PanoOverlay,
  PanoPerformanceMonitor,
  PanoViewer,
  Tile,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PanoViewer style={{ height: 480 }}>
  <Tile {...tile} />
  <PanoOverlay>
    <PanoPerformanceMonitor anchor={{ align: "top-left" }} />
  </PanoOverlay>
</PanoViewer>;
```

监视器显示 FPS、平均/最大帧时间、近期帧时间图、Fiber 帧的近似 CPU 耗时、绘制调用、三角面、几何体、纹理、当前后端（`webgpu` 或 `webgl`）、帧循环模式、设备像素比，以及绘制缓冲区尺寸。图中每根柱对应最近一帧：越高表示该帧越快，横线是 16.7ms / 60fps 预算。纵轴范围是 8ms 到 34ms，因此 60fps 附近的抖动仍然看得见。20ms 以内为绿色，34ms 以内为琥珀色，更慢为红色。

仅在至少挂载一个监视器时才会采样，因此其他页面没有每帧开销。快照默认每 `updateIntervalMs` 毫秒发布一次（默认 `500`）。设 `showGraph={false}` 可隐藏图表。收起后保留 FPS、平均帧时间和帧时间图；点击该块或按钮可再展开。`collapsible` 默认为 true，`defaultExpanded` 默认为 true。用 `expanded` 与 `onExpandedChange` 受控，设 `collapsible={false}` 则始终显示完整读数。`anchor` 与 `PanoSceneMenu` 使用同一套八向定位。

说明：

- `cpuTimeMs` 是从 Fiber 帧开始到绘制结束后的 JavaScript 时间，不是 GPU 耗时。
- 在 `frameloop="demand"` 下，每次采样的 FPS 统计前一秒实际渲染的帧数。画布空闲时，监视器可能保留最后一次读数。拖动全景可恢复绘制并采集新数据。超过 1 秒的间隔不计入平均或最大帧时间。见[如何选择帧循环模式](#如何选择帧循环模式)。
- 监视器在 WebGL 激活时会临时将 `renderer.info.autoReset` 设为 `false`，并在每个 Fiber 帧开始时重置一次，使小行星、传送门、对比等多通道绘制累加为整帧总量。WebGPU 本身已按动画帧重置。最后一个监视器卸载后会恢复原来的 `autoReset`。
- 可用 `viewer.getRendererBackend()` 核对实际后端；面板标签与该值一致。

需要比较首帧与清晰帧时，创建 `createPanoQualityTrace()` 并传给 `PanoViewer` 的 `qualityTrace`。调用 `begin` 后，当前可见的 `Sphere`、`Tile` 或 `SphereTile` 会在即将绘制的 Fiber 帧里记录首次可见提交，以及当前视口目标层级完整提交。时间从 `begin` 或 `request` 起算，是渲染提交时间，不是屏幕呈现时间。预取、隐藏场景和转场快照不计入。单张全景的清晰帧指原图，瓦片的清晰帧指期望层级的可见瓦片；内存预算停留在更低层级时记为未达标，而不是更快的清晰帧。`finish` 给出交互期间的 FPS、帧时间 P95 和超过 50 ms 的帧占比，并排除后台与超过 1 秒的空闲间隔。纹理值是 RGBA8 mip 链估算；`performance.memory` 不可用时进程内存为 `unmeasurable`。`clearPanoTextureCache()` 只清除 Three.js 图像缓存。Playground 性能页可对启动、拖动缩放、停手回清和切场各重复运行，并导出中位数与范围。

低端设备（内存不超过 4GB，或逻辑核心不超过 4）在自动内存预算下缩小瓦片预取，并限制同时解码的像素与每帧新提交的纹理字节。显式内存、并发和 `dpr` 配置保持不变。

[打开 Playground 性能监视器示例](https://www.pano-view.com/performance)。

## Scenes

`Scenes` 支持单张等距圆柱图像、立方体瓦片、等距圆柱瓦片和 360° 视频之间的切换，并支持受控与非受控模式。过渡使用 GPU 帧缓冲快照与目标场景进行混合。视频只在当前可见槽位成为播放所有者：即将进入的视频只准备封面，不占用共享视频控制器，也不出声，直到可以绘制。`project.json` 的 `source` 可以继续指向 `viewer.json`，也可以直接使用 `type: "sphere"` 或 `type: "video"`。场景可选 `timeline`，用秒记录 `yaw`、`pitch` 和 `fov` 关键帧。每个关键帧可以用 `easing` 指定从该帧到下一帧的过渡：`linear`、`easeIn`、`easeOut`、`easeInOut` 或 `hold`。未填写时保持线性，`hold` 会停在当前视角直到下一帧时刻。`timeline.duration` 可以单独设定场景时长；只有时长为正时才允许空的 `keyframes`。旧版播放器不支持仅有时长的空轨。热点的 `timeRange` 是 `[start, end)`，只在这段时间内显示。可选的 `enter` 和 `exit` 可在同一区间内淡入淡出，或缩放并淡入淡出。未填写过渡时，仍按原来的方式立即显示或隐藏。`tour.steps` 显式给出场景顺序。静态步骤必须写 `duration`；视频步骤默认播到结束，也可以用 `duration` 提前结束。拖动或缩放会暂停导览和当前视频。手动切换场景会退出导览。VR 中时间轴继续，但不会改写头显朝向。编辑器不会把单图或视频来源打进瓦片包，这些文件需要自行托管。示例见 Playground 的 `/guided-tour`。

项目可以可选地设置 `skin`，模板为 `classic-dark` 或 `simple-light`。覆盖项只接受 `accent`（`#RGB` 或 `#RRGGBB`）、`radius`（0–32）、`menuEdge`（`top`、`bottom`、`left`、`right`）和 `menuExpanded`。`resolvePlayerChrome` 把它们映射为场景菜单属性和导览按钮、弹窗使用的 CSS 变量。没有 `skin` 时保持原有外观。React 宿主仍然自己决定渲染哪些控件。打开旧项目不会自动补上 `skin`。

目标场景在隐藏状态下加载预览；瓦片场景同时加载视野附近的最低分辨率层级。目标场景首次可绘制后，当前帧缓冲成为临时 GPU 纹理，并释放旧场景的源纹理。目标随即进入 `full`：转场期间已经清晰的瓦片立刻盖住预览，尚未就绪的区域继续显示父层瓦片或预览。旧场景释放后，目标场景才开始加载细节瓦片；瓦片选择范围包含当前视野及其周边的少量预留区域。

```tsx
import {
  Scenes,
  PanoViewer,
  type Scene,
} from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  { id: "lobby", type: "sphere", src: "/panoramas/lobby.webp", previewUrl: "preview.webp" },
  {
    id: "terrace",
    type: "tile",
    baseUrl: "/panoramas/terrace",
    multires: "512,1000,2000",
    urlTemplate: "tiles/%s/l%l/%v/l%l_%s_%v_%h.webp",
    previewUrl: "previews/cube-vertical.webp",
  },
];

<PanoViewer style={{ height: 560 }}>
  <Scenes
    scenes={scenes}
    activeSceneId={activeSceneId}
    transition="ellipticZoomOpen"
    renderHotspots={(scene) => <SceneHotspots sceneId={scene.id} />}
    onTransitionError={({ sceneId }) => console.warn("Could not load", sceneId)}
  />
</PanoViewer>;
```

可用的 krpano 风格预设包括 `none`、`crossfade`、`zoom`、`blackout`、`whiteFlash`、`slideRightToLeft`、`slideTopToBottom`、`slideDiagonal`、`circleOpen`、`verticalOpen`、`horizontalOpen`、`ellipticZoomOpen`。网格类预设为 `pixelate`、`gridWipe`、`gridWipeUp`、`gridWipeRight`、`gridWipeDiagonal`、`gridWipeCenter`、`gridWipeChecker`、`hexDissolve`。电影感预设为 `dissolve`、`shatter`、`particles`、`glitch`、`swirl`、`clockWipe`、`ripple`、`zoomBlur`、`filmBurn`。它们均在目标全景之上混合 GPU 帧缓冲快照，不会混合两个完整 360 纹理。传 `{ preset: "crossfade", duration: 0.6 }` 可覆盖预设时长。

`transitionWaitForDetailMs` 默认为 `0`：目标一旦可绘制就开始转场，高分辨率细节在转场期间继续加载。正数（例如 `200`）从旧画面快照完成、目标进入 `full` 之后开始计时；当前视野的目标层级就绪后可提前转场，否则最多再等待指定毫秒。该等待与转场动画时长分开计算。等待期间完整显示旧快照，目标在其下正常绘制并上传纹理。单张图像场景的细节就绪指完整图片可绘制；立方体和球面瓦片指按视口尺寸、设备像素比、FOV 和现有内存预算选出的当前视野目标层级全部可绘制，不要求视野外瓦片。负值或非有限值按 `0` 处理。`transition="none"` 使用同一条件，满足后直接切换。新的目标、中断、卸载或 WebGL 上下文丢失会取消尚未结束的等待，避免过期的就绪通知影响下一个场景。

`onReady` 表示源第一次可绘制。`onSceneReady` 在首个场景可绘制，或旧画面快照完成且新场景接管时触发，并不表示当前视野的完整图像或细节瓦片已加载完成。

细节加载等待或转场进行时，全景拖拽/缩放输入被锁定，`renderHotspots` 被隐藏。新的 `activeSceneId` 会取代仍在准备中的目标。`maxTextureMemoryMb` 与 `maxConcurrentTileLoads` 作用于整个 `Scenes` 查看器，而非每个瓦片场景单独计算。

### 属性

- `scenes` — 必填。支持 `type: "sphere" | "tile" | "sphereTile"`。
- `activeSceneId` — 受控当前场景。
- `defaultActiveSceneId` — 非受控初始场景。两者都省略时使用 `scenes[0].id`。
- `onActiveSceneIdChange` — 受控模式下命令式切换会触发。
- `transition` — 省略时为 `"crossfade"`、时长 `1` 秒。也可传 `{ preset, duration }`。各预设默认秒数：`none` 0，`crossfade` / `whiteFlash` / 多数 slide 与 open / `pixelate` / `dissolve` / `clockWipe` / `zoomBlur` 为 1，`verticalOpen` 0.7，`glitch` 0.8，`hexDissolve` 1.1，六种 `gridWipe*` / `shatter` / `swirl` / `ripple` 为 1.2，`filmBurn` 1.3，`particles` 1.4，`zoom` / `blackout` 为 2。
- `transitionWaitForDetailMs` — 默认 `0`。
- `renderHotspots` — 仅在过渡结束后渲染；过渡中隐藏。
- `onSceneReady` — 首次可绘制，或快照后新场景接管；不等于细节加载完成。
- `onTransitionEnd` — `{ previousSceneId, sceneId, preset }`。
- `onTransitionError` — `{ sceneId, error }`。
- `maxTextureMemoryMb` — 供瓦片来源共享的纹理预算，标准设备使用 128 MiB。
- `maxConcurrentTileLoads` — 供瓦片来源共享的下载并发，标准设备从 4 开始。
- `snapshotMaxPixels` — 旧画面 GPU 快照的最大物理像素面积，默认 `3686400`（约 2560×1440）。沉浸式 WebGL 的双眼快照共用此预算。

场景对象上的 `viewLimits` 见 FAQ；`yawOffset` 语义与对应源组件相同。`TileScene` 上的单场景缓存字段在共享缓存下会被忽略，见 [Tile](#tile)。

### 场景标定

将场景的 `northYaw` 设为查看器面向正北时的 yaw。同一查看器内的在线地图据此计算雷达方向。通过 `levelCorrection: { pitch: 2.5, roll: -4 }` 旋转全景进行调平，单位为度。两个字段都可选，可写入 `project.json` 或 React 场景定义。

`Scenes.renderHotspots` 和 `ProjectScenes` 的热点锚点使用原始素材坐标。相机视角、观看范围和全景指针事件使用调平后的查看器坐标。可从主入口或 `/data` 导入 `toLeveledPanoPosition` 和 `toSourcePanoPosition` 进行换算。独立使用的 `Sphere`、`SphereTile` 和 `Tile` 也接受 `levelCorrection`。

## PanoSceneMenu

`PanoSceneMenu` 是可滚动的缩略图场景菜单。通过 `PanoOverlay` 挂载，这样在普通布局和全屏里都会留在 viewer 内。默认布局需导入 `@ericchen1990/pano-view/styles.css`。

菜单由宿主驱动：传入 `items`、`activeId`、`onSelect`。它不读取 `Scenes` 状态，也不使用场景的 `previewUrl`。立方体场景的 `previewUrl` 通常是 1×6 预览条，不适合直接当菜单缩略图；请改用独立缩略图（转换器输出可优先用 `previews/200.webp` 这类小图）。

### 基础接入

与 `Scenes` 共用同一个受控场景 id：

```tsx
import { useState } from "react";
import {
  PanoOverlay,
  PanoSceneMenu,
  PanoViewer,
  Scenes,
  type PanoSceneMenuItem,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

const menuItems: PanoSceneMenuItem[] = [
  {
    id: "lobby",
    title: "大厅",
    thumbnailUrl: "/panoramas/lobby/thumb.webp",
  },
  {
    id: "terrace",
    title: "露台",
    thumbnailUrl: "/panoramas/terrace/previews/200.webp",
  },
];

export function Tour() {
  const [activeSceneId, setActiveSceneId] = useState("lobby");

  return (
    <PanoViewer style={{ height: 560 }}>
      <Scenes
        scenes={scenes}
        activeSceneId={activeSceneId}
        onActiveSceneIdChange={setActiveSceneId}
      />
      <PanoOverlay>
        <PanoSceneMenu
          activeId={activeSceneId}
          items={menuItems}
          onSelect={setActiveSceneId}
        />
      </PanoOverlay>
    </PanoViewer>
  );
}
```

每项需要 `id` 与 `thumbnailUrl`。可选 `title` 显示在缩略图底部标签和控制提示上；省略时用 `id`。当前项带叠在缩略图上的选择边框和 `data-active="true"`。场景名默认叠在缩略图底部的暗色半透明条上，可用 `appearance.labelAlign` 改为居中或右对齐。

### 对齐、边距与尺寸

`anchor` 是场景菜单和平面图共用的 `PanoOverlayAnchor`。

- `anchor.align` — `"top"` | `"bottom"` | `"left"` | `"right"` | `"top-left"` | `"top-right"` | `"bottom-left"` | `"bottom-right"`（默认 `"bottom"`）。上下是横条，左右是竖条。四角再看 `anchor.axis`。
- `anchor.axis` — `"horizontal"` | `"vertical"`。四边忽略它。四角默认 `"horizontal"`：水平条带朝上或下收起，垂直条带朝左或右收起。
- `anchor.inset` — 与 viewer 边缘的间隙（默认 `12`）。数字按像素；字符串可带单位（如 `"1rem"`）；对象可分别设置 `top` / `right` / `bottom` / `left`。计算时会加上安全区。
- `width` / `height` — 菜单宽高。数字按像素；字符串会原样写入 CSS，因此可用 `%`、`rem`、`calc()`、`min()`、`max()`、`clamp()` 等。四边给了主轴尺寸就沿该边居中，没给就在两侧 inset 之间撑满。四角贴住相邻两边，没给尺寸时收缩到内容。较短的列表靠向角落，在边上则居中。
- `dragMotion` — 滚动惯性与边界回弹。省略则两者都开（自定义指针滚动，桌面也可拖）。设为 `false` 使用原生 overflow 滚动。可传 `{ inertia?: boolean; bounce?: boolean }` 分别开关。短按仍会选中；拖过数像素后会抑制 click。

```tsx
<PanoSceneMenu
  anchor={{ align: "bottom", inset: 16 }}
  width="min(720px, 100%)"
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>

<PanoSceneMenu
  anchor={{
    align: "top-left",
    axis: "vertical",
    inset: { top: 24, right: 12, bottom: 24, left: 12 },
  }}
  height="70%"
  width={160}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

上下布局若省略 `width`，菜单会在左右 `inset` 之间拉伸；左右布局若省略 `height`，会在上下 `inset` 之间拉伸。组件还会按 `inset` 和安全区设置 `max-width` / `max-height`，所以即使用 `100%` 也不会超出 viewer。

需要临时覆盖停靠位置时，可再叠一层 `style`。

### 展开收起与箭头

默认始终展开。设 `collapsible` 后会出现开关，位于收起边的内侧正中。收起时列表按自身尺寸加上该边 inset 滑出屏幕，展开按钮留在查看器边缘：

```tsx
<PanoSceneMenu
  collapsible
  defaultExpanded
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>

// 受控
<PanoSceneMenu
  collapsible
  expanded={menuOpen}
  onExpandedChange={setMenuOpen}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

设 `showArrows` 会在列表两端显示上一场景 / 下一场景按钮。默认到首尾后停住；设 `loop` 后箭头与方向键会在首尾环绕（最后一项的下一项是第一项）。场景少于 2 个时箭头仍禁用。可用 `previousLabel` / `nextLabel` 自定义箭头无障碍名称，用 `expandLabel` / `collapseLabel` 自定义展开收起文案。默认文案为 `"Previous scene"`、`"Next scene"`、`"Show scenes"`、`"Hide scenes"`。单选组标签默认是 `"Scenes"`，可通过 `label` 修改。`defaultExpanded` 在可折叠时默认为 `true`。

```tsx
<PanoSceneMenu
  showArrows
  loop
  collapsible
  anchor={{ align: "bottom" }}
  width="min(720px, 100%)"
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
  previousLabel="上一房间"
  nextLabel="下一房间"
/>
```

### 外观与样式钩子

常用外观可用 `appearance`，不必手写 CSS。场景边框位于缩略图内侧：当前场景使用 `selectionColor`（默认白色），鼠标悬停和键盘焦点使用 `focusColor`（默认 `"#7dd3fc"`），交互颜色优先于选中颜色。三种状态共用 `selectionWidth`（默认 2px）；设为 `0` 隐藏这些边框，但保留独立的键盘焦点提示。场景名默认左对齐，设 `labelAlign: "center"` 或 `"end"` 可改对齐。

设置 `showVisited`（默认 `false`）后，已浏览场景的缩略图右上角显示深色圆底的勾选图标，不增加可见文字。`visitedLabel`（默认 `"Visited"`）只用于无障碍描述。`Scenes` / `ProjectScenes` 在场景首次可显示时记录，包括首个场景和当前场景；点击、预加载及加载失败不计入。同一 `PanoViewer` 内的普通和 VR 菜单共享本次会话记录，也包含启用开关前浏览过的场景。收起、隐藏、重新挂载菜单或进出 VR 均保留记录；刷新或重新挂载查看器后清空。独立菜单没有场景就绪来源时不会产生记录，单独改变 `activeId` 不会标记已浏览。

```tsx
<PanoSceneMenu items={menuItems} activeId={activeSceneId} onSelect={setActiveSceneId} showVisited visitedLabel="已浏览" />
```

```tsx
<PanoSceneMenu
  appearance={{
    background: "rgba(8, 12, 18, 0.88)",
    itemWidth: 144,
    itemHeight: 88,
    gap: 10,
    borderRadius: 10,
    selectionColor: "#7dd3fc",
    selectionWidth: 2,
    labelBackground: "rgba(0, 0, 0, 0.6)",
    labelColor: "#ffffff",
    labelAlign: "center",
    fontSize: 12,
    fontFamily: "Inter, system-ui, sans-serif",
    controlColor: "#f8fafc",
    controlBackground: "rgba(255, 255, 255, 0.14)",
  }}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

默认值见导出的 `DEFAULT_PANO_SCENE_MENU_APPEARANCE`（含 `padding: "8px 10px"`、`labelAlign: "start"`）。可选 `fontFamily` 作用于场景标题；未设置时继承宿主页面。更细的样式可用 `className` / `style` 覆盖这些稳定类名：

- `pano-scene-menu` — 根容器
- `pano-scene-menu-body` — 箭头与列表所在行/列（承载条背景）
- `pano-scene-menu-list` — 可滚动列表
- `pano-scene-menu-item` / `pano-scene-menu-thumb` / `pano-scene-menu-label`
- `pano-scene-menu-control` / `pano-scene-menu-arrow` / `pano-scene-menu-toggle`

根节点还带 `data-placement`、`data-align`、`data-orientation`（`horizontal` | `vertical`）、`data-expanded`、`data-collapsible`；当前项带 `data-active="true"`。启用 `showVisited` 时，已浏览项带 `data-visited="true"`，图标类名为 `pano-scene-menu-visited`。

`collapsible` 时，边缘拉手可用 `toggle` 换图标或改样式。省略 `toggle` 时仍是默认箭头。`icon` 传元素（`<Icon />`），不要传组件类型。图标要随收起状态变化时传函数，参数为 `{ collapsed }`（菜单展开时 `collapsed` 为 `false`）。`className` 追加到按钮上。`style` 覆盖背景、边框、颜色和尺寸；位置和 `transform` 由贴边布局负责，不要在 `style` 里改。默认箭头使用 `currentColor`，只改 `style.color` 就会变色。

```tsx
<PanoSceneMenu
  collapsible
  toggle={{ style: { color: "#7dd3fc" } }}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

```tsx
<PanoSceneMenu
  collapsible
  toggle={{
    className: "scene-tab",
    style: {
      background: "#0c4a6e",
      color: "#7dd3fc",
      border: "1px solid #7dd3fc",
    },
    icon: ({ collapsed }) => (collapsed ? "+" : "–"),
  }}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

## PanoFilter

在 `PanoViewer` 内渲染 `PanoFilter` 可对全景源（`Sphere`、`Tile`、`SphereTile`、`PanoVideo`）调色或风格化。内置预设仅作用于全景材质；`colorMatrix` 默认仅作用于全景，设 `colorMatrixScope="all"` 可同时作用于热点纹理。tooltip、视频控件与 iframe 等 DOM 叠加层不受影响。WebXR / MobileVR 使用相同的全景着色器，因此继承相同的滤镜外观。

`intensity` 控制内置预设和颜色矩阵分别与各自输入画面的混合比例（`0`–`1`，默认 `1`）。省略组件或设 `enabled={false}` 可关闭全部滤镜。设置 `preset="none"` 可关闭内置预设。

```tsx
<PanoViewer style={{ height: 560 }}>
  <PanoFilter preset="pencil" intensity={0.85} />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
  <ImageHotspot
    id="door"
    position={{ yaw: 24, pitch: -6 }}
    src="/hotspots/door.webp"
  />
</PanoViewer>
```

| 预设 | 效果 |
|---|---|
| `none` | 恒等（无滤镜） |
| `grayscale` | Rec.709 黑白 |
| `sepia` | 暖棕色复古 |
| `vintage` | 褪色胶片与颗粒 |
| `cool` / `warm` | 冷/暖色温偏移 |
| `pencil` | 纸上石墨素描 |
| `coloredPencil` | 彩色铅笔线条 |
| `crayon` | 海报化蜡笔笔触 |
| `watercolor` | 纸上柔和水彩 |
| `cartoon` | 赛璐珞着色与描边 |
| `crosshatch` | 亮度交叉排线 |
| `oilPainting` | 厚重色块与画布笔触 |
| `inkWash` | 宣纸、墨色与留白 |
| `pointillism` | 不规则彩色点 |
| `woodcut` | 高反差与刀刻线条 |
| `halftone` | 漫画网点与描边 |
| `cyanotype` | 普鲁士蓝晒印 |
| `paperCut` | 纸张色块与投影 |
| `neon` | 彩色发光轮廓 |

### 创意参数和原图对比

`styleParams`（类型为 `PanoFilterStyleParams`）可调节所选风格。连续值为 0–1，`colorLevels` 为 2–12 的整数。省略字段时使用预设默认值，其他风格的参数会被忽略。

| 预设 | 专属参数 |
|---|---|
| `vintage` | `grain` |
| `pencil` / `coloredPencil` | `lineStrength`, `paperGrain` |
| `crayon` | `strokeTexture`, `colorLevels` |
| `crosshatch` | `hatchDensity`, `lineStrength` |
| `watercolor` | `colorBlocks`, `paperGrain` |
| `cartoon` | `colorLevels`, `outlineStrength` |
| `oilPainting` | `brushSize`, `thickness`, `canvasTexture` |
| `inkWash` | `inkDensity`, `bleed`, `whiteSpace` |
| `pointillism` | `dotSize`, `dotDensity` |
| `woodcut` | `threshold`, `hatchDensity` |
| `halftone` | `dotSize`, `outlineStrength` |
| `cyanotype` | `blueDepth`, `paperGrain` |
| `paperCut` | `colorLevels`, `shadowStrength` |
| `neon` | `glowStrength`, `outlineWidth`, `hue` |

```tsx
import { useState } from "react";
import { PanoFilter, PanoViewer, Sphere, type PanoFilterProps } from "@ericchen1990/pano-view";
import { PanoFilterControls } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

export function FilterExample() {
  const [filter, setFilter] = useState<PanoFilterProps>({
    preset: "oilPainting",
    styleParams: { brushSize: 0.65, thickness: 0.8, canvasTexture: 0.35 },
    compare: true,
  });

  return (
    <>
      <PanoViewer style={{ height: 560 }}>
        <PanoFilter {...filter} />
        <Sphere src="/panorama.webp" />
      </PanoViewer>
      <PanoFilterControls value={filter} onChange={setFilter} />
    </>
  );
}
```

`compare` 在查看器内显示可拖动的分割线，左侧为未调色的全景，右侧为最终效果。两侧共用同一视角和视频帧。进入 VR 时暂停分割，退出后恢复。使用 `PanoCompare` 比较两份全景源时，以该组件的分割线为准。

可选的 `PanoFilterControls` 支持通过 `thumbnails` 按预设 ID 提供预览图，通过 `translate` 本地化文案，以及通过 `className` 和 `--pano-filter-*` CSS 变量定制外观。可通过 `showPreviewModes={false}` 隐藏面板内的预览按钮，再将 `PanoFilterPreviewModes` 放在查看器旁边。查看 [Playground 创意滤镜](https://www.pano-view.com/filters)。

### 实时调色

通过 `adjustments`（类型为 `PanoColorAdjustments`）实时调节全景图、瓦片和视频。
各字段均可省略，默认值为 `0`。有限数值超出范围时取边界值，非有限值按 `0` 处理。

| 字段 | 范围 | 效果 |
|---|---|---|
| `exposure` | `-2` 到 `2` EV | 调节线性曝光，增加一档使亮度加倍。 |
| `saturation` | `-1` 到 `1` | 从灰度画面到增强色彩。 |
| `contrast` | `-1` 到 `1` | 以显示空间的中灰为中心，减弱或增强对比度。 |
| `clarity` | `-1` 到 `1` | 柔化或增强中间调的局部对比。 |
| `sharpen` | `0` 到 `1` | 增强细边缘。 |
| `blur` | `0` 到 `1` | 对全景应用高斯模糊，从轻微柔化到明显背景虚化。 |

```tsx
<PanoViewer style={{ height: 560 }}>
  <PanoFilter adjustments={{ exposure: 0.3, saturation: 0.15, contrast: 0.1, clarity: 0.25, sharpen: 0.2 }} />
  <PanoVideo src="/panoramas/room-360.mp4" />
</PanoViewer>
```

需要轻微增强中间调清晰度、又不改色彩时，可选用导出的 `NATURAL_PANO_LOOK`（`clarity: 0.08`，其余为 `0`）。它不会默认启用：请先与原片对照，并确认移动端帧时间可接受后再接入。非零 `clarity` 会多一次亮度缓冲绘制。

调色参数只作用于全景源，在艺术预设和颜色矩阵之前生效，并独立于 `intensity`。
清晰度从每个视图的低分辨率全景缓冲中取样；缓冲不可用时，曝光、饱和度与对比度仍可使用。
清晰度在同一线性亮度域比较中间调样本，以减少整体亮度变化。高斯模糊对拼好的全景进行横向和纵向两遍卷积，
强模糊使用较小的缓冲控制 GPU 开销。启用模糊后，清晰度和锐化从模糊后的全景取样。热点和控件保持清晰。
素材已经在转换阶段锐化时，可从较低的强度开始对照。
将参数保存到 `project.json` 的 `player.adjustments` 后，`PanoPlayer` 会将同一组参数应用到整个项目。

内置艺术效果使用屏幕空间边缘与世界空间颗粒，避免立方体瓦片出现滤镜接缝。启用滤镜时，场景过渡快照会捕获带滤镜的全景。

## AutoRotate

自动旋转默认关闭。在 `PanoViewer` 内渲染 `AutoRotate` 以启用，并将旋转配置与用户输入控件分离。`speed` 是参考 FOV（回退目标，或关闭回退时 viewer 的初始 FOV）下的度/秒；负值向左旋转。实际偏航速度随当前 FOV 缩放，使不同缩放下屏幕移动速度保持一致。`acceleration` 为度/秒²，按带符号速度逼近目标，同时覆盖加速、减速与反向（默认 `18`，即默认速度约 1 秒达到）。设为 `0` 则立即以固定速度旋转。`startDelay` 为 `enabled` 变为 true 起的毫秒延迟，默认 `2`。

`resumeDelay` 是用户交互或 `lookTo` / `moveTo` / `zoomTo` 完成后，到旋转启动或恢复前的空闲毫秒数（默认 `3000`）。传 `0` 可恢复以前的立即恢复行为；传 `false` 表示用户交互后停止旋转，直到再次切换 `enabled`——已完成的导航仍按默认延迟等待后恢复。拖拽、触摸、键盘、滚轮或捏合缩放、关闭陀螺仪、公开 `setView` 与 `reset` 计为用户交互。导航进行中开启旋转不会取消该导航；旋转会等导航完成，再套用 `resumeDelay`。导航结束后恢复时不做 FOV 回退，以保留导航给出的 FOV；用户交互后恢复时，FOV 会与加速同步缓动回回退目标。在 `Scenes` 内，该目标为当前场景的 `initialView.fov`（未设置时回落到 viewer 的初始 FOV）。传 `fov={60}`（或其他数值）可指定回退目标，传 `fov={false}` 则保留当前缩放。回退过程中滚轮或捏合缩放会中断本轮回退。交互锁、小行星开场与 XR 仅暂停旋转，结束后立即恢复。暂停与恢复分别触发 `autorotatestop` / `autorotatestart`。组件挂载且 `enabled` 省略时按 `true` 处理；不渲染组件则不旋转。

```tsx
<PanoViewer style={{ height: 560 }}>
  <AutoRotate enabled speed={12} acceleration={6} startDelay={2_000} resumeDelay={3_000} />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

## PanoWeather

在 `PanoViewer` 内将 `PanoWeather` 与 `Sphere`、`Tile`、`SphereTile`、`PanoVideo` 或 `Scenes` 同级挂载。雨雪粒子在世界坐标中环绕相机飘落，支持 WebGPU 和 WebGL。手机双目和 WebXR 的两眼共享同一组粒子。

```tsx
import { PanoViewer, PanoWeather, Sphere } from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 480 }}>
  <Sphere src="/panorama.webp" previewUrl="/preview.webp" />
  <PanoWeather
    type="snow"
    preset="crystal"
    intensity={0.6}
    wind={[0.2, 0]}
    sizeRange={[0.15, 0.65]}
    groundY={-8}
  />
</PanoViewer>
```

| `type` | `preset` | 效果 |
| --- | --- | --- |
| `rain` | `drizzle` | 短、细、淡的毛毛雨 |
| `rain` | `steady`（默认） | 长短有变化、落速适中的常规雨 |
| `rain` | `downpour` | 更快、更粗、更密的暴雨 |
| `snow` | `powder` | 随风轻摆的细小柔边雪点 |
| `snow` | `crystal`（默认） | 缓慢旋转的六角雪花 |
| `snow` | `fluffy` | 落得更慢、摆幅更大的鹅毛雪 |
| `snow` | `star` | 有棱面的宽片六角星冰晶 |
| `snow` | `fern` | 主枝长有细小分叉的蕨枝雪花 |
| `snow` | `needles` | 边落边翻转的细针状冰晶簇 |

`intensity` 范围为 `0–1`，默认 `0.6`，控制当前预设的粒子密度。强度越接近满值，密度增加越明显，低段可以调出零星雨雪。`wind` 是沿 Viewer 世界坐标 X 和 Z 轴的水平风力，默认 `[0, 0]`，每轴范围为 `-1–1`。有限的越界数值取最近的端点，非有限数值和无法识别的预设采用默认值。可导入 `PANO_RAIN_PRESETS` 或 `PANO_SNOW_PRESETS` 构建选择器。

雪预设支持用 `sizeRange={[最小值, 最大值]}` 设置雪花在 Three.js 世界坐标中的尺寸范围。每个值取 `0.02–2`，顺序颠倒时会排序，两值相同则使用固定大小。默认使用当前预设的范围。`groundY` 可指定雪花淡出消失的水平面，范围为 `-100–0`，其中 `0` 是全景中心的高度，负数在其下方。省略时使用默认粒子空间。例如 `groundY={-8}` 表示在全景中心下方八个世界单位处消失。

设置 `enabled={false}` 或 `intensity={0}` 可关闭效果。组件也遵循系统的减少动态效果偏好。多场景项目可通过 `Scenes.onSceneReady` 更新天气属性，离场快照会保留当时的天气，新场景采用更新后的属性。粒子覆盖整个全景，适合按室内外场景控制开关。

在 [天气 Playground](https://www.pano-view.com/weather) 体验九种预设。

## PanoSun

在 `PanoViewer` 内将 `PanoSun` 与 `Sphere`、`Tile`、`SphereTile`、`PanoVideo` 或 `Scenes` 同级挂载。日盘、泛光和射线固定在全景中的指定方向，支持 WebGPU 和 WebGL。普通视图的镜头光斑随相机移动，太阳出画时逐渐淡出。双目模式显示固定在天空中的三层光效。

```tsx
import { PanoSun, PanoViewer, Sphere } from "@ericchen1990/pano-view";

// 在天空中添加太阳。
<PanoViewer style={{ height: 480 }}>
  <Sphere src="/outdoors.webp" />
  <PanoSun position={{ yaw: 140, pitch: 55 }} angularSize={0.55}
    glowAngularSize={22} raysAngularSize={14} />
</PanoViewer>

// 保留照片中的日盘，增强周围的光效。
<PanoSun position={{ yaw: -81, pitch: 63 }} disc={0}
  glowAngularSize={26} glow={0.3} />
```

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `position` | 必填 | 与热点相同的全景 `{ yaw, pitch }` 角度坐标 |
| `angularSize` | `1.2` | 日盘角直径，范围为 `0.2°–6°` |
| `glowAngularSize` | `angularSize × 18`，上限 `42` | 泛光角直径，范围为 `1°–60°` |
| `raysAngularSize` | `angularSize × 13`，上限 `34` | 射线覆盖角直径，范围为 `1°–50°` |
| `disc`、`glow`、`rays`、`flare` | `1`、`0.55`、`0.18`、`0.22` | 各层强度，范围为 `0–1` |
| `enabled`、`intensity` | `true`、`1` | 总开关和整体强度，强度范围为 `0–1` |
| `color` | `"#fff4de"` | 泛光、射线和镜头光斑的十六进制颜色 |
| `lightStyle` | `"classic"` | 经典光效，`"soft"` 为柔和光晕，`"starburst"` 为六向星芒 |
| `flareStyle` | 原有圆形光斑 | `"modern"` 为克制的镜片反射，`"vintage"` 为暖色光雾与残弧，`"cinema"` 为有分色边缘的冷色反射，`"anamorphic"` 为蓝色光带与椭圆残影 |
| `flareScale` | `1` | 镜头光斑大小倍率，范围为 `0.5–2` |

两组样式可独立搭配。可用 `PANO_SUN_LIGHT_STYLES` 和 `PANO_SUN_FLARE_STYLES` 构建选择器。显式选择镜头光斑样式时，会用 RGB 三个波段近似不同波长下的反射与色差，让单个光斑内部也有渐变和分色边缘，可传入 `color` 统一着色。省略 `flareStyle` 或使用无法识别的样式时，会显示原来的单色圆形光斑。设置 `flare={0}` 可隐藏镜头光斑。

在 [太阳光效 Playground](https://www.pano-view.com/sun) 选择「编辑太阳」会打开一套编辑面板，并保留当前视角。拖动中心标记即可移动太阳，也可以勾选「点击画面放置太阳」，点击画面放置并用日轮轮廓对齐。用「显示原图」对比效果，选择「完成」应用设置，再复制生成的参数。多场景项目可在 `Scenes.onSceneReady` 更新太阳参数。照片中的遮挡可通过 `enabled` 或 `intensity` 控制，阴影和反光来自全景源。

## PanoGrid

`PanoGrid` 是全景空间的调试与测试参考网格。可在 `PanoViewer` 内单独挂载、不加载全景图——网格本身形成全景壳；也可与 `Sphere`、`Tile`、`SphereTile`、`PanoVideo` 或 `Scenes` 同级叠加，用于检查贴图对齐。线条在 WebGPU 与 WebGL 下都使用屏幕空间描边，转动视角时线宽保持稳定，且不参与指针命中检测。

```tsx
import { PanoGrid, PanoViewer } from "@ericchen1990/pano-view";

// 空查看器：网格即全景壳。
<PanoViewer style={{ height: 480 }}>
  <PanoGrid projection="sphere" divisions={16} color="#7dffe1" />
</PanoViewer>

// 在立方体瓦片上叠加六面网格。
<PanoViewer style={{ height: 480 }}>
  <Tile {...cubeTileProps} />
  <PanoGrid projection="cube" divisions={8} color="#ffffff" opacity={0.45} />
</PanoViewer>
```

| 属性 | 默认值 | 含义 |
| --- | --- | --- |
| `projection` | `"sphere"` | `"sphere"` 画经纬线；`"cube"` 在六个内向立方体面上画网格 |
| `divisions` | `8` | 密度，按约 90° 立方体面跨度上的格数理解。六面体为每条边的格数；球面使用相同角度步长（`90° / divisions`）铺满整壳，因此同一数值的疏密观感接近。球面限制 `2–64`，六面体限制 `1–64` |
| `color` | `"#ffffff"` | 线条颜色 |
| `opacity` | `0.8` | 线条透明度；叠在全景图上时可调低 |
| `levelCorrection` | — | 可选 `{ pitch, roll }`，与做过水平校正的全景源保持一致 |
| `radius` | 共享全景半径 | 世界空间壳体半径 |

球面线条跟随查看器的 yaw/pitch（yaw `0` 为正前方）。六面体线条复用与 `Tile` 相同的面变换。可在 [网格 Playground](https://www.pano-view.com/grid) 试用两种投影。

## BackgroundAudio

`BackgroundAudio` 在查看器里播放背景音乐或环境声。它不是热点：没有球面位置、没有标记、音量也不随视角变化。必须作为 `PanoViewer` 的子组件，与 `Scenes`、`Sphere` 或 `Tile` **并列**。不要写进 `Scenes` 的 `renderHotspots`：场景过渡时热点会卸载，背景音频也会停止。

传入 `playing` 时，播放状态由宿主控制；省略时使用内部状态，初始值由 `defaultPlaying` 指定（默认 `false`）。`loop` 默认 `true`。浏览器可能阻止自动播放；此时 `onPlaybackStateChange` 收到 `"blocked"`，播放意图仍为 `true` 时会在下一次点击或按键后重试。

可使用以下两种音轨配置方式。

**全部场景共用一条音轨** — 只传 `src`，不要传 `sources`。切换场景时音频继续播放，不会从头播放。

```tsx
import { BackgroundAudio, PanoViewer, Scenes } from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <BackgroundAudio src="/bgm/tour.mp3" playing={isBgmPlaying} />
  <Scenes scenes={scenes} activeSceneId={activeSceneId} />
</PanoViewer>;
```

**每个场景一条音轨** — 传 `sources`（键为 `Scene.id`）和当前的 `sceneId`。省略 `sceneId` 会抛错。切换场景时，若文件变了会按 `fadeMs` 交叉淡化，默认 400 毫秒，`0` 表示立即切换。每个组件最多同时保留当前音轨和一条正在淡出的旧音轨。两个场景共用同一文件时，播放保持连续。

```tsx
<PanoViewer style={{ height: 560 }}>
  <BackgroundAudio
    sources={{
      lobby: "/bgm/lobby.mp3",
      terrace: "/bgm/terrace.mp3",
    }}
    sceneId={activeSceneId}
    playing={isBgmPlaying}
  />
  <Scenes scenes={scenes} activeSceneId={activeSceneId} />
</PanoViewer>;
```

可选：同时传 `src` 作为未列出场景的默认音轨。某个场景要静音时，把该 id 写成 `""`（会覆盖 `src`，而不是回退到默认轨）。

```tsx
<BackgroundAudio
  src="/bgm/default.mp3"
  sources={{ lobby: "/bgm/courtyard.mp3", terrace: "" }}
  sceneId={activeSceneId}
  playing={isBgmPlaying}
/>;
```

上例中：`lobby` 播放庭院环境声，`terrace` 静音，其余场景播放 `default.mp3`。

需要将声源定位在全景某一点，并使立体声像随视角变化时，使用 `AudioHotspot`。

### 属性

- `src` / `sources` — `src` 为全局轨，或 `sources` 缺项时的回退。二者均可为字符串，或字符串数组（Howler 多格式回退）。`sources` 的键是 `Scene.id`。
- `sceneId` — 使用 `sources` 时必填；省略会抛错。
- `playing` / `defaultPlaying` — 受控播放，或非受控初始值（默认 `false`）。
- `loop` — 默认 `true`。
- `muted` — 默认 `false`。
- `volume` — 默认 `1`，范围 0–1。
- `pauseWhenHidden` — 默认 `true`。页面隐藏时暂停，返回后仅在当前音轨隐藏前正在播放且仍允许播放时恢复。
- `fadeMs` — 切轨交叉淡化毫秒，默认 `400`；`0` 为硬切。
- `crossOrigin` — `""` | `"anonymous"` | `"use-credentials"`；省略则不设。
- `onPlaybackStateChange` — `"playing" | "paused" | "ended" | "blocked"`。
- `onPlaybackError` — `play()` 等播放失败。
- `onEnded` — 播完；非受控时还会把内部播放设为 `false`。
- `onError` — 资源加载失败，参数 `{ error }`（与 `onPlaybackError` 不同）。

## Gyro

`Gyro` 为可选的设备方向控制，默认关闭。在 `PanoViewer` 内渲染并通过 `enabled` 控制。默认 `mode="gravity"` 的俯仰跟随设备的实际倾斜，水平朝向从当前画面开始。若要以开启时的设备姿态和画面为基准，设 `mode="relative"`。两种模式都可以通过 `absolute` 请求罗盘航向，并用 `north` 设置正北对应的全景 yaw。罗盘模式需要设备浏览器提供绝对方向数据。

```tsx
import { useRef, useState } from "react";
import {
  Gyro,
  PanoViewer,
  Sphere,
  type GyroHandle,
} from "@ericchen1990/pano-view";

export function GyroExample() {
  const gyroRef = useRef<GyroHandle>(null);
  const [enabled, setEnabled] = useState(false);

  const toggle = async () => {
    if (enabled) {
      setEnabled(false);
      return;
    }
    // iOS requires this call to run directly inside a user gesture.
    setEnabled((await gyroRef.current?.requestPermission()) ?? false);
  };

  return (
    <>
      <button onClick={() => void toggle()}>
        {enabled ? "Disable gyro" : "Enable gyro"}
      </button>
      <PanoViewer style={{ height: 560 }}>
        <Gyro
          ref={gyroRef}
          enabled={enabled}
          camroll
          friction={0}
          softstart={0.5}
          touchMode="full"
          onDenied={() => setEnabled(false)}
        />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

`camroll`（默认 `true`）根据设备的翻滚角（roll）调整相机倾斜。`friction` 接受 `0` 到 `0.99`；越高越平滑但延迟更大。`softstart` 为启用时的混合时长（秒，默认 `0.5`）。`desktopSupport` 默认为 `false`，因桌面浏览器可能暴露 API 却无物理传感器。

`touchMode` 控制触控拖拽与设备运动的组合方式：

- `off` 忽略触控 yaw/pitch，仍保留双指 FOV。
- `horizontaloffset` 仅加水平偏移。
- `full` 加水平与垂直偏移；设备移动时垂直偏移会回到物理朝向。
- `disablegyro` 在下一次触控时关闭当前陀螺仪会话。

关闭时默认使用 `exitMode="level"`，保持水平朝向和缩放，将俯仰回到水平并消除侧倾。选择 `"keep"` 可同时保留关闭时的俯仰，选择 `"restore"` 可回到收到第一笔有效传感器数据时的视角。三种方式都消除侧倾。`softstop` 默认 `0.5` 秒，设为 `0` 或系统已开启减少动态效果时会立即应用。进入 VR 时普通陀螺仪暂停，VR 独立处理进入和退出。

`GyroHandle` 暴露 `resetSensor(yaw?, pitch?)`、`isAvailable()`、`isEnabled()` 与 `requestPermission()`。陀螺仪活动会暂停 `AutoRotate`，并计为查看器交互以用于空闲追踪。传感器 API 通常需要 HTTPS。跨域 iframe 需宿主页允许，例如 `allow="gyroscope; accelerometer"` 与兼容的 `Permissions-Policy` 头。

### 属性

- `enabled` — 默认 `false`。iOS 须在用户手势里先 `requestPermission()` 再设为 `true`。
- `camroll` — 默认 `true`。
- `mode` — 默认 `"gravity"`，可设为 `"relative"` 以开启时的姿态为基准。
- `absolute` — 默认 `false`，设为 `true` 时水平朝向跟随罗盘。
- `north` — 表示正北的全景 yaw，单位为度，默认 `0`。
- `friction` — `0`–`0.99`，默认 `0`。
- `touchMode` — 默认 `"full"`；取值见上文。
- `softstart` — 启用时的混合秒数，默认 `0.5`。
- `exitMode` — `"level"`（默认）、`"keep"` 或 `"restore"`。
- `softstop` — 关闭后的过渡秒数，默认 `0.5`。
- `desktopSupport` — 默认 `false`。
- `onAvailable` / `onUnavailable` — 传感器能力探测结果变化时。
- `onEnable` / `onDisable` — 会话实际开启 / 关闭时。
- `onDenied` — 权限被拒绝时（示例中常用来把 `enabled` 设回 `false`）。

这些是 `Gyro` 组件自身的回调。`PanoEvents` 上的 `onGyro*` 订阅同一事件总线，供查看器级监听使用。

## WebVR

VR 设置按桌面模拟与手机分屏分别保存到 v2 存储，不继承旧版 v1。Reset 仅重置当前回退模式，未进入 VR 时重置两种模式。默认 `none` 使用每眼垂直 FOV 80°、虚拟眼距 60 mm 和居中光轴，不根据屏幕尺寸校准。只有手机自动尺寸查询 DPDB（5 秒超时），冲突结果需要手动校准；识别手机不会自动选择镜头。显式 props 优先，相关设置项只读。桌面解锁期间顶部按钮常显；锁定后空闲 3 秒淡出，悬停、键盘焦点或设置面板打开时保持显示。


`WebVR` 为最近的 `PanoViewer` 增加沉浸式观看。独立头戴设备使用 `immersive-vr` WebXR 会话。手持 Android 手机和平板使用设备方向的立体分屏，因为手机 Chrome 的 WebXR 会话会要求安装已停用的 Google VR Services。其他没有 WebXR 的手机同样使用立体分屏；桌面可提供鼠标驱动的模拟 VR 预览。进入 VR 由宿主通过查看器句柄触发；内置 chrome 仅在会话中显示退出 VR 与 MobileVR 设置（空闲后淡出）。

```tsx
import { useRef } from "react";
import {
  PanoViewer,
  Sphere,
  WebVR,
  type WebVRHandle,
} from "@ericchen1990/pano-view";

export function WebVRExample() {
  const webVRRef = useRef<WebVRHandle>(null);

  return (
    <PanoViewer style={{ height: 560 }}>
      <WebVR
        ref={webVRRef}
        chrome
        fakeSupport
        mobileVr
        onEnterVR={(mode) => console.log("Entered", mode)}
      />
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
  );
}
```

句柄暴露 `enterVR()`、`exitVR()`、`toggleVR()`、`isAvailable()`、`isEnabled()`、`getMode()`、`getState()`、`subscribe()`、`requestPermission()` 与 `resetSettings()`。模式为 `"webxr"`、`"mobilevr"`、`"fake"`。`profile` 接受 `"none"`、`"cardboard-v1"`、`"cardboard-v2"`、`"gear-vr"`、`"daydream"`，或自定义 `{ fov, ipdMm, k1, k2, screenToLensMm?, trayDistanceMm? }` 镜头配置。在已知物理屏幕尺寸时，MobileVR 会用瞳距与可选的托盘到镜片高度（`trayDistanceMm`；Cardboard V1 为 `35`）放置每只眼睛的光轴；`0` 或省略则保持垂直方向居中。当 `screensize` 为 `"auto"` 时，MobileVR 会加载 Cardboard Device Parameter Database（`databaseUrl`，默认 Google 公开 DPDB）估算对角线英寸；传 `""` 或 `null` 可跳过请求。无法识别时触发 `onUnknownDevice`，并继续使用镜头预设 FOV（尺寸未知前不做托盘偏移）。MobileVR 设置值会版本化并保存在当前源的 `localStorage` 中；`resetSettings()` 会清除该存储并恢复 props 或内置默认（Setup 面板也有 Reset）。VR 中中心准星显示十字；注视可交互热点时绘制顺时针填充环，经 `cursorDwellMs`（默认 1500）后触发热点点击。设 `cursorDwellMs={0}` 可保留准星但不自动点击。模拟桌面 VR（`fake` 模式）默认请求指针锁定（`mousePointerLock`），隐藏光标并用鼠标环视；右键释放鼠标但保留 VR，左键点击画面重新锁定（该次点击只恢复锁定）。解锁时隐藏准星并停止注视动作，重新锁定后重新计时。桌面十字及进度环为头显尺寸的 60%。保留浏览器原有 Esc 行为；锁定被拒绝或不支持时保留普通鼠标，可再次左键重试。回退会话通过 Screen Wake Lock API 或在不支持时的循环隐藏视频保持屏幕常亮（`wakelock`）。

WebXR 需要 HTTPS 与用户手势。移动端传感器访问也需要 HTTPS，iOS 可能需显式权限提示。嵌入查看器需要适当的 `xr-spatial-tracking`、`gyroscope`、`accelerometer` 权限。iframe 内容和视频控件在支持时使用空间界面。热点及其 tooltip 在沉浸式 VR 中作为场景对象呈现，并响应配置的凝视或控制器输入。

### 属性

- `chrome` — 默认 `true` 挂载会话内退出 / 设置界面（不含进入 VR 按钮）。也可传外观对象：`background`（默认 `rgba(16, 24, 32, 0.78)`）、`color`（`#ffffff`）、`accent`（`#7dd3fc`）、`borderRadius`（`6`）、`fontSize`（`14`）、可选 `fontFamily`、可选 `setupTitle`。会话按钮约 3 秒无操作后淡出，与查看器的指针 / 滚轮 / 键盘交互后再次显示。
- `mobileVr` — 默认 `true`。
- `desktopSupport` — 默认 `false`（与 `Gyro` 的同名 prop 独立）。
- `fakeSupport` — 默认 `true`，允许鼠标驱动的桌面模拟 VR。
- `screensize` — `"auto"`（出厂 / 省略时的存储默认）或英寸数；数字会被夹到 **3–20** 并保留一位小数。
- `databaseUrl` — `"auto"` 屏幕尺寸时使用的 Cardboard DPDB URL。默认 `https://storage.googleapis.com/cardboard-dpdb/dpdb.json`。传 `""` 或 `null` 可关闭在线查询。
- `profile` — 省略时用已存设置，出厂为 `"none"`。也可传 `"none"`、`"cardboard-v2"`、`"gear-vr"`、`"daydream"`，或自定义 `{ fov, ipdMm, k1, k2, screenToLensMm?, trayDistanceMm?, label?, id? }`。`trayDistanceMm` 为头显托盘底边到镜片中心的毫米距离；`0` / 省略时垂直光轴保持屏幕中心。
- `absolute` — 默认 `false`。MobileVR 的俯仰跟随重力，水平朝向从进入 VR 时的画面开始。启用 `absolute` 可让水平朝向跟随罗盘。WebXR 直接跟踪头显姿态。
- `north` — 默认 `0`。启用 `absolute` 时，全景中代表北方的 yaw。
- `friction` — 默认 `0`（范围 `0–0.99`）。MobileVR 陀螺仪平滑；正常观看保持 `0`。
- `touchSupport` — 手机端默认 `true`，桌面传感器模拟默认 `false`。单指拖动可调整 MobileVR 的水平朝向和俯仰，陀螺仪继续跟随设备转动。设为 `false` 可以避免镜筒托盘误触导致视角移动。
- `oversampling` — 默认 `1`，夹到 **0.5–2**。仅放大 MobileVR 畸变离屏目标（视口不变）。WebGL WebXR 在会话开始前设置 framebuffer 缩放（会话中途不可改）。原生 WebGPU XR 忽略该值，因为 three.js r185 不会把 `scaleFactor` 传给投影层。
- `foveation` — 可选 WebXR 固定注视点渲染，范围 **0–1**。省略则用设备默认；`0` 为全分辨率，`1` 为边缘最大降采样。
- `frameRate` — 可选 WebXR 目标刷新率，可指定 `"low" | "mid" | "high"` 或具体 Hz（取最接近的支持值）。默认 `"high"`。设备拒绝请求时，会话以当前刷新率继续运行。
- `cursor` — 默认 `true`；`false` 关闭中心准星。
- `cursorDwellMs` — 默认 `1500`；`0` 不自动点击。
- `wakelock` / `mousePointerLock` — 默认均为 `true`。
- `onAvailable` / `onUnavailable` — VR 能力变化。
- `onEnterVR` / `onExitVR` — 参数为模式 `"webxr" | "mobilevr" | "fake"`。
- `onDenied` — 权限或会话被拒绝，参数为可选 `error`。
- `onUnknownDevice` — `"auto"` 屏幕尺寸无法从 DPDB 解析时（URL 关闭、无匹配或请求失败）。

## 鼠标、触控与键盘控件

`PanoViewer` 默认启用 `MouseControls`、`TouchControls` 与 `KeyboardControls`。通过 `controls` 配置共享选项；仅当需要覆盖某通道属性时渲染对应控件组件。子实例会替换默认实例 — 无需先将通道设为 `false`。将 `controls.mouse` / `touch` / `keyboard` 设为 `false` 可关闭该通道。

可以在展示过程中实时调整这三个开关。例如，`controls={{ mouse: false, keyboard: true, touch: false }}` 保留默认的键盘控制，触屏手势可用于滚动页面。用 `controls={false}` 关闭三个默认通道，用 `contextMenu={false}` 关闭查看器右键菜单。自动旋转和程序化导航仍可移动视角。若显式渲染了控件子组件，可在相应组件上设置 `enabled={false}`。

```tsx
<PanoViewer
  controls={{
    invert: false,
    bouncingLimits: false,
    mouse: { zoomSpeed: 0.12, wheel: true, buttons: ["left"] },
    touch: { pinchZoom: true },
    keyboard: { enabled: true, rotateSpeed: 90 },
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

**鼠标**（指针类型 `mouse` / `pen`）：拖拽环视与可选滚轮缩放。默认：`rotateSpeed` `0.35`，`zoomSpeed` `0.08`，`wheel` `true`，`buttons` `["left"]`。

### MouseControls

通过 `controls.mouse` 或渲染子组件 `<MouseControls />` 覆盖默认通道。自行渲染子组件时**不会**继承 `controls.fovSpeed`，需要的话请直接传到组件上。

- `enabled` — 默认 `true`。
- `rotateSpeed` — 默认 `0.35`（相对位移缩放；`0` 关闭旋转）。
- `zoomSpeed` — 默认 `0.08`；滚轮实际步进为 `deltaY * zoomSpeed`。
- `wheel` — 默认 `true`。
- `invert` — 默认 `false`；可覆盖共享 `controls.invert`。
- `buttons` — 默认 `["left"]`；取值 `"left" | "middle" | "right"`。
- `fovSpeed` — 省略则不封顶；有值时把单次滚轮步进夹到 `±fovSpeed`（不是按秒限速）。

### TouchControls

单指拖拽与可选双指缩放。通过 `controls.touch` 或渲染 `<TouchControls />` 覆盖。

- `enabled` — 默认 `true`。
- `rotateSpeed` — 默认 `0.35`，语义同鼠标。
- `invert` — 默认 `false`。
- `pinchZoom` — 默认 `true`。捏合按两指距离比改 FOV，不受 `fovSpeed` 限制。

### KeyboardControls

按住方向键（或自定义绑定）连续环视 / FOV。通过 `controls.keyboard` 或渲染 `<KeyboardControls />` 覆盖。自行渲染时同样不会继承 `controls.fovSpeed`。

- `enabled` — 默认 `true`。
- `rotateSpeed` / `zoomSpeed` — 默认 `60` / `30`（度/秒）。
- `shiftMultiplier` — 默认 `3`。
- `invert` — 默认 `false`，仅翻转上下。
- `fovSpeed` — 省略不封顶；有值时按 `min(zoom, fovSpeed * dt)` 限制。
- `keys` — 按动作整组替换；未写出的动作保留默认；空数组等于解绑该动作。匹配时同时比较 `event.key` 与 `event.code`（均转小写）。
- `onPreviousScene` / `onNextScene` — 有绑定时按键仍会 `preventDefault`；无回调则不换场景。

`controls` 上跨模式共享选项：`enabled`、`invert`（鼠标/触控拖拽方向）、`bouncingLimits`、`fovSpeed`、`frictionStop`（默认 `0.01`），以及既有阻尼 / 惯性选项。

### 覆盖某个控件通道

用所需 props 渲染组件。该通道的默认实例会被跳过：

```tsx
import { useState } from "react";
import {
  KeyboardControls,
  Scenes,
  PanoViewer,
  cycleSceneId,
  type Scene,
} from "@ericchen1990/pano-view";

export function KeyboardExample({ scenes }: { scenes: Scene[] }) {
  const [activeSceneId, setActiveSceneId] = useState(scenes[0]!.id);

  return (
    <PanoViewer style={{ height: 560 }}>
      <KeyboardControls
        keys={{
          left: ["ArrowLeft", "a"],
          right: ["ArrowRight", "d"],
          up: ["ArrowUp", "w"],
          down: ["ArrowDown", "s"],
          zoomIn: ["=", "+"],
          zoomOut: ["-", "_"],
          previousScene: ["[", "PageUp"],
          nextScene: ["]", "PageDown"],
        }}
        rotateSpeed={60}
        zoomSpeed={30}
        onPreviousScene={() => {
          const next = cycleSceneId(scenes, activeSceneId, -1);
          if (next) setActiveSceneId(next);
        }}
        onNextScene={() => {
          const next = cycleSceneId(scenes, activeSceneId, 1);
          if (next) setActiveSceneId(next);
        }}
      />
      <Scenes scenes={scenes} activeSceneId={activeSceneId} />
    </PanoViewer>
  );
}
```

按住移动与缩放键以度/秒连续运动（`rotateSpeed` / `zoomSpeed`）。按住 Shift 乘以倍率（`shiftMultiplier`，默认 `3`）。场景与重置绑定每次按键触发一次。画布须获得焦点才能接收按键（先点击查看器）。

默认绑定：方向键与 WASD 环视；放大用 `+` 与 `=`，缩小用 `-` 与 `_`；`0` 重置；`[` / `PageUp` 与 `]` / `PageDown` 为上一/下一场景（无回调时不换场景，但仍可能拦截按键）。`MouseControls` 与 `TouchControls` 同样可用子组件覆盖。仅当需要关闭某通道时使用 `controls.mouse={false}` / `controls.touch={false}` / `controls.keyboard={false}`。

## 全景坐标事件

当创作 UI 需要光标下的球面位置时，使用全景指针回调。事件位置与相机使用相同的对外角度约定：yaw 为正向右，pitch 为正向上。

```tsx
import {
  PanoViewer,
  Sphere,
  panoPositionToVector3,
  type HotspotPosition,
} from "@ericchen1990/pano-view";

export function PlacementExample() {
  const place = (position: HotspotPosition) => {
    const worldPosition = panoPositionToVector3(position, 10);
    console.log(position, worldPosition);
  };

  return (
    <PanoViewer
      onPanoramaClick={({ position }) => place(position)}
      onPanoramaDoubleClick={({ position }) => console.log("double", position)}
      onPanoramaPointerMove={({ position }) => console.log("move", position)}
      style={{ height: 560 }}
    >
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
  );
}
```

`normalizePanoPosition`、`normalizePanoYaw`、`clampPanoPitch` 与 `vector3ToPanoPosition` 也会导出，供受控创作流程使用。Yaw 归一化到 `[-180, 180)`。Pitch 钳制到 `[-90, 90]`；在任一极点，yaw 归一化为 `0`，因为该处 yaw 不唯一确定一点。

## PanoEvents

`PanoEvents` 对应 krpano 全局 `<events>` 元素的 React 版本。在 `PanoViewer` 内渲染一个或多个实例以订阅查看器级生命周期与交互回调。多个实例可并存（类似 krpano 命名 events）；各自维护 `idleTime`。在自定义子组件内组合时使用 `usePanoEvents`。

### usePanoEvents

```tsx
import {
  AutoRotate,
  PanoEvents,
  PanoViewer,
  Sphere,
} from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <PanoEvents
    idleTime={3000}
    onIdle={() => console.log("idle")}
    onIdleEnd={() => console.log("active again")}
    onViewSettled={(view) => console.log("settled", view)}
    onViewInteractionStart={({ source }) => console.log("drag", source)}
    onClick={({ position }) => console.log("pano click", position)}
    onEnterFullscreen={() => console.log("fullscreen")}
    onAutoRotateOneRound={() => console.log("full turn")}
  />
  <AutoRotate enabled />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>;
```

支持的回调（适用处标注 krpano 名称）：

- 视图：`onViewChange`（`onviewchange`）、`onViewSettled` — 参数均为 `{ yaw, pitch, fov }`。视角变化时发 `viewchange`；惯性/补间首次停稳或指令动画结束时发 `viewsettled`。
- `onViewInteractionStart` / `onViewInteractionEnd` — `{ source }`，`source` 为 `"mouse" | "touch" | "keyboard"`。
- 全景外壳上的指针（非热点）：`onClick`、`onDoubleClick`、`onPointerDown`、`onPointerUp`、`onPointerMove`、`onContextMenu` — 参数为 `PanoramaPointerEvent`（`position`、`nativeEvent`、`button`、`buttons`、`clientX`、`clientY`、可选 `pointerId`）。
- `onWheel` — 仅鼠标滚轮；触控捏合不会合成 wheel 事件。参数 `{ delta, nativeEvent }`，`delta` 与 `WheelEvent.deltaY` 同号。
- 空闲：`onIdle` / `onIdleEnd`，每实例 `idleTime`（毫秒，默认 `2000`）
- 全屏：`onEnterFullscreen` / `onExitFullscreen`（无参数）
- `onResize` — `{ width, height }`，来自画布 content-box 的 `ResizeObserver`
- 自动旋转：`onAutoRotateStart` / `onAutoRotateStop` / `onAutoRotateOneRound`（无参数）
- 陀螺仪：`onGyroAvailable` / `onGyroUnavailable` / `onGyroEnable` / `onGyroDisable` / `onGyroDenied`（无参数）
- VR：`onVRAvailable` / `onVRUnavailable` / `onVREnter` / `onVRExit` / `onVRDenied` / `onVRUnknownDevice`。进入与退出携带模式 `"webxr" | "mobilevr" | "fake"`；`onVRDenied` 可带可选 `error`。

`PanoViewer` 现有的 `onViewChange` / `onPanoramaClick` / `onPanoramaDoubleClick` / `onPanoramaPointerMove` props 仍受支持，共用同一事件总线。`usePanoEvents` 与 `<PanoEvents>` 接受同一组 props，hook 无返回值。

资源加载回调由各组件提供：`Sphere` 使用 `onLoad`、`onError` 和 `onPreviewError`；`Tile` / `SphereTile` 使用 `onLoadProgress`、`onTileError` 和 `onPreviewError`。各源通过 `onReady` 报告首次可绘制状态；`Scenes` 通过 `onSceneReady`、`onTransitionEnd` 和 `onTransitionError` 报告场景状态。本包不逐一实现 krpano 的 XML 加载与逐帧渲染事件；VR 生命周期请使用上方的 `onVR*`。

## PanoContextMenu

`PanoViewer` 会始终屏蔽浏览器原生右键菜单（包括画布、内置界面与其他叠加层），并挂载默认右键菜单。默认项：**Reset view** 与 **Enter fullscreen** / **Exit fullscreen**（文案与图标随全屏状态变化），中间有分隔线。

```tsx
<PanoViewer style={{ height: 560 }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

关闭默认菜单（浏览器原生菜单仍会被屏蔽；若仍需自定义菜单，请自行挂载 `PanoContextMenu`）：

```tsx
<PanoViewer contextMenu={false}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

保留默认项的同时调整外观：

```tsx
<PanoViewer contextMenu={{ appearance: { opacity: 0.92, borderRadius: 8 } }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

### 在不重建默认项的情况下添加项

使用 `append` 或 `prepend` 保留内置 Reset / Fullscreen 条目，仅添加自定义项：

```tsx
<PanoViewer
  contextMenu={{
    append: [
      "separator",
      {
        id: "copy",
        label: "Copy yaw / pitch",
        onSelect: ({ position }) => {
          void navigator.clipboard.writeText(
            `${position.yaw.toFixed(1)}, ${position.pitch.toFixed(1)}`,
          );
        },
      },
    ],
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

### 内置预设

需要自定义顺序时，按 id 复用内置预设，无需重写全屏进入/退出状态：

- `"resetView"` — 重置视图
- `"fullscreen"` — 进入 / 退出全屏及对应图标
- `"separator"` — 水平分隔线

```tsx
<PanoViewer
  contextMenu={{
    items: [
      "resetView",
      "separator",
      {
        id: "copy",
        label: "Copy yaw / pitch",
        onSelect: ({ position }) => {
          void navigator.clipboard.writeText(
            `${position.yaw.toFixed(1)}, ${position.pitch.toFixed(1)}`,
          );
        },
      },
      "separator",
      "fullscreen",
    ],
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

使用 `{ preset: "fullscreen", label: "…" }` 可覆盖预设菜单项的显示文案；预设还可覆盖 `id`、`className`、`style`、`disabled`、`hidden`。在 prop 外完全手动组装时（例如自定义 `PanoContextMenu` 子组件），调用 `createPanoContextMenuPresets({ reset, toggleFullscreen, isFullscreen })` 并使用 `.resetView` / `.fullscreen` / `.defaults`。

具体项可使用 `icon` React 节点或 `image` URL（可用 `imageAlt`）。条目还可设 `disabled`、`hidden`、`className`、`style`。`onSelect` 上下文含 `position`、`view`、`nativeEvent` 与 `close()`。分隔线始终来自 `"separator"` 预设。

传入 `items` 时会忽略 `prepend` / `append`。`children` 为完全自定义渲染：`(props: { event, view, close }) => ReactNode`，优先于 `items`；打开、关闭与定位仍由组件处理。也可用 `className`、`style`、`itemClassName`、`separatorClassName`。

外观字段与默认值：`background` `#161616`，`color` `#f4f4f4`，`border` `"1px solid #2e2e2e"`，`borderRadius` `8`，`shadow` `"0 8px 24px rgba(0,0,0,0.45)"`，`opacity` `1`（仅背景，钳制到 `[0.4, 1]`；标签与图标保持不透明），`fontSize` `13`，可选 `fontFamily`（未设置时继承宿主页面），`minWidth` `180`，`padding` `4`，`iconSize` `16`，`itemPadding` `"6px 10px"`，`itemHoverBackground` `#2a2a2a`，`itemDisabledColor` `#777777`，`separatorColor` `#333333`，`separatorMargin` `"4px 6px"`。若需半透明填充而不使用 `opacity`，仍可传 `background: "rgba(...)"`。

完全自定义 DOM 菜单时，设 `contextMenu={false}` 并渲染 `PanoContextMenu` 子组件。不要同时挂载默认菜单与子 `PanoContextMenu`。避免与 `controls.mouse.buttons: ["right"]` 同时使用 — 两者都会占用右键。

## 共享热点约定与可序列化定义

每个热点有 `id`，以及可选的共享字段与语义交互回调。点热点此外还使用受控 `position`、角度 `width`/`height`、热点 `mode` 与下文缩放选项。`interactive={false}` 保持热点可见，同时让绘制工具接收其下方的全景指针事件。`pointerEvents="none"` 忽略鼠标、触控与笔，事件穿透到全景，热点仍可键盘交互。可交互热点悬停时画布光标为 `pointer`；若设置了热点 `cursor` 则使用该值。

共享字段默认与用法：

- `visible` — 默认 `true`。
- `renderOrder` — 点热点默认 `0`；多边形 / 折线默认 `10`。
- `opacity` — 默认 `1`；作用于点热点纹理 / iframe 等。
- `selected` — 默认 `false`；为 `true` 时画出约 3px 选中框（创作态常用）。
- `interactive` — 默认 `true`；`pointerEvents` 默认 `"auto"`。
- `onHoverChange(hovered, event)` — 第一个参数为布尔悬停态，第二个为交互事件。
- `onClick` — 位置与输入源（`"pointer"` 或 `"keyboard"`）。
- 点热点拖拽：`draggable` 开启后，`onDragStart` 在开始拖动时触发，`onPositionChange` 在移动中报告新位置（宿主须写回状态），`onDragEnd` 在释放时触发。多边形 / 折线的同名回调携带顶点集合，见对应组件节。

各点热点省略 `width` / `height` 时的默认角尺寸：`ImageHotspot` / `SequenceHotspot` `12×8`；画布 `GraphicHotspot` `10×10`（`kind: "svg"` 走图像路径时为 `12×8`）；`VideoHotspot` `16×9`；`AudioHotspot` `8×8`；`TextHotspot` `16×6`；`IframeHotspot` `18×12`。

```tsx
<TextHotspot
  id="caption"
  pointerEvents="none"
  position={{ yaw: 12, pitch: -8 }}
  text="Decorative label"
/>
```

点热点可使用 `draggable`、`onDragStart`、`onPositionChange`、`onDragEnd`；宿主须将报告的位置写回状态。多边形与折线热点通过 `onVerticesChange` 报告受控 `vertices`。

每个热点可在锚点显示 tooltip。将字符串或 `{ text?, image?, imageAlt? }` 作为 `tooltip` 传入。默认 `tooltipTrigger` 为 `"always"`：有内容且热点可见时气泡常驻屏幕。点击热点不会切换显示。可选 `tooltipTrigger="hover"` 在指针悬停或键盘焦点时显示；`"click"` 固定显示直至再次点击热点或点击空白全景。hover 与 click 触发需要 `interactive` 且 `pointerEvents` 不为 `"none"`。

`tooltipPlacement` 为 `"top"`（默认）、`"bottom"`、`"left"`、`"right"`。均为屏幕方向：气泡位于热点投影边界该侧之外，避免遮挡旋转后的图形（如箭头）。`tooltipOffset` 为屏幕空间间距（CSS 像素，默认 `12` / `DEFAULT_HOTSPOT_TOOLTIP_OFFSET`）。

VR 中，气泡沿双眼中心视图里的热点投影边缘定位。固定尺寸和间距以进入 VR 前的查看器高度为基准。气泡在双眼中使用同一空间位置，`tooltipMode="surface"` 使用朝向球心的贴面姿态。气泡超过两眼共同可用宽度的 80% 时换行，悬停跟随当前启用的 VR 输入。

`tooltipMode` 默认 `"billboard"`（悬浮），可设为 `"surface"`（贴合球面）。`tooltipScaleMode` 默认 `"inherit"`，跟随热点实际缩放规则；悬浮提示可独立设为 `"fov"` 或 `"fixed"`，贴合提示始终随 FOV 缩放。气泡字号和样式以热点 `referenceFov`（默认 `75`）为基准，间距继续使用屏幕像素。多边形、折线本体始终贴合球面，不支持悬浮、距离或缩放模式；其提示默认悬浮并随 FOV 缩放，也支持独立配置。新旧项目省略配置均采用这些默认值。

可选 `tooltipAppearance` 覆盖气泡绘制。未设字段保留库默认主题（`DEFAULT_HOTSPOT_TOOLTIP_APPEARANCE`）：背景、文字色、边框、圆角、阴影、内边距与字号。

```tsx
<ImageHotspot
  id="gallery"
  ariaLabel="Open gallery"
  position={{ yaw: 28, pitch: -4 }}
  src="/hotspots/gallery.webp"
  tooltip={{ text: "Courtyard gallery", image: "/hotspots/gallery-thumb.webp" }}
  tooltipPlacement="top"
  tooltipOffset={16}
  tooltipAppearance={{
    background: "rgba(12, 28, 36, 0.88)",
    color: "#e7f2f5",
    border: "1px solid rgba(56, 84, 91, 0.9)",
    borderRadius: 10,
    shadow: "0 10px 28px rgba(0, 0, 0, 0.42)",
    padding: 10,
    fontSize: 13,
  }}
/>
```

按悬停触发的提示框示例：

```tsx
<GraphicHotspot
  id="marker"
  ariaLabel="Signal"
  position={{ yaw: -18, pitch: 9 }}
  graphic={{ kind: "ring" }}
  tooltip="Hover for details"
  tooltipTrigger="hover"
  tooltipPlacement="right"
/>
```

持久化或宿主编辑器可使用导出的判别联合类型 `HotspotDefinition`。渲染时按 `type` 区分各变体；使用穷尽检查的 `switch` 时，应覆盖联合类型中的全部热点类别：

```ts
import type { HotspotDefinition } from "@ericchen1990/pano-view";

const hotspots: HotspotDefinition[] = [
  { type: "image", id: "gallery", position: { yaw: 24, pitch: -5 }, src: "/hotspots/card.webp" },
  { type: "graphic", id: "marker", position: { yaw: -18, pitch: 9 }, graphic: { kind: "ring" } },
  { type: "sequence", id: "pulse", position: { yaw: -42, pitch: -7 }, src: "/hotspots/pulse.png", frameCount: 20 },
  { type: "video", id: "clip", position: { yaw: 48, pitch: 6 }, src: "/hotspots/clip.webm" },
  { type: "audio", id: "fountain", position: { yaw: -30, pitch: -8 }, src: "/hotspots/fountain.mp3", range: 90 },
  { type: "text", id: "caption", position: { yaw: 0, pitch: -16 }, text: "Courtyard overlook" },
  { type: "iframe", id: "guide", position: { yaw: -62, pitch: 4 }, src: "/hotspots/embed.html" },
  { type: "polygon", id: "zone", vertices: [{ yaw: 12, pitch: 4 }, { yaw: 22, pitch: 4 }, { yaw: 18, pitch: 14 }] },
  { type: "polyline", id: "route", vertices: [{ yaw: -8, pitch: 1 }, { yaw: 4, pitch: 8 }] },
];
```

定义仅含数据。在宿主中用 switch 渲染，应用特定的点击行为、受控媒体状态与错误报告属于宿主职责。项目 JSON 里的 `label` 不是组件 prop；`ProjectScenes` 会用 `hotspot.label || hotspot.id` 作为无障碍名称（`ariaLabel`）。`selected` 只存在于运行时 props，不会写入定义。

## ImageHotspot

`ImageHotspot` 在受控球面位置渲染图像。尺寸为角度（度），与画布分辨率无关。

```tsx
import { ImageHotspot, PanoViewer, Sphere } from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
  <ImageHotspot
    id="gallery"
    ariaLabel="Open gallery"
    position={{ yaw: 28, pitch: -4 }}
    width={18}
    height={10}
    mode="surface"
    src="/hotspots/gallery.webp"
    onClick={({ position }) => console.log("gallery", position)}
  />
</PanoViewer>;
```

设 `draggable` 并在 `onPositionChange` 中更新受控位置以移动选中热点。可点击热点需要 `ariaLabel`：PanoViewer 会创建内部语义控件以支持 Tab、Enter 与 Space，并显示 WebGL 焦点轮廓。

`ImageHotspot` 调用 `onLoad(texture)` 与 `onError(error)`。省略尺寸时默认 `width={12}`、`height={8}`。

用 `anchor={{ x, y }}` 指定尺寸变化时对准 `position` 的图片点。`(0, 0)` 是完整图片（含透明留白）的左上角；省略 `anchor` 时使用几何中心。可选循环动画：

```tsx
<ImageHotspot
  id="pin"
  ariaLabel="Map pin"
  position={{ yaw: 12, pitch: -8 }}
  src="/hotspots/pin.webp"
  anchor={{ x: 0.5, y: 1 }}
  animation={{ preset: "breathe", periodMs: 2400, intensity: 0.5 }}
/>
```

预设为 `breathe`（呼吸）、`swing`（轻摆）、`pulse`（双脉冲）、`shake`（轻抖）。省略 `animation` 保持静止。动画在移动端尺寸补偿之后缩放，并始终绕 `anchor` 变换，选定点不会漂移。四角定位（`corners`）会忽略 `anchor` 与 `animation`。系统开启 `prefers-reduced-motion: reduce` 时关闭预设。项目 JSON 中同一字段写在 `type: "image"` 热点上；callout 热点的 `animation` 仍表示展开时长，语义不同。

## PortalHotspot

在 `Scenes.renderHotspots` 中放置传送门，传入 `id`、`position` 和
`targetSceneId`。编辑器和项目 JSON 使用 `type: "portal"`，点击目标写为
`events.click: { type: "scene", sceneId: "hall" }`。目标支持球面全景、立方体瓦片和球面瓦片。

门框贴在全景表面，默认宽 `10°`、高 `16°`。转动会更新门内朝向。
缩放当前全景时，门框改变大小，门内预览保持目标场景的视野范围。
触屏设备同时为一扇优先门加载清晰图层，其他优先门复用较低分辨率的预览。
视角和内容静止时复用已渲染的画面。进入后沿用目标场景的 `initialView`，
默认视角为 yaw `0`、pitch `0`、FOV `75`，并应用目标场景的视角限制。
可为单扇门设置 `arrivalView={{ yaw: 35, pitch: -5, fov: 65 }}`，同时设定正对门洞时看到的基准视角和进入后的视角。
项目 JSON 也支持这个可选字段。门内画面仍会随游客转动，以设定的视角为基准产生视差。
WebGL 和 WebGPU 均支持穿门动画。减少动态效果、WebXR 和双眼模式会在目标就绪后直切。
React 的自定义 `onClick` 可替换默认进入行为，项目的热点事件可用 `preventDefault()` 取消。
开启 `enterOnZoom` 后，把鼠标或双指中点放在门洞上并放大即可进入。
手势焦点靠近唯一一扇门时可以轻微吸附，靠近多扇门时只缩放全景。
一次手势会保持已选目标。达到场景的放大上限后可继续放大以穿入。
目标场景仍在加载时，反向缩小可取消本次穿入。
编辑器可保存此选项，并在预览模式中试走。

`shape` 支持 `rectangle`、`circle` 和 `ellipse`。圆形以 `width` 作为角直径。
`frame.color` 设置边框颜色，`frame.thickness` 按短边比例设置粗细，取值为 `0` 到 `0.25`。
`frame.src` 可以使用门洞透明的 PNG 或 WebP。图片会填满边框外侧矩形，请将门洞形状和粗细调到与图片开口一致。
这些设置可以在编辑器修改，也会随项目 JSON 保存。

## GraphicHotspot

`GraphicHotspot` 接受内置 `circle`、`triangle`、`diamond`、`star`、`arrow`、`rectangle`、`ring` 图形、SVG URL，或带显式 viewBox 的安全 SVG path 数据。内置图形支持 `fill`、`stroke`、`strokeWidth`；矩形支持相对 `cornerRadius`（`0` 到 `0.5`）；环支持 `innerRadius`（相对外半径的比例，默认 `0.58`）。画布图形的 `strokeWidth` 是 **512 纹理**上的线宽（默认 `8`），与多边形屏幕像素线宽不同。`kind: "path"` 需要 `path` 与 `viewBox: [x, y, width, height]` 四元组。

```tsx
import { GraphicHotspot } from "@ericchen1990/pano-view";

<GraphicHotspot
  id="wayfinding"
  ariaLabel="Open wayfinding point"
  position={{ yaw: -18, pitch: 9 }}
  width={8}
  height={8}
  graphic={{
    kind: "ring",
    fill: "#df6b42",
    stroke: "#f5fbfc",
    strokeWidth: 8,
    innerRadius: 0.64,
  }}
  onClick={({ position }) => console.log("wayfinding", position)}
/>
```

三角形、菱形、星形与箭头使用相同绘制属性。三角形与箭头在 `rotation={0}` 时指向上方；用热点 `rotation` 调整方向。

```tsx
<GraphicHotspot
  id="direction"
  ariaLabel="Open next scene"
  position={{ yaw: 8, pitch: 2 }}
  rotation={45}
  width={8}
  height={8}
  graphic={{
    kind: "arrow",
    fill: "#df6b42",
    stroke: "#f5fbfc",
    strokeWidth: 8,
  }}
/>
```

`cornerRadius` 相对于渲染图形较短边：`0` 为直角，`0.5` 为最大圆角。该值为相对比例，不使用纹理像素作为单位。

`GraphicHotspot` 与 `ImageHotspot` 相同，使用 `onLoad(texture)` 与 `onError(error)`。内置 path 本地栅格化；仅接受 SVG URL 或 SVG `path` 加显式 `viewBox`，不接受任意 SVG 标记。画布图形默认角尺寸 `10×10`；`kind: "svg"` 走图像加载时默认 `12×8`。

## 热点模式与缩放行为

点热点通过 `mode` 统一设置朝向与放置方式：

- `mode="surface"` 将平面附着于局部全景表面。
- `mode="billboard"` 使平面始终朝向相机并浮于壳层前方。`distance` 是热点到相机的距离（世界单位，默认 `10`），减小该值可将热点移近相机。内置全景壳层约在 `1000` 单位；距离会自动限制在允许范围内，避免热点角点穿过壳层。
- 悬浮热点默认 `scaleMode="fixed"`，保持固定屏幕大小；可用 `scaleMode="fov"` 随视角缩放。贴合热点始终使用 `fov`，显式的 `fixed` 不生效。`scaleMode="fixed"` 补偿 FOV 变化，屏幕尺寸接近 `referenceFov`（默认 `75`）时的大小。
- 悬浮点热点默认启用跨设备尺寸适配：在触控设备与窄窗口中，投影短边小于 `targetSizePx`（默认 `44` CSS 像素）时最多放大 `maxScale`（默认 `2`）倍；已够大的热点不变。贴面、门户、四角媒体、多边形、折线与 VR 热点不受影响。可通过 `PanoViewer` / 项目的 `hotspotSizing`，或单点 `sizing` 配置。省略表示继承；`false` 恢复未适配前的尺寸；对象可重新启用并覆盖参数。优先级为单点 → 项目 → 查看器 → 内置默认。
- VR 中，悬浮热点朝向双眼中心，最近距离为 2 个世界单位。`fixed` 以普通模式在 `referenceFov` 下的画面高度占比为基准，使用实际双眼投影补偿尺寸。
- `rotation` 绕自身法线旋转（度）；正值顺时针，负值逆时针。`scale` 为角向 width/height 的整体正倍率，默认 `1`。

```tsx
<PanoViewer hotspotSizing={{ targetSizePx: 48, maxScale: 1.8 }}>
  <ImageHotspot
    id="callout"
    ariaLabel="Open callout"
    position={{ yaw: 18, pitch: 5 }}
    width={10}
    height={6}
    mode="billboard"
    distance={14}
    rotation={-12}
    scale={1.25}
    scaleMode="fixed"
    sizing={false}
    src="/hotspots/callout.webp"
  />
</PanoViewer>
```

```json
{
  "schemaVersion": 1,
  "hotspotSizing": { "targetSizePx": 48, "maxScale": 1.8 },
  "scenes": [
    {
      "id": "lobby",
      "source": { "viewerUrl": "lobby/viewer.json" },
      "hotspots": [
        {
          "type": "image",
          "id": "info",
          "src": "hotspots/info.webp",
          "position": { "yaw": 18, "pitch": 5 },
          "sizing": false
        }
      ]
    }
  ]
}
```

## PolygonHotspot

`PolygonHotspot` 用三个及以上受控 yaw/pitch 顶点渲染局部球面区域。支持凹多边形与 `-180°/180°` 接缝。组件会报告（而非渲染）自相交、包含极点或无法放入单半球的多边形。

```tsx
import { PolygonHotspot } from "@ericchen1990/pano-view";

<PolygonHotspot
  id="exhibit-zone"
  ariaLabel="Open exhibit zone"
  vertices={[
    { yaw: 16, pitch: 8 },
    { yaw: 31, pitch: 7 },
    { yaw: 27, pitch: 19 },
    { yaw: 19, pitch: 16 },
  ]}
  fill="#df6b42"
  fillOpacity={0.32}
  stroke="#f5fbfc"
  strokeWidth={2}
  strokeOpacity={0.8}
  strokeDashSize={8}
  strokeGapSize={4}
  draggable
  onVerticesChange={({ vertices }) => setZoneVertices(vertices)}
  onInvalid={(issues) => console.error(issues)}
/>
```

`strokeWidth` 为屏幕空间 CSS 像素，FOV 变化时视觉一致。`strokeDashSize` 与 `strokeGapSize` 同为 CSS 像素；省略或设 `strokeDashSize` 为 `0` 为实线。拖拽整体平移所有顶点，同时归一化 yaw、钳制 pitch。单顶点编辑由创作工作流提供，非运行时热点组件职责。

默认：`fill` `#df6b42`，`fillOpacity` `0.34`，`stroke` `#f5fbfc`，`strokeWidth` `2`，`strokeOpacity` `1`，`renderOrder` `10`。`onDragStart` / `onDragEnd` / `onVerticesChange` 的载荷是顶点事件（`vertices`、`startVertices`、`position`、`startPosition`），不是点热点的位置拖拽事件。`onInvalid` 的 `code` 为 `too_few_vertices`、`self_intersection`、`contains_pole`、`outside_hemisphere`。

设 `fillOpacity={0}` 可得仅轮廓闭合多边形。填充与轮廓共用相同球面边界采样，使轮廓沿填充区域的边界绘制。

## PolylineHotspot

`PolylineHotspot` 为至少两个 yaw/pitch 顶点的开放路径。与 `PolygonHotspot` 相同，使用 CSS 像素 `strokeWidth`、可选虚线（`strokeDashSize` / `strokeGapSize`）、可见性、语义交互、受控整路径拖拽与顶点变更回调，但不连接末点与首点，且无填充。

```tsx
import { PolylineHotspot } from "@ericchen1990/pano-view";

<PolylineHotspot
  id="guided-route"
  ariaLabel="Guided route"
  vertices={routeVertices}
  stroke="#75cbd3"
  strokeWidth={2}
  strokeOpacity={0.9}
  strokeDashSize={8}
  strokeGapSize={4}
  draggable
  onVerticesChange={({ vertices }) => setRouteVertices(vertices)}
/>;
```

`onInvalid` 仅报告一种无效运行时形状：少于两个顶点（`code: "too_few_vertices"`）。默认 `stroke` `#f5fbfc`、`strokeWidth` `2`、`strokeOpacity` `1`、`renderOrder` `10`。拖拽回调同样携带顶点集合（`PolylineVerticesChangeEvent`）。

## SequenceHotspot

`SequenceHotspot` 动画播放精灵图：等尺寸帧组成的竖向或横向条带。与常见 krpano 动画热点格式一致。`width` 与 `height` 应使用单帧宽高比，而非整条带。`playing` 由宿主受控；`fps` 默认 `12`，`loop` 默认 `true`，`frameDirection` 默认 `"vertical"`。省略尺寸时默认 `12×8`。

```tsx
import { SequenceHotspot } from "@ericchen1990/pano-view";

<SequenceHotspot
  id="pulse"
  ariaLabel="Play marker sequence"
  position={{ yaw: -42, pitch: -7 }}
  width={8}
  height={8}
  src="/hotspots/pulse-strip.png"
  frameCount={20}
  frameDirection="vertical"
  fps={12}
  loop
  playing={isPulsePlaying}
  onEnded={() => setPulsePlaying(false)}
  onError={({ error }) => console.error(error)}
/>;
```

序列加载使用 `onLoadProgress`（`{ id, total, loaded, failed }`）与 `onError`（`{ id, src, error }`）。另有 `onFrameChange`（`{ id, index, src }`）与 `onPlaybackStateChange`（`"playing" | "paused" | "ended"`，无 `"blocked"`）。组件不会自行改变 `playing`：请在 UI、点击处理、`onEnded` 或播放错误中更新该 prop。

## VideoHotspot

为 `VideoHotspot` 或 `ImageHotspot` 传入 `corners`，可将源画面的左上、右上、右下、左下固定到四个全景 yaw/pitch 角度。锚点需按顺时针顺序组成凸四边形，平移或缩放视角时仍贴在同一场景位置。省略 `corners` 时，使用 `position`、尺寸、放置方式和 `rotation` 定义矩形。调用 `rotateHotspotCorners(corners, degrees)` 可绕中心顺时针旋转四角。启用 `draggable` 后，使用 `onCornersChange` 提供的四角更新整个热点。viewer handle 的 `getHotspotCorners(id)` 可读取已挂载的矩形图片或视频热点在当前画面中的四角。

`VideoHotspot` 使用 `HTMLVideoElement` 与 `VideoTexture`。其 `playing` prop 同样受控：手动播放时初始化为 `false`，在点击处理或应用状态中切换。源变更或卸载时元素暂停并释放纹理。`playsInline` 默认 `true`，并使用与 `PanoVideo` 相同的内联播放属性。元素会隐藏挂在查看器内，以便移动端浏览器把它留在页面中。`muted` 默认 `false`，`loop` 默认 `false`，`preload` 默认 `"metadata"`（另可 `"none"` | `"auto"`），`volume` 默认 `1`（0–1）。省略尺寸时默认 `16×9`。非同源资源可设 `crossOrigin`（`""` | `"anonymous"` | `"use-credentials"`）。`showPlaybackIcon` 默认 `true`，视频暂停时在画面中央显示播放图标；播放中隐藏该图标。传入 `showPlaybackIcon={false}` 可保持画面无遮挡。项目视频热点接受同一字段。

```tsx
import { VideoHotspot } from "@ericchen1990/pano-view";

<VideoHotspot
  id="clip"
  ariaLabel="Play room video"
  position={{ yaw: 48, pitch: 6 }}
  width={18}
  height={10.125}
  mode="surface"
  src="/hotspots/room.webm"
  poster="/hotspots/room-poster.webp"
  playing={isClipPlaying}
  volume={0.8}
  onClick={() => setClipPlaying((playing) => !playing)}
  onEnded={() => setClipPlaying(false)}
  onPlaybackStateChange={(state) => console.log(state)}
  onPlaybackError={(error) => console.error(error)}
/>;
```

加载或进入 VR 不会自动开始播放。就绪事件和跳转不会重置通过 controller 设置的静音与音量；修改对应 prop 或切换源时才应用新的配置。需要静音播放时显式传入 `muted`。浏览器可能拒绝非静音或非手势播放。此时 `onPlaybackStateChange` 收到 `"blocked"`，`onPlaybackError` 收到浏览器错误；宿主仍控制 `playing` 并提供显式用户操作。

视频通过 `onError` 报告媒体与 poster 失败，参数含 `source: "poster" | "video"`。与 `SequenceHotspot` 相同，不会自行改变 `playing`，以保证源变更、卸载与 React StrictMode 生命周期可预测。

### 色键抠像

在图片或视频热点上设置 `chromaKey={{ color: "#00B140", threshold: 0.12, smoothing: 0.08 }}`，可将选中的背景色变为透明。项目 schema v1 中的图片与视频热点定义也接受同样的 `chromaKey` 对象。颜色使用六位 sRGB HEX 值。阈值和平滑度的范围是 0–1，默认分别为 0.12 和 0.08。阈值控制透明范围，平滑度控制过渡宽度，设为 0 时边缘为硬切。

WebGL 和 WebGPU 都支持矩形热点、四角热点和视频封面的抠像。图片和封面按可见像素响应指针，播放中的视频按矩形响应指针。`@ericchen1990/pano-view/ui` 提供 `ChromaKeyColorSampler`，可传入 `src`、`kind`、可选 `crossOrigin` 和 `onPick(color)`。远程素材需允许跨域读取纹理及像素。可在 [Playground](https://www.pano-view.com/chroma-key) 试用。

## AudioHotspot

`AudioHotspot` 在球面位置播放定向声音。立体声像跟随相机朝向。普通立体声模式下，默认 `range={360}` 让音量在转动视角时保持稳定。设为较小的角度（例如 `90`）时，视线偏离声源达到该角度会衰减至静音。

音频通过 Howler.js 的 Web Audio 模式播放（Howler.js 已包含在本包构建产物中，宿主无需另行安装）。文件需完成解码后才能开始播放，可使用 MP3 格式。`src` 可以是字符串或回退 URL 数组。组件不使用 HTML5 流式音频模式，以保留立体声像控制。

对于 `blob:` 等没有扩展名的音频地址，可传 `format="mp3"`，或按素材顺序传格式数组。`project.json` 中的音频定义也支持可选 `format` 字段。

`playing` 与 `VideoHotspot` 一样受控。`loop` 默认 `false`，`muted` 默认 `false`，`volume` 默认 `1`，`pauseWhenHidden` 默认 `true`。标签页重新可见时，仅恢复隐藏前正在播放、仍有效且 `playing` 仍为 `true` 的热点。首次用户手势会解锁音频；若自动播放被阻止，会报告 `"blocked"`，并在 `playing` 仍为 true 时于下一次指针或按键后重试 `play()`。

默认标记在 **停止**（扬声器）与 **播放**（扬声器 + 声波）之间切换。可用 `icon` 自定义停止图标、`playingIcon` 自定义播放图标。只设 `icon` 时两种状态共用该图。`marker={false}` 隐藏标记，仍保留定点声源。整个漫游共用或按场景切换的非空间背景音频请使用 [`BackgroundAudio`](#backgroundaudio)。

```tsx
import { AudioHotspot } from "@ericchen1990/pano-view";

<AudioHotspot
  id="fountain"
  ariaLabel="Fountain"
  position={{ yaw: -30, pitch: -8 }}
  src="/hotspots/fountain.mp3"
  playing={isFountainPlaying}
  loop
  volume={0.8}
  range={90}
  onClick={() => setFountainPlaying((playing) => !playing)}
  onEnded={() => setFountainPlaying(false)}
  onPlaybackStateChange={(state) => console.log(state)}
  onPlaybackError={(error) => console.error(error)}
/>;
```

与其他媒体热点相同，`AudioHotspot` 不会自行改变 `playing`。省略标记尺寸时默认 `8×8`。也可设 `crossOrigin`；加载失败走 `onError({ id, error })`，与 `onPlaybackError` 不同。

### Directional 3D Sound（3D 音效）

给 `AudioHotspot` 设置 `spatialAudio` 即可启用 HRTF 三维定位。佩戴耳机转动视角，可以听到声源随朝向变化。使用支持位置追踪的 WebXR 头显时，走动也会改变听到的方向和音量。全景画面继续保持居中。

声源方向来自热点的 `yaw` 和 `pitch`。`soundDistance={3}` 表示声源距全景中心 3 米，也是默认距离。标记的摆放距离由 `distance` 单独控制。默认 `range={360}` 时，转身会让声源逐渐变小，到正后方比正前方低 12 dB，仍然可闻。要让声音在指定角度衰减至静音，可将 `range` 设为 180° 或更小。单声道素材适合独立声源。

为每个音频热点单独管理 `playing`，访客就能独立播放或暂停该声源。

编辑器和 `project.json` 的音频热点均可配置这两个字段（`"spatialAudio": true, "soundDistance": 3`）。省略 `spatialAudio` 时沿用立体声定位。HRTF 不可用时降级为立体声定位，Web Audio 不可用时尝试普通音频播放。可体验 [Directional 3D Sound 示例](https://www.pano-view.com/directional-3d-sound)。

## TextHotspot

`TextHotspot` 将纯文本栅格化到 canvas 纹理。不接受 HTML 或 Markdown。`\n` 为硬换行；`whiteSpace="normal"`（默认）在热点角向宽度内自动换行，也可 `"nowrap"`。尺寸与其他点热点一样为度，默认面板 `16×6`。排版使用与 CSS 相同的名称（`fontFamily`、`fontSize`、`fontWeight`、`fontStyle`），但绘制在 canvas 上，非 DOM 样式。`fontSize` 为 canvas 像素（默认 96），不随面板高度缩放。`fontWeight` 默认 `600`，`fontStyle` 默认 `"normal"`。`align` 默认 `"center"`（`left` | `center` | `right`），`verticalAlign` 默认 `"middle"`（`top` | `middle` | `bottom`）。`color` 默认 `#f8fafc`；`background` 默认 `#111827`（空字符串跳过底板）；`backgroundOpacity` 默认 `0.72`。`padding` 默认 `0.08`，`borderRadius` 默认 `0.08`（相对较短边，`0`–`0.5`）。`lineHeight` 默认 `1.25`（相对字号的倍数）。`stroke` / `strokeWidth` 在 `strokeWidth > 0` 时描边（默认宽度 `0`）。

```tsx
import { TextHotspot } from "@ericchen1990/pano-view";

<TextHotspot
  id="caption"
  ariaLabel="Courtyard overlook"
  position={{ yaw: 0, pitch: -16 }}
  width={16}
  height={6}
  mode="billboard"
  scaleMode="fixed"
  text={"Courtyard overlook\nNorth terrace"}
  fontFamily="system-ui, sans-serif"
  fontSize={96}
  fontWeight={600}
  fontStyle="normal"
  align="center"
  verticalAlign="middle"
  color="#f8fafc"
  background="#111827"
  backgroundOpacity={0.72}
/>;
```

在热点绘制前于页面加载自定义 `fontFamily`。存在 `document.fonts.load` 时热点会等待，再用文档已有字体绘制。`onLoad(texture)` 与 `onError(error)` 与 `ImageHotspot` 一致。

## IframeHotspot

`IframeHotspot` 通过 `@react-three/drei` 的 `Html` `transform` 嵌入文档，故与纹理平面相同，遵循热点 mode、rotation 与缩放。iframe 为 DOM 叠加层，不会被全景壳层遮挡。无 `srcdoc` prop。

```tsx
import { IframeHotspot } from "@ericchen1990/pano-view";

<IframeHotspot
  id="guide"
  ariaLabel="Open visitor guide"
  position={{ yaw: -62, pitch: 4 }}
  width={18}
  height={12}
  mode="billboard"
  src="/hotspots/embed.html"
  pointerPolicy="hotspot"
/>;
```

`pointerPolicy="hotspot"`（默认）将 iframe 设为 `pointer-events: none`，点击与拖拽作用于 WebGL 平面。`"content"` 使页面可交互并阻止穿透拖拽。热点 `pointerEvents="none"` 也会强制 iframe 叠加层不捕获指针。`sandbox` 默认为 `allow-scripts allow-popups allow-forms`，不含 `allow-same-origin`。`referrerPolicy` 默认为 `strict-origin-when-cross-origin`。另可设 `title`（省略时用 `ariaLabel`）、`allow`、`loading`（`"eager"` | `"lazy"`）、`background`，以及 `onLoad` / `onError`。省略尺寸时默认 `18×12`。优先同源文档；许多第三方站点发送 `X-Frame-Options` 无法加载。

## CalloutHotspot

`CalloutHotspot` 放置圆形标记，并以动画引线展开信息卡片：先画出引线，再显示内容。内容可以是标题、正文、图片，或它们的组合。

```tsx
import { CalloutHotspot } from "@ericchen1990/pano-view";

<CalloutHotspot
  id="info"
  ariaLabel="Default style"
  position={{ yaw: -20, pitch: 6 }}
  trigger="hover"
  content={{
    title: "Default style",
    text: "The default style can be customized in the default settings.",
  }}
  line={{ angle: 45, length: 96, color: "#ffffff", width: 2 }}
  appearance={{
    background: "rgba(16, 20, 24, 0.86)",
    titleBackground: "#8b1e1e",
  }}
/>;
```

`trigger` 默认为 `"hover"`。`"click"` 切换显示，点击空白全景关闭。`"look"` 在相机朝向与标记夹角持续处于按 FOV 缩放后的进入角内达 `lookDelay`（毫秒，默认 `250`）后打开。`lookAngle`（度，默认 `6`）是 `referenceFov`（默认 `75`）下的进入半径；运行时在更大 FOV 下变宽、缩小时变窄，使屏幕命中范围大致稳定。离开阈值为该有效角度的 `1.5` 倍。`"always"` 挂载后常开。触摸设备上 `"hover"` 回退为点按切换。除 `"always"` 外，键盘 Enter/Space 均可切换。

`line.angle` 为屏幕角度（`0` 向右，`90` 向上）。`line.length` / `line.width` 为 CSS 像素。圆点尺寸沿用 `width` / `height`（默认 `3.2×3.2`），`marker.color` 控制圆点及外围半透明呼吸光晕（`prefers-reduced-motion` 下为静态光晕）。`appearance.background` 默认为深色半透明底板，保证正文可读；设为 `"transparent"` 可保持透空。标题与正文使用独立字号（`appearance.titleFontSize` 默认 `15`，`appearance.fontSize` 默认 `13`）；`appearance.padding` 默认 `12`。可选 `appearance.fontFamily` 同时作用于标题与正文（桌面未设置时继承宿主页面；WebXR 栅格回退到 `system-ui, sans-serif`）。字体须在设备上可用，或由宿主页面加载。callout 不使用共享的 `tooltip*` 字段。

**桌面 / 移动：** 引线与卡片经 `PanoHtml` 以 DOM 叠加层绘制（WebGPU 与 WebGL 共用）。**WebVR / WebXR：** 引线为细网格，卡片栅格化为纹理平面，以便立体模式下的凝视停留与看向触发。两者均使用标准 `meshBasicMaterial`，保持 WebGPU 兼容。VR 中栅格化文字不会像 DOM 卡片那样回流。

项目 JSON 使用 `type: "callout"` 与上述字段。参见 Playground `/callouts` 示例。

## Next.js 与 SSR

组件入口标记为客户端模块，应在 Client Component 边界内渲染。服务端加载配置时使用 `@ericchen1990/pano-view/data`。全景资源由浏览器加载；查看器本身无需 API 密钥，资源服务器仍需配置正确的访问权限与 CORS。

在 Client Component 或全局 CSS 中导入一次样式表：

```ts
import "@ericchen1990/pano-view/styles.css";
```

见 [样式表（HTML 叠加层）](#样式表html-叠加层)。

## 球面多分辨率瓦片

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

## 无障碍颜色矩阵与标签排版

`PanoFilter.colorMatrix` 接收只读的行优先 4×5 RGBA 矩阵（20 个有限数值，与 SVG
`feColorMatrix` 一致），在预设滤镜之后、显示/sRGB 颜色空间中应用。`intensity`
控制各效果与其输入颜色的混合比例，`enabled={false}` 关闭预设和矩阵。`colorMatrixScope="all"`
将矩阵同时应用于热点纹理；默认 `"panorama"` 保持原有行为。艺术预设始终仅作用于
全景。HTML 标签、iframe 和其他 DOM 界面仍由宿主设置样式。

热点的 `tooltipAppearance` 支持 `fontFamily`、`lineHeight`、`letterSpacing`，
配合 `fontSize` 使用。数字 `lineHeight` 为无单位倍数，数字 `letterSpacing` 为 CSS 像素。

回归验证：`pnpm --filter @ericchen1990/pano-view test`（Node 22+）。

## 常见问题与故障排查

### 为什么推荐立方体瓦片？

[`Tile`](#tile) 根据视野和缩放加载立方体瓦片，可避免将完整全景作为单张超大纹理加载，并避开当前球面渲染在极点附近的瑕疵。已有等距圆柱瓦片可使用 [`SphereTile`](#球面多分辨率瓦片)，同样支持按视野加载；瓦片化本身不会消除球面极点附近的渲染瑕疵。`Sphere` 适合尺寸可控的单张图像。预览图用于改善首次显示速度，仍应控制其尺寸。详见 [Sphere](#sphere)。

### 没有数据库，怎样发布多个场景？

保留转换目录结构，编写引用各 `viewer.json` 的 `project.json`，用 `loadPanoProject` 和 `ProjectScenes` 展示。将 React 构建产物和资源上传到静态托管即可。部署到 `/demo/` 等子目录时，项目入口也要带正确前缀；项目内部优先用相对地址。

### JSON 或纹理跨域加载失败？

先看浏览器 Network 与 Console，确认具体失败的是配置、预览还是瓦片。服务端/CDN 必须允许前端 origin 读取这些资源。公开资源可以使用 `Access-Control-Allow-Origin: *`；携带 Cookie 等凭据时必须使用明确允许的 origin 和 `Access-Control-Allow-Credentials: true`，动态响应 origin 时设置 `Vary: Origin`。浏览器可能只向 JavaScript 暴露 `Failed to fetch`，库不会据此断言原因。

`no-cors` 得到不可读取的 opaque 响应，不能解析 JSON，也不能用于需要 CORS 的 WebGL 纹理。应修改服务器配置，不能靠前端关闭安全检查。详见 [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) 和 [WebGL 纹理](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/Tutorial/Using_textures_in_WebGL)。

S3 控制台的公开读取 CORS 示例（替换成实际网站 origin）：

```json
[{
  "AllowedOrigins": ["https://app.example.com"],
  "AllowedMethods": ["GET", "HEAD"],
  "AllowedHeaders": ["Authorization"]
}]
```

CORS 不授予对象读取权限。使用 CDN 时也需确保实际响应带有正确头。参阅 [S3 CORS 官方说明](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html)。

### 404 或请求地址看起来不对？

比较 Network 中的完整 URL 与云端对象 key，检查 `baseUrl`、多一层目录、大小写及文件名。只换域名或前缀时调整根地址；内部文件也改名时使用资源映射。保留转换器的模板，尤其注意 `%v_%h` 与 `%h_%v` 的区别。

### 报 INVALID_JSON，响应却是 200？

打开响应正文检查是否为 HTML。常见原因是 SPA fallback 把不存在的 JSON 路径返回为首页，或认证系统重定向到登录页。修正配置地址和静态路由；HTTP 200 不代表内容一定是 JSON。

### JSON 正常，图片却是 401/403 或签名过期？

配置认证与图片读取权限分别处理。`requestInit` 的头和凭据只用于 JSON；配置 URL 的 token 不会自动附加到瓦片。为图片提供可用的公开 URL、签名 URL 或适合应用的认证访问方案。异步取得签名后再加载/映射，签名过期后重新获取；不要把临时凭据永久写入转换 JSON。

### 配置加载成功，为什么画面仍是空白？

检查 `PanoViewer` 的容器是否有非零高度、纹理是否成功，以及 Console 中的 WebGL 错误。保持 React、Three.js 和 React Three Fiber 单一副本。纯数据加载成功不代表资源可绘制，应观察 `onSceneReady` 和 `onTransitionError`。

### 预览正常，高清缺失或错位？

检查瓦片是否全部上传，使用实际层级尺寸及转换输出的 `urlTemplate`、`previewFaceOrder`、`indexBase`。不要假定层级总能乘二或混淆从零开始的逻辑地址与存储编号；自定义 resolver 需要返回原文件对应的地址。

### 热点不显示，或点击不跳转？

检查所属场景、`visible`、`interactive`、`pointerEvents`、角度与资源请求。场景过渡时热点会暂时隐藏。场景 ID 和热点 ID 按各自范围唯一，`action.sceneId` 必须存在；`preventDefault()` 会取消默认动作。未配置 action 的文本只是文字，不会自动创建弹窗。

### 音视频没有播放？

使用点击/键盘等用户手势触发播放，检查格式和权限，并用 `onHotspotError` 查看失败。浏览器可阻止非静音自动播放；隐藏的标签页和设备规则也可能影响播放。组件不会绕过浏览器限制。

### 双击本地 HTML、混合内容、缓存或版本问题？

通过本地 HTTP(S) 服务预览，不使用 `file://`。HTTPS 页面使用 HTTPS 资源。采用带版本的资源目录，并协调项目 JSON 与图片的缓存，避免旧配置请求新目录。`UNSUPPORTED_SCHEMA_VERSION` 需要匹配支持的配置版本；平面图没有 `viewer.json`，需要平面查看器。

转换阶段的问题另见 [converter 错误码与故障排查](../converter/README.zh-CN.md#错误码与故障排查)。

### 相机中心范围

`PanoViewer`、`Scenes` 的每个场景及 `project.json` 的每个场景均支持可选的 `viewLimits`：

```ts
viewLimits: {
  yaw: { min: 170, max: -170 },
  pitch: { min: -30, max: 45 },
  fov: { min: 40, max: 90 },
}
```

角度单位为度。Yaw 上下限在 −180…180 内；min > max 表示跨接缝，−180…180 表示完整一圈。Pitch 在 −90…90、FOV 在 1…179 内，均要求 min ≤ max。相等时锁定该轴。场景逐轴覆盖播放器设置；未配置的轴继承播放器，FOV 最后回退到原有 `minFov` / `maxFov`（默认 30 / 100）。范围限制相机中心，覆盖鼠标、触摸、键盘、惯性、自动旋转、陀螺仪及视角导航 API，不保证整个可见画面不超界。显式配置的轴即使启用 `bouncingLimits` 也使用硬边界。Yaw 动画沿允许区间插值，不走穿过禁区的最短路径；沉浸式 WebXR 继续由头显控制姿态。

新场景接管画面时先应用范围，再设置初始视角。实时修改会取消导航与惯性、收回越界视角，不修改保存的初始视角或重新加载纹理。移除场景范围时恢复播放器设置。

### 热点交互事件与自定义动作

`events` 为 `click`、`pointerenter`、`pointerleave` 分别绑定一个动作。三个事件均支持 `scene`、`view`、`popup` 和 `{ type: "custom", actionId, params? }`。`params` 是 JSON 对象；函数、凭据、API 实现和表单定义由宿主维护。参数内的字符串不作为素材解析或打包。

```json
{"events":{"click":{"type":"scene","sceneId":"hall"},"pointerenter":{"type":"custom","actionId":"product.preview","params":{"visible":true}},"pointerleave":{"type":"custom","actionId":"product.preview","params":{"visible":false}}}}
```

旧 `action` 继续作为点击动作的后备，`events.click` 优先；编辑或清除点击时移除旧字段。打开项目不自动迁移。新事件配置需要升级后的播放器。编辑器保存 `schemaVersion: 2`，查看器仍可打开 v1 项目。没有点击动作的媒体继续切换播放，悬停没有默认动作。

事件也可以是一层条件 `{ type: "branch", when, then, else? }`。`when` 为 `{ type: "sceneVisited", sceneId }` 或 `{ type: "tourPlaying" }`。`then` 必填，`else` 可省略，两侧都不能再嵌套条件。传送门点击仍然必须直接指向场景。宿主回调先执行；回调允许后，播放器读取实时访问记录，并只在导览状态为 `playing` 时认为导览正在播放，然后只执行选中的动作。未命中且没有 `else` 时不执行任何动作，也不切换媒体播放。`ProjectHotspotAction` 包含新的 `branch` 变体，对动作类型做穷举判断时必须处理它。只有作者设置了分支，项目里才会出现该字段。

`ProjectScenes.onHotspotEvent(event)` 提供 `trigger`、`sceneId`、`hotspot`、`interaction` 和 `preventDefault()`。点击时先调用它，再调用原有 `onHotspotClick`，任一回调均可取消动作。`onCustomAction(event)` 额外提供 `action`，支持返回 Promise。宿主按稳定的 `action.actionId` 分发，校验业务参数，对未知动作抛出错误。缺少执行器、同步异常和 Promise 拒绝进入附带 `trigger` 的 `onHotspotError`。请求、鉴权、取消、防重复和迟到响应由宿主负责；各事件独立分发，不自动重试。

悬停按整个热点的边界触发一次，跳过触屏和键盘焦点，并遵循可见性、指针交互设置。切换场景、隐藏和卸载仅清理状态，不执行离开动作。原有 tooltip 行为独立保留。自定义渲染器需同时转发 `context.onHoverChange(hovered, interaction)` 和 `context.onClick`；调用 `context.renderDefault()` 会自动接线。

## VR 操作按钮组

视频、模型和滚动支持可定制图标按钮组，仅在 VR 显示。接口、凝视行为与完整示例见[VR 控件指南](./docs/dialogs.zh-CN.md#vr-图标控件与滚动)。

## WebVRMenu

在 `PanoViewer` 内与 `WebVR` 并列挂载 `WebVRMenu`。查看器在 VR 中定位并渲染菜单，应用负责动作和状态。

```tsx
import { WebVRMenu, WebVRMenuButton, WebVRMenuLabel } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<WebVRMenu aria-label="导览操作">
  <WebVRMenuLabel>导览操作</WebVRMenuLabel>
  <WebVRMenuButton pressed={showMarkers} onClick={toggleMarkers}>
    显示标记
  </WebVRMenuButton>
  <WebVRMenuButton disabled={!canReset} onClick={resetProgress}>
    重置进度
  </WebVRMenuButton>
</WebVRMenu>
```

- 按任一 WebXR 手柄的握把键打开或关闭菜单，用射线瞄准后扣扳机确认。凝视模式下，快速低头打开、抬头关闭，凝视按钮即可确认。
- 从完全隐藏状态打开时，菜单定位在当前视野下方，并固定在场景中。Tab 聚焦也会打开菜单，并高亮当前控件。
- 文字和按钮可以直接挂载，也可放在 Fragment 或数组中。文字独占一行，按钮每行最多三个。按钮支持 `pressed`、`disabled` 和可选的 `aria-label`。
- 每个查看器在此位置使用一个菜单。视频页面可设置 `<PanoVideo vr={{ controls: false }} />` 来使用自定义菜单，普通播放栏和字幕继续按各自配置工作。WebXR 设备没有握把动作时，可用 `interactionMode="gaze"` 选择凝视。

在 Playground 的 `/webvr` 体验菜单示例。

## WebVRSceneMenu

在 `PanoViewer` 内与 `WebVR`、`Scenes` 同级挂载。仅在 WebXR、手机 VR 或桌面模拟 VR 中显示：前下方的三按钮导航可切换场景并打开弧形缩略图网格，支持凝视、指针和键盘操作。当前场景带选中框和勾选标记；再次打开时定位到当前场景所在页。

```tsx
<WebVRSceneMenu
  items={[
    { id: "hall", thumbnailUrl: "/hall.webp", title: "大厅" },
    { id: "garden", thumbnailUrl: "/garden.webp", title: "花园" },
  ]}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
  columns={4}
  rows={3}
  appearance={{ labelPlacement: "center", selectionColor: "#ffffff" }}
/>
```

`items` 复用 `PanoSceneMenuItem`。标题默认居中叠字，最多两行，超长省略；空标题回退到 ID，完整标题保留为无障碍名称。缩略图需允许跨域图片访问，加载失败时仍可通过标题选择。

| 参数 | 默认值／范围 |
| --- | --- |
| `layout` | `"compact"`（默认，原有弧形网格）、`"flat"`（平面墙）、`"arc"`（独立平卡环绕画廊） |
| `displayMode` | `"paged"`（默认）或 `"all"`；全部模式自动增长行数，忽略 `rows`，隐藏翻页与页码 |
| `arcAngle` | 180°；范围 60–360°，仅环绕布局使用 |
| `columns`、`rows` | compact/flat 默认 4 列；arc 自动按每 22.5° 一列（半环 8 列，整圈 16 列）；compact 列范围 2–4，新布局 2–24。分页默认 3 行，范围 1–3 |
| `loop` | `true`，场景首尾循环；分页始终在边界停止 |
| `closeOnSelect` | `true`；设为 `false` 可连续浏览 |
| `follow` | `true`；收起导航平滑跟随视线，瞄准时暂停；`false` 保留原有固定朝向与世界俯仰角 |
| `followPitch` | `true`；需要开启 `follow`；`false` 恢复仅水平跟随 |
| `navigationPitch` | −25°；−40°至 −15°；两个跟随选项均开启时表示视线下方偏移（根据实际双眼视锥自动缩小，保留完整按钮与底部空间），否则为固定世界俯仰角 |
| `distance`、`scale` | 2 米、1；范围 1.5–3、0.75–1.25 |
| `fadeDurationMs` | 200；0–600ms，尊重减少动态效果设置 |
| `showTitles` | `true` |
| `showVisited`、`visitedLabel` | `false`、`"Visited"`；已浏览图标及其无障碍描述 |

凝视时间沿用 `WebVR.cursorDwellMs`。`activeId` 是选中状态来源，`onSelect` 请求宿主切换场景；场景加载和错误处理仍由宿主负责。弹窗或 VR Setup 打开时暂时隐藏此组件。无场景时隐藏，单场景时禁用左右导航。

`appearance` 是有限的空间样式接口：`controlColor`（白色）、`controlBackground`（`transparent`）、`controlOpacity`（0.75，范围 0–1）、`selectionColor`（白色）、`focusColor`（`#7dd3fc`）、`selectionWidth`（4，范围 0–8）、`borderRadius`（8，范围 0–48）、`labelColor`（白色）、`labelBackground`（`transparent`）、`fontSize`（28，范围 16–48）、`fontFamily`（`sans-serif`）、`labelPlacement`（`"center"` 或 `"bottom"`）。场景边框从外侧紧贴缩略图边缘。选中、凝视和键盘焦点共用 `selectionWidth`；设为零时隐藏这些边框，但保留独立的键盘焦点提示。可选的已浏览勾选图标与选中状态独立，边框宽度为零时仍显示。当前场景使用 `selectionColor`；凝视和键盘焦点使用 `focusColor`。焦点落在当前场景上时两圈同时保留，焦点圈画在选中圈外侧。数值尺寸使用参考画布像素并随整体缩放。导出 `WebVRSceneMenuProps`、`WebVRSceneMenuAppearance` 和 `DEFAULT_WEBVR_SCENE_MENU_APPEARANCE`。

`showVisited` 和 `visitedLabel` 沿用上述 `PanoSceneMenu` 的会话及场景就绪规则。隐藏标题（`showTitles={false}`）或缩略图加载失败时，已浏览图标仍显示；弹窗、VR Setup、翻页和重新进入 VR 均保留查看器共享记录。

`/webvr` 示例讲解 VR 进入、退出、能力事件与凝视激活。`/vr-scene-menu` 提供行为、布局、外观设置及当前场景标题编辑、25 场景分页演示、恢复默认，以及用于验证进出 VR 后共享浏览记录的普通菜单；`/spatial-controls` 分别讲解媒体、模型及滚动控件，`/immersive-tour` 展示完整组合。设置仅保存在当前页面状态中。

悬浮导航作为紧凑的整体按钮组呈现，默认仅显示等高图标，以轻微阴影增强场景中的辨识度。

垂直跟随默认开启。导航初始位于当前视线下方，以 0.2 秒时间常数平滑跟随设定偏移，不跟随头部侧倾。朝按钮缓慢移动视线时暂时保持其俯仰角，避免按钮逃离；接近按钮瞄准、指针／射线命中及键盘聚焦时暂停两个方向的跟随。移开视线后恢复归位，在瞄准区域外停住也会重新对齐，避免留在旧高度。自动归位经过准星时不会自行锁定，归位期间暂停凝视激活，防止误选。导航采用相对视线的偏移，深度低头看向地面时也不会因固定世界俯仰角限制而被挤到视线上方。设置 `followPitch={false}` 可恢复原有仅水平跟随，`follow={false}` 保持固定导航。关闭列表后，导航重新定位到当前视线下方再淡入。

平面墙与环绕画廊使用有界分块图集。全部模式保留卡片尺寸并扩展墙面；大列表可能需要更多转头浏览。三种布局打开时均以当前视线的水平和垂直方向为中心（俯仰角限制在 ±75°，不跟随头部侧倾），展开后不跟随转头，但随用户平移。新布局的关闭和翻页按钮始终位于正前方独立控制区。`/vr-scene-menu` 支持切换布局、全部／分页和环绕角度；列数留空使用自动值。

VR 场景标题默认不带背景，并带有轻微黑色文字阴影。菜单纹理以 2 倍分辨率绘制，使用 mipmap 与各向异性过滤；布局和命中区域保持不变。

### iframe 渲染能力

`viewer.getIframeSupport()`（也通过 `usePanoViewer()` 暴露）返回稳定快照，模式变化通过 `subscribeVR` 订阅。普通模式和元素全屏返回 `{ sameOrigin: "native", crossOrigin: "native" }`；当前 WebXR、MobileVR 和模拟 VR 的空间面板返回 `{ sameOrigin: "limited", crossOrigin: "unsupported" }`。`limited` 仅表示同源截图和基础交互，不保证表单、键盘或动态内容。`native` 表示使用浏览器原生渲染，不保证目标网页允许嵌入；CSP、sandbox、重定向和响应头仍然适用。本方法不加载或检测具体 URL。
