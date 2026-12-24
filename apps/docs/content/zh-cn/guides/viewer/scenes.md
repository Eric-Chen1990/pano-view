# Scenes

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

## 关键帧

将下面的 v2 工程保存到两个转换目录旁边，用 [PanoPlayer 加载](/@lang/guides/viewer/static-projects)后开始导览。第一个场景停留 6 秒，相机从第一个关键帧缓动至第二个。热点在第 1–4 秒的区间内淡入淡出。在编辑器中可通过[导览时间线](/@lang/guides/editor/hotspot-actions#导览)设置这些值。此示例所用的时间参数需要 Viewer 6.8+ 和 Editor 5.1+。

```json
{
  "schemaVersion": 2,
  "scenes": [
    {
      "id": "entrance",
      "source": {
        "viewerUrl": "./entrance/viewer.json"
      },
      "timeline": {
        "duration": 6,
        "keyframes": [
          {
            "time": 0,
            "yaw": 0,
            "pitch": 0,
            "easing": "easeInOut"
          },
          {
            "time": 4,
            "yaw": 45,
            "pitch": 0
          }
        ]
      },
      "hotspots": [
        {
          "id": "info",
          "type": "text",
          "position": {
            "yaw": 30,
            "pitch": 0
          },
          "text": "Entrance",
          "timeRange": {
            "start": 1,
            "end": 4,
            "enter": {
              "effect": "fade",
              "duration": 0.3
            },
            "exit": {
              "effect": "fade",
              "duration": 0.3
            }
          }
        }
      ]
    },
    {
      "id": "hall",
      "source": {
        "viewerUrl": "./hall/viewer.json"
      }
    }
  ],
  "tour": {
    "steps": [
      {
        "sceneId": "entrance",
        "duration": 6
      },
      {
        "sceneId": "hall",
        "duration": 5
      }
    ]
  }
}
```

## 属性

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

## 场景标定

将场景的 `northYaw` 设为查看器面向正北时的 yaw。同一查看器内的在线地图据此计算雷达方向。通过 `levelCorrection: { pitch: 2.5, roll: -4 }` 旋转全景进行调平，单位为度。两个字段都可选，可写入 `project.json` 或 React 场景定义。

`Scenes.renderHotspots` 和 `ProjectScenes` 的热点锚点使用原始素材坐标。相机视角、观看范围和全景指针事件使用调平后的查看器坐标。可从主入口或 `/data` 导入 `toLeveledPanoPosition` 和 `toSourcePanoPosition` 进行换算。独立使用的 `Sphere`、`SphereTile` 和 `Tile` 也接受 `levelCorrection`。
