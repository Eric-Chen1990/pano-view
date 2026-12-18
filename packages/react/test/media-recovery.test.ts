import assert from "node:assert/strict";
import test from "node:test";
import { createMediaLifecycle } from "../src/media-lifecycle";

function createTestPage() {
  const window = new EventTarget();
  const page = Object.assign(new EventTarget(), { hidden: false, defaultView: window });
  return {
    document: page as unknown as Document,
    setHidden(hidden: boolean) {
      page.hidden = hidden;
      page.dispatchEvent(new Event("visibilitychange"));
    },
    transition(type: "pagehide" | "pageshow", persisted: boolean) {
      window.dispatchEvent(Object.assign(new Event(type), { persisted }));
    },
  };
}

test("cached navigation resumes only surviving media once the page is visible", () => {
  const page = createTestPage();
  const lifecycle = createMediaLifecycle();
  const detach = lifecycle.attach(page.document);
  const calls: string[] = [];
  const register = (name: string) => lifecycle.register({
    suspend: () => {
      calls.push(`pause:${name}`);
      return () => { calls.push(`resume:${name}`); };
    },
    dispose: () => { calls.push(`dispose:${name}`); },
  });

  const unregister = register("old scene");
  register("global");
  page.setHidden(true);
  page.transition("pagehide", true);
  unregister?.();
  register("new scene");
  page.transition("pageshow", true);
  assert.equal(lifecycle.isHidden(), true);
  assert.deepEqual(calls, ["pause:old scene", "pause:global"]);
  page.setHidden(false);
  page.transition("pageshow", true);
  assert.deepEqual(calls, ["pause:old scene", "pause:global", "resume:global"]);
  detach();
});

test("terminal page exit disposes media once and never resumes it", () => {
  const page = createTestPage();
  const lifecycle = createMediaLifecycle();
  const detach = lifecycle.attach(page.document);
  const calls: string[] = [];
  const entry = {
    suspend: () => () => { calls.push("resume"); },
    dispose: () => { calls.push("dispose"); },
  };
  lifecycle.register(entry);
  page.setHidden(true);
  page.transition("pagehide", false);
  page.transition("pagehide", false);
  page.setHidden(false);
  page.transition("pageshow", false);
  assert.deepEqual(calls, ["dispose"]);
  assert.equal(lifecycle.hasExited(), true);
  lifecycle.register(entry);
  assert.deepEqual(calls, ["dispose", "dispose"]);
  detach();
});
import {
  applyHowlRecovery,
  applyVideoRecovery,
  createMediaRecoveryRegistry,
  shouldPreserveRecoveredView,
} from "../src/media-recovery";

test("the same scene keeps its camera and a different scene does not", () => {
  assert.equal(shouldPreserveRecoveredView("room", "room"), true);
  assert.equal(shouldPreserveRecoveredView("room", "hall"), false);
  assert.equal(shouldPreserveRecoveredView(null, "room"), false);
});

test("renderer replacement keeps one playback snapshot until the new media reads it", () => {
  const registry = createMediaRecoveryRegistry();
  const unregister = registry.register({
    capture: () => ({
      key: "video-hotspot:door",
      time: 12,
      playing: true,
      muted: false,
      volume: 0.4,
      rate: 1.5,
    }),
  });
  registry.captureForReplacement();
  unregister();
  assert.equal(registry.peek("video-hotspot:door")?.time, 12);
  registry.clear("video-hotspot:door");
  assert.equal(registry.peek("video-hotspot:door"), null);
});

test("video recovery seeks only past half a second and keeps mute, volume, and rate", () => {
  const events = new Map<string, Array<() => void>>();
  const video = {
    currentTime: 1,
    muted: true,
    playbackRate: 1,
    readyState: 0,
    volume: 1,
    addEventListener(type: string, listener: () => void) {
      const list = events.get(type) ?? [];
      list.push(listener);
      events.set(type, list);
    },
  };
  applyVideoRecovery(video, {
    key: "video",
    time: 8,
    playing: true,
    muted: false,
    volume: 0.25,
    rate: 1.25,
  });
  assert.equal(video.currentTime, 1);
  assert.equal(video.muted, false);
  assert.equal(video.volume, 0.25);
  assert.equal(video.playbackRate, 1.25);
  video.readyState = 1;
  events.get("loadedmetadata")?.[0]?.();
  assert.equal(video.currentTime, 8);

  const near = { ...video, currentTime: 8.2, readyState: 1, addEventListener() {} };
  applyVideoRecovery(near, {
    key: "video",
    time: 8,
    playing: false,
    muted: true,
    volume: 1,
    rate: 1,
  });
  assert.equal(near.currentTime, 8.2);
});

test("background audio seeks only after half a second", () => {
  let time = 0;
  let rate = 1;
  const howl = {
    seek(value: number) {
      time = value;
    },
    rate(value: number) {
      rate = value;
    },
  };
  applyHowlRecovery(howl, {
    key: "background-audio:theme",
    time: 0.2,
    playing: true,
    muted: false,
    volume: 1,
    rate: 1.5,
  });
  assert.equal(time, 0);
  assert.equal(rate, 1.5);
  applyHowlRecovery(howl, {
    key: "background-audio:theme",
    time: 4,
    playing: true,
    muted: false,
    volume: 1,
    rate: 1,
  });
  assert.equal(time, 4);
});
