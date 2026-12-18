import assert from "node:assert/strict";
import { test } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import {
  parsePanoProject,
  type PanoProjectDefinition,
  type ViewerConfig,
} from "@ericchen1990/pano-view/data";
import {
  duplicateScenes,
  exportDocument,
  readDocument,
  removeScene,
} from "../src/document";
import { DocumentHistory } from "../src/history";
import { LocalFiles } from "../src/local-files";
import { buildProjectPackage } from "../src/project-package";
import { siteExportImpacts } from "../src/site-export";
import {
  removeSceneKeyframe,
  removeTourStep,
  sceneStepLimit,
  setSceneKeyframe,
  setTourStepDuration,
} from "../src/tour-document";

const config: ViewerConfig = {
  type: "tile",
  multires: { tileSize: 512, levels: [512] },
  previewUrl: "preview.webp",
  urlTemplate: "tiles/%s/%l/%v_%h.webp",
  previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
};
const source = { viewerConfig: config };
const point = { position: { yaw: 0, pitch: 0 } };

function project(): PanoProjectDefinition {
  return {
    schemaVersion: 1,
    skin: { template: "simple-light", overrides: { accent: "#1d6fbf", radius: 16, menuEdge: "left", menuExpanded: false } },
    tour: { steps: [{ sceneId: "entrance", duration: 8 }, { sceneId: "hall", duration: 4 }] },
    popups: [{ id: "hint", title: "Hint", blocks: [] }],
    scenes: [
      {
        id: "entrance",
        source,
        timeline: { keyframes: [{ time: 0, yaw: 0, pitch: 0 }, { time: 6, yaw: 40, pitch: -5 }] },
        hotspots: [
          { id: "note", type: "text", text: "Note", ...point, timeRange: { start: 2, end: 5 } },
          {
            id: "continue",
            type: "text",
            text: "Continue",
            position: { yaw: 1, pitch: 0 },
            events: { click: { type: "branch", when: { type: "sceneVisited", sceneId: "hall" }, then: { type: "scene", sceneId: "exit" }, else: { type: "popup", popupId: "hint" } } },
          },
          {
            id: "optional",
            type: "text",
            text: "Optional",
            position: { yaw: 2, pitch: 0 },
            events: { click: { type: "branch", when: { type: "tourPlaying" }, then: { type: "popup", popupId: "hint" }, else: { type: "scene", sceneId: "hall" } } },
          },
          {
            id: "required",
            type: "text",
            text: "Required",
            position: { yaw: 3, pitch: 0 },
            events: { click: { type: "branch", when: { type: "tourPlaying" }, then: { type: "scene", sceneId: "hall" }, else: { type: "popup", popupId: "hint" } } },
          },
        ],
      },
      {
        id: "hall",
        source,
        hotspots: [{
          id: "again",
          type: "text",
          text: "Again",
          ...point,
          events: { click: { type: "branch", when: { type: "sceneVisited", sceneId: "hall" }, then: { type: "scene", sceneId: "exit" } } },
        }],
      },
      { id: "exit", source },
    ],
  };
}

test("deleting a scene keeps the other branch side and drops only that scene's steps", () => {
  const next = readDocument(removeScene(project(), "hall"));
  assert.deepEqual(next.tour?.steps, [{ sceneId: "entrance", duration: 8 }]);
  const hotspots = next.scenes[0]?.hotspots ?? [];
  assert.equal(hotspots.find((item) => item.id === "continue")?.events, undefined);
  const optional = hotspots.find((item) => item.id === "optional")?.events?.click;
  assert.equal(optional?.type, "branch");
  assert.equal(optional?.type === "branch" ? optional.else : undefined, undefined);
  assert.equal(optional?.type === "branch" ? optional.then.type : undefined, "popup");
  assert.equal(hotspots.find((item) => item.id === "required")?.events, undefined);
  assert.equal(readDocument(removeTourStep(next, 0)).tour, undefined);
});

test("duplicating a scene retargets its condition without adding a tour step", () => {
  const original = project();
  const next = duplicateScenes(original, ["hall"], { createId: () => "hall-copy" });
  assert.equal(next.tour?.steps.length, 2);
  assert.equal(next.tour?.steps.some((step) => step.sceneId === "hall-copy"), false);
  const copy = next.scenes.find((scene) => scene.id === "hall-copy");
  const action = copy?.hotspots?.[0]?.events?.click;
  assert.equal(action?.type === "branch" && action.when.type === "sceneVisited" ? action.when.sceneId : undefined, "hall-copy");
  assert.equal(action?.type === "branch" && action.then.type === "scene" ? action.then.sceneId : undefined, "exit");
  assert.equal(original.scenes.length, 3);
});

test("keyframes, skin, and branches survive one undo gesture and a JSON reopen", () => {
  const history = new DocumentHistory(project());
  history.begin();
  history.commit(readDocument(setSceneKeyframe(history.current, "entrance", { time: 3, yaw: 12, pitch: 1 })));
  history.commit(readDocument(setSceneKeyframe(history.current, "entrance", { time: 3, yaw: 18, pitch: 1 }, 3)));
  history.end();
  const frames = history.current.scenes[0]?.timeline?.keyframes ?? [];
  assert.deepEqual(frames.map((frame) => frame.time), [0, 3, 6]);
  assert.equal(frames[1]?.yaw, 18);
  assert.deepEqual(history.undo().scenes[0]?.timeline?.keyframes.map((frame) => frame.time), [0, 6]);
  history.redo();
  const shortened = setTourStepDuration(history.current, 0, 4);
  assert.equal(sceneStepLimit(shortened, "entrance"), 4);
  assert.equal(shortened.scenes[0]?.timeline?.keyframes[2]?.time, 6);
  assert.equal(shortened.scenes[0]?.hotspots?.[0]?.timeRange?.end, 5);
  assert.throws(() => readDocument(setTourStepDuration(history.current, 0, 0)), /duration/);
  const cleared = [0, 3, 6].reduce(
    (current, time) => removeSceneKeyframe(current, "entrance", time),
    history.current,
  );
  assert.equal(cleared.scenes[0]?.timeline, undefined);
  const saved = JSON.parse(exportDocument(project())) as PanoProjectDefinition;
  assert.equal(saved.schemaVersion, 1);
  assert.deepEqual(readDocument(saved).skin, project().skin);
  assert.equal(readDocument({ schemaVersion: 1, scenes: [{ id: "entrance", source }] }).skin, undefined);
  assert.equal(readDocument({ schemaVersion: 1, scenes: [{ id: "entrance", source }] }).tour, undefined);
});

test("a branch custom action is listed for the standalone site and the zip keeps the authored tour", async () => {
  const authored = project();
  authored.scenes[0]?.hotspots?.push({
    id: "host",
    type: "text",
    text: "Host",
    position: { yaw: 4, pitch: 0 },
    events: { click: { type: "branch", when: { type: "tourPlaying" }, then: { type: "popup", popupId: "hint" }, else: { type: "custom", actionId: "host.notice" } } },
  });
  assert.deepEqual(siteExportImpacts(authored).map((impact) => impact.kind === "customAction" ? impact.actionId : impact.kind), ["host.notice"]);

  const sphere = {
    schemaVersion: 1,
    type: "sphereTile" as const,
    multires: { tileSize: 2, levels: [{ width: 4, height: 2 }] },
    previewUrl: "preview.png",
    urlTemplate: "tiles/%l/%00x_%0y.png",
    indexBase: 1 as const,
  };
  const file = (path: string, content: string) => {
    const value = new File([content], path.split("/").at(-1)!, { type: path.endsWith(".json") ? "application/json" : "image/png" });
    Object.defineProperty(value, "webkitRelativePath", { value: `tour/${path}` });
    return value;
  };
  const local = new LocalFiles([
    file("a/viewer.json", JSON.stringify(sphere)),
    file("a/preview.png", "preview"),
    file("a/tiles/1/001_01.png", "left"),
    file("a/tiles/1/002_01.png", "right"),
  ]);
  const packed: PanoProjectDefinition = {
    schemaVersion: 1,
    skin: { template: "classic-dark", overrides: { radius: 4 } },
    tour: { steps: [{ sceneId: "entrance", duration: 8 }] },
    scenes: [{
      id: "entrance",
      source: { viewerUrl: "a/viewer.json" },
      timeline: { keyframes: [{ time: 0, yaw: 170, pitch: 0 }, { time: 6, yaw: -170, pitch: 2 }] },
      hotspots: [{
        id: "go",
        type: "text",
        text: "Continue",
        ...point,
        timeRange: { start: 2, end: 5 },
        events: { click: { type: "branch", when: { type: "sceneVisited", sceneId: "entrance" }, then: { type: "view", view: { yaw: 0, pitch: 0, fov: 70 } } } },
      }],
    }],
  };
  const before = structuredClone(packed);
  const blob = await buildProjectPackage(packed, { local, signal: new AbortController().signal });
  const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const saved = parsePanoProject(JSON.parse(strFromU8(archive["project.json"]!)));
  assert.deepEqual(saved.skin, packed.skin);
  assert.deepEqual(saved.tour, packed.tour);
  assert.deepEqual(saved.scenes[0]?.timeline, packed.scenes[0]?.timeline);
  assert.deepEqual(saved.scenes[0]?.hotspots?.[0]?.timeRange, { start: 2, end: 5 });
  assert.equal(saved.scenes[0]?.hotspots?.[0]?.events?.click?.type, "branch");
  assert.deepEqual(packed, before);
  local.dispose();
});
