import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

export type ScenesController = {
  setScene: (id: string) => boolean;
  nextScene: () => boolean;
  previousScene: () => boolean;
  getActiveSceneId: () => string;
  getSceneIds: () => readonly string[];
  isTransitioning: () => boolean;
};

export type GuidedTourStatus = "idle" | "playing" | "paused" | "blocked" | "ended";

export type GuidedTourSnapshot = {
  status: GuidedTourStatus;
  stepIndex: number;
  stepCount: number;
  sceneId: string | null;
  time: number;
  error: string | null;
  canStart: boolean;
};

export type GuidedTourController = {
  getSnapshot: () => GuidedTourSnapshot;
  subscribe: (onStoreChange: () => void) => () => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
};

export type GuidedTourRecovery = {
  project: object;
  sceneId: string;
  stepIndex: number;
  time: number;
  status: Exclude<GuidedTourStatus, "idle" | "ended">;
};

export type ScenesHost = {
  controller: ScenesController | null;
  project: object | null;
  sceneNorthYaws?: ReadonlyMap<string, number>;
  recovery: { id: string; project: object | null } | null;
  tour: GuidedTourController | null;
  tourRecovery: GuidedTourRecovery | null;
  /** Saves the displayed scene and camera before an in-place WebGL restore. */
  prepareRecovery: (() => void) | null;
  visitedSceneIds: ReadonlySet<string>;
  revision: number;
  listeners: Set<() => void>;
};

export const ScenesHostContext = createContext<ScenesHost | null>(null);

export function createScenesHost(): ScenesHost {
  return {
    controller: null,
    project: null,
    recovery: null,
    tour: null,
    tourRecovery: null,
    prepareRecovery: null,
    visitedSceneIds: new Set(),
    revision: 0,
    listeners: new Set(),
  };
}

/** Called only when a scene becomes paintable, never when navigation is requested. */
export function markSceneVisited(host: ScenesHost, id: string): void {
  if (host.visitedSceneIds.has(id)) return;
  host.visitedSceneIds = new Set(host.visitedSceneIds).add(id);
  notifyScenesHost(host);
}

const EMPTY_VISITED_SCENE_IDS: ReadonlySet<string> = new Set();

export function useVisitedSceneIds(enabled: boolean): ReadonlySet<string> {
  const host = useContext(ScenesHostContext);
  const subscribe = useCallback(
    (listener: () => void) =>
      enabled && host ? subscribeScenesHost(host, listener) : () => {},
    [enabled, host],
  );
  const getSnapshot = useCallback(
    () => (enabled && host ? host.visitedSceneIds : EMPTY_VISITED_SCENE_IDS),
    [enabled, host],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function notifyScenesHost(host: ScenesHost): void {
  host.revision += 1;
  for (const listener of host.listeners) {
    listener();
  }
}

export function subscribeScenesHost(
  host: ScenesHost,
  listener: () => void,
): () => void {
  host.listeners.add(listener);
  return () => {
    host.listeners.delete(listener);
  };
}
