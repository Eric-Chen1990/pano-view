import { useEffect } from "react";

const pendingDisposals = new WeakMap<object, symbol>();

/** Retain a resource owned by a single effect. */
export function retainResource<T extends object>(
  resource: T,
  dispose: (resource: T) => void,
): () => void {
  pendingDisposals.delete(resource);

  return () => {
    // Strict Mode can run cleanup and setup again with the same mounted resource.
    const token = Symbol();
    pendingDisposals.set(resource, token);
    queueMicrotask(() => {
      if (pendingDisposals.get(resource) !== token) return;
      pendingDisposals.delete(resource);
      dispose(resource);
    });
  };
}

export function useDeferredDisposal<T extends object>(
  resource: T | null,
  dispose: (resource: T) => void,
): void {
  useEffect(() => {
    if (resource) return retainResource(resource, dispose);
  }, [resource, dispose]);
}

export function disposeLineResources(line: {
  geometry: { dispose(): void };
  material: { dispose(): void };
}): void {
  line.geometry.dispose();
  line.material.dispose();
}
