import assert from "node:assert/strict";
import { test } from "node:test";
import { hotspotProjectionFramePriority } from "../src/hotspot/frame-priority";

test("ordinary billboards follow the committed camera before WebGPU presents", () => {
  const priority = hotspotProjectionFramePriority(undefined);
  assert.equal(priority, 0.5);
  assert.ok(priority > 0, "after PanoramaViewRuntime (0)");
  assert.ok(priority < 1, "before WebGPUFrame (1)");
});

test("fallback stereo keeps hotspot updates after stereo camera prep", () => {
  assert.equal(hotspotProjectionFramePriority("fallback"), -0.5);
});

test("WebXR hotspot projection stays after the XR head pose callback", () => {
  assert.equal(hotspotProjectionFramePriority("webxr"), -75);
});
