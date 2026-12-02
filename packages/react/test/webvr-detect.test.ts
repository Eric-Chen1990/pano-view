import assert from "node:assert/strict";
import { test } from "node:test";
import { detectWebVRCapabilities, isAndroidHandheld } from "../src/webvr/detect";

const PIXEL = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const QUEST = "Mozilla/5.0 (Linux; Android 12; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/33.0.0.0 Chrome/124.0.6367.123 VR Safari/537.36";
const PICO = "Mozilla/5.0 (Linux; Android 10; Pico Neo 3) AppleWebKit/537.36 (KHTML, like Gecko) PicoBrowser/3.3.0 Chrome/100.0.0.0 Safari/537.36";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

test("isAndroidHandheld matches phones and tablets only", () => {
  assert.equal(isAndroidHandheld(PIXEL), true);
  assert.equal(isAndroidHandheld(PIXEL.replace(" Mobile", "")), true);
  assert.equal(isAndroidHandheld(QUEST), false);
  assert.equal(isAndroidHandheld(PICO), false);
  assert.equal(isAndroidHandheld("Mozilla/5.0 (Android 13; Mobile VR) Wolvic/1.6"), false);
  assert.equal(isAndroidHandheld("Mozilla/5.0 (Linux; Android 10; Vive Focus 3) AppleWebKit/537.36 Chrome/89.0.4389.105 Mobile Safari/537.36"), false);
  assert.equal(isAndroidHandheld(DESKTOP), false);
  assert.equal(isAndroidHandheld("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"), false);
});

test("detectWebVRCapabilities skips immersive-vr on handheld Android", async () => {
  let requested = false;
  const capabilities = await detectWebVRCapabilities({
    userAgent: PIXEL,
    platform: "Linux armv8l",
    maxTouchPoints: 5,
    xr: {
      isSessionSupported: async (mode) => {
        requested = mode === "immersive-vr";
        return true;
      },
    },
  });

  assert.equal(requested, false);
  assert.equal(capabilities.webxr, false);
  assert.equal(capabilities.mobile, true);
});

test("detectWebVRCapabilities keeps immersive-vr on standalone headsets", async () => {
  const capabilities = await detectWebVRCapabilities({
    userAgent: QUEST,
    platform: "Linux aarch64",
    maxTouchPoints: 0,
    xr: { isSessionSupported: async () => true },
  });

  assert.equal(capabilities.webxr, true);
  assert.equal(capabilities.mobile, true);
});

test("detectWebVRCapabilities keeps immersive-vr on desktop", async () => {
  const capabilities = await detectWebVRCapabilities({
    userAgent: DESKTOP,
    platform: "MacIntel",
    maxTouchPoints: 0,
    xr: { isSessionSupported: async () => true },
  });

  assert.equal(capabilities.webxr, true);
  assert.equal(capabilities.mobile, false);
});
