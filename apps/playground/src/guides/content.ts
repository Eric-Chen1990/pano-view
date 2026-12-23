import type { PlaygroundLocale } from "../i18n/locale";
import { pictureExample, tileExample, tourExample, tourProject, videoExample } from "./examples";

const repository = "https://github.com/Eric-Chen1990/pano-view/blob/main";
const viewerReference = `${repository}/packages/react/README.md`;

type Example = { language: "tsx" | "json"; code: string };
type GuideSection = { heading: string; body: string; example?: Example };

type Guide = {
  locale: PlaygroundLocale;
  title: string;
  description: string;
  alternate?: string;
  demo: string;
  relatedDemo?: string;
  reference: string;
  sections: readonly GuideSection[];
};

export const guidePages: Readonly<Record<string, Guide>> = {
  "/guides/react-360-panorama-viewer": {
    locale: "en",
    title: "Display a 360° panorama in React",
    description: "Use Pano View to display a 2:1 equirectangular photo in React. Start with one component, then switch to multiresolution tiles when you need more detail.",
    alternate: "/zh-cn/guides/react-360-panorama-viewer",
    demo: "/basics",
    reference: viewerReference,
    sections: [
      { heading: "Display a 2:1 image", body: "Serve a full 2:1 equirectangular image as /panoramas/room.webp and a smaller, same-ratio preview as /panoramas/preview.webp. The preview path resolves relative to the full image. In Next.js App Router, keep the viewer under a client boundary and import global styles at an entry point supported by the host.", example: { language: "tsx", code: pictureExample } },
      { heading: "Choose Always render or On demand", body: "Use On demand for a photo panorama or a tour with static hotspots that spends most of its time still. The viewer can stop drawing when the view settles and resume when you drag or switch scenes. Keep Always render, the default, for continuous motion such as a looping 360° video or a custom animation that depends on each frame. The savings from On demand come from time spent idle. Try both settings in the panorama sources demo." },
      { heading: "If the viewer appears blank", body: "Give the viewer a nonzero height and open the image URLs directly. For another origin, check CORS and the response Content-Type. For high-resolution imagery that exceeds practical texture limits on target devices, try the cube and sphere tiles in the demo." },
    ],
  },
  "/zh-cn/guides/react-360-panorama-viewer": {
    locale: "zh-CN",
    title: "在 React 中显示 360° 全景图",
    description: "用 Pano View 在 React 中显示一张 2:1 等距柱状全景图，再按清晰度需求选择多分辨率瓦片。",
    alternate: "/guides/react-360-panorama-viewer",
    demo: "/basics",
    reference: `${repository}/packages/react/README.zh-CN.md`,
    sections: [
      { heading: "显示一张 2:1 全景图", body: "把 2:1 全景图和同一宽高比的小尺寸预览分别放在 /panoramas/room.webp 和 /panoramas/preview.webp。相对预览路径以原图地址为基准。在 Next.js App Router 中，把查看器放在客户端组件内，并在宿主支持的入口导入全局样式。", example: { language: "tsx", code: pictureExample } },
      { heading: "选择持续渲染或按需渲染", body: "全景照片或带静态热点的导览，如果大部分时间画面静止，可选按需渲染。视角稳定后暂停绘制，拖动或切换场景时会恢复。循环播放的 360° 视频、依赖逐帧更新的自定义动画等持续运动场景，保留默认的持续渲染。按需渲染主要在画面空闲时节省资源。可在全景图源示例中切换体验。" },
      { heading: "排查白屏", body: "确认查看器容器高度大于零，并直接打开图片地址。使用其他域名时检查 CORS 和 Content-Type。如果全景图尺寸超过目标设备的纹理限制，可在示例里试用立方体瓦片或球面瓦片。" },
    ],
  },
  "/guides/react-360-virtual-tour": {
    locale: "en",
    title: "Build a 360° virtual tour with React and JSON",
    description: "Link two panorama scenes with a clickable hotspot using a static project.json, a viewer.json for each scene, and the Pano View React SDK.",
    alternate: "/zh-cn/guides/react-360-virtual-tour",
    demo: "/project",
    relatedDemo: "/editor",
    reference: `${viewerReference}#static-projects-and-json-data`,
    sections: [
      { heading: "Define the two scenes", body: "Save this as /tour/project.json. Put each conversion output, including viewer.json, previews and tiles, in its entrance or hall directory. Keep those relative paths when publishing the tour to a static host or CDN.", example: { language: "json", code: JSON.stringify(tourProject, null, 2) } },
      { heading: "Render the tour", body: "The SDK resolves each viewer.json relative to the project. Clicking the entrance hotspot switches to the hall. If the project fails to load, run pnpm exec pano-validate project tour/project.json and check the scene and tile URLs in the Network panel.", example: { language: "tsx", code: tourExample } },
      { heading: "Edit scenes and hotspots", body: "Use the embeddable @ericchen1990/pano-editor to edit scenes and export the project. For persisted changes in your app, connect saving and asset selection through host callbacks. Use @ericchen1990/pano-converter in Node.js to generate each scene’s viewer.json and tiles." },
    ],
  },
  "/zh-cn/guides/react-360-virtual-tour": {
    locale: "zh-CN",
    title: "用 React 和 JSON 搭建 360° 全景导览",
    description: "用静态 project.json、每个场景的 viewer.json 和 Pano View React SDK，制作可点热点切换的双场景导览。",
    alternate: "/guides/react-360-virtual-tour",
    demo: "/project",
    relatedDemo: "/editor",
    reference: `${repository}/packages/react/README.zh-CN.md`,
    sections: [
      { heading: "定义两个场景", body: "保存为 /tour/project.json。把每个场景转换生成的 viewer.json、预览图和瓦片放到对应的 entrance 或 hall 目录。部署到静态托管或 CDN 时保留相对目录结构。", example: { language: "json", code: JSON.stringify(tourProject, null, 2) } },
      { heading: "加载并渲染导览", body: "SDK 会相对于项目地址读取各场景的 viewer.json。点击入口场景的热点即可切到大厅。加载失败时运行 pnpm exec pano-validate project tour/project.json，然后在浏览器网络面板检查场景和瓦片请求。", example: { language: "tsx", code: tourExample } },
      { heading: "编辑场景和热点", body: "用 @ericchen1990/pano-editor 编辑并导出项目。应用中的持久化保存和素材选择由宿主通过回调接入。每个场景的 viewer.json 和瓦片可以用 Node.js 工具 @ericchen1990/pano-converter 生成。" },
    ],
  },
  "/guides/react-360-video-player": {
    locale: "en",
    title: "Build a React 360° video player with captions",
    description: "Play 2:1 equirectangular video with PanoVideo. Add WebVTT captions and check inline playback on mobile browsers.",
    demo: "/video",
    reference: `${repository}/docs/react-360-video.md`,
    sections: [
      { heading: "Play a 2:1 video with WebVTT captions", body: "Serve a 2:1 video, a poster, and a WebVTT captions file at the paths below. Start with H.264/AAC MP4 for your device checks. Open the captions menu in the player to select English.", example: { language: "tsx", code: videoExample } },
      { heading: "Check playback on mobile", body: "Test inline playback and the first tap on iOS and Android. Browsers can restrict autoplay, especially with audio. For remote assets, check CORS and Content-Type. For MP4 seeking, verify the host responds to a valid Range request with 206 Partial Content." },
    ],
  },
  "/guides/krpano-tiles-in-react": {
    locale: "en",
    title: "Reuse krpano multiresolution cube tiles in React",
    description: "Render a krpano-style cube tile pyramid in Pano View by mapping cube URL, multires and preview values to React props.",
    demo: "/basics",
    reference: `${repository}/docs/krpano-migration.md`,
    sections: [
      { heading: "Map the existing tile layout", body: "Use the URL template and multires string from the cube element, and map the preview URL to previewUrl. The sample template has the row before the column. The first multires value is the tile size, followed by the ascending cube-face sizes. Replace these sample values with the ones from your XML.", example: { language: "tsx", code: tileExample } },
      { heading: "Check previews, tile paths and hotspot actions", body: "Verify a preview and a tile on each level. If the original cube preview strip has a different face order, set previewFaceOrder to match. Recreate hotspot actions in React. When converting hotspot coordinates, copy ath as yaw and negate atv for pitch." },
    ],
  },
};

const chineseGuideTitles: Record<string, string> = {
  "/guides/react-360-video-player": "用 React 制作带字幕的 360° 视频播放器",
  "/guides/krpano-tiles-in-react": "在 React 中复用 krpano 多分辨率立方体瓦片",
};

export function guidesForLocale(locale: PlaygroundLocale) {
  const localized = Object.entries(guidePages).filter(([, guide]) => guide.locale === locale);
  if (locale === "en") return localized;
  return [
    ...localized,
    ...Object.entries(guidePages).filter(([, guide]) => guide.locale === "en" && !guide.alternate),
  ];
}

export function guideTitle(locale: PlaygroundLocale, path: string, title: string) {
  return locale === "zh-CN" ? chineseGuideTitles[path] ?? title : title;
}
