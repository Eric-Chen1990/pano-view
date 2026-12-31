# PanoViewer

## 翻译内置控件

从 `@ericchen1990/pano-view` 导入 `PanoUiTranslationProvider` 并包裹查看器，即可翻译内置控件的标签。传给 `translate` 的函数接收默认英文文案，返回对应译文。没有译文时返回原文，翻译时保留 `{viewer}` 等占位符。支持自定义标签或 `translate` 属性的控件可直接传入对应值。


## 渲染后端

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

## 属性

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

## 如何选择帧循环模式

根据用户停下操作后，画布是否还需要更新来选。`frameloop` 是 `PanoViewer` 的属性，同一个查看器中的场景共用这个设置。

| Playground 选项 | 适合的场景 |
| --- | --- |
| **持续渲染（Always render）**，`frameloop="always"`，默认 | 适合用户不操作时也要持续更新的画面，例如循环播放的 360° 视频、持续自动旋转，或自定义 Three.js 动画。查看器在空闲时也会每帧绘制。混合多种内容的导览，如果不确定各动画如何请求新帧，保留默认值。 |
| **按需渲染（On demand）**，`frameloop="demand"` | 适合大部分时间画面静止的内容，例如全景照片或带静态热点的瓦片导览。画面稳定后可以暂停绘制，内置拖拽、镜头移动或场景切换会请求新帧。空闲时间越长，越有机会减少渲染开销和耗电。 |

在按需模式下，浏览器每呈现一帧新的可见全景视频，查看器就会请求绘制。缺少视频帧回调的浏览器会在播放时持续绘制。`AutoRotate`、`PanoWeather` 等持续效果仍可独立请求新帧。自定义 React Three Fiber 代码在画布空闲时直接修改相机、材质或对象，需要调用 `invalidate()` 请求新帧，动画运行期间也要继续请求。`useFrame` 回调只会在已有帧被调度时执行。如果自定义动画停住，拖动全景后才更新，可保留 `"always"`，也可让动画主动请求新帧。

WebVR / XR、Spatial UI 或 Compare 激活时，查看器会使用 `"always"`，即使传入的是 `"demand"`。

## 小行星开场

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

## 移动端媒体激活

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

## 全屏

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

## 截图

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

## 命令式切换场景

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

## WebVR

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

## 自定义视频控件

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

## 自定义背景音乐控件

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

## 综合示例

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
