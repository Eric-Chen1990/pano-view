import assert from "node:assert/strict";
import { test } from "node:test";
import { getHotspotCornerCenter, panoPositionToVector3, toSourcePanoPosition, validateHotspotCorners } from "@ericchen1990/pano-view";
import {
  audioExtension,
  hotspotAssetPicker,
  matchesLocalMedia,
  mediaHotspotCorners,
  mediaHotspotSize,
  popupAssetPicker,
  selectDroppedMedia,
  selectLocalMedia,
} from "../src/local-media";
import { translator } from "../src/i18n";

test("local media follows the field type and recovers missing browser MIME types", async () => {
  assert.equal(hotspotAssetPicker("src", "video").mediaKind, "video");
  assert.equal(hotspotAssetPicker("src", "audio").mediaKind, "audio");
  assert.equal(hotspotAssetPicker("poster", "video").mediaKind, "image");
  assert.equal(hotspotAssetPicker("tooltip.image", "iframe").mediaKind, "image");
  assert.equal(hotspotAssetPicker("graphic.src", "graphic").mediaKind, "svg");

  const file = new File(["media"], "clip #1.WEBM");
  const normalized = selectLocalMedia([file], "video");
  assert.equal(normalized.type, "video/webm");
  assert.equal(normalized.name, file.name);
  assert.equal(await normalized.text(), await file.text());
});

test("canvas drops identify one media hotspot and normalize its file", () => {
  const image = new File(["image"], "photo.svg", { type: "image/svg+xml" });
  const video = new File(["video"], "movie.MP4");
  const audio = new File(["audio"], "sound.ogg", { type: "application/ogg" });
  assert.deepEqual(selectDroppedMedia([image], false), { kind: "image", file: image });
  assert.equal(selectDroppedMedia([video], false).kind, "video");
  assert.equal(selectDroppedMedia([video], false).file.type, "video/mp4");
  assert.equal(selectDroppedMedia([audio], false).kind, "audio");
  assert.equal(selectDroppedMedia([audio], false).file.type, "audio/ogg");
  assert.throws(() => selectDroppedMedia([image, video], false), /one file/);
  assert.throws(() => selectDroppedMedia([image], true), /folder/);
  assert.throws(() => selectDroppedMedia([new File([], "empty.png")], false), /empty/);
  assert.throws(() => selectDroppedMedia([new File(["text"], "text.txt")], false), /image, video, or audio/);
});

test("audio import handles WAV and Ogg MIME types and distinguishes the picker target", async () => {
  const wave = new File(["sound"], "sound.WAV", { type: "application/octet-stream" });
  const normalized = selectLocalMedia([wave], "audio");
  assert.equal(matchesLocalMedia(wave, "audio"), true);
  assert.equal(matchesLocalMedia(wave, "image"), false);
  assert.equal(normalized.type, "audio/wav");
  assert.equal(await normalized.text(), "sound");
  assert.equal(selectLocalMedia([new File(["sound"], "sound.ogg", { type: "application/ogg" })], "audio").type, "audio/ogg");
  assert.equal(audioExtension("audio/x-wav"), "wav");
  assert.equal(audioExtension("audio/mpeg"), "mp3");

  const t = translator("zh-CN");
  assert.equal(t(hotspotAssetPicker("src", "audio").title), "选择热点音频");
  assert.equal(t(popupAssetPicker("src", "audio").title), "选择弹窗音频");
  assert.equal(t(hotspotAssetPicker("poster", "video").title), "选择热点视频封面");
  assert.equal(t(popupAssetPicker("poster", "video").title), "选择弹窗视频封面");
});

test("dropped image and video sizes preserve the media aspect ratio in the rendered plane", () => {
  for (const [width, height] of [[1920, 1080], [720, 1280], [256, 256]] as const) {
    const size = mediaHotspotSize({ width, height }, { width: 960, height: 600 }, 75);
    const center = { yaw: 178, pitch: 32 };
    const corners = mediaHotspotCorners(center, center, size, (point) => toSourcePanoPosition(point, { pitch: 7, roll: -15 }));
    assert.ok(validateHotspotCorners(corners));
    const axis = panoPositionToVector3(getHotspotCornerCenter(corners)!);
    const [topLeft, topRight, bottomRight] = corners.map((point) => {
      const ray = panoPositionToVector3(point);
      return ray.multiplyScalar(1 / ray.dot(axis));
    });
    const renderedRatio = topLeft!.distanceTo(topRight!) / topRight!.distanceTo(bottomRight!);
    assert.ok(Math.abs(renderedRatio - width / height) < 1e-10);
  }
});

test("the longer media edge covers the same canvas fraction at different zoom levels", () => {
  for (const viewport of [{ width: 1100, height: 620 }, { width: 360, height: 650 }]) {
    for (const fov of [30, 75, 100]) {
      const size = mediaHotspotSize({ width: 1920, height: 1080 }, viewport, fov);
      const pixels = viewport.height * Math.tan(size.width * Math.PI / 360) / Math.tan(fov * Math.PI / 360);
      assert.ok(Math.abs(pixels - Math.min(viewport.width, viewport.height) * 0.34) < 1e-10);
    }
  }
});

test("off-center media drops create level rectangles in the current camera view", () => {
  const view = { yaw: 165, pitch: 35 };
  const forward = panoPositionToVector3(view);
  const right = panoPositionToVector3({ yaw: view.yaw + 90, pitch: 0 });
  const up = right.clone().cross(forward);
  const size = mediaHotspotSize({ width: 1, height: 1 }, { width: 960, height: 600 }, 75);
  for (const yaw of [132, 165, -162]) {
    const center = { yaw, pitch: 22 };
    const corners = mediaHotspotCorners(center, view, size, (point) => point);
    assert.ok(validateHotspotCorners(corners));
    const [topLeft, topRight, bottomRight, bottomLeft] = corners.map((point) => {
      const direction = panoPositionToVector3(point);
      return direction.multiplyScalar(1 / direction.dot(forward));
    });
    const [a, b, c, d] = [topLeft!, topRight!, bottomRight!, bottomLeft!];
    assert.ok(Math.abs(a.clone().sub(b).dot(up)) < 1e-12);
    assert.ok(Math.abs(b.clone().sub(c).dot(right)) < 1e-12);
    assert.ok(Math.abs(c.clone().sub(d).dot(up)) < 1e-12);
    assert.ok(Math.abs(d.clone().sub(a).dot(right)) < 1e-12);
    assert.ok(Math.abs(a.distanceTo(b) - Math.tan(size.width * Math.PI / 360) * 2) < 1e-12);
  }
});

test("local media rejects directories, multiple files, and conflicting media types", () => {
  const image = new File(["image"], "image.png", { type: "image/png" });
  assert.throws(() => selectLocalMedia([image], "image", true), /one file/);
  assert.throws(() => selectLocalMedia([image, image], "image"), /one file/);
  assert.throws(() => selectLocalMedia([image], "video"), /video file/);
  assert.throws(() => selectLocalMedia([image], "audio"), /audio file/);
  assert.throws(() => selectLocalMedia([image], "svg"), /SVG image/);
  assert.throws(() => selectLocalMedia([new File([], "image.png")], "image"), /image file/);
});
