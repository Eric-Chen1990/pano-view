export const demoGuides = {
  "/basics": "viewer/react-panorama", "/projection": "viewer/partial-panoramas", "/controls": "viewer/controls",
  "/planar-image": "viewer/planar-tiles", "/compare": "viewer/compare", "/planar-compare": "viewer/planar-tiles",
  "/scene-menu": "viewer/scene-menu", "/scene-transitions": "viewer/scenes", "/portals": "viewer/portal-hotspot",
  "/geo-map": "viewer/online-map", "/map": "editor/floor-plan", "/hotspots": "viewer/hotspot-contract",
  "/callouts": "viewer/callout-hotspot", "/overlays": "viewer/dialogs", "/context-menu": "viewer/context-menu",
  "/video": "viewer/video-integration", "/background-audio": "viewer/background-audio",
  "/directional-3d-sound": "viewer/audio-hotspot", "/filters": "viewer/filters", "/chroma-key": "editor/chroma-key",
  "/weather": "viewer/weather", "/sun": "viewer/sun", "/webvr": "viewer/webvr", "/vr-scene-menu": "viewer/vr-scene-menu",
  "/spatial-controls": "viewer/vr-controls", "/project": "viewer/tour", "/guided-tour": "viewer/static-projects",
  "/immersive-tour": "viewer/static-projects", "/editor": "editor/two-scene-tour", "/blur": "viewer/blur",
  "/annotations": "viewer/annotations", "/screenshot": "viewer/pano-viewer", "/grid": "viewer/grid", "/performance": "viewer/performance",
} as const;
export const playgroundOrigin = "https://www.pano-view.com";
export const apexPlaygroundOrigin = "https://pano-view.com";
export const legacyPlaygroundOrigin = "https://pano-view-playground.vercel.app";

const playgroundOrigins = new Set([playgroundOrigin, apexPlaygroundOrigin, legacyPlaygroundOrigin]);

export function rewritePlaygroundUrl(url: string, playground: string) {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return url;
  }
  if (!playgroundOrigins.has(target.origin)) return url;
  if (target.searchParams.get("utm_source") === "github") target.search = "";
  return playground + target.pathname + target.search + target.hash;
}

export const legacyGuides = {
  "react-360-panorama-viewer": "viewer/react-panorama",
  "react-360-virtual-tour": "viewer/tour",
  "react-360-video-player": "viewer/video-quick-start",
  "krpano-tiles-in-react": "viewer/krpano-quick-start",
} as const;

export const topicEntries = [
  { id: "react", slug: "viewer/react-panorama", demo: "/basics" },
  { id: "tiles", slug: "viewer/krpano-migration", demo: "/hotspots" },
  { id: "tour", slug: "editor/two-scene-tour", demo: "/editor" },
  { id: "video", slug: "viewer/video-quick-start", demo: "/video" },
  { id: "converter", slug: "converter/cli", demo: "/planar-image" },
] as const;

export function publicOrigin(value: string, name: string) {
  const url = new URL(value);
  if (!["https:", "http:"].includes(url.protocol) || url.pathname !== "/" ||
      url.search || url.hash || url.username || url.password) {
    throw new Error(name + " must be an HTTP(S) origin");
  }
  return url.origin;
}
