import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { zhCN } from "../../playground/src/i18n/zh-CN.ts";

const targets = {
  basics: "viewer/react-panorama", projection: "viewer/partial-panoramas", controls: "viewer/controls",
  "planar-image": "viewer/planar-tiles", compare: "viewer/compare", "planar-compare": "viewer/planar-tiles",
  "scene-menu": "viewer/scene-menu", "scene-transitions": "viewer/scenes", portals: "viewer/portal-hotspot",
  "geo-map": "viewer/online-map", map: "editor/floor-plan", hotspots: "viewer/hotspot-contract",
  callouts: "viewer/callout-hotspot", overlays: "viewer/dialogs", "context-menu": "viewer/context-menu",
  video: "viewer/video-integration", "background-audio": "viewer/background-audio",
  "directional-3d-sound": "viewer/audio-hotspot", filters: "viewer/filters", "chroma-key": "editor/chroma-key",
  weather: "viewer/weather", sun: "viewer/sun", webvr: "viewer/webvr", "vr-scene-menu": "viewer/vr-scene-menu",
  "spatial-controls": "viewer/vr-controls", project: "viewer/tour", "guided-tour": "viewer/static-projects",
  "immersive-tour": "viewer/static-projects", editor: "editor/two-scene-tour", blur: "viewer/blur",
  annotations: "viewer/annotations", screenshot: "viewer/pano-viewer", grid: "viewer/grid", performance: "viewer/performance",
};

export async function playgroundPages(languages, origin) {
  const routesFile = await readFile(new URL("../../playground/src/routes.tsx", import.meta.url), "utf8");
  const routes = [...routesFile.split("const PLAYGROUND_ROUTES:")[1].matchAll(
    /path: "\/([a-z0-9-]+)",\s+jsonExample: "[^"]+",\s+navLabel: "([^"]+)"/g)];
  assert.deepEqual(routes.map(([, path]) => path).sort(), Object.keys(targets).sort(),
    "Update the documentation links for new or removed Playground routes.");
  return languages.map((language) => {
    const chinese = language === "zh-cn";
    const body = routes.map(([, path, label]) =>
      "| [" + (chinese ? zhCN[label] ?? label : label) + "](" + origin + "/" + path + ") | [" +
      (chinese ? "阅读指南" : "Read guide") + "](/@lang/guides/" + targets[path] + ") |").join("\n");
    return {
      language, slug: "guides/get-started/playground-examples",
      title: chinese ? "Playground 示例索引" : "Playground example index",
      body: (chinese ? "| 互动示例 | 文档 |" : "| Interactive example | Documentation |") + "\n| --- | --- |\n" + body,
    };
  });
}
