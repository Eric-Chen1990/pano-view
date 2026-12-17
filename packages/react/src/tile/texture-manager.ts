import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from "three";
import type {
  TextureEntrySnapshot,
  TileAddress,
  TileLoadProgress,
} from "./types";
import { createLoadTuning, devicePerformance } from "../performance/device";

type Listener = (snapshot: TextureEntrySnapshot) => void;
type TilePriority = 0 | 1 | 2;
const foregroundPriority = (): TilePriority => 2;

export type TextureAddress = { width: number; height: number };

export function tileTextureKey(url: string, address: TextureAddress) {
  return `${url}\u0000${address.width}x${address.height}`;
}

type TextureEntry<TAddress extends TextureAddress> = TextureEntrySnapshot & {
  key: string;
  url: string;
  address: TAddress;
  refs: number;
  listeners: Map<Listener, { source: () => TilePriority; rank: () => number }>;
  lastUsed: number;
  bytes: number;
  releaseAfterLoad: boolean;
};

type TextureManagerOptions<TAddress extends TextureAddress> = {
  anisotropy: number;
  fitTexture?: (texture: Texture) => void;
  maxBytes: number;
  autoMemory?: boolean;
  concurrency: number;
  autoConcurrency?: boolean;
  retryCount: number;
  onProgress?: (progress: TileLoadProgress) => void;
  onError?: (event: { address: TAddress; url: string; error: unknown }) => void;
};

const EMPTY_TEXTURE_SNAPSHOT: TextureEntrySnapshot = {
  status: "idle",
  texture: null,
  error: null,
};

/** Full mip chain is 1 + 1/4 + 1/16 + … = 4/3 of the base RGBA image. */
const MIPMAP_MEMORY_FACTOR = 4 / 3;

export function mipmappedTextureBytes(width: number, height: number): number {
  return Math.ceil(width * height * 4 * MIPMAP_MEMORY_FACTOR);
}

export function configureMipmappedTexture(
  texture: Texture,
  anisotropy: number,
): void {
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.max(1, anisotropy);
  texture.needsUpdate = true;
}

export class TileTextureManager<TAddress extends TextureAddress = TileAddress> {
  private readonly loader = new TextureLoader();
  private readonly entries = new Map<string, TextureEntry<TAddress>>();
  private readonly queue: TextureEntry<TAddress>[] = [];
  private activeLoads = 0;
  private totalBytes = 0;
  private requested = 0;
  private loaded = 0;
  private failed = 0;
  private disposed = false;
  private generation = 0;
  private options: TextureManagerOptions<TAddress>;
  private readonly device = devicePerformance();
  private readonly tuning;
  private readonly selections = new Map<object, { priority: number; keys: ReadonlyMap<string, number> }>();
  private textureRevision = 0;
  private lastSample = -Infinity;

  constructor(options: TextureManagerOptions<TAddress>) {
    this.options = options;
    const initial = options.concurrency;
    this.tuning = createLoadTuning(initial, this.device.strong ? Math.max(initial, 10) : Math.max(initial, 6), Math.min(3, initial));
  }

  get memoryBudgetBytes() {
    return this.options.maxBytes;
  }

  get revision() { return this.textureRevision; }

  get prefetchPadding() {
    if (this.device.constrained || this.device.slowNetwork || this.tuning.limit < this.options.concurrency) return 6;
    if (this.device.strong && this.device.fastNetwork && this.totalBytes < this.options.maxBytes * 0.8) return 12;
    return 8;
  }

  sampleFrame(now: number, targetRate: number | undefined) {
    if (!this.options.autoConcurrency || this.device.slowNetwork || now === this.lastSample) return;
    this.lastSample = now;
    if (this.tuning.sample(now, this.queue.length > 0 && this.activeLoads > 0, this.device.fastNetwork,
      1000 / (targetRate || 60))) {
      this.evict();
      this.drain();
    }
  }

  reserve(owner: object, priority: number, keys: ReadonlyMap<string, number>) {
    this.selections.set(owner, { priority, keys });
  }

  unreserve(owner: object) {
    this.selections.delete(owner);
  }

  selectionBudget(owner: object, priority: number, share: number) {
    // Sources that are equally important receive fixed shares (Compare).
    // A portal can use spare capacity but cannot displace the main panorama.
    let available = this.options.maxBytes;
    let passedOwner = false;
    let reserved: Set<string> | undefined;
    for (const [other, claim] of this.selections) {
      if (other === owner) {
        passedOwner = true;
        continue;
      }
      const earlierPortal = priority < 2 && claim.priority === priority && !passedOwner;
      if (claim.priority <= priority && !earlierPortal) continue;
      const seen = reserved ??= new Set();
      for (const [key, bytes] of claim.keys) {
        if (seen.has(key)) continue;
        seen.add(key);
        available -= bytes;
      }
    }
    return Math.max(0, available / share);
  }

  resume() {
    this.disposed = false;
    this.drain();
  }

  getSnapshot(key: string): TextureEntrySnapshot {
    const entry = this.entries.get(key);
    return entry ? this.snapshot(entry) : EMPTY_TEXTURE_SNAPSHOT;
  }

  areTexturesLoaded(keys: readonly string[]): boolean {
    if (keys.length === 0) return false;
    for (const key of keys) {
      if (!this.entries.get(key)?.texture) return false;
    }
    return true;
  }

  acquire(
    key: string,
    url: string,
    address: TAddress,
    listener: Listener,
    priority = foregroundPriority,
    rank = () => 0,
  ): () => void {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        key,
        url,
        address,
        status: "idle",
        texture: null,
        error: null,
        refs: 0,
        listeners: new Map(),
        lastUsed: performance.now(),
        bytes: 0,
        releaseAfterLoad: false,
      };
      this.entries.set(key, entry);
    }

    entry.refs += 1;
    entry.releaseAfterLoad = false;
    entry.lastUsed = performance.now();
    entry.listeners.set(listener, { source: priority, rank });
    listener(this.snapshot(entry));

    if (entry.status === "idle") {
      entry.status = "queued";
      this.queue.push(entry);
      this.requested += 1;
      this.emitProgress();
      this.drain();
    }

    let released = false;
    return () => {
      if (released || this.entries.get(key) !== entry) return;
      released = true;
      entry!.listeners.delete(listener);
      entry!.refs = Math.max(0, entry!.refs - 1);
      entry!.lastUsed = performance.now();

      if (entry!.refs === 0 && entry!.status === "queued") {
        const queueIndex = this.queue.indexOf(entry!);
        if (queueIndex >= 0) {
          this.queue.splice(queueIndex, 1);
        }
        entry!.status = "idle";
        this.entries.delete(entry!.key);
        this.requested = Math.max(0, this.requested - 1);
        this.emitProgress();
        this.drain();
        return;
      }

      this.evict();
    };
  }

  dispose() {
    this.disposed = true;
    this.generation += 1;
    this.queue.length = 0;
    for (const entry of this.entries.values()) {
      if (entry.status === "queued" || entry.status === "loading") this.requested -= 1;
      entry.texture?.dispose();
      entry.listeners.clear();
    }
    this.entries.clear();
    this.selections.clear();
    this.textureRevision++;
    this.totalBytes = 0;
  }

  /**
   * Releases textures that are no longer rendered by any tile source.
   * Scene transitions call this after the outgoing panorama has been
   * snapshotted, so the incoming scene never competes with stale GPU tiles.
   */
  releaseUnused() {
    for (const entry of this.entries.values()) {
      if (entry.refs > 0) {
        continue;
      }
      if (entry.status === "loading") {
        // Keep the request shareable if the next source needs the same tile.
        entry.releaseAfterLoad = true;
        continue;
      }
      entry.texture?.dispose();
      this.totalBytes -= entry.bytes;
      this.entries.delete(entry.key);
      this.textureRevision++;
    }
    this.totalBytes = Math.max(0, this.totalBytes);
  }

  private snapshot(entry: TextureEntry<TAddress>): TextureEntrySnapshot {
    return {
      status: entry.status,
      texture: entry.texture,
      error: entry.error,
    };
  }

  private notify(entry: TextureEntry<TAddress>) {
    const snapshot = this.snapshot(entry);
    for (const listener of entry.listeners.keys()) {
      listener(snapshot);
    }
  }

  private emitProgress() {
    this.options.onProgress?.({
      requested: this.requested,
      loaded: this.loaded,
      failed: this.failed,
      active: this.activeLoads,
      queued: this.queue.length,
    });
  }

  private drain() {
    while (
      !this.disposed &&
      this.activeLoads < this.tuning.limit &&
      this.queue.length > 0
    ) {
      let next = 0;
      let highest = -Infinity;
      // A tile shared with the main scene inherits the highest active consumer priority.
      for (let i = 0; i < this.queue.length; i++) {
        for (const priority of this.queue[i]!.listeners.values()) {
          const value = priority.source() * 10_000 + priority.rank();
          if (value > highest) {
            next = i;
            highest = value;
          }
        }
      }
      const entry = this.queue.splice(next, 1)[0]!;
      if (entry.refs === 0) {
        entry.status = "idle";
        this.entries.delete(entry.key);
        this.requested = Math.max(0, this.requested - 1);
        continue;
      }
      entry.status = "loading";
      this.activeLoads += 1;
      this.notify(entry);
      this.emitProgress();
      void this.loadAndFinish(entry);
    }
  }

  private discardInvalidLoad(entry: TextureEntry<TAddress>, generation: number): boolean {
    if (this.disposed || generation !== this.generation || this.entries.get(entry.key) !== entry) return true;
    if (!entry.releaseAfterLoad) return false;
    this.entries.delete(entry.key);
    this.requested -= 1;
    return true;
  }

  private async load(entry: TextureEntry<TAddress>, generation: number) {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= this.options.retryCount; attempt += 1) {
      if (this.discardInvalidLoad(entry, generation)) return;
      try {
        // Keep TextureLoader: ImageBitmap flipY/upload differs across WebGL/WebGPU
        // and scrambled cube-face orientation in the viewer.
        const texture = await this.loader.loadAsync(entry.url);
        if (this.discardInvalidLoad(entry, generation)) {
          texture.dispose();
          return;
        }
        this.configureTexture(texture);
        entry.texture = texture;
        entry.status = "loaded";
        entry.error = null;
        entry.bytes = mipmappedTextureBytes(
          entry.address.width,
          entry.address.height,
        );
        entry.lastUsed = performance.now();
        this.totalBytes += entry.bytes;
        this.textureRevision++;
        this.loaded += 1;
        this.notify(entry);
        return;
      } catch (error) {
        lastError = error;
      }
    }

    if (!this.discardInvalidLoad(entry, generation)) {
      entry.status = "error";
      entry.error = lastError;
      this.failed += 1;
      this.notify(entry);
      this.options.onError?.({
        address: entry.address,
        url: entry.url,
        error: lastError,
      });
    }
  }

  private configureTexture(texture: Texture) {
    this.options.fitTexture?.(texture);
    configureMipmappedTexture(texture, this.options.anisotropy);
  }

  private evict() {
    const budget = this.options.autoMemory && this.tuning.limit < this.options.concurrency
      ? this.options.maxBytes * 0.85 : this.options.maxBytes;
    if (this.totalBytes <= budget) {
      return;
    }

    const candidates = Array.from(this.entries.values())
      .filter((entry) => entry.refs === 0 && entry.texture)
      .sort((a, b) => a.lastUsed - b.lastUsed);
    for (const entry of candidates) {
      if (this.totalBytes <= budget) {
        break;
      }
      entry.texture?.dispose();
      this.totalBytes -= entry.bytes;
      this.entries.delete(entry.key);
      this.textureRevision++;
    }
    this.totalBytes = Math.max(0, this.totalBytes);
  }

  private finishLoad(generation: number) {
    this.activeLoads = Math.max(0, this.activeLoads - 1);
    if (!this.disposed && generation === this.generation) {
      this.emitProgress();
      this.evict();
    }
    if (!this.disposed) {
      this.drain();
    }
  }

  private async loadAndFinish(entry: TextureEntry<TAddress>) {
    const generation = this.generation;
    try {
      await this.load(entry, generation);
    } finally {
      this.finishLoad(generation);
    }
  }
}
