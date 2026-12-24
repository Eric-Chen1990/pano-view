# 导出组件

## 查看器

- [`PanoViewer`](#panoviewer) — 画布容器、相机、默认控件与命令式视图 API
- [`Sphere`](#sphere) — 单张 2:1 等距圆柱图像
- [`SphereTile`](#球面多分辨率瓦片) — 多分辨率等距圆柱瓦片
- [`PanoVideo`](#panovideo) — 全景球面上的 2:1 等距圆柱视频
- [`Tile`](#tile) — krpano 风格多分辨率立方体瓦片
- [`Scenes`](#scenes) — 支持受控与非受控模式的多场景切换
- [`BackgroundAudio`](#backgroundaudio) — 全部场景共用、或按场景切换的背景声
- [`PanoFilter`](#panofilter) — 对全景源应用色彩与艺术滤镜

## 控件

- [`MouseControls`](#mousecontrols) — 拖拽环视与滚轮缩放
- [`TouchControls`](#touchcontrols) — 单指拖拽与双指缩放
- [`KeyboardControls`](#keyboardcontrols) — 方向键环视、FOV 与场景切换
- [`AutoRotate`](#autorotate) — 自动偏航旋转
- [`Gyro`](#gyro) — 可选的设备方向控制
- [`WebVR`](#webvr) — 优先 WebXR 的沉浸式 VR，MobileVR 作为回退

## 事件与界面元素

- [`PanoEvents`](#panoevents) — 查看器级生命周期与交互回调
- [`PanoOverlay`](#dom-overlay-与弹窗) — 查看器平面上的 DOM 包裹，全屏时仍可见
- [`PanoContextMenu`](#panocontextmenu) — 右键重置 / 全屏菜单
- [`PanoSceneMenu`](#panoscenemenu) — 供 `PanoOverlay` 使用的可滚动缩略图场景菜单
- [`PanoSceneLoadProgress`](#场景加载进度) — 供 `PanoOverlay` 使用的加载指示器
- [`PanoPerformanceMonitor`](#性能监视器) — 供 `PanoOverlay` 使用的 FPS 与渲染统计
- [`PanoVideoControls`](#panovideo) — `PanoVideo` 的播放界面（默认挂载）

## 平面图

- [`PanoMap`](#平面图地图) — 平面图、场景点位，以及随水平角转动的扇形
- [`PanoMapOverlay`](#平面图地图) — 供 `PanoOverlay` 使用的停靠面板或对话框按钮

## 热点

- [`ImageHotspot`](#imagehotspot) — 球面位置上的图像纹理
- [`GraphicHotspot`](#graphichotspot) — 内置形状或 SVG
- [`SequenceHotspot`](#sequencehotspot) — 精灵图动画
- [`VideoHotspot`](#videohotspot) — HTML 视频纹理
- [`AudioHotspot`](#audiohotspot) — 球面位置上的定向声源
- [`TextHotspot`](#texthotspot) — 球面位置上的栅格化纯文本
- [`IframeHotspot`](#iframehotspot) — 球面位置上的嵌入文档叠加层
- [`CalloutHotspot`](#callouthotspot) — 带动画引线卡片的圆点标注
- [`PortalHotspot`](/@lang/guides/viewer/portal-hotspot) — 门洞预览和场景跳转
- [`PolygonHotspot`](#polygonhotspot) — 闭合球面区域
- [`PolylineHotspot`](#polylinehotspot) — 开放球面路径

## Hook 与辅助工具

- `usePanoViewer` — 将 viewer ref 封装成可复用的父组件侧命令
- `usePanoEvents` — 在自定义子组件内订阅查看器事件（[`PanoEvents`](#panoevents)）
- 坐标辅助函数 — `normalizePanoPosition`、`normalizePanoYaw`、`clampPanoPitch`、`panoPositionToVector3`、`vector3ToPanoPosition`（[全景坐标事件](#全景坐标事件)）
- `cycleSceneId` — 循环上一/下一场景 id（[`KeyboardControls`](#keyboardcontrols)）
- 右键菜单辅助 — `createPanoContextMenuPresets`、`composePanoContextMenuItems` 及相关 API（[`PanoContextMenu`](#panocontextmenu)）
- 多边形 / 折线校验 — `validatePolygonVertices`、`validatePolylineVertices`、`unwrapPolygonVertices`
