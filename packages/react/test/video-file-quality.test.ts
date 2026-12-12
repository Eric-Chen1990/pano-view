import assert from "node:assert/strict";
import test from "node:test";
import {
  contiguousVideoBuffer,
  fileQualityLadder,
  getFileQualityDirection,
  isFileQualitySizeAllowed,
  supportsHigherFileQuality,
} from "../src/video/file-quality";
import { createVideoFrameHealth } from "../src/video/frame-health";

test("ranks declared file sizes and limits mobile automatic quality independently of manual variants", () => {
  const variants = [
    { id: "4k", label: "4K", width: 3840, height: 2048, sources: [{ src: "/4k.mp4" }] },
    { id: "mid", label: "1080p", width: 2048, height: 1080, sources: [{ src: "/mid.webm" }] },
    { id: "high-width", label: "Wide", width: 2560, height: 1080, sources: [{ src: "/wide.mp4" }] },
    { id: "low", label: "Low", width: 960, height: 512, sources: [{ src: "/low.mp4" }] },
    { id: "hls", label: "HLS", width: 960, height: 512, sources: [{ src: "/master.m3u8" }] },
    { id: "invalid", label: "Invalid", width: NaN, height: 480, sources: [{ src: "/invalid.mp4" }] },
  ];
  const ladder = fileQualityLadder(variants);
  assert.deepEqual(ladder.map(({ variant }) => variant.id), ["low", "mid", "high-width", "4k"]);
  assert.deepEqual(ladder.filter(({ width, height }) => isFileQualitySizeAllowed(width, height, true, 4096))
    .map(({ variant }) => variant.id), ["low", "mid"]);
  assert.equal(isFileQualitySizeAllowed(1920, 1081, true, 4096), false);
  assert.equal(isFileQualitySizeAllowed(3840, 2048, false, 4096), true);
  assert.equal(isFileQualitySizeAllowed(1920, 1024, false, 1024), false);
  assert.equal(variants[0]?.id, "4k");
});

test("counts only the buffered range containing the playhead", () => {
  const video = {
    buffered: {
      length: 2,
      start: (index: number) => index === 0 ? 0 : 15,
      end: (index: number) => index === 0 ? 10 : 23,
    },
  };
  assert.equal(contiguousVideoBuffer(video, 8), 2);
  assert.equal(contiguousVideoBuffer(video, 12), 0);
  assert.equal(contiguousVideoBuffer(video, 16), 7);
});

test("waits for stability, available buffer and cooldown to upgrade, and downgrades on sustained waits", () => {
  const sample = { now: 8_000, stableSince: 0, waitingSince: Infinity, upgradeAfter: 0, ahead: 8, remaining: 20 };
  assert.equal(getFileQualityDirection(sample), "up");
  assert.equal(getFileQualityDirection({ ...sample, now: 7_999 }), undefined);
  assert.equal(getFileQualityDirection({ ...sample, ahead: 7.9 }), undefined);
  assert.equal(getFileQualityDirection({ ...sample, remaining: 6 }), undefined);
  assert.equal(getFileQualityDirection({ ...sample, upgradeAfter: 38_000 }), undefined);
  assert.equal(getFileQualityDirection({ ...sample, ahead: 0, waitingSince: 7_001 }), undefined);
  assert.equal(getFileQualityDirection({ ...sample, ahead: 0, waitingSince: 7_000, upgradeAfter: 38_000 }), "down");
  assert.equal(getFileQualityDirection({ ...sample, ahead: 1.5, waitingSince: 7_000 }), "down");
});

test("frame health needs two valid drop windows and discards samples after a reset", () => {
  const health = createVideoFrameHealth();
  const sample = (now: number, totalVideoFrames: number, droppedVideoFrames: number) =>
    health.sample(now, { totalVideoFrames, droppedVideoFrames });
  sample(0, 600, 5);
  sample(3000, 690, 16);
  assert.ok(health.struggling);
  assert.equal(health.degraded, false);
  sample(6000, 780, 28);
  assert.ok(health.degraded);
  sample(9000, 870, 28);
  sample(12000, 960, 29);
  assert.ok(health.stable);
  assert.equal(health.degraded, false);
  sample(13000, 10, 0);
  assert.equal(health.stable, false);
  health.reset();
  sample(20000, 1000, 170);
  assert.equal(health.degraded, false);
});

test("higher mobile quality requires metadata and smooth power-efficient decoding for the chosen source", async () => {
  const variant = {
    id: "4k", label: "4K", width: 3840, height: 1920,
    decoding: { bitrate: 16_000_000, framerate: 30 },
    sources: [{ src: "/4k.mp4", type: 'video/mp4; codecs="avc1.640033"' }],
  };
  const video = { canPlayType: () => "probably" as const };
  const decoder = (powerEfficient: boolean) => ({
    decodingInfo: async (configuration: MediaDecodingConfiguration) => ({
      configuration, supported: true, smooth: true, powerEfficient,
    }),
  });
  assert.ok(await supportsHigherFileQuality(variant, video, decoder(true)));
  assert.equal(await supportsHigherFileQuality(variant, video, decoder(false)), false);
  assert.equal(await supportsHigherFileQuality({ ...variant, decoding: undefined }, video, decoder(true)), false);
  assert.equal(await supportsHigherFileQuality({
    ...variant, sources: [{ src: "/unknown.mp4" }, ...variant.sources],
  }, video, decoder(true)), false);
});
