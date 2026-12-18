import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePanoProject, type PanoProjectDefinition, type ViewerConfig } from "@ericchen1990/pano-view/data";
import { toSourcePanoPosition } from "@ericchen1990/pano-view";
import {
  copyHotspots,
  duplicateScenes,
  patchHotspots,
  patchSceneViews,
} from "../src/document";
import { DocumentHistory } from "../src/history";
import { applySceneLinks, suggestSceneLinks } from "../src/scene-links";

const config: ViewerConfig = {
  type: "tile",
  multires: { tileSize: 512, levels: [512] },
  previewUrl: "preview.webp",
  urlTemplate: "tiles/%s/%l/%v_%h.webp",
  previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
};
const source = { viewerConfig: config };

test("scene copies retarget internal links, keep external references, and undo in one step", () => {
  const project: PanoProjectDefinition = {
    schemaVersion: 1,
    initialSceneId: "a",
    map: { image: "map.png", spots: [{ id: "spot", sceneId: "a", x: 0.2, y: 0.3, heading: 10 }] },
    scenes: [
      {
        id: "a",
        title: "Lobby",
        source,
        hotspots: [{
          id: "door",
          type: "portal",
          position: { yaw: 0, pitch: 0 },
          width: 10,
          height: 16,
          events: { click: { type: "scene", sceneId: "b" } },
        }],
      },
      {
        id: "b",
        title: "Hall",
        source,
        hotspots: [{
          id: "back",
          type: "text",
          text: "Back",
          position: { yaw: 1, pitch: 2 },
          action: { type: "scene", sceneId: "c" },
        }],
      },
      { id: "c", title: "Exit", source },
    ],
  };
  let nextId = 0;
  const copied = duplicateScenes(project, ["a", "b"], { createId: () => `copy-${nextId++}`, suffix: " copy" });
  assert.equal(copied.initialSceneId, "a");
  assert.equal(copied.map?.spots[0]?.sceneId, "a");
  assert.equal(copied.scenes.length, 5);
  const lobby = copied.scenes[3]!;
  const hall = copied.scenes[4]!;
  assert.equal(lobby.title, "Lobby copy");
  assert.equal(hall.title, "Hall copy");
  assert.notEqual(lobby.hotspots?.[0]?.id, "door");
  const portal = lobby.hotspots?.[0];
  assert.equal(portal?.events?.click?.type === "scene" && portal.events.click.sceneId, hall.id);
  const back = hall.hotspots?.[0];
  assert.equal(back?.action?.type === "scene" && back.action.sceneId, "c");
  assert.equal(parsePanoProject(copied).scenes.length, 5);
  const history = new DocumentHistory(project);
  assert.equal(history.commit(copied), true);
  assert.equal(history.undo(), project);
  assert.equal(history.redo(), copied);
  assert.equal(duplicateScenes(project, ["missing"]), project);
});

test("batch view and hotspot edits change only requested fields and copy skips broken targets", () => {
  const project: PanoProjectDefinition = {
    schemaVersion: 1,
    scenes: [
      {
        id: "a",
        source,
        initialView: { yaw: 1, pitch: 2, fov: 80 },
        hotspots: [
          { id: "img", type: "image", src: "assets/a.png", position: { yaw: 0, pitch: 0 } },
          {
            id: "door",
            type: "portal",
            position: { yaw: 0, pitch: 0 },
            width: 10,
            height: 16,
            events: { click: { type: "scene", sceneId: "b" } },
          },
          {
            id: "note",
            type: "text",
            text: "Hi",
            position: { yaw: 0, pitch: 0 },
            action: { type: "popup", popupId: "missing" },
          },
        ],
      },
      { id: "b", source, initialView: { yaw: 4, pitch: 5, fov: 70 } },
      { id: "c", source },
    ],
  };
  const viewed = patchSceneViews(project, ["a"], { yaw: 20 });
  assert.equal(viewed.scenes[0]?.initialView?.yaw, 20);
  assert.equal(viewed.scenes[0]?.initialView?.pitch, 2);
  assert.equal(viewed.scenes[0]?.initialView?.fov, 80);
  assert.equal(viewed.scenes[1], project.scenes[1]);
  assert.equal(patchSceneViews(viewed, ["a"], { yaw: 20 }), viewed);
  assert.equal(patchSceneViews(project, ["a"], {}), project);

  const hidden = patchHotspots(project, "a", ["img"], { visible: false, interactive: false });
  const image = hidden.scenes[0]?.hotspots?.[0];
  assert.equal(image?.visible, false);
  assert.equal(image?.interactive, false);
  assert.equal(patchHotspots(hidden, "a", ["img"], { visible: false }), hidden);

  let nextId = 0;
  const copied = copyHotspots(project, "a", ["img", "door", "note"], ["b", "c"], { createId: () => `copy-${nextId++}` });
  assert.equal(copied.applied, 3);
  assert.deepEqual(copied.skipped.map((skip) => `${skip.hotspotId}:${skip.targetSceneId}:${skip.reason}`), [
    "door:b:self-link",
    "note:b:missing-popup",
    "note:c:missing-popup",
  ]);
  assert.equal(copied.project.scenes[1]?.hotspots?.length, 1);
  assert.equal(copied.project.scenes[1]?.hotspots?.[0]?.type === "image" && copied.project.scenes[1].hotspots[0].src, "assets/a.png");
  assert.notEqual(copied.project.scenes[1]?.hotspots?.[0]?.id, "img");
  assert.deepEqual(copied.project.scenes[2]?.hotspots?.map((hotspot) => hotspot.type), ["image", "portal"]);
  assert.equal(copyHotspots(project, "a", ["door"], ["b"]).project, project);
  const publishable = {
    ...copied.project,
    scenes: copied.project.scenes.map((scene) =>
      scene.id === "a"
        ? { ...scene, hotspots: scene.hotspots?.filter((hotspot) => hotspot.id !== "note") }
        : scene,
    ),
  };
  assert.equal(parsePanoProject(publishable).scenes[2]?.hotspots?.length, 2);
});

test("map and GPS suggestions respect shape, north, existing links, and repeat application", () => {
  const map: PanoProjectDefinition = {
    schemaVersion: 1,
    map: {
      image: "plan.png",
      spots: [
        { id: "a", sceneId: "a", x: 0, y: 0, heading: 0 },
        { id: "b", sceneId: "b", x: 1, y: 0, heading: 0 },
        { id: "c", sceneId: "c", x: 0, y: 1, heading: 0 },
      ],
    },
    scenes: ["a", "b", "c"].map((id) => ({ id, title: id, source })),
  };
  const planar = suggestSceneLinks(map, {
    source: "map",
    maxNeighbors: 1,
    maxDistance: 100,
    image: { width: 200, height: 100 },
  });
  assert.deepEqual(planar.proposals.map((item) => item.id).sort(), ["a>c", "b>a", "c>a"]);
  const down = planar.proposals.find((item) => item.id === "a>c");
  const expected = toSourcePanoPosition({ yaw: 180, pitch: 0 });
  assert.equal(down?.yaw, expected.yaw);
  assert.equal(down?.pitch, expected.pitch);
  assert.ok((down?.distance ?? 100) < (planar.proposals.find((item) => item.id === "b>a")?.distance ?? 0));

  const levelCorrection = { pitch: 10 };
  const leveled = suggestSceneLinks({
    ...map,
    scenes: map.scenes.map((scene) => scene.id === "a" ? { ...scene, levelCorrection } : scene),
  }, { source: "map", maxNeighbors: 1, maxDistance: 100, image: { width: 200, height: 100 } });
  const leveledDown = toSourcePanoPosition({ yaw: 180, pitch: 0 }, levelCorrection);
  assert.equal(leveled.proposals.find((item) => item.id === "a>c")?.yaw, leveledDown.yaw);
  assert.equal(leveled.proposals.find((item) => item.id === "a>c")?.pitch, leveledDown.pitch);
  assert.notEqual(leveledDown.pitch, expected.pitch);

  const crossFloor = suggestSceneLinks({
    ...map,
    scenes: map.scenes.map((scene) => ({ ...scene, floorId: scene.id === "a" ? "one" : "two" })),
  }, { source: "map", maxNeighbors: 2, maxDistance: 100, image: { width: 200, height: 100 } });
  assert.deepEqual(crossFloor.proposals.map((item) => item.id).sort(), ["b>c", "c>b"]);
  assert.ok(crossFloor.skipped.some((skip) => skip.reason === "cross-floor"));

  const ambiguous = suggestSceneLinks({
    ...map,
    map: { image: "plan.png", spots: [...map.map!.spots, { id: "a2", sceneId: "a", x: 0.5, y: 0.5, heading: 0 }] },
  }, { source: "map", maxNeighbors: 2, maxDistance: 100, image: { width: 200, height: 100 } });
  assert.ok(ambiguous.skipped.some((skip) => skip.reason === "ambiguous-spot" && skip.sceneId === "a"));
  assert.ok(ambiguous.proposals.every((item) => item.fromSceneId !== "a" && item.toSceneId !== "a"));

  const geo = (northYaw?: number): PanoProjectDefinition => ({
    schemaVersion: 1,
    scenes: [
      { id: "west", title: "West", source, ...(northYaw === undefined ? {} : { northYaw }) },
      { id: "east", title: "East", source, ...(northYaw === undefined ? {} : { northYaw }) },
    ],
    geoMap: {
      spots: [
        { id: "w", sceneId: "west", positions: { wgs84: { lat: 0, lng: 0 } } },
        { id: "e", sceneId: "east", positions: { wgs84: { lat: 0, lng: 1 } } },
      ],
    },
  });
  const eastward = suggestSceneLinks(geo(0), { source: "geo", maxNeighbors: 1, maxDistance: 200_000 });
  const goingEast = eastward.proposals.find((item) => item.id === "west>east");
  assert.ok(Math.abs((goingEast?.yaw ?? 0) - 90) < 1);
  assert.equal(eastward.coordinateSystem, "wgs84");
  const calibrated = suggestSceneLinks(geo(90), { source: "geo", maxNeighbors: 1, maxDistance: 200_000 });
  const calibratedYaw = calibrated.proposals.find((item) => item.id === "west>east")?.yaw ?? 0;
  assert.ok(Math.abs((((calibratedYaw - 180) % 360) + 540) % 360 - 180) < 1);

  const plain = geo();
  const unoriented = suggestSceneLinks(plain, { source: "geo", maxNeighbors: 1, maxDistance: 200_000 });
  assert.ok(unoriented.proposals.every((item) => item.status === "orientation"));
  assert.equal(applySceneLinks(plain, []), plain);

  const linked: PanoProjectDefinition = {
    ...geo(0),
    scenes: geo(0).scenes.map((scene) => scene.id === "west" ? {
      ...scene,
      hotspots: [{
        id: "manual",
        type: "portal",
        position: { yaw: 0, pitch: 0 },
        width: 10,
        height: 16,
        events: { click: { type: "scene", sceneId: "east" } },
      }],
    } : scene),
  };
  const partial = suggestSceneLinks(linked, { source: "geo", maxNeighbors: 1, maxDistance: 200_000 });
  assert.equal(partial.proposals.find((item) => item.id === "west>east")?.status, "existing");
  assert.equal(partial.proposals.find((item) => item.id === "east>west")?.status, "ready");
  const ready = partial.proposals.flatMap((item) => item.status === "ready" && item.yaw !== undefined && item.pitch !== undefined
    ? [{ fromSceneId: item.fromSceneId, toSceneId: item.toSceneId, yaw: item.yaw, pitch: item.pitch }]
    : []);
  let sequence = 0;
  const once = applySceneLinks(linked, ready, { createId: () => `link-${sequence++}` });
  assert.equal(once.scenes[0]?.hotspots?.length, 1);
  assert.equal(once.scenes[1]?.hotspots?.length, 1);
  assert.equal(once.scenes[1]?.hotspots?.[0]?.events?.click?.type === "scene" && once.scenes[1].hotspots[0].events.click.sceneId, "west");
  assert.equal(applySceneLinks(once, ready), once);
  assert.equal(parsePanoProject(once).scenes.length, 2);
  assert.equal(suggestSceneLinks({
    schemaVersion: 1,
    scenes: geo().scenes,
    geoMap: {
      spots: [
        { id: "w", sceneId: "west", positions: { wgs84: { lat: 0, lng: 0 } } },
        { id: "e", sceneId: "east", positions: { gcj02: { lat: 0, lng: 1 } } },
      ],
    },
  }, { source: "geo", maxNeighbors: 1, maxDistance: 200_000 }).skipped[0]?.reason, "coordinate-system");
});
