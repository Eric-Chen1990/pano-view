import assert from "node:assert/strict";
import { test } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import {
  parsePanoProject,
  tourHotspotRange,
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
  duplicateTourStep,
  insertTourStep,
  removeSceneKeyframe,
  removeHotspotTourTimes,
  removeTourStep,
  reorderTourStep,
  resetTourStep,
  sceneStepLimit,
  setHotspotTimeRange,
  setTourHotspotTimeRange,
  sceneContentEnd,
  scenePlaybackEnd,
  setSceneDuration,
  setSceneKeyframe,
  setTourKeyframe,
  setTourStepDuration,
} from "../src/tour-document";
import {
  dragTourTime,
  locateTourTime,
  parseTimelineClock,
  rehearsalHotspotVisible,
  roundTourTime,
  sceneEditSpan,
  scheduleTour,
  snapTourTime,
  tourTimeAt,
} from "../src/tour-schedule";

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

test("locked hotspots keep their timing and deleting a hotspot clears only that scene's step overrides", () => {
  const locked = {
    schemaVersion: 2 as const,
    scenes: [{
      id: "hall",
      source,
      hotspots: [{ id: "note", type: "text" as const, text: "Note", ...point, locked: true, timeRange: { start: 0, end: 1 } }],
    }, {
      id: "gallery",
      source,
      hotspots: [{ id: "note", type: "text" as const, text: "Note", ...point, timeRange: { start: 1, end: 2 } }],
    }],
    tour: { steps: [
      { sceneId: "hall", duration: 8, hotspotTimes: [{ hotspotId: "note", range: { start: 3, end: 5 } }] },
      { sceneId: "gallery", duration: 4, hotspotTimes: [{ hotspotId: "note", range: { start: 1, end: 2 } }] },
    ] },
  };
  assert.equal(setHotspotTimeRange(locked, "hall", "note", { start: 1, end: 2 }), locked);
  const removed = removeHotspotTourTimes({
    ...locked,
    scenes: locked.scenes.map((scene) => scene.id === "hall" ? { ...scene, hotspots: [] } : scene),
  }, "hall", "note");
  assert.equal(removed.tour?.steps[0]?.hotspotTimes, undefined);
  assert.deepEqual(removed.tour?.steps[1]?.hotspotTimes, [{ hotspotId: "note", range: { start: 1, end: 2 } }]);
});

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
  assert.equal(saved.schemaVersion, 2);
  assert.deepEqual(readDocument(saved).skin, project().skin);
  assert.equal(readDocument({ schemaVersion: 1, scenes: [{ id: "entrance", source }] }).skin, undefined);
  assert.equal(readDocument({ schemaVersion: 1, scenes: [{ id: "entrance", source }] }).tour, undefined);
});

test("editing one visit of a repeated scene leaves the other visit and the scene defaults unchanged", () => {
  const shared: PanoProjectDefinition = {
    schemaVersion: 2,
    scenes: [{ id: "hall", source, timeline: { keyframes: [{ time: 0, yaw: 0, pitch: 0 }] }, hotspots: [
      { id: "note", type: "text", text: "Note", ...point, timeRange: { start: 0, end: 2 } },
    ] }],
    tour: { steps: [{ sceneId: "hall", duration: 8 }, { sceneId: "hall", duration: 5 }] },
  };
  const keyed = setTourKeyframe(shared, 1, "hall", { time: 1, yaw: 40, pitch: 0 });
  assert.equal(keyed.scenes[0]?.timeline?.keyframes.length, 1);
  assert.equal(keyed.tour?.steps[0]?.camera, undefined);
  assert.equal(keyed.tour?.steps[1]?.camera?.some((frame) => frame.yaw === 40), true);
  const copied = duplicateTourStep(keyed, 1);
  assert.equal(copied.tour?.steps.length, 3);
  assert.deepEqual(copied.tour?.steps[2], copied.tour?.steps[1]);
  const reset = resetTourStep(copied, 1);
  assert.deepEqual(reset.tour?.steps[1], { sceneId: "hall", duration: 8 });
  assert.equal(insertTourStep({ ...shared, scenes: [{ ...shared.scenes[0]!, timeline: { duration: 6, keyframes: [{ time: 0, yaw: 0, pitch: 0 }] } }] }, "hall", 2).tour?.steps[2]?.duration, 6);
});

test("clips can be inserted and reordered without changing scene order or shared timing", () => {
  const original = project();
  const inserted = readDocument(insertTourStep(original, "exit", 1));
  assert.deepEqual(inserted.tour?.steps.map((step) => step.sceneId), ["entrance", "exit", "hall"]);
  assert.deepEqual(inserted.scenes.map((scene) => scene.id), ["entrance", "hall", "exit"]);
  assert.equal(inserted.scenes[0]?.timeline?.keyframes.length, 2);
  const reordered = readDocument(reorderTourStep(inserted, 2, 0));
  assert.deepEqual(reordered.tour?.steps.map((step) => step.sceneId), ["hall", "entrance", "exit"]);
  assert.equal(reorderTourStep(reordered, 1, 1), reordered);

  const repeated = readDocument(insertTourStep(reordered, "entrance", 3));
  const schedule = scheduleTour(
    repeated.tour?.steps ?? [],
    (sceneId) => sceneId === "film",
    () => undefined,
  );
  assert.deepEqual(schedule.clips.map((clip) => [clip.sceneId, clip.start, clip.duration]), [
    ["hall", 0, 4],
    ["entrance", 4, 8],
    ["exit", 12, 8],
    ["entrance", 20, 8],
  ]);
  assert.equal(schedule.complete, true);
  assert.deepEqual(locateTourTime(schedule, 8), {
    index: 1, sceneId: "entrance", localTime: 4, globalTime: 8, video: false, pending: false,
  });
  assert.equal(locateTourTime(schedule, 12)?.sceneId, "exit");
  assert.equal(locateTourTime(schedule, 12)?.localTime, 0);
  assert.equal(locateTourTime(schedule, 20)?.sceneId, "entrance");
  assert.equal(locateTourTime(schedule, 20)?.localTime, 0);
  assert.equal(locateTourTime(schedule, 28)?.localTime, 8);
  assert.equal(tourTimeAt(schedule, 3, 2), 22);
  assert.equal(snapTourTime(7.92, [8, 12], 0.15), 8);

  const history = new DocumentHistory(repeated);
  history.begin();
  history.commit(readDocument(setTourStepDuration(history.current, 1, 5)));
  history.commit(readDocument(setHotspotTimeRange(history.current, "entrance", "note", { start: 1, end: 6 })));
  history.end();
  assert.equal(history.undo().tour?.steps[1]?.duration, 8);
  assert.equal(history.current.scenes[0]?.hotspots?.[0]?.timeRange?.end, 5);
  history.redo();
  assert.equal(history.current.scenes[0]?.hotspots?.[0]?.timeRange?.end, 6);
  assert.equal(rehearsalHotspotVisible({ start: 1, end: 6 }, 1, true), true);
  assert.equal(rehearsalHotspotVisible({ start: 1, end: 6 }, 5.9, true), true);
  assert.equal(rehearsalHotspotVisible({ start: 1, end: 6 }, 6, true), false);
  assert.equal(rehearsalHotspotVisible({ start: 1, end: 6 }, 0.9, true), false);
  assert.equal(rehearsalHotspotVisible(undefined, 0, true), true);
  assert.equal(rehearsalHotspotVisible({ start: 1, end: 6 }, 3, false), true);
  const hidden = ["note", "always"].filter((id) => rehearsalHotspotVisible(
    id === "note" ? { start: 1, end: 6 } : undefined,
    6,
    true,
  ));
  assert.deepEqual(hidden, ["always"]);
  assert.deepEqual(["note", "always"].filter((id) => rehearsalHotspotVisible(
    id === "note" ? { start: 1, end: 6 } : undefined,
    1,
    true,
  )), ["note", "always"]);
  assert.equal(rehearsalHotspotVisible(tourHotspotRange({ sceneId: "entrance", hotspotTimes: [{ hotspotId: "note", range: { start: 4, end: 6 } }] }, "note", { start: 1, end: 6 }), 3, true), false);
  assert.equal(rehearsalHotspotVisible(tourHotspotRange({ sceneId: "entrance", hotspotTimes: [{ hotspotId: "note", range: null }] }, "note", { start: 1, end: 6 }), 3, true), true);
});

test("clearing a hotspot time keeps the hotspot, while removing a step keeps the scene", () => {
  const original = project();
  const located = locateTourTime(
    scheduleTour(original.tour!.steps, () => false, () => undefined),
    10,
  );
  assert.equal(located?.sceneId, "hall");
  assert.equal(located?.localTime, 2);
  const timed = readDocument(setHotspotTimeRange(original, "hall", "again", {
    start: located!.localTime,
    end: located!.localTime + 2,
  }));
  assert.deepEqual(timed.scenes[1]?.hotspots?.[0]?.timeRange, { start: 2, end: 4 });
  const cleared = readDocument(setHotspotTimeRange(timed, "hall", "again", undefined));
  assert.equal(cleared.scenes[1]?.hotspots?.[0]?.id, "again");
  assert.equal(cleared.scenes[1]?.hotspots?.[0]?.timeRange, undefined);
  const withoutStep = readDocument(removeTourStep(original, 1));
  assert.deepEqual(withoutStep.tour?.steps, [{ sceneId: "entrance", duration: 8 }]);
  assert.equal(withoutStep.scenes.some((scene) => scene.id === "hall"), true);
  const withoutScene = readDocument(removeScene(original, "hall"));
  assert.equal(withoutScene.scenes.some((scene) => scene.id === "hall"), false);
  assert.equal(withoutScene.tour?.steps.some((step) => step.sceneId === "hall"), false);

  const history = new DocumentHistory(timed);
  history.begin();
  history.commit(readDocument(setHotspotTimeRange(history.current, "hall", "again", undefined)));
  history.end();
  assert.equal(history.current.scenes[1]?.hotspots?.[0]?.timeRange, undefined);
  assert.equal(history.undo().scenes[1]?.hotspots?.[0]?.timeRange?.end, 4);
  history.redo();
  assert.equal(history.current.scenes[1]?.hotspots?.[0]?.id, "again");
  assert.equal(history.current.scenes[1]?.hotspots?.[0]?.timeRange, undefined);
});

test("an unknown video ending stops the global clock without inventing later times", () => {
  const steps = [
    { sceneId: "entrance", duration: 8 },
    { sceneId: "film" },
    { sceneId: "hall", duration: 4 },
  ];
  const pending = scheduleTour(steps, (sceneId) => sceneId === "film", () => undefined);
  assert.equal(pending.knownDuration, 8);
  assert.equal(pending.complete, false);
  assert.deepEqual(pending.blocked.map((clip) => clip.sceneId), ["film", "hall"]);
  assert.equal(locateTourTime(pending, 8)?.sceneId, "entrance");
  const known = scheduleTour(steps, (sceneId) => sceneId === "film", () => 5);
  assert.deepEqual(known.clips.map((clip) => [clip.sceneId, clip.duration]), [
    ["entrance", 8],
    ["film", 5],
    ["hall", 4],
  ]);
  const authored = scheduleTour(
    [{ sceneId: "film", duration: 3 }, { sceneId: "hall", duration: 4 }],
    () => true,
    () => undefined,
  );
  assert.equal(authored.complete, true);
  assert.equal(authored.knownDuration, 7);
  const video = {
    ...project(),
    scenes: project().scenes.map((scene) => scene.id === "exit" ? { ...scene, source: { type: "video" as const, src: "exit.mp4" } } : scene),
  } as PanoProjectDefinition;
  assert.equal(insertTourStep(video, "exit", 0).tour?.steps[0]?.duration, undefined);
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

test("moving a timed hotspot keeps its transitions, and a repeated visit can override them", () => {
  const original = project();
  const faded = readDocument(setHotspotTimeRange(original, "entrance", "note", {
    start: 2, end: 5, enter: { effect: "fade", duration: 0.3 }, exit: { effect: "fade", duration: 0.3 },
  }));
  const moved = readDocument(setHotspotTimeRange(faded, "entrance", "note", {
    ...faded.scenes[0]!.hotspots![0]!.timeRange!,
    start: 2.5,
    end: 5.5,
  }));
  assert.deepEqual(moved.scenes[0]?.hotspots?.[0]?.timeRange, {
    start: 2.5, end: 5.5, enter: { effect: "fade", duration: 0.3 }, exit: { effect: "fade", duration: 0.3 },
  });
  const locked = setHotspotTimeRange({
    ...original,
    scenes: original.scenes.map((scene) => scene.id === "entrance" ? {
      ...scene,
      hotspots: scene.hotspots?.map((hotspot) => hotspot.id === "note" ? { ...hotspot, locked: true } : hotspot),
    } : scene),
  }, "entrance", "note", { start: 0, end: 1 });
  assert.equal(locked.scenes[0]?.hotspots?.[0]?.timeRange?.start, 2);
  const repeated: PanoProjectDefinition = {
    schemaVersion: 2,
    scenes: [{ id: "hall", source, hotspots: [{ id: "note", type: "text", text: "Note", ...point, timeRange: { start: 1, end: 3, enter: { effect: "fade", duration: 0.3 } } }] }],
    tour: { steps: [{ sceneId: "hall", duration: 8 }, { sceneId: "hall", duration: 5 }] },
  };
  const overridden = readDocument(setTourHotspotTimeRange(repeated, 1, "hall", "note", {
    start: 0, end: 2, exit: { effect: "scale", duration: 0.4 },
  }));
  assert.equal(overridden.scenes[0]?.hotspots?.[0]?.timeRange?.start, 1);
  assert.deepEqual(overridden.tour?.steps[1]?.hotspotTimes?.[0]?.range, {
    start: 0, end: 2, exit: { effect: "scale", duration: 0.4 },
  });
  assert.equal(parseTimelineClock("0:4.0"), 4);
  assert.equal(snapTourTime(4.04, [4], 0.08), 4);
  assert.equal(dragTourTime(4, 5, 48), 4.1);
  let stepped = 4;
  for (let index = 0; index < 5; index += 1) stepped = roundTourTime(stepped + 1 / 48);
  assert.equal(stepped, 4);
  const history = new DocumentHistory(faded);
  history.begin();
  history.commit(moved);
  history.end();
  assert.equal(history.undo().scenes[0]?.hotspots?.[0]?.timeRange?.start, 2);
});

test("scene duration can be authored, restored, and kept after the last keyframe", () => {
  const empty = readDocument({
    schemaVersion: 2,
    scenes: [{ id: "blank", source }],
  });
  assert.equal(scenePlaybackEnd(empty.scenes[0]), 0);
  assert.equal(sceneEditSpan(0, 0, 0), 8);
  const authored = readDocument(setSceneDuration(empty, "blank", 12));
  assert.deepEqual(authored.scenes[0]?.timeline, { duration: 12, keyframes: [] });
  assert.equal(scenePlaybackEnd(authored.scenes[0]), 12);
  const keyed = readDocument(setSceneKeyframe(authored, "blank", { time: 14, yaw: 10, pitch: 0, easing: "hold" }));
  assert.equal(keyed.scenes[0]?.timeline?.duration, 14);
  assert.equal(keyed.scenes[0]?.timeline?.keyframes[0]?.easing, "hold");
  assert.equal(setSceneDuration(keyed, "blank", 6), keyed);
  const shortened = readDocument(setSceneDuration(keyed, "blank", 14));
  const cleared = readDocument(removeSceneKeyframe(shortened, "blank", 14));
  assert.deepEqual(cleared.scenes[0]?.timeline, { duration: 14, keyframes: [] });
  const automatic = readDocument(setSceneDuration(cleared, "blank", undefined));
  assert.equal(automatic.scenes[0]?.timeline, undefined);
  const history = new DocumentHistory(empty);
  history.begin();
  history.commit(authored);
  history.end();
  assert.equal(history.undo().scenes[0]?.timeline, undefined);
  history.redo();
  assert.equal(history.current.scenes[0]?.timeline?.duration, 12);

  const long = {
    ...project(),
    scenes: project().scenes.map((scene) => scene.id === "hall" ? {
      ...scene,
      hotspots: [{ id: "late", type: "text" as const, text: "Late", ...point, timeRange: { start: 1, end: 12 } }],
    } : scene),
  };
  assert.equal(sceneContentEnd(long.scenes[1]), 12);
  assert.equal(insertTourStep(long, "hall", 2).tour?.steps[2]?.duration, 12);
  assert.equal(insertTourStep({
    ...long,
    scenes: long.scenes.map((scene) => scene.id === "hall" ? { ...scene, timeline: { duration: 6, keyframes: [{ time: 0, yaw: 0, pitch: 0 }] } } : scene),
  }, "hall", 2).tour?.steps[2]?.duration, 12);
  const eased = readDocument(setSceneKeyframe(project(), "entrance", { time: 0, yaw: 0, pitch: 0, easing: "easeIn" }, 0));
  assert.equal(eased.scenes[0]?.timeline?.keyframes[0]?.easing, "easeIn");
  assert.equal(readDocument(JSON.parse(exportDocument(eased))).scenes[0]?.timeline?.keyframes[0]?.easing, "easeIn");
});
