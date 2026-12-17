import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { HotspotSizing } from "../../../../shared/hotspot-rendering";

export type HotspotSizingContextValue = {
  /** Viewer-level override from `<PanoViewer hotspotSizing={...} />`. */
  viewer?: HotspotSizing;
  /** Project-level override from `project.json` / outer provider. */
  project?: HotspotSizing;
};

export const HotspotSizingContext = createContext<HotspotSizingContextValue | null>(
  null,
);

export function useHotspotSizingContext(): HotspotSizingContextValue {
  return useContext(HotspotSizingContext) ?? {};
}

/** Merge an outer project layer with the viewer's own prop without dropping either. */
export function HotspotSizingProvider({
  viewer,
  project,
  children,
}: {
  viewer?: HotspotSizing;
  project?: HotspotSizing;
  children: ReactNode;
}) {
  const parent = useHotspotSizingContext();
  const value = useMemo<HotspotSizingContextValue>(
    () => ({
      viewer: viewer !== undefined ? viewer : parent.viewer,
      project: project !== undefined ? project : parent.project,
    }),
    [parent.project, parent.viewer, project, viewer],
  );
  return (
    <HotspotSizingContext.Provider value={value}>
      {children}
    </HotspotSizingContext.Provider>
  );
}
