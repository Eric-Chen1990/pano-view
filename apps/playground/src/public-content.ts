export const homeTitle = "Open-source React 360° panorama viewer";
export const homeDescription = "Build 360° image, video, and virtual tour experiences with a React viewer, an embeddable tour editor, and a Node.js tile converter.";
export const chineseHome = "/zh-cn";

export const demoContent = {
  "/basics": {
    title: "Panorama basics",
    description: "Start with one panorama source. Try multiresolution cube tiles, a single 2:1 image, and multiresolution spherical tiles. Inspect the resource paths and loading state for each source.",
    guides: ["/guides/react-360-panorama-viewer", "/guides/krpano-tiles-in-react"],
  },
  "/project": {
    title: "Static JSON tour",
    description: "Connect two panorama scenes with project.json, viewer.json, and clickable hotspots. Load the project in React and host it on a static server or CDN.",
    guides: ["/guides/react-360-virtual-tour"],
  },
  "/guided-tour": {
    title: "Guided tour",
    description: "Play one tour across a single image, cube tiles, and a 360° video. Each scene can move the camera over time and show hotspots for part of that step.",
    guides: ["/guides/react-360-virtual-tour"],
  },
  "/video": {
    title: "Play a 360 video",
    description: "Play 2:1 equirectangular video in React. Try captions, quality selection, and inline playback with MP4, WebM, or HLS sources.",
    guides: ["/guides/react-360-video-player"],
  },
  "/editor": {
    title: "Tour editor",
    description: "Use the embeddable React editor to create 360° scenes, place hotspots, edit floor plans, and export projects. Connect persistent saving through host callbacks.",
    guides: ["/guides/react-360-virtual-tour"],
  },
} as const;
