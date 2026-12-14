import assert from "node:assert/strict";
import { test } from "node:test";
import {
  observeMobileVROrientation,
  type MobileVROrientation,
} from "../src/webvr/orientation";

function makeHandheld() {
  const size = { width: 390, height: 844 };
  const media = Object.assign(new EventTarget(), { matches: false });
  const orientation = Object.assign(new EventTarget(), { type: "portrait-primary" });
  const visual = Object.assign(new EventTarget(), size);
  const document = new EventTarget();
  let now = 0;
  let id = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const timers = new Map<number, { at: number; fn: () => void }>();
  const win = Object.assign(new EventTarget(), {
    screen: { orientation },
    visualViewport: visual,
    matchMedia: () => media,
    innerWidth: size.width,
    innerHeight: size.height,
    performance: { now: () => now },
    requestAnimationFrame(fn: FrameRequestCallback) {
      frames.set(++id, fn);
      return id;
    },
    cancelAnimationFrame: (key: number) => frames.delete(key),
    setTimeout(fn: () => void, delay: number) {
      timers.set(++id, { at: now + delay, fn });
      return id;
    },
    clearTimeout: (key: number) => timers.delete(key),
  });
  const viewer = {
    ownerDocument: Object.assign(document, { defaultView: win }),
    clientWidth: size.width,
    clientHeight: size.height,
  };
  const states: MobileVROrientation[] = [];
  const stop = observeMobileVROrientation(viewer as unknown as HTMLElement, (state) => states.push(state));

  return {
    states, stop, frames, timers, viewer, win, orientation, visual, media,
    viewport(landscape: boolean) {
      win.innerWidth = visual.width = viewer.clientWidth = landscape ? 844 : 390;
      win.innerHeight = visual.height = viewer.clientHeight = landscape ? 390 : 844;
      media.matches = landscape;
    },
    advance(count = 1) {
      for (let n = 0; n < count; n++) {
        now += 16;
        for (const [key, timer] of timers) {
          if (timer.at > now) continue;
          timers.delete(key);
          timer.fn();
        }
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach((fn) => fn(now));
      }
    },
  };
}

test("MobileVR blocks stereo as soon as screen or viewport reports a rotation", () => {
  const device = makeHandheld();
  assert.deepEqual(device.states, ["portrait"]);

  for (const side of ["landscape-primary", "landscape-secondary"]) {
    device.orientation.type = side;
    device.orientation.dispatchEvent(new Event("change"));
    const beforeLandscape = device.states.length;
    device.advance(8);
    assert.equal(device.states.at(-1), "transitioning");

    // A resize can report new layout dimensions while the visible page still has old dimensions.
    device.viewport(true);
    device.visual.height = 844;
    device.visual.dispatchEvent(new Event("resize"));
    device.advance(8);
    assert.equal(device.states.at(-1), "transitioning");

    device.visual.height = 390;
    device.visual.dispatchEvent(new Event("resize"));
    device.advance(5);
    assert.equal(device.states.at(-1), "transitioning");
    device.advance(3);
    assert.deepEqual(device.states.slice(beforeLandscape), ["landscape"]);

    // Browser bars may move with the phone held in landscape.
    device.visual.height -= 30;
    device.visual.dispatchEvent(new Event("resize"));
    assert.equal(device.states.at(-1), "landscape");

    // On the way back, CSS and the viewer still have the old landscape size.
    device.orientation.type = "portrait-primary";
    device.orientation.dispatchEvent(new Event("change"));
    assert.equal(device.states.at(-1), "portrait");
    device.advance(20);
    assert.equal(device.states.at(-1), "portrait");
    device.viewport(false);
  }

  device.stop();
  assert.equal(device.frames.size, 0);
  assert.equal(device.timers.size, 0);
  const count = device.states.length;
  device.viewport(true);
  device.orientation.type = "landscape-primary";
  device.win.dispatchEvent(new Event("resize"));
  device.advance(25);
  assert.equal(device.states.length, count);
});

test("MobileVR rechecks delayed Safari geometry and waits for the viewer to fit", () => {
  const device = makeHandheld();
  device.orientation.type = "landscape-primary";
  device.win.dispatchEvent(new Event("orientationchange"));
  device.viewport(true);
  device.viewer.clientWidth = 390;
  device.viewer.clientHeight = 844;
  device.advance(20);
  assert.equal(device.states.at(-1), "transitioning");

  device.viewport(true);
  device.win.dispatchEvent(new Event("orientationchange"));
  device.advance(8);
  assert.equal(device.states.at(-1), "landscape");

  // A late viewport resize can beat the screen event on the way back.
  device.viewport(false);
  device.visual.dispatchEvent(new Event("resize"));
  assert.equal(device.states.at(-1), "transitioning");
  device.orientation.type = "portrait-primary";
  device.advance(20);
  assert.equal(device.states.at(-1), "portrait");
  device.stop();
});
