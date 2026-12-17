import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MathUtils,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import {
  hotspotSizingScaleFactor,
  resolveHotspotSizing,
} from "../../../shared/hotspot-rendering";
import { panoPositionToVector3 } from "../src/hotspot/coordinates";
import {
  resolveImageHotspotAnimation,
  sampleImageHotspotAnimation,
} from "../src/hotspot/image-animation";
import {
  applyHotspotTransform,
  hotspotAnimatedWorldSize,
  hotspotContentOffset,
} from "../src/hotspot/transform";
import { parsePanoProject } from "../src/data";

test("image animation defaults and intensity clamping", () => {
  assert.equal(resolveImageHotspotAnimation(undefined), null);
  assert.deepEqual(resolveImageHotspotAnimation({ preset: "breathe" }), {
    preset: "breathe",
    periodMs: 2400,
    intensity: 0.5,
  });
  assert.equal(
    resolveImageHotspotAnimation({ preset: "swing", intensity: 2 })?.intensity,
    1,
  );
  assert.equal(
    resolveImageHotspotAnimation({ preset: "pulse", periodMs: 0 })?.periodMs,
    3000,
  );
});

test("sampleImageHotspotAnimation returns absolute scales and respects reduced motion", () => {
  const a = sampleImageHotspotAnimation({ preset: "breathe", intensity: 1 }, 0);
  const b = sampleImageHotspotAnimation(
    { preset: "breathe", intensity: 1 },
    600,
  );
  assert.equal(a.animationScale, 1);
  assert.ok(b.animationScale > 1);
  assert.equal(a.rotationOffset, 0);
  assert.deepEqual(
    sampleImageHotspotAnimation({ preset: "breathe" }, 600, true),
    { animationScale: 1, rotationOffset: 0 },
  );
  assert.deepEqual(
    sampleImageHotspotAnimation({ preset: "breathe", intensity: 0 }, 600),
    { animationScale: 1, rotationOffset: 0 },
  );
});

test("swing and shake change rotation while pulse and breathe change scale", () => {
  const swing = sampleImageHotspotAnimation(
    { preset: "swing", intensity: 1 },
    750,
  );
  const shake = sampleImageHotspotAnimation(
    { preset: "shake", intensity: 1 },
    200,
  );
  const pulse = sampleImageHotspotAnimation(
    { preset: "pulse", intensity: 1 },
    400,
  );
  const breathe = sampleImageHotspotAnimation(
    { preset: "breathe", intensity: 1 },
    600,
  );
  assert.ok(Math.abs(swing.rotationOffset) > 1);
  assert.equal(swing.animationScale, 1);
  assert.ok(Math.abs(shake.rotationOffset) > 0.1);
  assert.equal(shake.animationScale, 1);
  assert.ok(pulse.animationScale > 1);
  assert.equal(pulse.rotationOffset, 0);
  assert.ok(breathe.animationScale > 1);
  assert.equal(breathe.rotationOffset, 0);
  assert.deepEqual(
    sampleImageHotspotAnimation({ preset: "pulse", intensity: 1 }, 2800),
    { animationScale: 1, rotationOffset: 0 },
  );
});

function projectPinnedAnchor(input: {
  fov: number;
  animationScale: number;
  sizingFactor: number;
  baseScale: number;
  rotation: number;
  mode: "billboard" | "surface";
  scaleMode: "fixed" | "fov";
  anchor: { x: number; y: number };
  position: { yaw: number; pitch: number };
  viewport: { width: number; height: number };
}) {
  const distance = 10;
  const referenceFov = 100;
  const widthDeg = 14 * input.baseScale;
  const heightDeg = 8 * input.baseScale;
  const worldWidth =
    2 * distance * Math.tan(MathUtils.degToRad(widthDeg) / 2);
  const worldHeight =
    2 * distance * Math.tan(MathUtils.degToRad(heightDeg) / 2);
  const camera = new PerspectiveCamera(
    input.fov,
    input.viewport.width / input.viewport.height,
    0.01,
    2000,
  );
  camera.position.set(0, 0, 0);
  camera.lookAt(panoPositionToVector3(input.position, distance));
  camera.updateMatrixWorld();
  const group = new Object3D();
  group.position.copy(panoPositionToVector3(input.position, distance));
  const surface = new Quaternion();
  applyHotspotTransform(
    group,
    camera,
    input.mode,
    surface,
    input.rotation,
    input.scaleMode,
    referenceFov,
    true,
    hotspotAnimatedWorldSize(worldWidth, input.sizingFactor, input.animationScale),
    hotspotAnimatedWorldSize(worldHeight, input.sizingFactor, input.animationScale),
    distance,
  );
  const content = new Object3D();
  const offset = hotspotContentOffset(input.anchor);
  content.position.set(offset.x, offset.y, 0);
  group.add(content);
  group.updateMatrixWorld(true);
  // Content offset puts the image anchor at the group origin.
  const pinned = new Vector3(0, 0, 0).applyMatrix4(group.matrixWorld);
  const projected = pinned.project(camera);
  const target = panoPositionToVector3(input.position, distance).project(camera);
  return {
    pinned: {
      x: (projected.x * 0.5 + 0.5) * input.viewport.width,
      y: (-projected.y * 0.5 + 0.5) * input.viewport.height,
    },
    target: {
      x: (target.x * 0.5 + 0.5) * input.viewport.width,
      y: (-target.y * 0.5 + 0.5) * input.viewport.height,
    },
    size: hotspotAnimatedWorldSize(worldHeight, input.sizingFactor, input.animationScale),
  };
}

const cubeViewer = {
  type: "tile",
  multires: { tileSize: 512, levels: [512, 1024] },
  previewUrl: "previews/cube.webp",
  previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
  urlTemplate: "tiles/%s/l%l/%v_%h.webp",
};

function projectWithHotspots(
  hotspots: unknown[],
) {
  return parsePanoProject({
    schemaVersion: 1,
    scenes: [
      {
        id: "lobby",
        source: { viewerConfig: cubeViewer },
        hotspots,
      },
    ],
  });
}

test("breathe keeps an arbitrary image anchor fixed across a full mobile-compensated cycle", () => {
  const viewport = { width: 375, height: 667 };
  const position = { yaw: 24, pitch: -11 };
  const anchor = { x: 0.37, y: 0.82 };
  const sizing = resolveHotspotSizing({ targetSizePx: 44, maxScale: 2 });
  const sizingFactor = hotspotSizingScaleFactor({
    widthDeg: 14,
    heightDeg: 8,
    referenceFov: 100,
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    coarsePointer: true,
    sizing,
  });
  assert.ok(sizingFactor > 1);

  const samples: number[] = [];
  const sizes: number[] = [];
  for (const elapsed of [0, 300, 600, 1200, 1800, 2399, 2400, 2700]) {
    const motion = sampleImageHotspotAnimation(
      { preset: "breathe", intensity: 0.8 },
      elapsed,
    );
    const next = projectPinnedAnchor({
      fov: 100,
      animationScale: motion.animationScale,
      sizingFactor,
      baseScale: 1.25,
      rotation: 18,
      mode: "billboard",
      scaleMode: "fixed",
      anchor,
      position,
      viewport,
    });
    samples.push(Math.hypot(next.pinned.x - next.target.x, next.pinned.y - next.target.y));
    sizes.push(next.size);
  }

  assert.ok(Math.max(...sizes) > Math.min(...sizes) * 1.05);
  for (const drift of samples) {
    assert.ok(drift < 1e-6, `breathe drift=${drift}`);
  }
});

test("all presets keep the pinned image point under mobile sizing and FOV changes", () => {
  const viewportPortrait = { width: 375, height: 667 };
  const viewportLandscape = { width: 812, height: 375 };
  const position = { yaw: -33, pitch: 7 };
  const anchor = { x: 0.18, y: 0.91 };
  const sizing = resolveHotspotSizing({});
  const presets = ["breathe", "swing", "pulse", "shake"] as const;

  for (const preset of presets) {
    for (const viewport of [viewportPortrait, viewportLandscape]) {
      for (const fov of [85, 100, 120]) {
        for (const scaleMode of ["fixed", "fov"] as const) {
          const sizingFactor = hotspotSizingScaleFactor({
            widthDeg: 12,
            heightDeg: 7,
            referenceFov: 100,
            viewportWidth: viewport.width,
            viewportHeight: viewport.height,
            coarsePointer: true,
            sizing,
          });
          const motion = sampleImageHotspotAnimation(
            { preset, intensity: 0.9 },
            preset === "shake" ? 180 : 700,
          );
          const next = projectPinnedAnchor({
            fov,
            animationScale: motion.animationScale,
            sizingFactor,
            baseScale: 0.85,
            rotation: -12 + motion.rotationOffset,
            mode: "billboard",
            scaleMode,
            anchor,
            position,
            viewport,
          });
          const drift = Math.hypot(
            next.pinned.x - next.target.x,
            next.pinned.y - next.target.y,
          );
          assert.ok(drift < 1, `${preset} fov=${fov} drift=${drift}`);
        }
      }
    }
  }
});

test("parsePanoProject keeps image anchor and animation", () => {
  const project = projectWithHotspots([
    {
      type: "image",
      id: "pin",
      position: { yaw: 10, pitch: -4 },
      src: "pin.webp",
      anchor: { x: 0.37, y: 0.82 },
      animationScale: 1,
      animation: {
        preset: "swing",
        periodMs: 3200,
        intensity: 0.4,
      },
    },
  ]);
  const hotspot = project.scenes[0]?.hotspots?.[0];
  assert.equal(hotspot?.type, "image");
  if (hotspot?.type !== "image") return;
  assert.deepEqual(hotspot.anchor, { x: 0.37, y: 0.82 });
  assert.equal(hotspot.animationScale, 1);
  assert.deepEqual(hotspot.animation, {
    preset: "swing",
    periodMs: 3200,
    intensity: 0.4,
  });
});

test("parsePanoProject rejects invalid image animation and keeps callout animation distinct", () => {
  assert.throws(
    () =>
      projectWithHotspots([
        {
          type: "image",
          id: "pin",
          position: { yaw: 0, pitch: 0 },
          src: "pin.webp",
          animation: { preset: "spin" },
        },
      ]),
    /animation\.preset/,
  );
  assert.throws(
    () =>
      projectWithHotspots([
        {
          type: "image",
          id: "pin",
          position: { yaw: 0, pitch: 0 },
          src: "pin.webp",
          anchor: { x: 1.2, y: 0.5 },
        },
      ]),
    /anchor\.x/,
  );
  const callout = projectWithHotspots([
    {
      type: "callout",
      id: "note",
      position: { yaw: 0, pitch: 0 },
      content: { title: "Note" },
      animation: { lineDuration: 200, contentDuration: 180 },
    },
  ]).scenes[0]?.hotspots?.[0];
  assert.equal(callout?.type, "callout");
  if (callout?.type !== "callout") return;
  assert.deepEqual(callout.animation, {
    lineDuration: 200,
    contentDuration: 180,
  });
});
