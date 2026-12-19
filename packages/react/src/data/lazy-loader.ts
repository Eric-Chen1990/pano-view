import { isRecord } from "../../../../shared/viewer-config";
import { PanoDataError, aborted } from "./errors";
import type { ProjectPopupDefinition } from "./popups";
import { clickSceneTargets, selectPrefetchSceneIds } from "./project-links";
import type {
  LazyPanoProject,
  LazyPanoProjectSceneIndex,
  LoadLazySceneOptions,
  LoadPanoProjectOptions,
  LoadedPanoProject,
  LoadedProjectScene,
} from "./project";

const LAZY_CACHE_LIMIT = 16;
const LAZY_MAX_TOTAL = 4;
const LAZY_MAX_BACKGROUND = 2;

type LazySceneStore = {
  revision: number;
  listeners: Set<() => void>;
};

const lazySceneStores = new WeakMap<object, LazySceneStore>();

function lazySceneStore(project: object): LazySceneStore | undefined {
  return lazySceneStores.get(project);
}

function notifyLazyScenes(project: object) {
  const store = lazySceneStore(project);
  if (!store) return;
  store.revision += 1;
  for (const listener of store.listeners) listener();
}

/** Subscribe to successful lazy cache writes and evictions. Cache reads do not notify. */
export function subscribeLazyProjectScenes(project: object, listener: () => void): () => void {
  const store = lazySceneStore(project);
  if (!store) return () => {};
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
}

/** Monotonic lazy cache revision for `useSyncExternalStore`. */
export function lazyProjectSceneRevision(project: object): number {
  return lazySceneStore(project)?.revision ?? 0;
}

type LoadPriority = "foreground" | "background";

export type LazyDeferredScene = {
  id: string;
  index: number;
  raw: Record<string, unknown>;
};

export type LazyLoadIndex = {
  sceneIndex: readonly LazyPanoProjectSceneIndex[];
  deferred: ReadonlyMap<string, LazyDeferredScene>;
  sceneIds: ReadonlySet<string>;
  popups?: ProjectPopupDefinition[];
};

type Waiter = {
  priority: LoadPriority;
  signal?: AbortSignal;
  resolve: (scene: LoadedProjectScene) => void;
  reject: (error: unknown) => void;
  abort: () => void;
};

type Job = {
  id: string;
  priority: LoadPriority;
  controller: AbortController;
  waiters: Set<Waiter>;
  started: boolean;
  start: () => void;
};

function sequentialNeighborIds(
  sceneIndex: readonly LazyPanoProjectSceneIndex[],
  sceneId: string,
): string[] {
  const index = sceneIndex.findIndex((entry) => entry.id === sceneId);
  if (index < 0) return [];
  const result: string[] = [];
  if (index > 0) result.push(sceneIndex[index - 1]!.id);
  if (index < sceneIndex.length - 1) result.push(sceneIndex[index + 1]!.id);
  return result;
}

function cancelled(): PanoDataError {
  return new PanoDataError("ABORTED", "Loading was cancelled");
}

export function mountLazyProject(
  shared: Omit<LoadedPanoProject, "scenes">,
  index: LazyLoadIndex,
  options: LoadPanoProjectOptions,
  loadDeferred: (entry: LazyDeferredScene, signal: AbortSignal) => Promise<LoadedProjectScene>,
): LazyPanoProject {
  type CacheEntry = { scene: LoadedProjectScene; used: number };
  const cache = new Map<string, CacheEntry>();
  const jobs = new Map<string, Job>();
  const queue: Job[] = [];
  let activeForeground = 0;
  let activeBackground = 0;
  let clock = 0;
  let links: Map<string, readonly string[]> | undefined;

  let project: LazyPanoProject;
  const remember = (id: string, scene: LoadedProjectScene, notify: boolean) => {
    const previous = cache.get(id);
    cache.delete(id);
    cache.set(id, { scene, used: ++clock });
    let evicted = false;
    while (cache.size > LAZY_CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
      evicted = true;
    }
    if (notify && (previous?.scene !== scene || evicted)) notifyLazyScenes(project);
  };

  const rank = (priority: LoadPriority) => (priority === "foreground" ? 1 : 0);
  const sortQueue = () => {
    queue.sort((a, b) => rank(b.priority) - rank(a.priority));
  };
  const pump = () => {
    while (queue.length) {
      const total = activeForeground + activeBackground;
      const nextIndex = queue.findIndex((item) => {
        if (item.priority === "foreground") return total < LAZY_MAX_TOTAL;
        return activeBackground < LAZY_MAX_BACKGROUND && total < LAZY_MAX_TOTAL;
      });
      if (nextIndex < 0) break;
      const [next] = queue.splice(nextIndex, 1);
      next!.start();
    }
  };

  const foregroundWaiting = (job: Job) => {
    for (const waiter of job.waiters) {
      if (waiter.priority === "foreground") return true;
    }
    return false;
  };

  const releaseWaiter = (job: Job, waiter: Waiter) => {
    waiter.signal?.removeEventListener("abort", waiter.abort);
    if (!job.waiters.delete(waiter)) return;
    if (job.waiters.size > 0) {
      if (job.priority === "foreground" && !foregroundWaiting(job)) {
        if (job.started) {
          activeForeground -= 1;
          activeBackground += 1;
        }
        job.priority = "background";
        if (!job.started) sortQueue();
        pump();
      }
      return;
    }
    if (!job.started) {
      const queued = queue.indexOf(job);
      if (queued >= 0) queue.splice(queued, 1);
      if (jobs.get(job.id) === job) jobs.delete(job.id);
      return;
    }
    job.controller.abort();
    // Drop the cancelled task before its work settles so a replacement cannot join it.
    if (jobs.get(job.id) === job) jobs.delete(job.id);
  };

  const promote = (job: Job) => {
    if (job.priority === "foreground" || !foregroundWaiting(job)) return;
    if (job.started) {
      activeBackground -= 1;
      activeForeground += 1;
    }
    job.priority = "foreground";
    if (!job.started) sortQueue();
    pump();
  };

  const rejectWaiters = (job: Job, error: unknown) => {
    const waiters = [...job.waiters];
    job.waiters.clear();
    for (const waiter of waiters) {
      waiter.signal?.removeEventListener("abort", waiter.abort);
      waiter.reject(error);
    }
  };

  const createJob = (id: string, priority: LoadPriority, entry: LazyDeferredScene): Job => {
    const job: Job = {
      id,
      priority,
      controller: new AbortController(),
      waiters: new Set(),
      started: false,
      start: () => {},
    };
    job.start = () => {
      if (job.started) return;
      job.started = true;
      if (job.priority === "foreground") activeForeground += 1;
      else activeBackground += 1;
      const external = options.requestInit?.signal;
      const cancelExternal = () => job.controller.abort();
      external?.addEventListener("abort", cancelExternal, { once: true });
      void (async () => {
        try {
          aborted(job.controller.signal);
          aborted(external);
          const loaded = await loadDeferred(entry, job.controller.signal);
          aborted(job.controller.signal);
          remember(id, loaded, true);
          const waiters = [...job.waiters];
          job.waiters.clear();
          for (const waiter of waiters) {
            waiter.signal?.removeEventListener("abort", waiter.abort);
            if (waiter.signal?.aborted) waiter.reject(cancelled());
            else waiter.resolve(loaded);
          }
        } catch (cause) {
          const error = job.controller.signal.aborted || external?.aborted
            ? new PanoDataError("ABORTED", "Loading was cancelled", { cause })
            : cause;
          rejectWaiters(job, error);
        } finally {
          external?.removeEventListener("abort", cancelExternal);
          if (job.priority === "foreground") activeForeground -= 1;
          else activeBackground -= 1;
          if (jobs.get(id) === job) jobs.delete(id);
          pump();
        }
      })();
    };
    return job;
  };

  const ensureLinks = () => {
    if (links) return links;
    links = new Map();
    for (const entry of index.deferred.values()) {
      if (!isRecord(entry.raw)) continue;
      links.set(entry.id, clickSceneTargets(entry.raw, entry.id, index.sceneIds));
    }
    for (const scene of index.sceneIndex) {
      if (!links.has(scene.id)) links.set(scene.id, []);
    }
    return links;
  };

  const loadScene = (
    id: string,
    loadOptions: LoadLazySceneOptions = {},
  ): Promise<LoadedProjectScene> => {
    const priority = loadOptions.priority ?? "foreground";
    try {
      aborted(loadOptions.signal);
      aborted(options.requestInit?.signal);
    } catch (error) {
      return Promise.reject(error);
    }
    const cached = cache.get(id);
    if (cached) {
      remember(id, cached.scene, false);
      return Promise.resolve(cached.scene);
    }
    const entry = index.deferred.get(id);
    if (!entry) {
      return Promise.reject(new PanoDataError("INVALID_REFERENCE", `Scene does not exist: ${id}`, {
        sceneId: id,
        field: "sceneId",
      }));
    }
    const existing = jobs.get(id);
    const job = existing ?? createJob(id, priority, entry);
    if (!existing) {
      jobs.set(id, job);
      queue.push(job);
    }
    return new Promise<LoadedProjectScene>((resolve, reject) => {
      const waiter: Waiter = {
        priority,
        signal: loadOptions.signal,
        resolve,
        reject,
        abort() {
          releaseWaiter(job, waiter);
          reject(cancelled());
        },
      };
      job.waiters.add(waiter);
      if (waiter.signal) waiter.signal.addEventListener("abort", waiter.abort, { once: true });
      if (existing) promote(job);
      else {
        sortQueue();
        pump();
      }
    });
  };

  project = {
    ...shared,
    sceneIndex: index.sceneIndex,
    loadScene,
    getLoadedScene(id) {
      const cached = cache.get(id);
      if (!cached) return undefined;
      remember(id, cached.scene, false);
      return cached.scene;
    },
    cachedSceneCount() {
      return cache.size;
    },
    sceneLinks(sceneId) {
      if (!index.sceneIds.has(sceneId)) return [];
      return ensureLinks().get(sceneId) ?? [];
    },
    neighborSceneIds(sceneId, preferredIds = []) {
      if (!index.sceneIds.has(sceneId)) return [];
      const preferred = preferredIds.filter((id) => index.sceneIds.has(id));
      return selectPrefetchSceneIds(
        sceneId,
        preferred,
        ensureLinks().get(sceneId) ?? [],
        sequentialNeighborIds(index.sceneIndex, sceneId),
      );
    },
  };
  lazySceneStores.set(project, { revision: 0, listeners: new Set() });
  return project;
}
