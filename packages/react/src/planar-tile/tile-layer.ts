import type { MapRect as Rect } from "../map/geometry";
import { createLoadTuning, devicePerformance } from "../performance/device";
import { selectLevel, visibleTiles, type PlanarTile } from "./geometry";
import { planarTileUrl, type PlanarManifest, type Size } from "./manifest";

export type PlanarStatus = "loading" | "ready" | "error";

const OVERVIEW: Rect = { left: 0, top: 0, width: 1, height: 1 };
type Request = { url: string; tile?: PlanarTile; priority: number };
type LayerDemand = { requests: Request[]; keep: Set<string>; protect: Set<string>; complete: boolean };

export function createPlanarTileCache(signal: AbortSignal, schedule: () => void, compare: boolean) {
  const device = devicePerformance();
  const base = device.slowNetwork || device.constrained ? 3 : device.strong && device.fastNetwork ? 6 : 4;
  const tuning = createLoadTuning(base, device.strong ? 10 : 6, 3);
  const budget = device.planarBytes * (compare && !device.strong ? 2 : 1);
  const cached = new Map<string, { bitmap: ImageBitmap; bytes: number }>();
  const pending = new Map<string, { controller: AbortController; decoding: boolean }>();
  const failed = new Map<string, unknown>();
  let bytes = 0;
  let firstPane = 0;

  async function load({ url, tile }: Request) {
    const request = { controller: new AbortController(), decoding: false };
    const requestSignal = typeof AbortSignal.any === "function"
      ? AbortSignal.any([signal, request.controller.signal]) : request.controller.signal;
    pending.set(url, request);
    try {
      const response = await fetch(url, { signal: requestSignal });
      if (!response.ok) throw new Error(`Image request returned HTTP ${response.status}`);
      const blob = await response.blob();
      if (requestSignal.aborted) return;
      request.decoding = true;
      const bitmap = await createImageBitmap(blob);
      if (requestSignal.aborted) {
        bitmap.close();
        return;
      }
      if (tile && (bitmap.width !== tile.width || bitmap.height !== tile.height)) {
        bitmap.close();
        throw new Error("Unexpected planar tile dimensions");
      }
      const size = bitmap.width * bitmap.height * 4;
      cached.set(url, { bitmap, bytes: size });
      bytes += size;
    } catch (error) {
      if (!requestSignal.aborted) failed.set(url, error);
    } finally {
      if (pending.get(url) === request) {
        pending.delete(url);
        schedule();
      }
    }
  }

  signal.addEventListener("abort", () => {
    for (const { controller } of pending.values()) controller.abort();
    for (const { bitmap } of cached.values()) bitmap.close();
    cached.clear();
    failed.clear();
    bytes = 0;
  }, { once: true });

  return {
    strong: device.strong,
    preloadThumbnail(url: string) {
      if (!signal.aborted && !cached.has(url) && !pending.has(url) && !failed.has(url)) {
        void load({ url, priority: 4 });
      }
    },
    get(url: string) {
      const entry = cached.get(url);
      if (!entry) return undefined;
      cached.delete(url);
      cached.set(url, entry);
      return entry.bitmap;
    },
    has(url: string) { return cached.has(url); },
    error(url: string) { return failed.get(url); },
    reconcile(demands: LayerDemand[], now: number) {
      if (signal.aborted) return;
      const needed = new Set<string>();
      const protectedUrls = new Set<string>();
      for (const demand of demands) {
        demand.keep.forEach((url) => needed.add(url));
        demand.protect.forEach((url) => protectedUrls.add(url));
        demand.requests.forEach(({ url }) => needed.add(url));
      }
      for (const [url, request] of pending) {
        // Decoding cannot be interrupted. Keep its result available if the viewer pans back.
        if (!request.decoding && !needed.has(url)) {
          pending.delete(url);
          request.controller.abort();
        }
      }
      if (!device.slowNetwork) tuning.sample(now, pending.size > 0, device.fastNetwork);
      const cacheBudget = tuning.limit < base ? budget * 0.85 : budget;
      if (bytes > cacheBudget) {
        for (const [url, entry] of cached) {
          if (protectedUrls.has(url)) continue;
          entry.bitmap.close();
          cached.delete(url);
          bytes -= entry.bytes;
          if (bytes <= cacheBudget) break;
        }
      }

      const canPrefetch = device.strong && device.fastNetwork && tuning.limit >= base &&
        bytes < cacheBudget * 0.8 && demands.every(({ complete }) => complete);
      const queues = demands.map(({ requests }) => requests
        .filter(({ url }) => !cached.has(url) && !pending.has(url) && !failed.has(url))
        .sort((a, b) => b.priority - a.priority));
      const indices = queues.map(() => 0);
      while (pending.size < tuning.limit) {
        let selected = -1;
        let priority = -Infinity;
        for (let i = 0; i < queues.length; i++) {
          const pane = (firstPane + i) % queues.length;
          const candidate = queues[pane]![indices[pane]!];
          if (candidate && candidate.priority > priority) {
            priority = candidate.priority;
            selected = pane;
          }
        }
        if (selected < 0 || (priority === 0 && !canPrefetch)) break;
        const request = queues[selected]![indices[selected]!]!;
        indices[selected]!++;
        if (pending.has(request.url)) continue;
        firstPane = (selected + 1) % queues.length;
        void load(request);
      }
    },
  };
}

function drawRegion(ctx: CanvasRenderingContext2D, bitmap: ImageBitmap, image: Rect, rect: Rect) {
  const left = Math.round(image.left + rect.left * image.width);
  const top = Math.round(image.top + rect.top * image.height);
  const width = Math.round(image.left + (rect.left + rect.width) * image.width) - left;
  const height = Math.round(image.top + (rect.top + rect.height) * image.height) - top;
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  const w = Math.min(ctx.canvas.width, left + width) - x;
  const h = Math.min(ctx.canvas.height, top + height) - y;
  if (w <= 0 || h <= 0) return false;
  const sx = bitmap.width / width;
  const sy = bitmap.height / height;
  // Replace the lower-resolution pixels so transparent tiles keep their alpha.
  ctx.clearRect(x, y, w, h);
  ctx.drawImage(bitmap, (x - left) * sx, (y - top) * sy, w * sx, h * sy, x, y, w, h);
  return true;
}

export function createPlanarTileLayer(
  canvas: HTMLCanvasElement,
  manifest: PlanarManifest,
  signal: AbortSignal,
  cache: ReturnType<typeof createPlanarTileCache>,
  report: (status: PlanarStatus, error?: unknown) => void,
  allowLowerFallback: boolean,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  let status: PlanarStatus = "loading";
  type DrawTile = { bitmap: ImageBitmap; rect: Rect };
  let previous: {
    rect: Rect; width: number; height: number; level: number;
    preview: ImageBitmap | undefined; fallback: DrawTile[]; detail: Map<string, DrawTile>; painted: boolean;
  } | undefined;
  const visitedLevels = new Set<number>();
  const { thumbnailUrl, levels, tileSize, indexBase } = manifest;
  cache.preloadThumbnail(thumbnailUrl);
  const request = (tile: PlanarTile, priority: number): Request => ({
    url: planarTileUrl(manifest, tile.level, tile.col, tile.row), tile, priority,
  });

  const paint = (
    viewport: Size, image: Rect, lodImage: Rect, pixelRatio: number, destination?: Rect,
    direction?: { x: number; y: number },
  ) => {
    let index = selectLevel(levels, lodImage, pixelRatio).level - indexBase;
    let tiles = visibleTiles(levels[index]!, tileSize, image, viewport).map(tile => request(tile, 2));
    const preview = cache.get(thumbnailUrl);
    const previewError = cache.error(thumbnailUrl);
    const everyTileFailed = () => tiles.length > 0 && tiles.every(({ url }) => cache.error(url));
    while (allowLowerFallback && !preview && previewError && index > 0 && everyTileFailed()) {
      index--;
      tiles = visibleTiles(levels[index]!, tileSize, image, viewport).map(tile => request(tile, 2));
    }

    const complete = tiles.length > 0 && tiles.every(({ url }) => cache.has(url));
    const demand: LayerDemand = { requests: [], keep: new Set(), protect: new Set([thumbnailUrl]), complete };
    for (const { url } of tiles) demand.protect.add(url);
    if (!preview && !previewError) demand.requests.push({ url: thumbnailUrl, priority: 4 });
    if (destination && (preview || tiles.some(({ url }) => cache.has(url)))) {
      const targetLevel = selectLevel(levels, destination, pixelRatio);
      demand.requests.push(...visibleTiles(targetLevel, tileSize, destination, viewport).map(tile => request(tile, 3)));
    }
    demand.requests.push(...tiles);
    // One tile of retention on each side avoids aborting and reissuing boundary requests.
    const near = visibleTiles(levels[index]!, tileSize, image, viewport, 1);
    for (const tile of near) demand.keep.add(request(tile, 0).url);
    if (cache.strong && complete && !destination) {
      const nextTileDistance = (tile: PlanarTile) => {
        const x = tile.rect.left + tile.rect.width / 2;
        const y = tile.rect.top + tile.rect.height / 2;
        const focusX = (viewport.width / 2 - image.left) / image.width + (direction?.x ?? 0) * tile.rect.width;
        const focusY = (viewport.height / 2 - image.top) / image.height + (direction?.y ?? 0) * tile.rect.height;
        return Math.abs(x - focusX) + Math.abs(y - focusY);
      };
      for (const tile of near.sort((a, b) => nextTileDistance(a) - nextTileDistance(b))) {
        const next = request(tile, 0);
        if (!demand.protect.has(next.url)) demand.requests.push(next);
      }
    }
    for (const { tile } of demand.requests) if (tile) visitedLevels.add(tile.level);

    const drawRect = {
      left: image.left * canvas.width / viewport.width,
      width: image.width * canvas.width / viewport.width,
      top: image.top * canvas.height / viewport.height,
      height: image.height * canvas.height / viewport.height,
    };
    const fallback: DrawTile[] = [];
    if (!complete) {
      for (let i = 0; i < index; i++) {
        const level = levels[i]!;
        if (!visitedLevels.has(level.level)) continue;
        for (const tile of visibleTiles(level, tileSize, image, viewport)) {
          const { url } = request(tile, 0);
          const bitmap = cache.get(url);
          if (bitmap) {
            fallback.push({ bitmap, rect: tile.rect });
            demand.protect.add(url);
          }
        }
      }
    }
    const detail = new Map<string, DrawTile>();
    for (const { tile, url } of tiles) {
      const bitmap = cache.get(url);
      if (bitmap) detail.set(url, { bitmap, rect: tile!.rect });
    }
    const localUpdate = previous && previous.level === index && previous.width === canvas.width &&
      previous.height === canvas.height && previous.preview === preview &&
      previous.rect.left === drawRect.left && previous.rect.top === drawRect.top &&
      previous.rect.width === drawRect.width && previous.rect.height === drawRect.height &&
      (complete || (previous.fallback.length === fallback.length &&
        previous.fallback.every(({ bitmap }, i) => bitmap === fallback[i]?.bitmap))) &&
      Array.from(previous.detail).every(([url, { bitmap }]) => detail.get(url)?.bitmap === bitmap);
    let painted = localUpdate ? previous!.painted : false;
    if (!localUpdate) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!complete && preview) painted = drawRegion(ctx, preview, drawRect, OVERVIEW);
      for (const { bitmap, rect } of fallback) painted = drawRegion(ctx, bitmap, drawRect, rect) || painted;
    }
    for (const [url, { bitmap, rect }] of detail) {
      if (!localUpdate || !previous!.detail.has(url)) painted = drawRegion(ctx, bitmap, drawRect, rect) || painted;
    }
    previous = { rect: drawRect, width: canvas.width, height: canvas.height, level: index, preview, fallback, detail, painted };

    const nextStatus = painted ? "ready" : previewError && everyTileFailed() ? "error" : "loading";
    if (status !== nextStatus) {
      status = nextStatus;
      report(status, status === "error" ? cache.error(tiles[0]?.url ?? "") ?? previewError : undefined);
    }
    return { painted, demand };
  };

  signal.addEventListener("abort", () => {
    previous = undefined;
    canvas.width = 0;
    canvas.height = 0;
  }, { once: true });
  return { paint, getPreview: () => cache.get(thumbnailUrl) };
}
