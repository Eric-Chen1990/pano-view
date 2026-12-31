import { CompareHostContext } from "../compare/view";
import { WebVRRuntimeContext } from "../webvr/host";
import { createCompareSplit } from "../compare/split";
import { createContext, useContext, useSyncExternalStore } from "react";
import type { Camera, Material, RenderTarget, Vector2, Vector4 } from "three";
import type { PanoClarityView } from "./clarity-pass";
import {
  DEFAULT_PANO_FILTER_SNAPSHOT,
  type PanoFilterSnapshot,
} from "./presets";

export type PanoFilterHost = {
  snapshot: PanoFilterSnapshot;
  split: ReturnType<typeof createCompareSplit>;
  claims: number;
  revision: number;
  listeners: Set<() => void>;
  webgpuClaritySources: WeakSet<Material>;
  webgpuClarityViews: Map<Camera, PanoWebGPUDetailView>;
  webgpuDetailViews: Map<Camera, PanoWebGPUDetailView>;
  clarityViews: Map<Camera, PanoClarityView>;
  detailViews: Map<Camera, PanoClarityView>;
};

export type PanoWebGPUDetailView = { target: RenderTarget; viewport: Vector4; texel: Vector2 };

export const PanoFilterHostContext = createContext<PanoFilterHost | null>(null);

export function createPanoFilterHost(): PanoFilterHost {
  return {
    snapshot: { ...DEFAULT_PANO_FILTER_SNAPSHOT },
    split: createCompareSplit(0.5),
    claims: 0,
    revision: 0,
    listeners: new Set(),
    clarityViews: new Map(),
    detailViews: new Map(),
    webgpuClaritySources: new WeakSet(),
    webgpuClarityViews: new Map(),
    webgpuDetailViews: new Map(),
  };
}

export function notifyPanoFilterHost(host: PanoFilterHost): void {
  host.revision += 1;
  host.listeners.forEach((listener) => {
    listener();
  });
}

export function setPanoFilterSnapshot(
  host: PanoFilterHost,
  snapshot: PanoFilterSnapshot,
): void {
  if (host.snapshot.compare && !snapshot.compare) host.split.change(0.5);
  host.snapshot = snapshot;
  notifyPanoFilterHost(host);
}

export function resetPanoFilterHost(host: PanoFilterHost): void {
  setPanoFilterSnapshot(host, DEFAULT_PANO_FILTER_SNAPSHOT);
}

export function claimPanoFilter(host: PanoFilterHost): void {
  host.claims += 1;
  if (!isProduction() && host.claims > 1) {
    console.warn(
      "PanoViewer: multiple <PanoFilter> instances are mounted. Render at most one.",
    );
  }
}

export function releasePanoFilter(host: PanoFilterHost): void {
  host.claims = Math.max(0, host.claims - 1);
  if (host.claims === 0) {
    resetPanoFilterHost(host);
  }
}

export function subscribePanoFilterHost(
  host: PanoFilterHost,
  onStoreChange: () => void,
): () => void {
  host.listeners.add(onStoreChange);
  return () => {
    host.listeners.delete(onStoreChange);
  };
}

export function getPanoFilterHostRevision(host: PanoFilterHost): number {
  return host.revision;
}

const INACTIVE_FILTER_SNAPSHOT: PanoFilterSnapshot = {
  ...DEFAULT_PANO_FILTER_SNAPSHOT,
};

function subscribeNoop(): () => void {
  return () => {};
}

export function usePanoFilterSnapshot(): PanoFilterSnapshot {
  const host = useContext(PanoFilterHostContext);
  const revision = useSyncExternalStore(
    host
      ? (onStoreChange) => subscribePanoFilterHost(host, onStoreChange)
      : subscribeNoop,
    () => (host ? getPanoFilterHostRevision(host) : 0),
    () => (host ? getPanoFilterHostRevision(host) : 0),
  );
  void revision;
  return host?.snapshot ?? INACTIVE_FILTER_SNAPSHOT;
}

function isProduction(): boolean {
  const nodeEnv = (
    globalThis as typeof globalThis & {
      process?: { env?: { NODE_ENV?: string } };
    }
  ).process?.env?.NODE_ENV;
  return nodeEnv === "production";
}

export function usePanoFilterCompare(snapshot: PanoFilterSnapshot): boolean {
  const compare = useContext(CompareHostContext);
  const inVR = useContext(WebVRRuntimeContext)?.mode != null;
  const hasPair = useSyncExternalStore(compare?.subscribe ?? subscribeNoop, () => Boolean(compare?.config), () => false);
  return snapshot.enabled && snapshot.compare && !inVR && !hasPair;
}
