import { createContext } from "react";

type MediaRegistration = {
  suspend?: () => (() => void) | void;
  dispose?: () => void;
};

export function createMediaLifecycle() {
  const entries = new Map<MediaRegistration, (() => void) | void>();
  let hidden = false;
  let cached = false;
  let exited = false;
  let document: Document | undefined;

  const update = () => {
    const next = cached || Boolean(document?.hidden);
    if (exited || hidden === next) return;
    hidden = next;
    for (const entry of [...entries.keys()]) {
      if (!entries.has(entry)) continue;
      if (hidden) {
        const resume = entry.suspend?.();
        if (entries.has(entry)) entries.set(entry, resume);
      } else {
        const resume = entries.get(entry);
        entries.set(entry, undefined);
        resume?.();
      }
    }
  };

  return {
    isHidden: () => hidden || cached || Boolean(document?.hidden),
    hasExited: () => exited,
    register(entry: MediaRegistration) {
      if (exited) {
        entry.dispose?.();
        return;
      }
      // Newly registered media have no playback to restore.
      entries.set(entry, undefined);
      return () => { entries.delete(entry); };
    },
    attach(doc: Document) {
      document = doc;
      const win = doc.defaultView;
      const hide = (event: PageTransitionEvent) => {
        if (event.persisted) {
          cached = true;
          update();
          return;
        }
        exited = true;
        for (const entry of [...entries.keys()]) entry.dispose?.();
        entries.clear();
      };
      const show = () => {
        cached = false;
        update();
      };
      update();
      doc.addEventListener("visibilitychange", update);
      win?.addEventListener("pagehide", hide);
      win?.addEventListener("pageshow", show);
      return () => {
        doc.removeEventListener("visibilitychange", update);
        win?.removeEventListener("pagehide", hide);
        win?.removeEventListener("pageshow", show);
        document = undefined;
      };
    },
  };
}

/** @internal Shared by the viewer and built-in overlay media. */
export const MediaLifecycleContext = createContext<ReturnType<typeof createMediaLifecycle> | null>(null);
