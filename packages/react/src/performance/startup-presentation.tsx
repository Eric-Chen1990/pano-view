import { useThree } from "@react-three/fiber";
import { createContext, useLayoutEffect, useMemo, type ReactNode } from "react";

export const STARTUP_DETAIL_WAIT_MS = 150;

type StartupFrame = {
  drawable: boolean;
  detail: boolean;
  detailStarted?: boolean;
  failed?: boolean;
};

export function createStartupPresentation(
  setWaiting: (waiting: boolean) => void,
  schedule: (timeout: () => void) => () => void,
) {
  let source: object | undefined;
  let finished = false;
  let cancel: (() => void) | undefined;

  function release() {
    finished = true;
    cancel?.();
    cancel = undefined;
    setWaiting(false);
  }

  return {
    isPending: () => source !== undefined && !finished,
    isFinished: () => finished,
    release,
    stage(key: object, { drawable, detail, detailStarted = true, failed }: StartupFrame) {
      if (finished) return;
      if (detail || failed || (source && source !== key) || (drawable && !detailStarted)) {
        release();
        return;
      }
      source = key;
      if (!drawable || cancel) return;
      setWaiting(true);
      cancel = schedule(release);
    },
    detach(key: object) {
      if (source === key && !finished) release();
    },
    clearWaiting() {
      cancel?.();
      cancel = undefined;
      source = undefined;
      setWaiting(false);
    },
  };
}

export const StartupPresentationContext = createContext<ReturnType<typeof createStartupPresentation> | null>(null);

export function StartupPresentation({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const presentation = useMemo(() => createStartupPresentation(
    (waiting) => canvas.toggleAttribute("data-pano-startup-waiting", waiting),
    (release) => {
      const timer = window.setTimeout(() => {
        release();
        invalidate();
      }, STARTUP_DETAIL_WAIT_MS);
      return () => window.clearTimeout(timer);
    },
  ), [canvas, invalidate]);

  useLayoutEffect(() => {
    if (!enabled) {
      presentation.release();
      return;
    }
    const interrupt = () => {
      presentation.release();
      invalidate();
    };
    canvas.addEventListener("pointerdown", interrupt, { once: true, capture: true });
    canvas.addEventListener("wheel", interrupt, { once: true, capture: true });
    canvas.addEventListener("keydown", interrupt, { once: true, capture: true });
    return () => {
      canvas.removeEventListener("pointerdown", interrupt, true);
      canvas.removeEventListener("wheel", interrupt, true);
      canvas.removeEventListener("keydown", interrupt, true);
      presentation.clearWaiting();
    };
  }, [canvas, enabled, invalidate, presentation]);

  return (
    <StartupPresentationContext.Provider value={enabled ? presentation : null}>
      {children}
    </StartupPresentationContext.Provider>
  );
}
