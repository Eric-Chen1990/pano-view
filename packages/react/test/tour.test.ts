import assert from "node:assert/strict";
import test from "node:test";
import { createStepClock } from "../src/tour/clock";
import {
  createGuidedTourState,
  reduceGuidedTour,
} from "../src/tour/machine";
import { guidedTourSceneReady } from "../src/tour/driver";
import {
  hotspotActiveAt,
  idleHotspotTiming,
  resolvedHotspotTransitions,
  sampleHotspotTiming,
  tourHotspotRange,
  parseHotspotTimeRange,
  parsePanoTour,
  parseSceneTimeline,
  cameraEase,
  sampleSceneKeyframes,
  shortestTourYawDelta,
  tourStepStartView,
} from "../src/tour/timeline";
import { createPanoVideoHost, readPanoVideoMediaTime } from "../src/video/host";

const steps = [
  { sceneId: "still", duration: 2 },
  { sceneId: "clip" },
  { sceneId: "after", duration: 1 },
];

test("keyframes take the short way across the antimeridian", () => {
  assert.equal(shortestTourYawDelta(170, -170), 20);
  const view = sampleSceneKeyframes([
    { time: 0, yaw: 170, pitch: 0, fov: 90 },
    { time: 2, yaw: -170, pitch: 10, fov: 70 },
  ], 1);
  assert.equal(view?.yaw, 180);
  assert.equal(shortestTourYawDelta(-170, 170), -20);
  assert.equal(sampleSceneKeyframes([
    { time: 0, yaw: -170, pitch: 0 },
    { time: 2, yaw: 170, pitch: 0 },
  ], 1)?.yaw, 180);
  assert.equal(view?.pitch, 5);
  assert.equal(view?.fov, 80);
  assert.equal(sampleSceneKeyframes([{ time: 0, yaw: 0, pitch: 0 }], -1)?.yaw, 0);
});

test("keyframe easing changes the segment progress and hold waits until the next frame", () => {
  const frames = [
    { time: 0, yaw: 0, pitch: 0, fov: 80, easing: "easeIn" as const },
    { time: 2, yaw: 80, pitch: 20, fov: 40, easing: "hold" as const },
    { time: 4, yaw: 100, pitch: 0 },
  ];
  assert.equal(cameraEase("linear", 0.5), 0.5);
  assert.equal(cameraEase("easeIn", 0.5), 0.125);
  assert.equal(cameraEase("easeOut", 0.5), 0.875);
  assert.equal(cameraEase("easeInOut", 0), 0);
  assert.equal(cameraEase("easeInOut", 1), 1);
  assert.equal(cameraEase("hold", 0.99), 0);
  assert.equal(cameraEase("hold", 1), 1);
  assert.equal(sampleSceneKeyframes(frames, 1)?.yaw, 10);
  assert.equal(sampleSceneKeyframes(frames, 1)?.pitch, 2.5);
  assert.equal(sampleSceneKeyframes(frames, 3)?.yaw, 80);
  assert.equal(sampleSceneKeyframes(frames, 4)?.yaw, 100);
  const across = sampleSceneKeyframes([
    { time: 0, yaw: 170, pitch: 0, easing: "easeInOut" },
    { time: 2, yaw: -170, pitch: 0 },
  ], 1);
  assert.equal(across?.yaw, 180);
  const parsed = parseSceneTimeline({
    duration: 4,
    keyframes: [
      { time: 0, yaw: 0, pitch: 0, easing: "easeOut" },
      { time: 4, yaw: 10, pitch: 0, easing: "linear" },
    ],
  });
  assert.equal(parsed?.keyframes[0]?.easing, "easeOut");
  assert.equal(parsed?.keyframes[1]?.easing, undefined);
  assert.deepEqual(parseSceneTimeline({ duration: 6, keyframes: [] }), { duration: 6, keyframes: [] });
  assert.throws(() => parseSceneTimeline({ keyframes: [] }), /nonempty array, or a positive duration/);
  assert.throws(() => parseSceneTimeline({ keyframes: [{ time: 0, yaw: 0, pitch: 0, easing: "bounce" }] }), /easing/);
});

test("timed hotspots use a half-open range and ignore reverse jumps outside it", () => {
  const range = parseHotspotTimeRange({ start: 1, end: 3 });
  assert.equal(hotspotActiveAt(undefined, 0), true);
  assert.equal(hotspotActiveAt(range, 1), true);
  assert.equal(hotspotActiveAt(range, 2.9), true);
  assert.equal(hotspotActiveAt(range, 3), false);
  assert.equal(hotspotActiveAt(range, 0.5), false);
  assert.throws(() => parseHotspotTimeRange({ start: 3, end: 1 }), /after start/);
});

test("hotspot transitions stay inside the range and restore the same sample when time moves backward", () => {
  const range = parseHotspotTimeRange({
    start: 4,
    end: 6,
    enter: { effect: "fade", duration: 0.3 },
    exit: { effect: "scale", duration: 0.3 },
  });
  assert.deepEqual(range, {
    start: 4,
    end: 6,
    enter: { effect: "fade", duration: 0.3 },
    exit: { effect: "scale", duration: 0.3 },
  });
  assert.equal(sampleHotspotTiming(range, 4).opacity, 0);
  assert.equal(Math.abs(sampleHotspotTiming(range, 4.15).opacity - 0.5) < 1e-9, true);
  assert.equal(sampleHotspotTiming(range, 4.31).opacity, 1);
  assert.equal(sampleHotspotTiming(range, 5.69).opacity, 1);
  assert.equal(Math.abs(sampleHotspotTiming(range, 5.85).opacity - 0.5) < 1e-9, true);
  assert.equal(sampleHotspotTiming(range, 5.85).scale < 1, true);
  assert.equal(sampleHotspotTiming(range, 5.85, { reducedMotion: true }).scale, 1);
  assert.equal(sampleHotspotTiming(range, 6).active, false);
  assert.equal(sampleHotspotTiming(range, 4.15).opacity, sampleHotspotTiming(range, 4.15).opacity);
  const short = parseHotspotTimeRange({
    start: 0,
    end: 0.4,
    enter: { effect: "fade", duration: 0.3 },
    exit: { effect: "fade", duration: 0.3 },
  });
  assert.equal(resolvedHotspotTransitions(short!).shortened, true);
  assert.equal(resolvedHotspotTransitions(short!).enter, 0.2);
  assert.equal(idleHotspotTiming(range, 0).active, false);
  assert.equal(idleHotspotTiming({ start: 0, end: 2, enter: { effect: "fade", duration: 0.3 } }, 0).opacity, 1);
  assert.throws(() => parseHotspotTimeRange({ start: 1, end: 2, enter: { effect: "spin", duration: 0.3 } }), /none, fade, or scale/);
});

test("a static clock does not advance while paused", () => {
  let now = 1_000;
  const clock = createStepClock(() => now);
  assert.equal(clock.read(), 0);
  clock.resume();
  now = 2_500;
  assert.equal(clock.read(), 1.5);
  clock.pause();
  now = 9_000;
  assert.equal(clock.read(), 1.5);
  clock.resume();
  now = 10_000;
  assert.equal(clock.read(), 2.5);
  clock.seek(0.25);
  assert.equal(clock.read(), 0.25);
  clock.pause();
  now = 40_000;
  clock.seek(0);
  assert.equal(clock.read(), 0);
  now = 48_000;
  assert.equal(clock.read(), 0);
  clock.resume();
  now = 49_500;
  assert.equal(clock.read(), 1.5);
});

test("tour steps wait for arrival, ignore stale ticks, and stop on a manual exit", () => {
  let state = reduceGuidedTour(createGuidedTourState(), { type: "start" }, steps);
  assert.equal(state.pendingSceneId, "still");
  const generation = state.generation;
  state = reduceGuidedTour(state, { type: "tick", time: 5, generation, ended: true }, steps);
  assert.equal(state.stepIndex, 0);
  state = reduceGuidedTour(state, { type: "arrived", sceneId: "still", generation }, steps);
  state = reduceGuidedTour(state, { type: "tick", time: 2, generation: state.generation }, steps);
  assert.equal(state.pendingSceneId, "clip");
  const stale = state.generation;
  state = reduceGuidedTour(state, { type: "arrived", sceneId: "clip", generation: stale }, steps);
  state = reduceGuidedTour(state, { type: "tick", time: 9, generation: stale - 1, ended: true }, steps);
  assert.equal(state.stepIndex, 1);
  state = reduceGuidedTour(state, { type: "pause" }, steps);
  state = reduceGuidedTour(state, { type: "tick", time: 9, generation: state.generation, ended: true }, steps);
  assert.equal(state.status, "paused");
  state = reduceGuidedTour(state, { type: "resume" }, steps);
  state = reduceGuidedTour(state, { type: "tick", time: 4, generation: state.generation, ended: true }, steps);
  assert.equal(state.pendingSceneId, "after");
  state = reduceGuidedTour(state, { type: "manual" }, steps);
  assert.equal(state.status, "idle");
  assert.ok(state.generation > generation);
});

test("the last step ends and a failed load can be resumed without skipping", () => {
  let state = reduceGuidedTour(createGuidedTourState(), { type: "start" }, [{ sceneId: "only", duration: 1 }]);
  state = reduceGuidedTour(state, { type: "arrived", sceneId: "only", generation: state.generation }, [{ sceneId: "only", duration: 1 }]);
  state = reduceGuidedTour(state, { type: "tick", time: 1, generation: state.generation }, [{ sceneId: "only", duration: 1 }]);
  assert.equal(state.status, "ended");
  assert.equal(state.pendingSceneId, null);

  let failed = reduceGuidedTour(createGuidedTourState(), { type: "start" }, steps);
  failed = reduceGuidedTour(failed, { type: "fail", message: "offline" }, steps);
  assert.equal(failed.status, "paused");
  assert.equal(failed.pendingSceneId, "still");
  failed = reduceGuidedTour(failed, { type: "resume" }, steps);
  assert.equal(failed.error, null);
  assert.equal(failed.stepIndex, 0);
});

test("project tour rules reject a static step with no duration", () => {
  const scenes = [{ id: "still", video: false }, { id: "clip", video: true }];
  assert.throws(
    () => parsePanoTour({ steps: [{ sceneId: "still" }] }, scenes),
    /requires a duration/,
  );
  assert.deepEqual(
    parsePanoTour({ steps: [{ sceneId: "clip" }, { sceneId: "still", duration: 2 }] }, scenes)?.steps,
    [{ sceneId: "clip" }, { sceneId: "still", duration: 2 }],
  );
  assert.throws(() => parseSceneTimeline({ keyframes: [{ time: 1, yaw: 0, pitch: 0 }, { time: 1, yaw: 1, pitch: 0 }] }), /after the previous/);
});

test("tour cameras start from the step override or the scene timeline", () => {
  const scene = [{ time: 0, yaw: 20, pitch: 0, fov: 90 }, { time: 4, yaw: -30, pitch: -8, fov: 70 }];
  assert.deepEqual(tourStepStartView({ sceneId: "arrival" }, scene), { yaw: 20, pitch: 0, fov: 90 });
  assert.deepEqual(
    tourStepStartView({ sceneId: "arrival", camera: [{ time: 0, yaw: 90, pitch: 4, fov: 80 }] }, scene),
    { yaw: 90, pitch: 4, fov: 80 },
  );
  assert.equal(tourStepStartView({ sceneId: "arrival", camera: [] }, scene), undefined);
});

test("tour video sampling prefers the live media clock over a stale snapshot", () => {
  const host = createPanoVideoHost();
  host.controller = {
    subscribe: () => () => {},
    getSnapshot: () => ({ currentTime: 0.25 } as ReturnType<NonNullable<typeof host.controller>["getSnapshot"]>),
    play: async () => {},
    pause: () => {},
    togglePlay: () => {},
    seek: () => {},
    setVolume: () => {},
    setMuted: () => {},
    toggleMuted: () => {},
    setPlaybackRate: () => {},
    setVariantId: () => {},
    setTrackId: () => {},
    setCaptionAppearance: () => {},
  };
  host.media = { currentTime: 1.5 } as HTMLVideoElement;
  assert.equal(readPanoVideoMediaTime(host), 1.5);
  host.media = { currentTime: Number.NaN } as HTMLVideoElement;
  assert.equal(readPanoVideoMediaTime(host), 0.25);
  host.media = null;
  assert.equal(readPanoVideoMediaTime(host), 0.25);
});

test("a tour step is ready only when that scene is already loaded", () => {
  const loaded = { scenes: [{ scene: { id: "entrance" } }] } as Parameters<typeof guidedTourSceneReady>[0];
  assert.equal(guidedTourSceneReady(loaded, "entrance"), true);
  assert.equal(guidedTourSceneReady(loaded, "hall"), false);
  const lazy = { sceneIndex: [{ id: "hall" }], loadScene: async () => undefined } as Parameters<typeof guidedTourSceneReady>[0];
  assert.equal(guidedTourSceneReady(lazy, "hall"), true);
  assert.equal(guidedTourSceneReady(lazy, "entrance"), false);
});

test("repeated scenes can have separate camera, hotspot, duration and transition settings", () => {
  const content = {
    steps: [
      { sceneId: "hall", duration: 8 },
      { sceneId: "gallery", duration: 5 },
      {
        sceneId: "hall", duration: 4, transition: "none",
        camera: [{ time: 0, yaw: 90, pitch: 0 }, { time: 4, yaw: 110, pitch: 0 }],
        hotspotTimes: [{ hotspotId: "intro", range: null }, { hotspotId: "exit", range: { start: 2, end: 4 } }],
      },
    ],
  };
  const parsed = parsePanoTour(content, [{ id: "hall", video: false }, { id: "gallery", video: false }]);
  assert.deepEqual(parsed, content);
  assert.deepEqual(tourHotspotRange(parsed?.steps[0], "intro", { start: 0, end: 2 }), { start: 0, end: 2 });
  assert.equal(tourHotspotRange(parsed?.steps[2], "intro", { start: 0, end: 2 }), undefined);
  const exit = tourHotspotRange(parsed?.steps[2], "exit", undefined);
  assert.equal(hotspotActiveAt(exit, 1), false);
  assert.equal(hotspotActiveAt(exit, 2), true);
  assert.equal(hotspotActiveAt(exit, 4), false);
  assert.equal(sampleSceneKeyframes(parsed?.steps[2]?.camera ?? [], 2)?.yaw, 100);
});
