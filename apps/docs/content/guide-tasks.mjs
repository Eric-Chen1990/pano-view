// Task IDs are stable fragment targets on the guide index. Article slugs remain independent.
export const guideTasks = [
  { id: "get-started", title: ["Get started","快速开始"], groups: [
    { id: "start", title: ["Choose tools and install","选择工具与安装"], articles: [
      "guides/get-started/overview",
      "guides/get-started/packages",
      "guides/get-started/install",
      "guides/ai/overview",
    ] },
    { id: "examples", title: ["Run examples and find tutorials","运行示例与查找教程"], articles: [
      "guides/get-started/examples",
      "guides/get-started/playground",
      "guides/get-started/playground-examples",
      "guides/get-started/guides",
    ] },
  ] },
  { id: "display", title: ["Display panoramas","展示全景图"], groups: [
    { id: "start", title: ["Integrate React and Next.js","接入 React 与 Next.js"], articles: [
      "guides/viewer/react-panorama",
      "guides/viewer/install",
      "guides/viewer/nextjs",
      "guides/viewer/overview",
    ] },
    { id: "sphere", title: ["Choose sources and compare views","选择图源与比较画面"], articles: [
      "guides/viewer/sphere",
      "guides/viewer/partial-panoramas",
      "guides/viewer/compare",
    ] },
    { id: "pano-viewer", title: ["Explore components and examples","查看组件和用法"], articles: [
      "guides/viewer/pano-viewer",
      "guides/viewer/examples",
      "guides/viewer/exports",
    ] },
  ] },
  { id: "tiles", title: ["Generate and load tiles","生成与加载瓦片"], groups: [
    { id: "start", title: ["Generate tiles","生成瓦片"], articles: [
      "guides/converter/overview",
      "guides/converter/install",
      "guides/converter/cli",
      "guides/converter/node",
      "guides/converter/fisheye",
    ] },
    { id: "output", title: ["Choose outputs and reconstruct images","选择输出与还原图片"], articles: [
      "guides/converter/output",
      "guides/converter/json-examples",
      "guides/converter/return-values",
      "guides/converter/reconstruction",
    ] },
    { id: "static-projects", title: ["Load converted assets","加载转换结果"], articles: [
      "guides/converter/static-projects",
      "guides/converter/frontend",
      "guides/viewer/cube-tiles",
      "guides/viewer/sphere-tiles",
      "guides/viewer/planar-tiles",
      "guides/converter/viewer",
      "guides/viewer/converter",
    ] },
    { id: "krpano-quick-start", title: ["Reuse krpano assets","复用 krpano 资源"], articles: [
      "guides/viewer/krpano-quick-start",
      "guides/viewer/krpano-migration",
      "guides/viewer/krpano-tiles",
      "guides/projects/reuse-krpano",
    ] },
  ] },
  { id: "tours", title: ["Build virtual tours","制作虚拟导览"], groups: [
    { id: "start", title: ["Build a tour in the editor","用编辑器创建导览"], articles: [
      "guides/editor/two-scene-tour",
      "guides/editor/local-editor",
      "guides/editor/overview",
    ] },
    { id: "tour", title: ["Build a tour with React and JSON","用 React 和 JSON 创建导览"], articles: [
      "guides/viewer/tour",
      "guides/viewer/scenes",
      "guides/viewer/scene-menu",
      "guides/viewer/scene-progress",
    ] },
    { id: "floor-plan", title: ["Add maps and floor plans","添加地图与平面图"], articles: [
      "guides/editor/floor-plan",
      "guides/editor/online-map",
      "guides/viewer/online-map",
    ] },
    { id: "embed", title: ["Integrate and customize the editor","集成和定制编辑器"], articles: [
      "guides/editor/embed",
      "guides/editor/customization",
      "guides/editor/converter-service",
    ] },
  ] },
  { id: "hotspots", title: ["Add hotspots and dialogs","添加热点与弹窗"], groups: [
    { id: "start", title: ["Set actions and sizing","设置动作与缩放"], articles: [
      "guides/editor/hotspot-actions",
      "guides/viewer/hotspot-contract",
      "guides/viewer/hotspot-sizing",
    ] },
    { id: "image-hotspot", title: ["Add markers and interactive regions","添加标记与可点击区域"], articles: [
      "guides/viewer/image-hotspot",
      "guides/viewer/text-hotspot",
      "guides/viewer/callout-hotspot",
      "guides/viewer/graphic-hotspot",
      "guides/viewer/polygon-hotspot",
      "guides/viewer/polyline-hotspot",
      "guides/viewer/portal-hotspot",
      "guides/viewer/annotations",
    ] },
    { id: "video-hotspot", title: ["Embed media and webpages","嵌入媒体与网页"], articles: [
      "guides/viewer/video-hotspot",
      "guides/viewer/audio-hotspot",
      "guides/viewer/sequence-hotspot",
      "guides/viewer/iframe-hotspot",
      "guides/editor/chroma-key",
    ] },
    { id: "dialogs", title: ["Show dialogs and menus","显示弹窗和菜单"], articles: [
      "guides/viewer/dialogs",
      "guides/viewer/dialog-composition",
      "guides/projects/fullscreen",
      "guides/viewer/context-menu",
    ] },
  ] },
  { id: "media", title: ["Play media and add effects","播放音视频与设置特效"], groups: [
    { id: "start", title: ["Play panorama video and background audio","播放全景视频与背景音"], articles: [
      "guides/viewer/video-quick-start",
      "guides/viewer/video-integration",
      "guides/viewer/video",
      "guides/viewer/background-audio",
    ] },
    { id: "filters", title: ["Adjust visuals and mask private areas","调整画面与遮挡隐私区域"], articles: [
      "guides/viewer/filters",
      "guides/viewer/weather",
      "guides/viewer/sun",
      "guides/viewer/grid",
      "guides/editor/blur",
      "guides/viewer/blur",
    ] },
  ] },
  { id: "interaction", title: ["Set up interaction and VR","设置交互与 VR"], groups: [
    { id: "start", title: ["Control the view and handle events","控制视角与处理事件"], articles: [
      "guides/viewer/controls",
      "guides/viewer/auto-rotate",
      "guides/viewer/gyro",
      "guides/viewer/coordinates",
      "guides/viewer/events",
    ] },
    { id: "webvr", title: ["Enable VR and scene menus","启用 VR 和场景菜单"], articles: [
      "guides/viewer/webvr",
      "guides/viewer/vr-controls",
      "guides/viewer/vr-menu",
      "guides/viewer/vr-scene-menu",
    ] },
    { id: "accessibility", title: ["Improve accessibility","改善无障碍体验"], articles: [
      "guides/viewer/accessibility",
    ] },
  ] },
  { id: "publish", title: ["Manage and publish projects","管理与发布项目"], groups: [
    { id: "start", title: ["Choose data sources","选择数据来源"], articles: [
      "guides/projects/choose-data",
      "guides/viewer/choose-data",
    ] },
    { id: "static-tour", title: ["Publish static tours","发布静态导览"], articles: [
      "guides/projects/static-tour",
      "guides/viewer/static-projects",
    ] },
    { id: "upload", title: ["Upload assets and migrate CMS data","上传资源与迁移 CMS"], articles: [
      "guides/converter/upload",
      "guides/converter/migration",
    ] },
  ] },
  { id: "troubleshoot", title: ["Troubleshoot","排查问题"], groups: [
    { id: "start", title: ["Diagnose issues and get support","定位问题与获取支持"], articles: [
      "guides/viewer/troubleshooting",
      "guides/converter/troubleshooting",
      "guides/viewer/performance",
      "guides/get-started/support",
    ] },
  ] },
];

export const guideLabels = {
  "guides/ai/overview": ["Use Agent Skills","安装并使用 Agent Skills"],
  "guides/converter/frontend": ["Load scenes from a backend","加载后端返回的场景配置"],
  "guides/converter/install": ["Install Converter","安装 Converter"],
  "guides/converter/static-projects": ["Load viewer.json in React","在 React 中加载 viewer.json"],
  "guides/converter/viewer": ["Choose a tile renderer","为瓦片选择渲染组件"],
  "guides/get-started/examples": ["Run basic examples","运行基础示例"],
  "guides/get-started/guides": ["Find topic guides","查找专题教程"],
  "guides/get-started/install": ["Prepare to install","安装前的准备"],
  "guides/projects/choose-data": ["Choose a deployment approach","选择项目部署方式"],
  "guides/viewer/choose-data": ["Connect viewer data sources","为查看器接入数据源"],
  "guides/viewer/converter": ["Choose a tiling tool","了解全景切片工具"],
  "guides/viewer/examples": ["Explore component combinations","查看组件组合示例"],
  "guides/viewer/install": ["Install Viewer","安装 Viewer"],
};

// Target slugs and optional anchors are verified in both locales during generation.
export const articleLinks = {
  "guides/converter/install": { next: ["guides/converter/cli"] },
  "guides/converter/cli": {
    next: ["guides/converter/static-projects", "guides/viewer/planar-tiles"],
    reference: ["api/converter/cli#pano-convert", "config/outputs"],
  },
  "guides/converter/static-projects": {
    next: ["guides/viewer/tour", "guides/viewer/static-projects"],
    reference: ["config/viewer#viewerdocument", "api/viewer/index#loadscenefromjson", "api/viewer/index#scenes"],
  },
  "guides/viewer/react-panorama": {
    next: ["guides/viewer/nextjs", "guides/viewer/tour"],
    reference: ["api/viewer/index#panoviewer"],
  },
  "guides/viewer/tour": { reference: ["config/project"] },
  "guides/editor/two-scene-tour": { next: ["guides/viewer/static-projects"], reference: ["config/project"] },
  "guides/get-started/install": { next: ["guides/viewer/install", "guides/converter/install"] },
  "guides/projects/choose-data": { next: ["guides/viewer/choose-data"] },
  "guides/viewer/choose-data": { next: ["guides/projects/choose-data"] },
};
