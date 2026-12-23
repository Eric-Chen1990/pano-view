# Viewer 更新日志

## 6.8.0

- 相机关键帧支持 `easing`，可使用 `linear`、`easeIn`、`easeOut`、`easeInOut` 或 `hold`。省略时保持线性。`timeline.duration` 指定场景时长。仅在时长大于零时允许空关键帧列表，旧播放器不支持这种工程。
- 热点支持 `timeRange.enter` 和 `timeRange.exit`。淡入淡出与点热点的缩放淡变在显示区间内完成，省略时沿用即时显隐。详见[热点配置](/@lang/config/project#timerangeenter)。

## 6.7.2

- 修正局部球面全景贴图在水平方向上的镜像。

## 6.7.1

- 修正打包的立体球面瓦片在水平方向上的镜像。

## 6.7.0

- 提供完整的 `PanoPlayer` 入口、响应式外观、共享内容样式、结构化弹窗、多平面图和逐导览步骤的覆盖设置。
- 编辑器保存 v2 工程，继续打开 v1 工程和现有的 `viewer.json`。升级编辑器前请先升级宿主的工程读取及校验流程。



## 6.6.0

- 新增自动导览、360° 视频场景、相机及热点时间轴。新增热点右键菜单、导览步骤配置、简易条件和播放器皮肤，改善按需渲染下的导览时钟与跳转。
- [原文及完整变更条目](/en/changelog/viewer#660)

## 6.5.0

- 新增多楼层、目录搜索和最少跳数路线。工程支持延迟读取和相邻场景预取。支持局部等距柱状图源及质量追踪，未指定 DPR 时可自适应帧耗时。
- [原文及完整变更条目](/en/changelog/viewer#650)

## 6.4.0

- 新增自然画质预设 NATURAL_PANO_LOOK，改善球面瓦片小幅缩放的层级稳定性和粗细瓦片切换。
- [原文及完整变更条目](/en/changelog/viewer#640)

## 6.3.0

- 图片热点支持 hitArea，可用透明图像的实际内容范围判定命中。
- [原文及完整变更条目](/en/changelog/viewer#630)

## 6.2.0

- 图片热点新增呼吸、摆动、脉冲与抖动动画，修正移动端补偿尺寸和动画期间的锚点。
- [原文及完整变更条目](/en/changelog/viewer#620)

## 6.1.0

- 手机上扩大悬浮热点的触控目标，修正媒体重复启动、热点出现时的渲染顺序及触控误触发。
- [原文及完整变更条目](/en/changelog/viewer#610)

## 6.0.0

- 设备陀螺仪默认使用相对于重力的俯仰并从当前视角开始对齐朝向。
- [原文及完整变更条目](/en/changelog/viewer#600)

## 5.42.1

- 改善 VR 面板的按钮焦点与注视指示。
- [原文及完整变更条目](/en/changelog/viewer#5421)

## 5.42.0

- 视频热点默认显示暂停播放图标，改善 WebXR 画布切换、手机旋转、立体恢复和陀螺仪校准。
- [原文及完整变更条目](/en/changelog/viewer#5420)

## 5.41.0

- 改善惯性期间再次拖动，等到瓦片层完整后再替换预览。
- [原文及完整变更条目](/en/changelog/viewer#5410)

## 5.40.0

- 改善拖动惯性、滚轮和捏合缩放。
- [原文及完整变更条目](/en/changelog/viewer#5400)

## 5.39.0

- 按设备调整瓦片和 360° 视频自动画质。保留在途瓦片请求供其他场景复用。
- [原文及完整变更条目](/en/changelog/viewer#5390)

## 5.38.0

- 支持在门形传送门上缩放进入目标场景。
- [原文及完整变更条目](/en/changelog/viewer#5380)

## 5.37.0

- 新增八种可调滤镜预设及原图对照。
- [原文及完整变更条目](/en/changelog/viewer#5370)

## 5.36.0

- iPhone 横屏回退在顶层页面适配安全区。
- [原文及完整变更条目](/en/changelog/viewer#5360)

## 5.35.0

- 改善 iPhone 缺少元素全屏 API 时的横屏引导与继续观看。
- [原文及完整变更条目](/en/changelog/viewer#5350)

## 5.34.0

- 宿主可共享场景标注快照、使用只读模式并控制编辑。
- [原文及完整变更条目](/en/changelog/viewer#5340)

## 5.33.0

- 支持拖入单个媒体文件创建编辑器热点。
- [原文及完整变更条目](/en/changelog/viewer#5330)

## 5.32.0

- 课堂标注支持文字，文件型 360° 视频支持自动画质。Android 手持设备继续使用 MobileVR。
- [原文及完整变更条目](/en/changelog/viewer#5320)

## 5.31.0

- 增加课堂标注定制，调整拖动和缩放惯性。
- [原文及完整变更条目](/en/changelog/viewer#5310)

## 5.30.0

- 新增全景模糊区域和可选模糊编辑器。
- [原文及完整变更条目](/en/changelog/viewer#5300)

## 5.29.0

- 新增 PanoAnnotations，在 PanoOverlay 内提供会话内课堂标注。
- [原文及完整变更条目](/en/changelog/viewer#5290)

## 5.28.0

- PanoCompare 支持双侧同步的小行星开场，控制器可在运行时切换输入方式。
- [原文及完整变更条目](/en/changelog/viewer#5280)

## 5.27.0

- PanoSun 可分别定制光源和镜头光晕。
- [原文及完整变更条目](/en/changelog/viewer#5270)

## 5.26.0

- 支持 WebXR 控制器拖动空间弹窗。新增 WebVRMenu，改进沉浸视频控制及热点注视命中随视场角缩放的行为。
- [原文及完整变更条目](/en/changelog/viewer#5260)

## 5.25.0

- 改善 AutoRotate 加减速、交互后延迟恢复和相对视场角的导航动画。
- [原文及完整变更条目](/en/changelog/viewer#5250)

## 5.24.0

- 防止查看器和平面图浏览区的滚轮事件意外滚动宿主页面。
- [原文及完整变更条目](/en/changelog/viewer#5240)

## 5.23.0

- 导出离线 JSON Schema 与 pano-validate 命令。
- [原文及完整变更条目](/en/changelog/viewer#5230)

## 5.22.0

- 对照视图支持配置分隔线把手。
- [原文及完整变更条目](/en/changelog/viewer#5220)

## 5.21.0

- 新增 PanoPerformanceMonitor，显示 FPS、帧耗时和渲染器统计。
- [原文及完整变更条目](/en/changelog/viewer#5210)

## 5.20.0

- 引导热点支持分别设置标题和正文尺寸，也可指定字体。
- [原文及完整变更条目](/en/changelog/viewer#5200)

## 5.19.1

- 将桌面和 VR 引导卡片的强调线对齐到引线。
- [原文及完整变更条目](/en/changelog/viewer#5191)

## 5.19.0

- 新增 CalloutHotspot，以悬停、点击或注视等方式打开带引线的卡片。
- [原文及完整变更条目](/en/changelog/viewer#5190)

## 5.18.0

- 视频控制条按钮可配置，新增调试网格 PanoGrid，改善按需渲染和 WebXR 中的视频唤醒。
- [原文及完整变更条目](/en/changelog/viewer#5180)

## 5.17.0

- 新增 PanoViewer 的按需帧循环。传送门可指定到达视角。修正 WebGL 立体转场与 WebGPU 场景菜单纹理限制。
- [原文及完整变更条目](/en/changelog/viewer#5170)

## 5.16.0

- 地图支持百分比尺寸和初始缩放层级。增加场景北向与地平线校准，可翻译查看器界面控件。
- [原文及完整变更条目](/en/changelog/viewer#5160)

## 5.15.0

- 新增编程式截图，可包含热点及查看器界面。
- [原文及完整变更条目](/en/changelog/viewer#5150)

## 5.14.0

- 新增 Google、高德、百度和 XYZ 在线地图，支持标记及视向雷达。
- [原文及完整变更条目](/en/changelog/viewer#5140)

## 5.13.0

- 音频热点新增可选的 HRTF 定向 3D 声音，为图片及视频热点添加 WebGL 和 WebGPU 色键处理。
- [原文及完整变更条目](/en/changelog/viewer#5130)

## 5.12.0

- 新增小行星开场、平面图缩略地图及场景加载指示器。
- [原文及完整变更条目](/en/changelog/viewer#5120)

## 5.11.0

- 新增 PortalHotspot，门形热点可预览并进入另一个场景。
- [原文及完整变更条目](/en/changelog/viewer#5110)

## 5.10.0

- 新增 WebGPU 和 WebGL 雨雪天气效果。
- [原文及完整变更条目](/en/changelog/viewer#5100)

## 5.9.0

- VR 热点提示根据双目中点定位，并使用进入 VR 前查看器的高度计算尺寸。
- [原文及完整变更条目](/en/changelog/viewer#590)

## 5.8.1

- 稳定模拟立体和沉浸 VR 中热点提示的尺寸与偏移。
- [原文及完整变更条目](/en/changelog/viewer#581)

## 5.8.0

- 默认优先 WebGPU，并自动回退 WebGL。图片和视频热点可通过四角坐标贴合全景。
- [原文及完整变更条目](/en/changelog/viewer#580)

## 5.7.0

- 新增 PanoCompare、PlanarTileCompare、PlanarTileViewer，支持同步对照和普通切片图浏览。
- [原文及完整变更条目](/en/changelog/viewer#570)

## 5.6.0

- 保护视频纹理避免超过尺寸限制，改善画质切换状态显示。
- [原文及完整变更条目](/en/changelog/viewer#560)

## 5.5.0

- PanoVideo 支持 HLS、自动与手动画质及点击播放。PanoFilter 加入实时曝光、饱和度、对比度与清晰度调节。
- [原文及完整变更条目](/en/changelog/viewer#550)

## 5.4.2

- 保持场景缩略图的选中描边为一个圆角边框。
- [原文及完整变更条目](/en/changelog/viewer#542)

## 5.4.1

- 缩略图没有发生滚动时在释放指针后选择对应场景。
- [原文及完整变更条目](/en/changelog/viewer#541)

## 5.4.0

- getIframeSupport 暴露原生和有限同源 iframe 渲染能力。
- [原文及完整变更条目](/en/changelog/viewer#540)

## 5.3.4

- 空间弹窗快照统一使用兼容的实现。
- [原文及完整变更条目](/en/changelog/viewer#534)

## 5.3.3

- 空间快照在克隆时解析叠加层，并在正文捕获后重新检查。
- [原文及完整变更条目](/en/changelog/viewer#533)

## 5.3.2

- 改善 VR 模型上方的宿主标注层。
- [原文及完整变更条目](/en/changelog/viewer#532)

## 5.3.1

- 可选标注捕获失败时保留已有弹窗快照。
- [原文及完整变更条目](/en/changelog/viewer#531)

## 5.3.0

- PanoSpatialControlAdapter 可通过 getOverlays 提供宿主 DOM 标注根节点。
- [原文及完整变更条目](/en/changelog/viewer#530)

## 5.2.0

- VR 场景菜单新增 followPitch，修正快照弹窗附带空间控件时的圆角。
- [原文及完整变更条目](/en/changelog/viewer#520)

## 5.1.0

- 媒体快照增加 hasAudio，改进 VR 提示间距、注视点对比度和弹窗媒体状态。
- [原文及完整变更条目](/en/changelog/viewer#510)

## 5.0.0

- VideoHotspot 默认不静音。新增 WebVRSceneMenu，支持 WebXR、MobileVR 和桌面模拟。
- [原文及完整变更条目](/en/changelog/viewer#500)

## 4.1.0

- 新增沉浸模式下媒体、模型、滚动区域的定制控件。
- [原文及完整变更条目](/en/changelog/viewer#410)

## 4.0.1

- npm 采用 Trusted Publishing 和来源证明，运行时与公开接口不变。
- [原文及完整变更条目](/en/changelog/viewer#401)

## 4.0.0

- 场景菜单和平面图共用八方向锚点，宿主可替换边缘收起图标。
- [原文及完整变更条目](/en/changelog/viewer#400)

## 3.10.0

- 新增全屏可用的 PanoOverlay。改进 MobileVR 镜片校准、沉浸界面和瓦片渲染。
- [原文及完整变更条目](/en/changelog/viewer#3100)

## 3.9.0

- 场景菜单与平面图支持惯性和边缘回弹，新增缩略图菜单和地图运行时布局配置。
- [原文及完整变更条目](/en/changelog/viewer#390)

## 3.8.0

- 工程加入平面图、场景点位、跟随 yaw 的朝向扇形和面板或对话框布局。
- [原文及完整变更条目](/en/changelog/viewer#380)

## 3.7.0

- iPhone 缺少元素全屏时，提供 Safari 横屏观看回退。
- [原文及完整变更条目](/en/changelog/viewer#370)

## 3.6.7

- 重新发布 3.6.6 的陀螺仪和稳定性改动。
- [原文及完整变更条目](/en/changelog/viewer#367)

## 3.6.6

- 陀螺仪在同一帧响应设备状态，改善触控偏移及头部朝向稳定性。
- [原文及完整变更条目](/en/changelog/viewer#366)

## 3.6.5

- 拖热点后清除点击抑制，避免吞掉下一次按下。
- [原文及完整变更条目](/en/changelog/viewer#365)

## 3.6.4

- 指针离开热点时仍保持抓取点，拖动释放不误触点击。
- [原文及完整变更条目](/en/changelog/viewer#364)

## 3.6.3

- 保持拖动穿越全景极点时连续。
- [原文及完整变更条目](/en/changelog/viewer#363)

## 3.6.2

- 在释放时结束拖拽，并用最近的指针动作计算惯性。
- [原文及完整变更条目](/en/changelog/viewer#362)

## 3.6.1

- 让鼠标、触控笔和单指拖动在不同视口保持抓取点。
- [原文及完整变更条目](/en/changelog/viewer#361)

## 3.6.0

- 热点支持点击、进入、离开和宿主自定义动作。新增全屏协调、弹窗及嵌入式导览编辑器。
- [原文及完整变更条目](/en/changelog/viewer#360)

## 3.5.0

- 新增可移植 viewer.json、面向浏览器的工程加载器以及 ProjectScenes。
- [原文及完整变更条目](/en/changelog/viewer#350)

## 3.4.2

- 改善微信、QQ 和 UC 中的媒体内联播放。
- [原文及完整变更条目](/en/changelog/viewer#342)

## 3.4.1

- KeyboardControls 聚焦画布时隐藏画布浏览器默认描边。
- [原文及完整变更条目](/en/changelog/viewer#341)

## 3.4.0

- 转场期间开始加载入场场景的细节。
- [原文及完整变更条目](/en/changelog/viewer#340)

## 3.3.0

- Scenes 支持 SphereTileScene 与现有场景转场。
- [原文及完整变更条目](/en/changelog/viewer#330)

## 3.2.3

- 调整容器尺寸时持续更新画布。
- [原文及完整变更条目](/en/changelog/viewer#323)

## 3.2.2

- 改善视口边缘的固定屏幕大小热点和半透明图像边缘。
- [原文及完整变更条目](/en/changelog/viewer#322)

## 3.2.1

- 将 React peer 依赖范围放宽到 React 19 系列。
- [原文及完整变更条目](/en/changelog/viewer#321)

## 3.2.0

- 新增 SphereTile 和显式瓦片索引基准，支持球面 krpano 与 Deep Zoom 瓦片。
- [原文及完整变更条目](/en/changelog/viewer#320)

## 3.1.3

- 调整媒体激活判断，避免把历史用户激活直接当成自动播放权限。
- [原文及完整变更条目](/en/changelog/viewer#313)

## 3.1.2

- 用浏览器认可的指针事件解除有声媒体限制。
- [原文及完整变更条目](/en/changelog/viewer#312)

## 3.1.1

- 默认由首次用户交互触发媒体准备，移除显式的开启声音遮罩。
- [原文及完整变更条目](/en/changelog/viewer#311)

## 3.1.0

- PanoViewer 句柄新增 lookTo、moveTo、zoomTo 和 lookToHotspot。
- [原文及完整变更条目](/en/changelog/viewer#310)

## 3.0.0

- 增加媒体激活入口和宿主控制的音频激活。
- [原文及完整变更条目](/en/changelog/viewer#300)

## 2.5.1

- 订阅接口提供视频和背景音频的播放快照。
- [原文及完整变更条目](/en/changelog/viewer#251)

## 2.5.0

- 新增 usePanoViewer，用于在上层复用查看器句柄。
- [原文及完整变更条目](/en/changelog/viewer#250)

## 2.4.0

- 新增查看器命令式 API，可控制场景、全屏、VR 和媒体播放。
- [原文及完整变更条目](/en/changelog/viewer#240)

## 2.3.0

- 新增 AudioHotspot 和 BackgroundAudio，分别用于局部定向声音及跨场景背景音。
- [原文及完整变更条目](/en/changelog/viewer#230)

## 2.2.2

- 统一抑制查看器及叠加层上的浏览器原生右键菜单。
- [原文及完整变更条目](/en/changelog/viewer#222)

## 2.2.1

- 修正右键菜单项目的盒模型。
- [原文及完整变更条目](/en/changelog/viewer#221)

## 2.2.0

- 内置 HTML 控件样式通过包内 styles.css 分发。
- [原文及完整变更条目](/en/changelog/viewer#220)

## 2.1.0

- Sphere、SphereScene 和 Tile 使用必填的预览地址。
- [原文及完整变更条目](/en/changelog/viewer#210)

## 2.0.0

- 引入 Tailwind 控件样式、WebXR 优先的 WebVR、可选 Gyro 和更多转场。
- [原文及完整变更条目](/en/changelog/viewer#200)

## 1.0.0

- 重命名公共组件并支持分开配置鼠标、触控和键盘控制，新增提示、指针样式等交互。
- [原文及完整变更条目](/en/changelog/viewer#100)

## 0.2.0

- 加入键盘控制、默认鼠标及触控、右键菜单预设和全景事件。
- [原文及完整变更条目](/en/changelog/viewer#020)

## 0.1.6

- 支持 90° 极点和配置热点变换。
- [原文及完整变更条目](/en/changelog/viewer#016)

## 0.1.5

- 说明预览图集支持的面序和默认布局。
- [原文及完整变更条目](/en/changelog/viewer#015)

## 0.1.3

- 工作区命名对齐公开 npm 包。
- [原文及完整变更条目](/en/changelog/viewer#013)
