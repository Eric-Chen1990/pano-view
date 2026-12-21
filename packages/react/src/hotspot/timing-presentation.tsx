import { createContext, useContext } from "react";

export type HotspotTimingPresentation = {
  opacity: number;
  scale: number;
};

const FULL: HotspotTimingPresentation = { opacity: 1, scale: 1 };

export const HotspotTimingContext = createContext<HotspotTimingPresentation>(FULL);

export function useHotspotTiming(): HotspotTimingPresentation {
  return useContext(HotspotTimingContext);
}

export function timedOpacity(base: number | undefined, timing = 1): number {
  const value = Number.isFinite(base) ? base! : 1;
  return Math.max(0, Math.min(1, value * timing));
}
