import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createPanoVideoHost, capturePanoVideoXRRecovery } from "../src/video/host";
import { isUnexpectedVideoStall } from "../src/video/playback-stall";
import { prepareVideoQualitySwitch } from "../src/video/video-quality-switch";
import { VideoTextureSizeError } from "../src/video/video-playback-protection";

class SwitchVideo extends EventTarget {
  paused = true;
  muted = false;
  seeking = false;
  ended = false;
  currentTime = 4;
  duration = 20;
  readyState = 3;
  volume = 1;
  playbackRate = 1;
  loop = false;
  videoWidth = 1280;
  error: MediaError | null = null;
  HAVE_METADATA = 1;
  HAVE_CURRENT_DATA = 2;
  HAVE_FUTURE_DATA = 3;
  buffered = { length: 1, start: () => 0, end: () => 20 };
  audioTracks: { length: number } = { length: 1 };
  pause = () => { this.paused = true; };
  play = async () => { this.paused = false; };
  asMedia() { return this as unknown as HTMLVideoElement; }
}

function frames(t: TestContext) {
  const timers = new Map<number, () => void>();
  let nextId = 1;
  let frame: FrameRequestCallback | undefined;
  const originalTimeout = globalThis.setTimeout;
  const originalClear = globalThis.clearTimeout;
  const originalFrame = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  globalThis.setTimeout = ((callback: () => void) => {
    const id = nextId++;
    timers.set(id, callback);
    return id;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => { timers.delete(id); }) as typeof clearTimeout;
  globalThis.requestAnimationFrame = (callback) => {
    frame = callback;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => { frame = undefined; };
  t.after(() => {
    globalThis.setTimeout = originalTimeout;
    globalThis.clearTimeout = originalClear;
    globalThis.requestAnimationFrame = originalFrame;
    globalThis.cancelAnimationFrame = originalCancel;
  });
  return {
    pump(now: number) {
      const callback = frame;
      frame = undefined;
      callback?.(now);
    },
    fireTimers() {
      const pending = [...timers.values()];
      timers.clear();
      for (const callback of pending) callback();
    },
  };
}

test("a pause or seek is not a playback stall", () => {
  const ready = { readyState: 3, haveMetadata: 1, startupComplete: true, alreadyWaiting: false };
  assert.equal(isUnexpectedVideoStall({ ...ready, paused: false, seeking: false }), true);
  assert.equal(isUnexpectedVideoStall({ ...ready, paused: true, seeking: false }), false);
  assert.equal(isUnexpectedVideoStall({ ...ready, paused: false, seeking: true }), false);
  assert.equal(isUnexpectedVideoStall({ ...ready, paused: false, seeking: false, startupComplete: false }), false);
});

test("an audio mismatch does not commit and the switch times out", (t) => {
  const clock = frames(t);
  const current = new SwitchVideo();
  current.paused = false;
  const next = new SwitchVideo();
  next.paused = false;
  next.audioTracks = { length: 0 };
  const commit = t.mock.fn();
  const fail = t.mock.fn();
  prepareVideoQualitySwitch(current.asMedia(), next.asMedia(), { commit, fail, awaitingGesture() {} });
  clock.pump(0);
  clock.pump(32);
  assert.equal(commit.mock.callCount(), 0);
  clock.fireTimers();
  assert.equal(commit.mock.callCount(), 0);
  assert.equal(fail.mock.callCount(), 1);
  assert.match(String(fail.mock.calls[0]?.arguments[0]), /could not be prepared/);
});

test("leaving during a quality switch cancels the timeout", (t) => {
  const clock = frames(t);
  const current = new SwitchVideo();
  const next = new SwitchVideo();
  next.readyState = 0;
  const fail = t.mock.fn();
  const handle = prepareVideoQualitySwitch(current.asMedia(), next.asMedia(), {
    commit() {},
    fail,
    awaitingGesture() {},
  });
  handle.cancel();
  clock.fireTimers();
  clock.pump(10_000);
  assert.equal(fail.mock.callCount(), 0);
});

test("a frame that exceeds the texture limit aborts the switch", (t) => {
  const clock = frames(t);
  const current = new SwitchVideo();
  const next = new SwitchVideo();
  const commit = t.mock.fn();
  const fail = t.mock.fn();
  prepareVideoQualitySwitch(current.asMedia(), next.asMedia(), {
    commit,
    fail,
    awaitingGesture() {},
    validateFrame: () => new VideoTextureSizeError(next.asMedia(), 4096),
  });
  clock.pump(16);
  assert.equal(commit.mock.callCount(), 0);
  assert.equal(fail.mock.callCount(), 1);
  assert.ok(fail.mock.calls[0]?.arguments[0] instanceof VideoTextureSizeError);
});

test("VR recovery is scoped to the scene even when the media is the same", () => {
  const host = createPanoVideoHost();
  const snapshot = {
    currentTime: 12.5,
    playing: true,
    playbackRate: 1.25,
    muted: false,
    volume: 0.4,
    variantId: "high",
    autoQuality: false,
    trackId: "en",
    ready: true,
    ended: false,
    blocked: false,
    qualitySwitch: null,
  };
  host.visibleSourceKey = JSON.stringify({ recoverySceneId: "hall", src: "clip.mp4" });
  host.controller = {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    play: async () => {},
    pause: () => {},
    seek: () => {},
    setVolume: () => {},
    setMuted: () => {},
    setPlaybackRate: () => {},
    setVariant: () => {},
    setAutoQuality: () => {},
    setTrack: () => {},
  } as unknown as NonNullable<typeof host.controller>;
  capturePanoVideoXRRecovery(host);
  assert.equal(host.xrRecovery?.time, 12.5);
  assert.equal(host.xrRecovery?.variantId, "high");
  assert.equal(host.xrRecovery?.autoQuality, false);
  assert.equal(host.xrRecovery?.trackId, "en");
  assert.equal(host.xrRecovery?.volume, 0.4);
  const other = JSON.stringify({ recoverySceneId: "yard", src: "clip.mp4" });
  assert.notEqual(host.xrRecovery?.sourceKey, other);
});
