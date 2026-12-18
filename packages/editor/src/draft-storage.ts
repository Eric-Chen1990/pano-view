import { mapCursorAssets } from "../../../shared/cursor-assets";
import type { PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import { LocalFiles } from "./local-files";

export const DRAFT_VERSION = 1;

export type DraftDirectory = {
  prefix: string;
  name: string;
  viewerPaths: string[];
  viewerHashes: Record<string, string>;
};

export type DraftMediaFile = {
  path: string;
  name: string;
  type: string;
  bytes: ArrayBuffer;
};

export type DraftSnapshot = {
  version: typeof DRAFT_VERSION;
  document: PanoProjectDefinition;
  activeSceneId?: string;
  savedAt: number;
  directories: DraftDirectory[];
  media: DraftMediaFile[];
};

export type DraftStore = {
  read(key: string): Promise<unknown>;
  write(key: string, snapshot: DraftSnapshot): Promise<void>;
  delete(key: string): Promise<void>;
};

export type DraftDirectoryMatch =
  | { status: "matched"; directory: DraftDirectory }
  | { status: "ambiguous"; directories: DraftDirectory[] }
  | { status: "mismatch" }
  | { status: "none" };

export function normalizeDraft(value: unknown): DraftSnapshot | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Partial<DraftSnapshot>;
  if (record.version !== DRAFT_VERSION || !record.document || !Array.isArray(record.document.scenes))
    return undefined;
  if (!Array.isArray(record.directories) || !Array.isArray(record.media) || typeof record.savedAt !== "number")
    return undefined;
  return record as DraftSnapshot;
}

export async function sha256Text(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function referencedResourcePaths(project: PanoProjectDefinition): string[] {
  const paths: string[] = [];
  const add = (value: unknown) => {
    if (typeof value === "string" && value) paths.push(value);
  };
  for (const scene of project.scenes) {
    if ("viewerUrl" in scene.source) add(scene.source.viewerUrl);
    add(scene.source.baseUrl);
    for (const hotspot of scene.hotspots ?? []) {
      if ("src" in hotspot) add(hotspot.src);
      if ("poster" in hotspot) add(hotspot.poster);
      if ("icon" in hotspot) add(hotspot.icon);
      if ("playingIcon" in hotspot) add(hotspot.playingIcon);
      if (hotspot.cursor) mapCursorAssets(hotspot.cursor, (path) => { add(path); return path; });
      if (hotspot.tooltipAppearance?.background)
        mapCursorAssets(hotspot.tooltipAppearance.background, (path) => { add(path); return path; });
      if (hotspot.type === "graphic" && hotspot.graphic.kind === "svg") add(hotspot.graphic.src);
      if (hotspot.type === "portal") add(hotspot.frame?.src);
      if (typeof hotspot.tooltip === "object") add(hotspot.tooltip.image);
    }
  }
  for (const popup of project.popups ?? []) {
    for (const block of popup.blocks) {
      if (block.type !== "text") add(block.src);
      if (block.type === "video" && block.poster) add(block.poster);
    }
  }
  add(project.map?.image);
  for (const spot of project.map?.spots ?? []) add(spot.icon);
  for (const spot of project.geoMap?.spots ?? []) add(spot.icon);
  return paths;
}

async function describeDirectory(files: LocalFiles): Promise<DraftDirectory> {
  const viewerPaths = files.viewerPaths();
  const viewerHashes: Record<string, string> = {};
  for (const path of viewerPaths) {
    const file = files.files.get(path);
    if (!file) continue;
    viewerHashes[path] = await sha256Text(await file.text());
  }
  return { prefix: files.prefix, name: files.name, viewerPaths, viewerHashes };
}

function storedKey(files: LocalFiles, reference: string): string | undefined {
  try {
    if (!files.containsPath(reference)) return undefined;
    return files.path(reference);
  } catch {
    return undefined;
  }
}

/** Capture the document, directory fingerprints, and referenced loose media. Tile trees stay out. */
export async function captureDraft(input: {
  document: PanoProjectDefinition;
  activeSceneId?: string;
  root?: LocalFiles;
  directories?: readonly LocalFiles[];
  media?: readonly LocalFiles[];
  unbound?: readonly DraftDirectory[];
  savedAt?: number;
}): Promise<DraftSnapshot> {
  const directories: DraftDirectory[] = [];
  if (input.root) directories.push(await describeDirectory(input.root));
  for (const files of input.directories ?? []) {
    if (files.prefix.startsWith("imports/")) directories.push(await describeDirectory(files));
  }
  const live = new Set(directories.map((directory) => directory.prefix));
  for (const directory of input.unbound ?? []) {
    if (!live.has(directory.prefix)) directories.push(directory);
  }
  const references = referencedResourcePaths(input.document);
  const loose = [...(input.directories ?? []), ...(input.media ?? [])].filter((files) => files.prefix.startsWith("assets/"));
  const seen = new Set<string>();
  const media: DraftMediaFile[] = [];
  for (const files of loose) {
    for (const reference of references) {
      const path = storedKey(files, reference);
      if (!path || seen.has(path)) continue;
      const file = files.files.get(path);
      if (!file) continue;
      seen.add(path);
      media.push({ path, name: file.name, type: file.type, bytes: await file.arrayBuffer() });
    }
  }
  return {
    version: DRAFT_VERSION,
    document: input.document,
    ...(input.activeSceneId ? { activeSceneId: input.activeSceneId } : {}),
    savedAt: input.savedAt ?? Date.now(),
    directories,
    media,
  };
}

export function restoreDraftMedia(snapshot: DraftSnapshot): LocalFiles[] {
  return snapshot.media.map((entry) => {
    const prefix = entry.path.slice(0, Math.max(0, entry.path.length - entry.name.length));
    const file = new File([entry.bytes], entry.name, { type: entry.type });
    const files = LocalFiles.imported(file, prefix);
    if (!files.containsPath(entry.path) && !files.containsPath(LocalFiles.reference(entry.path)))
      throw new Error(`Could not restore ${entry.path}`);
    return files;
  });
}

function samePaths(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((path, index) => path === b[index]);
}

/** Match a reselected folder by viewer.json paths and content, never by folder name alone. */
export async function matchDraftDirectory(
  files: readonly File[],
  directories: readonly DraftDirectory[],
): Promise<DraftDirectoryMatch> {
  let selected: LocalFiles | undefined;
  try {
    selected = new LocalFiles(files);
    const actual = selected.viewerPaths();
    if (!actual.length) return { status: "none" };
    const pathMatches = directories.filter((directory) => {
      const relative = directory.viewerPaths.map((path) =>
        directory.prefix && path.startsWith(directory.prefix) ? path.slice(directory.prefix.length) : path);
      return samePaths(relative, actual);
    });
    if (!pathMatches.length) return { status: "none" };
    const hashed: DraftDirectory[] = [];
    for (const directory of pathMatches) {
      let matches = true;
      for (const logical of directory.viewerPaths) {
        const relative = directory.prefix && logical.startsWith(directory.prefix)
          ? logical.slice(directory.prefix.length)
          : logical;
        const file = selected.files.get(relative);
        if (!file || await sha256Text(await file.text()) !== directory.viewerHashes[logical]) {
          matches = false;
          break;
        }
      }
      if (matches) hashed.push(directory);
    }
    if (!hashed.length) return { status: "mismatch" };
    if (hashed.length > 1) return { status: "ambiguous", directories: hashed };
    return { status: "matched", directory: hashed[0]! };
  } catch {
    return { status: "none" };
  } finally {
    selected?.dispose();
  }
}

export function createDraftWriter(
  store: DraftStore,
  key: string,
  listener: { onSaved: (savedAt: number) => void; onError: (error: unknown) => void },
) {
  let generation = 0;
  let chain = Promise.resolve();
  return {
    write(snapshot: DraftSnapshot) {
      const token = ++generation;
      const run = chain.then(async () => {
        if (token !== generation) return;
        try {
          await store.write(key, snapshot);
          if (token === generation) listener.onSaved(snapshot.savedAt);
        } catch (error) {
          if (token === generation) listener.onError(error);
        }
      });
      chain = run.then(() => undefined, () => undefined);
      return run;
    },
  };
}

const DB_NAME = "pano-editor-drafts";
const STORE = "snapshots";

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Draft storage request failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new DOMException("Draft storage was aborted", "AbortError"));
    transaction.onerror = () => reject(transaction.error ?? new Error("Draft storage transaction failed"));
  });
}

function openDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Draft storage is unavailable"));
  });
}

export function browserDraftStore(): DraftStore {
  if (typeof indexedDB === "undefined") {
    return {
      async read() { throw new Error("Draft storage is unavailable"); },
      async write() { throw new Error("Draft storage is unavailable"); },
      async delete() { throw new Error("Draft storage is unavailable"); },
    };
  }
  return {
    async read(key) {
      const database = await openDraftDatabase();
      try {
        return await requestResult(database.transaction(STORE, "readonly").objectStore(STORE).get(key));
      } finally {
        database.close();
      }
    },
    async write(key, snapshot) {
      const database = await openDraftDatabase();
      try {
        const transaction = database.transaction(STORE, "readwrite");
        transaction.objectStore(STORE).put(snapshot, key);
        await transactionDone(transaction);
      } finally {
        database.close();
      }
    },
    async delete(key) {
      const database = await openDraftDatabase();
      try {
        const transaction = database.transaction(STORE, "readwrite");
        transaction.objectStore(STORE).delete(key);
        await transactionDone(transaction);
      } finally {
        database.close();
      }
    },
  };
}
