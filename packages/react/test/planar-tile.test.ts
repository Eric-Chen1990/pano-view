import assert from "node:assert/strict";
import test from "node:test";
import { createCompareSplit } from "../src/compare/split";
import {
  FIT_VIEW, moveView, planarPaneCenter, selectLevel, viewportGeometry, viewRect, visibleImageRect, visibleTiles,
} from "../src/planar-tile/geometry";
import { parsePlanarManifest, planarTileUrl } from "../src/planar-tile/manifest";
import { mountPlanarSurfaces, mountPlanarView, type PlanarStatus } from "../src/planar-tile/runtime";
import { createPlanarTileCache } from "../src/planar-tile/tile-layer";
import {
  coastPlanarView, dragPlanarView, estimatePlanarPanVelocity, followPlanarView, NO_VELOCITY, resolvePlanarDragMotion,
} from "../src/planar-tile/motion";

const manifestUrl = "https://cdn.test/maps/manifest.json";
const source = { width: 1025, height: 769 };

test("planar panes share requests and release obsolete downloads without marking them failed", async (t) => {
  const requests = new Map<string, { signal: AbortSignal; resolve: (value: Response) => void }>();
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", (url: string, { signal }: RequestInit) => new Promise<Response>((resolve, reject) => {
    calls.push(url);
    requests.set(url, { signal: signal!, resolve });
    signal!.addEventListener("abort", () => reject(signal!.reason), { once: true });
  }));
  const controller = new AbortController();
  const cache = createPlanarTileCache(controller.signal, () => {}, true);
  const plan = (...urls: string[]) => ({
    keep: new Set<string>(), protect: new Set(urls),
    complete: false, requests: urls.map((url) => ({ url, priority: 2 })),
  });
  cache.reconcile([plan("shared", "far"), plan("shared", "near")], 0);
  assert.deepEqual(calls, ["shared", "near", "far"]);
  cache.reconcile([plan("new"), { ...plan(), keep: new Set(["near", "shared"]) }], 16);
  assert.ok(requests.get("far")!.signal.aborted);
  assert.equal(requests.get("near")!.signal.aborted, false);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(cache.error("far"), undefined);
  cache.reconcile([plan("far")], 32);
  assert.equal(calls.filter((url) => url === "far").length, 2);
  controller.abort();
  assert.ok([...requests.values()].every(({ signal }) => signal.aborted));
});

function document(layout: "custom" | "deepzoom") {
  const indexBase = layout === "custom" ? 1 : 0;
  const sizes = layout === "custom"
    ? [{ width: 1, height: 1 }, { width: 257, height: 193 }, source]
    : Array.from({ length: 12 }, (_, level) => ({
      width: Math.ceil(source.width / 2 ** (11 - level)),
      height: Math.ceil(source.height / 2 ** (11 - level)),
    }));
  return {
    schemaVersion: 1,
    projection: "planar",
    source,
    thumbnail: { path: "thumbnail.png" },
    tiles: {
      tileSize: 256,
      indexBase,
      overlap: 0,
      layout,
      urlTemplate: layout === "custom" ? "tile set #1/l%l/%00v/%0h.png" : "image_files/%l/%h_%v.png",
      levels: sizes.map(({ width, height }, index) => ({
        width, height, level: index + indexBase,
        columns: Math.ceil(width / 256), rows: Math.ceil(height / 256),
      })),
    },
  };
}

test("planar manifests resolve Deep Zoom and padded custom paths from the file directory", () => {
  const custom = parsePlanarManifest(document("custom"), manifestUrl);
  assert.equal(custom.thumbnailUrl, "https://cdn.test/maps/thumbnail.png");
  assert.equal(planarTileUrl(custom, 3, 4, 3), "https://cdn.test/maps/tile%20set%20%231/l3/004/05.png");
  const dzi = parsePlanarManifest(document("deepzoom"), manifestUrl);
  assert.deepEqual(dzi.levels[1], { width: 2, height: 1, level: 1, columns: 1, rows: 1 });
  assert.equal(planarTileUrl(dzi, 11, 4, 3), "https://cdn.test/maps/image_files/11/4_3.png");
});

test("planar manifests reject incompatible projections, unsafe paths and invalid grids", () => {
  const input = document("custom");
  assert.throws(() => parsePlanarManifest({ ...input, projection: "equirectangular" }, manifestUrl));
  assert.throws(() => parsePlanarManifest({ ...input, thumbnail: { path: "../image.png" } }, manifestUrl));
  assert.throws(() => parsePlanarManifest({ ...input, tiles: { ...input.tiles, overlap: 1 } }, manifestUrl));
  input.tiles.levels[0]!.columns++;
  assert.throws(() => parsePlanarManifest(input, manifestUrl), /tile grid/);
});

test("zoom selects a denser level, culls offscreen tiles and includes exact edge dimensions", () => {
  const manifest = parsePlanarManifest(document("deepzoom"), manifestUrl);
  const viewport = { width: 240, height: 180 };
  const { fit, maxZoom } = viewportGeometry(manifest, viewport, 2);
  const range = { min: 1, max: maxZoom };
  const start = viewRect(fit, FIT_VIEW);
  assert.equal(selectLevel(manifest.levels, start, 2).level, 10);
  const zoom = moveView(FIT_VIEW, fit, viewport, range, { x: 240, y: 180 }, { x: 240, y: 180 }, 10);
  const zoomed = viewRect(fit, zoom);
  assert.ok(Math.abs(zoomed.left + zoomed.width - viewport.width) < 1e-9);
  assert.ok(Math.abs(zoomed.top + zoomed.height - viewport.height) < 1e-9);
  const level = selectLevel(manifest.levels, zoomed, 2);
  assert.equal(level.level, 11);
  const visible = visibleTiles(level, manifest.tileSize, zoomed, viewport);
  assert.deepEqual(
    visible.map(({ col, row }) => [col, row]).sort(),
    [2, 3, 4].flatMap((col) => [1, 2, 3].map((row) => [col, row])),
  );
  const corner = visible.find(({ col, row }) => col === 4 && row === 3)!;
  assert.deepEqual([corner.width, corner.height], [1, 1]);
});

test("zoom preserves its anchor away from bounds, and fit clamps both axes", () => {
  const viewport = { width: 500, height: 500 };
  const manifest = parsePlanarManifest(document("custom"), manifestUrl);
  const { fit, maxZoom } = viewportGeometry(manifest, viewport, 1);
  const range = { min: 1, max: maxZoom };
  const anchor = { x: 270, y: 250 };
  const zoomed = moveView(FIT_VIEW, fit, viewport, range, anchor, anchor, 2);
  const rect = viewRect(fit, zoomed);
  assert.ok(Math.abs((anchor.x - rect.left) / rect.width - anchor.x / fit.width) < 1e-9);
  assert.deepEqual(moveView(FIT_VIEW, fit, viewport, range, anchor, { x: 0, y: 0 }, 1), FIT_VIEW);
});

test("comparison panes align at the same aspect ratio and clamp independently with different ratios", () => {
  const viewport = { width: 500, height: 400 };
  const landscape = { left: 0, top: 75, width: 500, height: 250 };
  const portrait = { left: 150, top: 0, width: 200, height: 400 };
  const sharedFit = { left: 0, top: 0, ...viewport };
  const view = { center: { x: 0.7, y: 0.35 }, zoom: 2 };
  assert.deepEqual(planarPaneCenter(view, viewport, landscape, landscape), view.center);
  assert.deepEqual(planarPaneCenter(view, viewport, sharedFit, landscape), { x: 0.7, y: 0.4 });
  assert.deepEqual(planarPaneCenter(view, viewport, sharedFit, portrait), { x: 0.5, y: 0.35 });
  assert.deepEqual(planarPaneCenter(FIT_VIEW, viewport, sharedFit, portrait), FIT_VIEW.center);
});

test("minimap bounds use only the part of the image visible through the viewport", () => {
  const viewport = { width: 200, height: 200 };
  const wide = { left: 0, top: 50, width: 200, height: 100 };
  const tall = { left: 50, top: 0, width: 100, height: 200 };
  assert.deepEqual(visibleImageRect(wide, viewport), { left: 0, top: 0, width: 1, height: 1 });
  assert.deepEqual(visibleImageRect(tall, viewport), { left: 0, top: 0, width: 1, height: 1 });
  const zoomed = { ...FIT_VIEW, zoom: 2 };
  assert.deepEqual(visibleImageRect(viewRect(wide, zoomed), viewport),
    { left: 0.25, top: 0, width: 0.5, height: 1 });
  assert.deepEqual(visibleImageRect(viewRect(tall, zoomed), viewport),
    { left: 0, top: 0.25, width: 1, height: 0.5 });
  assert.deepEqual(visibleImageRect({ left: 50, top: -250, width: 400, height: 400 }, viewport),
    { left: 0, top: 0.625, width: 0.375, height: 0.375 });
});

test("drag overshoots with resistance, reverses freely, and springs back to fit", () => {
  const viewport = { width: 240, height: 180 };
  const manifest = parsePlanarManifest(document("custom"), manifestUrl);
  const { fit, maxZoom } = viewportGeometry(manifest, viewport, 1);
  const range = { min: 1, max: maxZoom };
  const center = { x: 120, y: 90 };
  const beyond = { x: 320, y: 90 };
  const stretched = dragPlanarView(FIT_VIEW, fit, viewport, range, center, beyond, 1);
  const offset = viewRect(fit, stretched).left - fit.left;
  assert.ok(offset > 0 && offset < 70);
  const reversed = dragPlanarView(stretched, fit, viewport, range, beyond, center, 1);
  assert.ok(Math.abs(reversed.center.x - 0.5) < 1e-10);
  let step = coastPlanarView(stretched, NO_VELOCITY, center, fit, viewport, range, 1 / 60);
  assert.ok(viewRect(fit, step.view).left < viewRect(fit, stretched).left);
  for (let i = 0; !step.settled && i < 120; i++) {
    step = coastPlanarView(step.view, step.velocity, center, fit, viewport, range, 1 / 60);
  }
  assert.ok(step.settled);
  assert.deepEqual(step.view, FIT_VIEW);
});

test("release coasts in the gesture direction and pinch rebounds at zoom limits", () => {
  const viewport = { width: 240, height: 180 };
  const manifest = parsePlanarManifest(document("custom"), manifestUrl);
  const { fit, maxZoom } = viewportGeometry(manifest, viewport, 1);
  const range = { min: 1, max: maxZoom };
  const anchor = { x: 120, y: 90 };
  const view = moveView(FIT_VIEW, fit, viewport, range, anchor, anchor, 2);
  const coast = coastPlanarView(view, { x: -500, y: 0, zoom: 120 }, anchor, fit, viewport, range, 1 / 60);
  assert.ok(coast.view.center.x > view.center.x);
  assert.ok(coast.view.zoom > view.zoom);
  assert.ok(coast.velocity.x > -500 && coast.velocity.zoom < 120);
  const slowCoast = coastPlanarView(view, { ...NO_VELOCITY, x: -18 }, anchor, fit, viewport, range, 1 / 60);
  assert.ok(slowCoast.view.center.x > view.center.x && !slowCoast.settled);

  for (const [factor, limit] of [[0.5, 1], [10, maxZoom]] as const) {
    const stretched = dragPlanarView(view, fit, viewport, range, anchor, anchor, factor / 2);
    if (factor < 1) assert.ok(stretched.zoom < limit);
    else assert.ok(stretched.zoom > limit);
    let step = coastPlanarView(stretched, NO_VELOCITY, anchor, fit, viewport, range, 1 / 60);
    for (let i = 0; !step.settled && i < 120; i++) {
      step = coastPlanarView(step.view, step.velocity, anchor, fit, viewport, range, 1 / 60);
    }
    assert.ok(step.settled);
    assert.ok(Math.abs(step.view.zoom - limit) < 1e-9);
  }
});

test("pan release keeps the last direction and fades with time since the last move", () => {
  const samples = [0, 12, 24, 20, 16].map((x, i) => ({ x, y: 0, t: i * 16 }));
  const returned = estimatePlanarPanVelocity(samples, 68);
  const forward = estimatePlanarPanVelocity(samples.slice(2), 68);
  assert.deepEqual(returned, { x: -30, y: 0, zoom: 0 });
  assert.ok(forward.x < returned.x);
  assert.deepEqual(estimatePlanarPanVelocity(samples.slice(2), 68, 1, samples[0]), returned);
  assert.equal(estimatePlanarPanVelocity(samples, 68, 2).x, returned.x * 2);
  assert.equal(estimatePlanarPanVelocity(samples, 104).x, returned.x / 2);
  assert.deepEqual(estimatePlanarPanVelocity(samples, 128), NO_VELOCITY);
});

test("planar drag motion resolves finite tuning and falls back for non-finite values", () => {
  const defaults = {
    inertia: true, bounce: true, inertiaStrength: 1, inertiaDamping: 12,
    zoomInertiaStrength: 1, zoomInertiaDamping: 12, wheelInertiaDamping: 6,
  };
  assert.deepEqual(resolvePlanarDragMotion(), defaults);
  assert.deepEqual(resolvePlanarDragMotion(false), { ...defaults, inertia: false, bounce: false });
  assert.deepEqual(resolvePlanarDragMotion({ inertiaStrength: NaN, inertiaDamping: Infinity }), defaults);
  assert.deepEqual(resolvePlanarDragMotion({ inertiaStrength: 4, inertiaDamping: -1 }), {
    ...defaults, inertiaStrength: 3, inertiaDamping: 1, zoomInertiaStrength: 3, zoomInertiaDamping: 1,
  });
  assert.deepEqual(resolvePlanarDragMotion({
    inertiaStrength: 2, inertiaDamping: 8, zoomInertiaStrength: 0, zoomInertiaDamping: 40,
  }), {
    ...defaults, inertiaStrength: 2, inertiaDamping: 8, zoomInertiaStrength: 0, zoomInertiaDamping: 32, wheelInertiaDamping: 32,
  });
});

test("explicit zoom limits apply even with pinch bounce and momentum", () => {
  const viewport = { width: 240, height: 180 };
  const manifest = parsePlanarManifest(document("custom"), manifestUrl);
  const { fit } = viewportGeometry(manifest, viewport, 1);
  const anchor = { x: 120, y: 90 };
  for (const maxScale of [1, 2, 3]) {
    const { maxZoom } = viewportGeometry(manifest, viewport, 1, maxScale);
    assert.equal(maxZoom, maxScale);
    const range = { min: 1, max: maxZoom, hardMax: true };
    assert.equal(dragPlanarView(FIT_VIEW, fit, viewport, range, anchor, anchor, 10).zoom, maxScale);
    const almostAtMax = { ...FIT_VIEW, zoom: Math.max(1, maxScale - 0.01) };
    const next = coastPlanarView(
      almostAtMax, { ...NO_VELOCITY, zoom: 600 }, anchor, fit, viewport, range, 1 / 60,
    );
    assert.equal(next.view.zoom, maxScale);
    assert.equal(next.velocity.zoom, 0);
  }
  assert.equal(viewportGeometry(manifest, viewport, 1, 0.5).maxZoom, 1);
  assert.equal(viewportGeometry(manifest, viewport, 1, Infinity).maxZoom, viewportGeometry(manifest, viewport, 1).maxZoom);
});

test("an explicit floor stops pinch and outward zoom inertia at the minimum", () => {
  const viewport = { width: 240, height: 180 };
  const fit = { ...viewport, left: 0, top: 0 };
  const anchor = { x: 120, y: 90 };
  for (const min of [1, 1.5]) {
    const range = { min, max: 4, hardMin: true };
    const view = { ...FIT_VIEW, zoom: min + 0.01 };
    assert.equal(dragPlanarView(view, fit, viewport, range, anchor, anchor, 0.5).zoom, min);
    const next = coastPlanarView(view, { ...NO_VELOCITY, zoom: -600 }, anchor, fit, viewport, range, 1 / 60);
    assert.equal(next.view.zoom, min);
    assert.equal(next.velocity.zoom, 0);
  }
});

test("a smoothed zoom approaches the target without moving the image point under the cursor", () => {
  const viewport = { width: 240, height: 180 };
  const manifest = parsePlanarManifest(document("custom"), manifestUrl);
  const { fit, maxZoom } = viewportGeometry(manifest, viewport, 1);
  const range = { min: 1, max: maxZoom };
  const anchor = { x: 134, y: 98 };
  const target = moveView(FIT_VIEW, fit, viewport, range, anchor, anchor, 2);
  const first = followPlanarView(FIT_VIEW, target, fit, viewport, range, 1 / 60);
  assert.ok(first.view.zoom > 1 && first.view.zoom < target.zoom);
  const rect = viewRect(fit, first.view);
  assert.ok(Math.abs((anchor.x - rect.left) / rect.width - (anchor.x - fit.left) / fit.width) < 1e-9);
  assert.ok(Math.abs((anchor.y - rect.top) / rect.height - (anchor.y - fit.top) / fit.height) < 1e-9);
});

test("planar runtime handles tile failures, gestures, synchronized panes and cleanup", async (t) => {
  const reducedMotion = { matches: false };
  const browser = Object.assign(new EventTarget(), {
    devicePixelRatio: 1,
    matchMedia: () => reducedMotion,
  });
  const captured = new Set<number>();
  const viewport = Object.assign(new EventTarget(), {
    clientWidth: 240,
    clientHeight: 180,
    dataset: {},
    focus: () => {},
    setPointerCapture: (pointerId: number) => captured.add(pointerId),
    hasPointerCapture: (pointerId: number) => captured.has(pointerId),
    releasePointerCapture: (pointerId: number) => captured.delete(pointerId),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 240, height: 180 }),
  });
  const draw: string[] = [];
  let overviewWidth = 0;
  let overviewLeft = 0;
  let beforeRect: number[] = [];
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const ctx = {
    canvas,
    clearRect: () => draw.push("clear"),
    drawImage: (bitmap: { name: string }, ...coordinates: number[]) => {
      draw.push(bitmap.name);
      if (bitmap.name === "overview") {
        overviewWidth = coordinates[2]!;
        overviewLeft = coordinates[4]!;
        beforeRect = coordinates;
      }
    },
  };
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const urls: string[] = [];
  const closed: string[] = [];
  const signals: AbortSignal[] = [];
  const requests = new Map<string, (response: Response) => void>();
  function mockGlobal(name: string, value: unknown) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  mockGlobal("window", browser);
  // The four-request assertions below use the standard device profile.
  mockGlobal("navigator", { hardwareConcurrency: 8 });
  mockGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  mockGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++id, callback);
    return id;
  });
  mockGlobal("cancelAnimationFrame", (frame: number) => frames.delete(frame));
  mockGlobal("createImageBitmap", async (blob: Blob) => {
    const name = await blob.text();
    return { name, width: 256, height: 193, close: () => closed.push(name) };
  });
  t.mock.method(globalThis, "fetch", (url: string, { signal }: { signal: AbortSignal }) => {
    const name = new URL(url).pathname.split("/").slice(-2).join("/");
    urls.push(name);
    signals.push(signal);
    return new Promise<Response>((resolve, reject) => {
      requests.set(name, resolve);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });

  const tick = async () => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    for (const [frame, callback] of [...frames]) {
      frames.delete(frame);
      callback(performance.now() + 16);
    }
  };
  const controller = new AbortController();
  const statuses: PlanarStatus[] = [];
  const manifest = parsePlanarManifest(document("custom"), manifestUrl);
  const controls = mountPlanarView(
    viewport as unknown as HTMLElement,
    canvas as unknown as HTMLCanvasElement,
    manifest, controller.signal, (status) => statuses.push(status),
  );
  await tick();
  assert.deepEqual(urls, ["maps/thumbnail.png", "001/01.png", "001/02.png"]);
  requests.get("maps/thumbnail.png")!(new Response("overview"));
  requests.get("001/01.png")!(new Response("transparent detail"));
  requests.get("001/02.png")!(new Response(null, { status: 404 }));
  await tick();
  assert.deepEqual(statuses, ["ready"]);
  assert.deepEqual(draw.slice(-4), ["clear", "overview", "clear", "transparent detail"]);

  const touch = (type: string, pointerId: number, clientX: number) => {
    viewport.dispatchEvent(Object.assign(new Event(type), {
      button: 0, pointerType: "touch", pointerId, clientX, clientY: 90,
    }));
  };
  touch("pointerdown", 1, 90);
  touch("pointerdown", 2, 150);
  touch("pointermove", 2, 210);
  await tick();
  // Four requests start even when more detail tiles intersect the viewport.
  assert.equal(urls.length, 7);
  touch("pointerup", 2, 210);
  touch("pointerup", 1, 90);
  assert.ok(frames.size > 0);

  controls.configure({ maxScale: 1, dragMotion: { bounce: false } });
  await tick();
  assert.equal(overviewWidth, 256);
  touch("pointerdown", 1, 90);
  touch("pointermove", 1, 145);
  await tick();
  assert.equal(overviewLeft, 0);
  touch("pointerup", 1, 145);
  await tick();
  assert.equal(overviewLeft, 0);
  assert.equal(frames.size, 0);
  assert.equal(urls.length, 7);

  controller.abort();
  await tick();
  assert.ok(signals.every((signal) => signal.aborted));
  assert.equal(captured.size, 0);
  assert.deepEqual(closed.sort(), ["overview", "transparent detail"]);
  assert.equal(frames.size, 0);

  const reopened = new AbortController();
  const reopenedControls = mountPlanarView(
    viewport as unknown as HTMLElement,
    canvas as unknown as HTMLCanvasElement,
    manifest, reopened.signal, () => {}, { initialScale: 4, maxScale: 2 },
  );
  requests.get("maps/thumbnail.png")!(new Response("overview"));
  await tick();
  assert.equal(overviewWidth, 128);
  let overviewFrames = 0;
  const unsubscribe = reopenedControls.subscribeOverview((size, image, preview) => {
    overviewFrames++;
    assert.equal(preview.width, 256);
    const bounds = visibleImageRect(image, size);
    assert.equal(bounds.left, 0);
    assert.equal(bounds.top + bounds.height, 1);
  });
  reopenedControls.zoom(0.5);
  reopenedControls.panTo({ x: -1, y: 2 });
  await tick();
  assert.equal(reopenedControls.getView().zoom, 2);
  assert.equal(overviewFrames, 1);
  unsubscribe();
  reopenedControls.panTo(FIT_VIEW.center);
  await tick();
  assert.equal(overviewFrames, 1);

  reducedMotion.matches = true;
  const wheel = (deltaY: number, clientX = 30, clientY = 45) => Object.assign(new Event("wheel", { cancelable: true }), {
    deltaMode: 0, deltaY, clientX, clientY,
  }) as WheelEvent;
  const { fit } = viewportGeometry(manifest, { width: 240, height: 180 }, 1);
  function project(x: number, y: number) {
    const image = viewRect(fit, reopenedControls.getView());
    return [image.left + x * image.width, image.top + y * image.height];
  }
  const atMax = wheel(-40);
  reopenedControls.zoomWithWheel(atMax, { x: 0.7, y: 0.7 });
  assert.equal(atMax.defaultPrevented, true);
  assert.equal(reopenedControls.getView().zoom, 2);
  reopenedControls.panTo({ x: 0.55, y: 0.6 });
  const beforeWheel = reopenedControls.getView();
  const minimapAnchor = project(0.7, 0.7);
  const zoomOut = wheel(40);
  reopenedControls.zoomWithWheel(zoomOut, { x: 0.7, y: 0.7 });
  const afterWheel = reopenedControls.getView();
  assert.equal(zoomOut.defaultPrevented, true);
  assert.ok(afterWheel.zoom < beforeWheel.zoom);
  assert.ok(project(0.7, 0.7).every((value, index) => Math.abs(value - minimapAnchor[index]!) < 1e-9));
  const mainWheel = wheel(-40);
  viewport.dispatchEvent(mainWheel);
  assert.equal(mainWheel.defaultPrevented, true);
  assert.ok(reopenedControls.getView().zoom > afterWheel.zoom);
  assert.ok(reopenedControls.getView().center.x < afterWheel.center.x);
  assert.ok(project(0.95, 0.6)[0]! > viewport.clientWidth);
  reopenedControls.zoomWithWheel(wheel(40), { x: 0.95, y: 0.6 });
  assert.ok(Math.abs(project(0.95, 0.6)[0]! - viewport.clientWidth) < 1e-9);

  reopenedControls.zoom(0.8);
  reopenedControls.panTo(FIT_VIEW.center);
  reducedMotion.matches = false;
  const currentImage = viewRect(fit, reopenedControls.getView());
  const nextAnchor = { x: 195, y: 135 };
  const imageX = (nextAnchor.x - currentImage.left) / currentImage.width;
  const imageY = (nextAnchor.y - currentImage.top) / currentImage.height;
  viewport.dispatchEvent(wheel(-20));
  viewport.dispatchEvent(wheel(-20, nextAnchor.x, nextAnchor.y));
  await tick();
  assert.ok(reopenedControls.getView().zoom * fit.width > currentImage.width);
  assert.ok(Math.abs(project(imageX, imageY)[0]! - nextAnchor.x) < 1e-9);
  assert.ok(Math.abs(project(imageX, imageY)[1]! - nextAnchor.y) < 1e-9);

  reopenedControls.reset();
  const duringFit = wheel(40);
  viewport.dispatchEvent(duringFit);
  assert.equal(duringFit.defaultPrevented, true);
  reducedMotion.matches = true;
  await tick();
  const atFit = wheel(40);
  reopenedControls.zoomWithWheel(atFit, { x: 0.7, y: 0.7 });
  assert.equal(atFit.defaultPrevented, true);
  assert.deepEqual(reopenedControls.getView(), FIT_VIEW);
  reducedMotion.matches = false;
  reopened.abort();
  await tick();

  await t.test("single viewer applies both limits and reports the automatic maximum", async (t) => {
    const bounded = new AbortController();
    t.after(() => {
      bounded.abort();
      browser.devicePixelRatio = 1;
      reducedMotion.matches = false;
    });
    const boundedControls = mountPlanarView(
      viewport as unknown as HTMLElement,
      canvas as unknown as HTMLCanvasElement,
      manifest, bounded.signal, () => {}, { initialScale: 1.25, minScale: 1.5, maxScale: 2 },
    );
    assert.deepEqual(boundedControls.getView(), { ...FIT_VIEW, zoom: 1.5 });

    const automaticScales: number[] = [];
    const unsubscribe = boundedControls.subscribeAutoMaxScale((scale) => automaticScales.push(scale));
    const automaticAtOne = source.height / viewport.clientHeight;
    assert.deepEqual(automaticScales, [automaticAtOne]);

    touch("pointerdown", 1, 70);
    touch("pointerdown", 2, 170);
    touch("pointermove", 2, 100);
    assert.equal(boundedControls.getView().zoom, 1.5);
    touch("pointerup", 2, 100);
    touch("pointerup", 1, 70);
    await tick();
    assert.equal(boundedControls.getView().zoom, 1.5);

    reducedMotion.matches = true;
    viewport.dispatchEvent(wheel(120));
    boundedControls.zoomWithWheel(wheel(120), { x: 0.5, y: 0.5 });
    viewport.dispatchEvent(Object.assign(new Event("keydown"), { key: "-" }));
    assert.equal(boundedControls.getView().zoom, 1.5);
    boundedControls.zoom(2);
    assert.equal(boundedControls.getView().zoom, 2);
    viewport.dispatchEvent(Object.assign(new Event("keydown"), { key: "0" }));
    assert.deepEqual(boundedControls.getView(), { ...FIT_VIEW, zoom: 1.5 });

    browser.devicePixelRatio = 2;
    browser.dispatchEvent(new Event("resize"));
    assert.deepEqual(automaticScales, [automaticAtOne, automaticAtOne / 2]);
    boundedControls.configure({ minScale: 3, maxScale: 2 });
    assert.equal(boundedControls.getView().zoom, 2);
    boundedControls.zoom(0.1);
    assert.equal(boundedControls.getView().zoom, 2);
    assert.equal(automaticScales.at(-1), 3);
    boundedControls.configure({ minScale: 3 });
    boundedControls.zoom(2);
    assert.equal(boundedControls.getView().zoom, 3);
    assert.equal(automaticScales.length, 3);

    unsubscribe();
    boundedControls.configure({ minScale: Infinity });
    boundedControls.reset();
    assert.deepEqual(boundedControls.getView(), FIT_VIEW);
    assert.equal(automaticScales.length, 3);
  });

  const withoutPreview = new AbortController();
  const tileOnlyStatuses: PlanarStatus[] = [];
  const tileOnlyControls = mountPlanarView(
    viewport as unknown as HTMLElement,
    canvas as unknown as HTMLCanvasElement,
    manifest, withoutPreview.signal, (status) => tileOnlyStatuses.push(status),
  );
  tileOnlyControls.subscribeOverview(() => assert.fail("A missing thumbnail cannot show the minimap"));
  await tick();
  requests.get("maps/thumbnail.png")!(new Response(null, { status: 404 }));
  requests.get("001/01.png")!(new Response("detail without overview"));
  await tick();
  assert.deepEqual(tileOnlyStatuses, ["ready"]);
  assert.ok(draw.includes("detail without overview"));
  withoutPreview.abort();

  const comparison = new AbortController();
  let afterRect: number[] = [];
  const secondCanvas = {
    width: 0, height: 0,
    getContext: () => ({
      canvas: secondCanvas, clearRect() {},
      drawImage: (_bitmap: unknown, ...coordinates: number[]) => { afterRect = coordinates; },
    }),
  };
  const secondManifest = {
    ...manifest,
    thumbnailUrl: "https://cdn.test/after/thumbnail.png",
    urlTemplate: "after/%l/%00v/after%0h.png",
  };
  const split = createCompareSplit(0.5);
  const pair = mountPlanarSurfaces(viewport as unknown as HTMLElement, [
    { canvas: canvas as unknown as HTMLCanvasElement, manifest, report: () => {} },
    { canvas: secondCanvas as unknown as HTMLCanvasElement, manifest: secondManifest, report: () => {} },
  ], comparison.signal, { initialScale: 1, minScale: 1.5, dragMotion: false },
    { layout: "left-right", presentation: "split-view", split });
  requests.get("maps/thumbnail.png")!(new Response("overview"));
  requests.get("after/thumbnail.png")!(new Response("second overview"));
  await tick();
  assert.equal(canvas.width, 120);
  assert.equal(pair.getView().zoom, 1.5);
  assert.deepEqual(beforeRect, afterRect);
  assert.ok(pair.setView({ center: FIT_VIEW.center, zoom: 2 }));
  touch("pointerdown", 1, 180);
  touch("pointermove", 1, 210);
  await tick();
  assert.ok(pair.getView().center.x < 0.5);
  assert.deepEqual(beforeRect, afterRect);
  touch("pointerup", 1, 210);
  pair.setComparison({ layout: "top-bottom", presentation: "split-view", split });
  await tick();
  assert.equal(canvas.height, 90);
  assert.deepEqual(beforeRect, afterRect);
  pair.setComparison({ layout: "top-bottom", presentation: "wipe", split });
  await tick();
  split.change(0.8);
  assert.equal(frames.size, 0);

  reducedMotion.matches = true;
  pair.configure({ minScale: 1.75, maxScale: 3 });
  assert.equal(pair.getView().zoom, 2);
  pair.setView({ center: { x: 0.6, y: 0.5 }, zoom: 1 });
  assert.equal(pair.getView().zoom, 1.75);
  assert.ok(pair.getView().center.x > 0.5);
  const compareWheel = (deltaY: number) => Object.assign(new Event("wheel", { cancelable: true }), {
    deltaMode: 0, deltaY, clientX: 30, clientY: 45,
  }) as WheelEvent;
  const atMinOut = compareWheel(40);
  viewport.dispatchEvent(atMinOut);
  assert.equal(atMinOut.defaultPrevented, true);
  assert.equal(pair.getView().zoom, 1.75);
  pair.setView({ center: FIT_VIEW.center, zoom: 3 });
  const atMaxIn = compareWheel(-40);
  viewport.dispatchEvent(atMaxIn);
  assert.equal(atMaxIn.defaultPrevented, true);
  assert.equal(pair.getView().zoom, 3);
  viewport.dispatchEvent(Object.assign(new Event("keydown"), { key: "Home" }));
  assert.deepEqual(pair.getView(), { center: FIT_VIEW.center, zoom: 1.75 });
  pair.zoom(0.1);
  assert.equal(pair.getView().zoom, 1.75);

  pair.configure({ minScale: 10, maxScale: 3 });
  assert.equal(pair.getView().zoom, 3);
  pair.zoom(0.1);
  assert.equal(pair.getView().zoom, 3);
  pair.configure({ minScale: 10 });
  assert.equal(pair.getView().zoom, 10);
  pair.setView({ center: FIT_VIEW.center, zoom: 20 });
  assert.equal(pair.getView().zoom, 10);
  pair.configure({ minScale: Infinity, maxScale: 3 });
  pair.reset();
  assert.deepEqual(pair.getView(), FIT_VIEW);
  reducedMotion.matches = false;

  await t.test("single-pointer release follows the latest direction and slows to a stop", () => {
    const pointerEvent = (type: string, x: number, y: number, timeStamp: number) => {
      const event = Object.assign(new Event(type), { button: 0, pointerId: 1, clientX: x, clientY: y });
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
      return event;
    };
    const pointer = (...args: Parameters<typeof pointerEvent>) => viewport.dispatchEvent(pointerEvent(...args));
    let frameTime = 0;
    function advanceFrame() {
      frameTime += 16;
      for (const [frame, callback] of [...frames]) {
        frames.delete(frame);
        callback(frameTime);
      }
      assert.deepEqual(beforeRect, afterRect);
    }
    function resetView() {
      pair.setView({ ...FIT_VIEW, zoom: 2 });
    }
    function release(type: string, x: number, y: number, time: number) {
      pointer(type, x, y, time);
      frameTime = performance.now();
    }

    for (const [axis, dx, dy, direction] of [["x", -8, 0, -1], ["y", 0, 8, 1]] as const) {
      resetView();
      pointer("pointerdown", 60, 90, 0);
      pointer("pointermove", 60 + dx, 90 + dy, 16);
      pointer("pointermove", 60 + 2 * dx, 90 + 2 * dy, 32);
      pointer("pointermove", 60 + dx, 90 + dy, 48);
      pointer("pointermove", 60, 90, 64);
      release("pointerup", 60, 90, 68);
      let previousCenter = pair.getView().center[axis];
      let previousStep = Infinity;
      let frameCount = 0;
      while (frames.size && frameCount++ < 120) {
        advanceFrame();
        const center = pair.getView().center[axis];
        const step = (center - previousCenter) * direction;
        assert.ok(step > 0 && step < previousStep, `${axis} frame ${frameCount}: ${step}`);
        previousCenter = center;
        previousStep = step;
      }
      assert.ok(frameCount > 2);
      assert.equal(frames.size, 0);
    }

    resetView();
    pointer("pointerdown", 60, 90, 100);
    pointer("pointermove", 68, 90, 116);
    release("pointerup", 68, 90, 120);
    advanceFrame();
    const firstCoast = pair.getView();
    assert.ok(firstCoast.center.x < 0.5);
    pointer("pointerdown", 68, 90, 140);
    advanceFrame();
    assert.deepEqual(pair.getView(), firstCoast);
    pointer("pointermove", 60, 90, 156);
    const secondDrag = pair.getView();
    release("pointerup", 60, 90, 160);
    advanceFrame();
    assert.ok(pair.getView().center.x > secondDrag.center.x);

    for (const mode of ["paused", "cancelled", "capture lost", "inertia disabled", "reduced motion"]) {
      pair.configure({ maxScale: 3, dragMotion: { inertia: mode !== "inertia disabled" } });
      reducedMotion.matches = mode === "reduced motion";
      resetView();
      pointer("pointerdown", 60, 90, 200);
      pointer("pointermove", 68, 90, 216);
      const dragged = pair.getView();
      const type = mode === "cancelled" ? "pointercancel" : mode === "capture lost" ? "lostpointercapture" : "pointerup";
      release(type, 68, 90, mode === "paused" ? 316 : 220);
      advanceFrame();
      assert.deepEqual(pair.getView(), dragged, mode);
      assert.equal(frames.size, 0);
    }

    reducedMotion.matches = false;
    function coastDistance(inertiaStrength: number, inertiaDamping: number) {
      resetView();
      pointer("pointerdown", 60, 90, 400);
      pointer("pointermove", 64, 90, 416);
      const dragged = pair.getView().center.x;
      pair.configure({ maxScale: 3, dragMotion: { inertiaStrength, inertiaDamping } });
      assert.equal(pair.getView().center.x, dragged);
      release("pointerup", 64, 90, 420);
      for (let i = 0; i < 8; i++) advanceFrame();
      return dragged - pair.getView().center.x;
    }
    const normalDistance = coastDistance(1, 12);
    assert.ok(normalDistance > 0);
    assert.ok(coastDistance(2, 12) > normalDistance);
    assert.ok(coastDistance(1, 24) < normalDistance);
    assert.equal(coastDistance(0, 12), 0);

    function pinchCoast(zoomInertiaStrength: number, zoomInertiaDamping: number) {
      resetView();
      pair.configure({ maxScale: 3, dragMotion: { inertiaStrength: 0, zoomInertiaStrength, zoomInertiaDamping } });
      function second(type: string, x: number, time: number) {
        viewport.dispatchEvent(Object.assign(pointerEvent(type, x, 90, time), { pointerId: 2 }));
      }
      pointer("pointerdown", 62, 90, 600);
      second("pointerdown", 98, 602);
      pointer("pointermove", 61, 90, 616);
      second("pointermove", 99, 632);
      const zoom = pair.getView().zoom;
      second("pointerup", 99, 634);
      release("pointerup", 61, 90, 636);
      for (let i = 0; i < 8; i++) advanceFrame();
      return pair.getView().zoom - zoom;
    }
    const normalZoomCoast = pinchCoast(1, 12);
    assert.ok(normalZoomCoast > 0);
    assert.ok(pinchCoast(2, 12) > normalZoomCoast);
    assert.ok(pinchCoast(1, 24) < normalZoomCoast);
    assert.equal(pinchCoast(0, 12), 0);

    function wheelCoast(zoomInertiaStrength: number, zoomInertiaDamping: number) {
      pair.configure({ maxScale: 3, zoomDamping: 0, dragMotion: { zoomInertiaStrength, zoomInertiaDamping } });
      resetView();
      viewport.dispatchEvent(compareWheel(-40));
      const zoom = pair.getView().zoom;
      assert.ok(zoom > 2);
      frameTime = performance.now();
      for (let i = 0; i < 8; i++) advanceFrame();
      return pair.getView().zoom - zoom;
    }
    const normalWheelCoast = wheelCoast(1, 12);
    assert.ok(normalWheelCoast > 0);
    assert.ok(wheelCoast(2, 12) > normalWheelCoast);
    assert.ok(wheelCoast(1, 24) < normalWheelCoast);
    assert.equal(wheelCoast(0, 12), 0);

    pair.configure({ maxScale: 3, zoomDamping: 0 });
    resetView();
    pair.zoom(1.25);
    assert.equal(pair.getView().zoom, 2.5);

    pair.configure({ maxScale: 3 });
    for (const [axis, dx, dy] of [["x", -2, 0], ["y", 0, -2]] as const) {
      resetView();
      pointer("pointerdown", 60, 90, 500);
      const end = pointerEvent("pointermove", 60, 90, 512);
      viewport.dispatchEvent(Object.assign(end, {
        getCoalescedEvents: () => [pointerEvent("pointermove", 60 + dx, 90 + dy, 504), end],
      }));
      assert.ok(Math.abs(pair.getView().center[axis] - 0.5) < 1e-9);
      release("pointerup", 60, 90, 514);
      advanceFrame();
      assert.ok(pair.getView().center[axis] < 0.5, `${axis} short reversal should continue after release`);
    }
  });
  comparison.abort();
  await tick();
  assert.ok(signals.every((signal) => signal.aborted));
  assert.equal(frames.size, 0);
});
