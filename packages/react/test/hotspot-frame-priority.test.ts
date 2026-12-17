import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HOTSPOT_CONTENT_FRAME_PRIORITY,
  PANORAMA_CAMERA_FRAME_PRIORITY,
  STEREO_CAMERA_FRAME_PRIORITY,
  hotspotContentFramePriority,
  hotspotProjectionFramePriority,
} from "../src/frame-priority";

test("ordinary hotspots and overlays use the committed camera without taking over rendering", () => {
  const anchor = hotspotProjectionFramePriority(undefined);
  const content = hotspotContentFramePriority(undefined);
  assert.ok(-1 < PANORAMA_CAMERA_FRAME_PRIORITY, "input updates before the camera");
  assert.ok(PANORAMA_CAMERA_FRAME_PRIORITY < anchor);
  assert.ok(anchor < content);
  assert.equal(content, HOTSPOT_CONTENT_FRAME_PRIORITY);
  assert.ok(content <= 0, "positive priorities take over R3F rendering");
});

test("fallback stereo commits both eye cameras before projecting hotspots and overlays", () => {
  const anchor = hotspotProjectionFramePriority("fallback");
  const content = hotspotContentFramePriority("fallback");
  assert.ok(PANORAMA_CAMERA_FRAME_PRIORITY < STEREO_CAMERA_FRAME_PRIORITY);
  assert.ok(STEREO_CAMERA_FRAME_PRIORITY < anchor);
  assert.ok(anchor < content);
  assert.ok(content <= 0);
});

test("WebXR commits the head pose before hotspot anchors, content, and pointer hit testing", () => {
  const anchor = hotspotProjectionFramePriority("webxr");
  const content = hotspotContentFramePriority("webxr");
  assert.ok(-100 < anchor, "XR head pose updates at -100");
  assert.ok(anchor < content);
  assert.ok(content < -50, "XR pointer hit testing runs at -50");
});
