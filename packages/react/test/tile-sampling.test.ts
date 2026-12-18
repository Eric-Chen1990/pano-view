import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Frustum, Matrix4, PerspectiveCamera, Texture, Vector3 } from "three";
import {
  coveredSphereTiles,
  preferredSphereLevel,
  preferredSphereLevelForHeight,
  sphereTileAddresses,
  sphereTileBounds,
  sphereTileKey,
} from "../src/sphere-tile/layout";
import { selectSphereTileLayers } from "../src/sphere-tile/sphere-tile";
import { NATURAL_PANO_LOOK } from "../src/pano-filter/adjustments";
import { CUBE_FACES, getPreferredLevel, getTileBoundingBox, makeTileAddress, tileEdgeBleed } from "../src/tile/face-layout";
import { sphereTileSegments } from "../src/sphere-tile/layout";
import { previewDetailDelayMs } from "../src/preview-texture";
import { coveredCubeTiles, selectCubeTileLayers } from "../src/tile/tile";
import { tileDisplayState } from "../src/tile/texture-hooks";
import { createStereoTileView, stereoTileSignature } from "../src/tile/stereo-view";
import { createTileEye, createWebVRHotspotView } from "../src/webvr/stereo-view";
import {
  configureMipmappedTexture,
  mipmappedTextureBytes,
} from "../src/tile/texture-manager";

const faces = [512, 1024, 2048, 4096];
const sphereLevels = [
  { width: 1024, height: 512 },
  { width: 2048, height: 1024 },
  { width: 4096, height: 2048 },
  { width: 8192, height: 4096 },
];

test("level selection keeps wide-view edges near one texel per pixel", () => {
  // 800px at dpr 2 is 1600 physical pixels. A square 90° view matches the
  // center and the face edge, so the resident level is 2048.
  assert.equal(getPreferredLevel(faces, 800, 2, 90, 1), 3);
  // At 140° the center only needs about 582 texels, but the screen edge is
  // magnified to about 4396. Stay on the finest face instead of dropping.
  assert.equal(getPreferredLevel(faces, 800, 2, 140, 3), 4);
  // 16:9 at 100° needs about 6036 texels across the left and right edges,
  // versus about 1343 at the center.
  assert.equal(getPreferredLevel(faces, 800, 2, 100, 1, 800), 3);
  assert.equal(getPreferredLevel(faces, 800, 2, 100, 1, 1422), 4);
  // Zoomed in, the center still outruns the edges, including on a wide screen.
  assert.equal(getPreferredLevel(faces, 546, 1, 40, 1, 971), 3);

  // Square 60° and 120° need the same equirectangular height: Hπ / sin(fov).
  assert.equal(
    preferredSphereLevel(sphereLevels, 200, 1, 60),
    preferredSphereLevel(sphereLevels, 200, 1, 120),
  );
  // The same 120° view on 16:9 has to cover the sharper horizontal edges.
  assert.ok(
    preferredSphereLevel(sphereLevels, 200, 1, 120, 356) >
      preferredSphereLevel(sphereLevels, 200, 1, 120, 200),
  );
});

test("sphere level selection reuses cube-style hysteresis", () => {
  // Cold starts omit currentLevel so the first full pick follows the ideal size.
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 900), 1);
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 512 * 1.15), 1);
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 900, 1), 1);
  // A 15% increase stays on the current level; 25% promotes.
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 512 * 1.15, 0), 0);
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 512 * 1.25, 0), 1);
  // Downgrade only after falling clearly below the coarser level size.
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 450, 1), 1);
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 400, 1), 0);
  // Multi-level jumps skip hysteresis so a wide zoom-out drops detail promptly.
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 900, 3), 1);
  assert.equal(preferredSphereLevelForHeight(sphereLevels, 450, 3), 0);
});

test("sphere fallback remains drawable until every covering fine cell has loaded", () => {
  const tileSize = 512;
  const base = sphereTileAddresses(sphereLevels[0]!, 0, tileSize);
  const detail = sphereTileAddresses(sphereLevels[1]!, 1, tileSize);
  const layers = [
    { level: 0, addresses: base },
    { level: 1, addresses: detail },
  ];
  const incomplete = coveredSphereTiles(layers, (address) => address.level === 0 || address !== detail[0]);
  assert.equal(incomplete.has(sphereTileKey(base[0]!)), false);
  const complete = coveredSphereTiles(layers, () => true);
  assert.ok(complete.has(sphereTileKey(base[0]!)));
  assert.equal(complete.has(sphereTileKey(detail[0]!)), false);
});

test("natural look keeps color identity and only enables light midtone clarity", () => {
  assert.deepEqual(NATURAL_PANO_LOOK, {
    exposure: 0,
    saturation: 0,
    contrast: 0,
    clarity: 0.08,
  });
});

test("tile memory counts the mipmap chain", () => {
  assert.equal(mipmappedTextureBytes(1, 1), 6);
  assert.equal(mipmappedTextureBytes(512, 512), 1_398_102);
});

test("sphere tiles prioritize complete visible detail within the texture budget", () => {
  const levels = [...sphereLevels, { width: 16384, height: 8192 }];
  const width = 1440;
  const height = 900;
  const fov = 75;
  const candidates = levels.map((size, level) =>
    sphereTileAddresses(size, level, 512).map((address) => ({
      address,
      bounds: sphereTileBounds(address, 0),
    })),
  );
  const frustumAt = (fov: number) => {
    const camera = new PerspectiveCamera(fov, width / height, 0.1, 2000);
    camera.position.z = 0.01;
    camera.updateMatrixWorld();
    return new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
  };
  const visibleFrustum = frustumAt(fov);
  const paddedFrustum = frustumAt(fov + 8);
  const preferredLevel = preferredSphereLevel(levels, height, 1, fov, width);
  assert.equal(preferredLevel, 4);
  const visible = candidates[preferredLevel]!
    .filter(({ bounds }) => visibleFrustum.intersectsBox(bounds))
    .map(({ address }) => address);
  const padding = candidates[preferredLevel]!
    .filter(({ bounds }) => !visibleFrustum.intersectsBox(bounds) && paddedFrustum.intersectsBox(bounds))
    .map(({ address }) => address);
  assert.ok(visible.length > 0 && padding.length > 0);

  const select = (budgetMiB: number, level = preferredLevel, keepBase = false) => {
    const budget = budgetMiB * 1024 * 1024;
    const layers = selectSphereTileLayers({
      candidates,
      preferredLevel: level,
      budget,
      visibleFrustum,
      paddedFrustum,
      keepBase,
    });
    const bytes = layers.flatMap(({ addresses }) => addresses)
      .reduce((total, address) => total + mipmappedTextureBytes(address.width, address.height), 0);
    assert.ok(bytes <= budget);
    return layers;
  };
  const promoted = select(128);
  assert.deepEqual(promoted.map(({ level }) => level), [0, 4]);
  assert.deepEqual(promoted[1]?.addresses, [...visible, ...padding]);
  const withoutPadding = select(105);
  assert.deepEqual(withoutPadding.map(({ level }) => level), [0, 4]);
  assert.deepEqual(withoutPadding[1]?.addresses, visible);
  assert.deepEqual(select(96).map(({ level }) => level), [0, 1, 2, 3]);
  assert.deepEqual(select(192).map(({ level }) => level), [0, 1, 2, 3, 4]);
  assert.deepEqual(select(128, -1), []);
  assert.deepEqual(select(128, 0, true).map(({ level, addresses }) => [level, addresses.length]), [
    [0, candidates[0]!.length],
  ]);
});

test("mipmapped tiles keep the supplied anisotropy", () => {
  const texture = new Texture();
  configureMipmappedTexture(texture, 16);
  assert.equal(texture.anisotropy, 16);
  texture.dispose();
});

test("cube selection trims invisible tiles and intermediate levels before sacrificing detail", () => {
  const tileSize = 512;
  const candidates = faces.map((size, i) => CUBE_FACES.flatMap((face) => {
    const tilesPerSide = Math.ceil(size / tileSize);
    return Array.from({ length: tilesPerSide ** 2 }, (_, j) => {
      const address = makeTileAddress(face, i + 1, size, tileSize, j % tilesPerSide + 1, Math.floor(j / tilesPerSide) + 1);
      return { address, bounds: getTileBoundingBox(address) };
    });
  }));
  const frustum = (fov: number) => {
    const camera = new PerspectiveCamera(fov, 1440 / 900, 0.1, 2000);
    return new Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  };
  const visible = frustum(75);
  const padded = frustum(83);
  const choose = (megabytes: number) => selectCubeTileLayers({
    preferred: 4, levels: faces, tileSize, candidates, visible, padded,
    alignment: (direction) => -direction.z, budget: megabytes * 1024 * 1024,
  });
  const wideBudget = choose(256);
  const standardBudget = choose(128);
  assert.deepEqual(wideBudget.layers.map(({ level }) => level), [1, 2, 3, 4]);
  assert.deepEqual(standardBudget.layers.map(({ level }) => level), [1, 4]);
  assert.equal(standardBudget.detail.length, wideBudget.detail.length);
  assert.ok(wideBudget.layers.at(-1)!.addresses.length > wideBudget.detail.length);
  assert.ok(standardBudget.layers.flatMap(({ addresses }) => addresses).reduce(
    (sum, { width, height }) => sum + mipmappedTextureBytes(width, height), 0) <= 128 * 1024 * 1024);
  assert.ok(choose(64).layers.at(-1)!.level < 4);
});

test("the preview timeout lets tiles load but cannot reveal holes in the panorama", () => {
  const loaded = new Set(["left", "center", "right-detail"]);
  const layers = [["left", "center", "right"], ["left-detail", "center-detail", "right-detail"]];
  const manager = { areTexturesLoaded: (keys: readonly string[]) =>
    keys.length > 0 && keys.every((key) => loaded.has(key)) };
  const pending = { pending: true, showDetail: false };
  const timedOut = { ...pending, showDetail: true };
  assert.equal(tileDisplayState(pending, layers, manager), "wait");
  assert.equal(tileDisplayState(timedOut, [], manager), "load");
  assert.equal(tileDisplayState(timedOut, layers, manager), "load");
  assert.equal(tileDisplayState({ ...pending, pending: false }, layers, manager), "load");
  assert.equal(tileDisplayState({ ...timedOut, pending: false }, layers, manager), "show");
  loaded.add("right");
  assert.equal(tileDisplayState(timedOut, layers, manager), "show");
  loaded.delete("right");
  loaded.add("left-detail");
  loaded.add("center-detail");
  assert.equal(tileDisplayState(timedOut, layers, manager), "show");
});

test("cube fallback remains drawable until every finer cell that covers it has loaded", () => {
  const levels = [500, 950];
  const tileSize = 512;
  const base = makeTileAddress("f", 1, 500, tileSize, 1, 1);
  const children = [1, 2].flatMap((row) => [1, 2].map((col) =>
    makeTileAddress("f", 2, 950, tileSize, col, row)));
  const layers = [
    { level: 1, addresses: [base], renderOrder: 0 },
    { level: 2, addresses: children, renderOrder: 1 },
  ];
  const interrupted = coveredCubeTiles(layers, levels, tileSize, (address) => address !== children[3]);
  assert.equal(interrupted.has("1/f/1/1"), false);
  assert.equal(interrupted.has("f"), true);
  const complete = coveredCubeTiles(layers, levels, tileSize, () => true);
  assert.deepEqual([...complete], ["f", "1/f/1/1"]);
});

test("stereo tile selection uses either eye and only counts actual eye render pixels", () => {
  const head = createWebVRHotspotView();
  const eyeCamera = new PerspectiveCamera(50, 1, 0.1, 2000);
  head.projectionScaleY = eyeCamera.projectionMatrix.elements[5]!;
  head.tileEyes = [-18, 18].map((yaw) => {
    const eye = createTileEye();
    eye.width = eye.height = 800;
    eye.projection.copy(eyeCamera.projectionMatrix);
    eye.world.makeRotationY(yaw * Math.PI / 180);
    return eye;
  });
  const view = createStereoTileView();
  assert.notEqual(stereoTileSignature(head), "");
  head.poseValid = false;
  assert.notEqual(stereoTileSignature(head), "");
  view.update(head, null, 8);
  const at = (yaw: number) => {
    const theta = yaw * Math.PI / 180;
    const position = new Vector3(-Math.sin(theta) * 10, 0, -Math.cos(theta) * 10);
    return new Box3().setFromCenterAndSize(position, new Vector3(0.1, 0.1, 0.1));
  };
  assert.ok(view.visible.intersectsBox(at(-40)));
  assert.ok(view.visible.intersectsBox(at(40)));
  assert.equal(view.visible.intersectsBox(at(45)), false);
  assert.ok(view.padded.intersectsBox(at(45)));
  assert.ok(view.cubeRequired > 1700 && view.cubeRequired < 1800);
  head.tileEyes[1]!.height = 0;
  assert.equal(stereoTileSignature(head), "");
});

test("polar sphere tiles subdivide from their own latitude and cube faces overlap by one texel", () => {
  const equatorial = sphereTileSegments(0.25, 180, 0.4, 0.65);
  const polar = sphereTileSegments(0.25, 180, 0, 0.25);
  assert.equal(polar, equatorial * 3);
  assert.equal(sphereTileSegments(0.25, 180, 0, 0.25), sphereTileSegments(0.25, 180, 0, 0.25));
  assert.ok(tileEdgeBleed(2048) > 1);
  assert.ok(tileEdgeBleed(2048) < 1.001);
  assert.equal(previewDetailDelayMs(true), 0);
  assert.equal(previewDetailDelayMs(false), 150);
});
