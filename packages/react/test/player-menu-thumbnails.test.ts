import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { LazyPanoProject, LoadedPanoProject, LoadedProjectScene } from "../src/data/project";
import { playerMenuItems } from "../src/pano-player";
import { PanoSceneMenu } from "../src/pano-scene-menu";
import type { CubeFaceCode } from "../src/tile/types";

function tileScene(
  id: string,
  previewUrl: string,
  previewFaceOrder?: readonly CubeFaceCode[],
): LoadedProjectScene {
  return {
    scene: {
      id,
      type: "tile",
      baseUrl: `https://cdn.test/${id}/`,
      previewUrl,
      multires: { tileSize: 512, levels: [512] },
      ...(previewFaceOrder ? { previewFaceOrder } : {}),
    },
    title: id,
    hotspots: [],
  };
}

function loadedProject(scenes: LoadedProjectScene[]): LoadedPanoProject {
  return { initialSceneId: scenes[0]!.scene.id, scenes };
}

test("cubemap player thumbnails crop the front face from the default and custom atlas order", () => {
  const items = playerMenuItems(loadedProject([
    tileScene("entrance", "https://cdn.test/entrance/cube-vertical.webp"),
    tileScene("hall", "https://cdn.test/hall/cube-vertical.webp", ["f", "r", "b", "l", "u", "d"]),
    tileScene("roof", "https://cdn.test/roof/cube-vertical.webp", ["l", "r", "b", "u", "d", "f"]),
  ]));
  assert.deepEqual(items, [
    { id: "entrance", title: "entrance", thumbnailUrl: "https://cdn.test/entrance/cube-vertical.webp", cubeAtlasFaceIndex: 1 },
    { id: "hall", title: "hall", thumbnailUrl: "https://cdn.test/hall/cube-vertical.webp", cubeAtlasFaceIndex: 0 },
    { id: "roof", title: "roof", thumbnailUrl: "https://cdn.test/roof/cube-vertical.webp", cubeAtlasFaceIndex: 5 },
  ]);
});

test("lazy player menus keep unloaded placeholders and crop only loaded cubemap scenes", () => {
  const loaded = new Map<string, LoadedProjectScene>([
    ["entrance", tileScene("entrance", "https://cdn.test/entrance/cube-vertical.webp")],
  ]);
  const project = {
    initialSceneId: "entrance",
    sceneIndex: [
      { id: "entrance", title: "Entrance" },
      { id: "hall", title: "Hall" },
    ],
    getLoadedScene: (id: string) => loaded.get(id),
  } as LazyPanoProject;
  assert.deepEqual(playerMenuItems(project), [
    { id: "entrance", title: "Entrance", thumbnailUrl: "https://cdn.test/entrance/cube-vertical.webp", cubeAtlasFaceIndex: 1 },
    { id: "hall", title: "Hall", thumbnailUrl: "" },
  ]);
  loaded.set("hall", tileScene("hall", "https://cdn.test/hall/cube-vertical.webp"));
  assert.deepEqual(playerMenuItems(project), [
    { id: "entrance", title: "Entrance", thumbnailUrl: "https://cdn.test/entrance/cube-vertical.webp", cubeAtlasFaceIndex: 1 },
    { id: "hall", title: "Hall", thumbnailUrl: "https://cdn.test/hall/cube-vertical.webp", cubeAtlasFaceIndex: 1 },
  ]);
});

test("sphere previews and video posters stay uncropped player thumbnails", () => {
  const items = playerMenuItems(loadedProject([
    {
      scene: { id: "garden", type: "sphere", src: "garden.jpg", previewUrl: "garden-preview.webp" },
      title: "Garden",
      hotspots: [],
    },
    {
      scene: { id: "clip", type: "video", poster: "poster.jpg" },
      title: "Clip",
      hotspots: [],
    },
  ]));
  assert.deepEqual(items, [
    { id: "garden", title: "Garden", thumbnailUrl: "garden-preview.webp" },
    { id: "clip", title: "Clip", thumbnailUrl: "poster.jpg" },
  ]);
});

test("scene menu markup crops atlas faces and leaves ordinary thumbnails unchanged", () => {
  const html = renderToStaticMarkup(createElement(PanoSceneMenu, {
    items: [
      { id: "entrance", title: "Entrance", thumbnailUrl: "cube-vertical.webp", cubeAtlasFaceIndex: 1 },
      { id: "hall", title: "Hall", thumbnailUrl: "cube-vertical.webp", cubeAtlasFaceIndex: 0 },
      { id: "roof", title: "Roof", thumbnailUrl: "cube-vertical.webp", cubeAtlasFaceIndex: 5 },
      { id: "garden", title: "Garden", thumbnailUrl: "200.webp" },
    ],
    activeId: "entrance",
  }));
  assert.match(html, /src="cube-vertical.webp"[^>]*data-cube-face="1"[^>]*object-position:50% 20%/);
  assert.match(html, /data-cube-face="0"[^>]*object-position:50% 0%/);
  assert.match(html, /data-cube-face="5"[^>]*object-position:50% 100%/);
  assert.match(html, /src="200.webp"/);
  assert.doesNotMatch(html, /src="200.webp"[^>]*data-cube-face/);
});
