import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { cycleSceneId } from "./keyboard-controls";
import { notifyScenesHost, ScenesHostContext, type ScenesController } from "./scenes-host";

export function useSceneSelection({
  scenes,
  navigationSceneIds,
  controlledId,
  defaultActiveSceneId,
  onActiveSceneIdChange,
  isTransitioning,
  fallbackToFirst = false,
}: {
  scenes: readonly { id: string }[];
  /**
   * Full navigation catalog. When omitted, `scenes` is used for next/previous,
   * `getSceneIds`, and `setScene` existence checks.
   */
  navigationSceneIds?: readonly string[];
  controlledId?: string;
  defaultActiveSceneId?: string;
  onActiveSceneIdChange?: (id: string) => void;
  isTransitioning: () => boolean;
  fallbackToFirst?: boolean;
}) {
  const host = useContext(ScenesHostContext);
  const isControlled = controlledId !== undefined;
  const catalog = navigationSceneIds ?? scenes.map((scene) => scene.id);
  const [internalId, setInternalId] = useState(
    () => {
      const recovery = host?.recovery;
      const previousId = recovery?.project === null && catalog.includes(recovery.id)
        ? recovery.id
        : undefined;
      return controlledId ?? previousId ?? defaultActiveSceneId ?? catalog[0] ?? scenes[0]?.id ?? "";
    },
  );

  const resolvedId = isControlled ? controlledId
    : fallbackToFirst && !catalog.includes(internalId)
      ? catalog[0] ?? scenes[0]?.id ?? ""
      : internalId;

  const requestSceneChange = useCallback(
    (id: string) => {
      if (isControlled) {
        onActiveSceneIdChange?.(id);
      } else {
        setInternalId(id);
      }
    },
    [isControlled, onActiveSceneIdChange],
  );

  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const resolvedIdRef = useRef(resolvedId);
  resolvedIdRef.current = resolvedId;

  useEffect(() => {
    if (!host) {
      return;
    }

    const controller: ScenesController = {
      setScene: (id) => {
        if (!catalogRef.current.includes(id)) {
          return false;
        }
        requestSceneChange(id);
        return true;
      },
      nextScene: () => {
        const next = cycleSceneId(
          catalogRef.current.map((id) => ({ id })),
          resolvedIdRef.current,
          1,
        );
        if (next === null) {
          return false;
        }
        requestSceneChange(next);
        return true;
      },
      previousScene: () => {
        const next = cycleSceneId(
          catalogRef.current.map((id) => ({ id })),
          resolvedIdRef.current,
          -1,
        );
        if (next === null) {
          return false;
        }
        requestSceneChange(next);
        return true;
      },
      getActiveSceneId: () => resolvedIdRef.current,
      getSceneIds: () => catalogRef.current,
      isTransitioning,
    };

    host.controller = controller;
    notifyScenesHost(host);
    return () => {
      if (host.controller === controller) {
        host.controller = null;
        notifyScenesHost(host);
      }
    };
  }, [host, isTransitioning, requestSceneChange]);

  return { resolvedId, requestSceneChange };
}
