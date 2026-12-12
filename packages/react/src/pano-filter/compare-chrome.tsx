import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { CompareDivider } from "../compare/chrome";
import { usePanoUiTranslation } from "../ui-translation";
import { subscribePanoFilterHost, type PanoFilterHost } from "./host";

export function PanoFilterCompareChrome({ host, hidden }: { host: PanoFilterHost; hidden: boolean }) {
  const active = useSyncExternalStore(
    (listener) => subscribePanoFilterHost(host, listener),
    () => host.snapshot.enabled && host.snapshot.compare,
    () => false,
  );
  const chrome = useRef<HTMLDivElement>(null);
  const t = usePanoUiTranslation();

  useLayoutEffect(() => {
    const element = chrome.current;
    if (!element) return;
    const sync = (value: number) => element.style.setProperty("--pano-compare-split", `${value * 100}%`);
    sync(host.split.get());
    return host.split.subscribe(sync);
  }, [active, hidden, host]);

  if (!active || hidden) return null;
  return (
    <div ref={chrome} className="pano-compare-chrome pano-filter-compare" data-layout="left-right">
      <span className="pano-filter-compare-label">{t("Original image")}</span>
      <span className="pano-filter-compare-label">{t("Filtered image")}</span>
      <CompareDivider layout="left-right" presentation="wipe" split={host.split} showDividerHandle />
    </div>
  );
}
