import * as Dialog from "@radix-ui/react-dialog";
import { usePanoModal, usePanoOverlay } from "@ericchen1990/pano-view";
import { useRef, type MouseEvent, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { cn } from "../../cn";
import { usePlaygroundLanguage } from "../../i18n/language";
import { segmentedButtonClassName } from "../../ui";
import {
  selectDrawingPath,
  selectHotspotCount,
  selectPlacementTool,
  selectSelected,
  selectSelectedPolygon,
  selectSelectedPolyline,
  useHotspotBenchStore,
} from "./store";
import { HOTSPOT_TOOLS, MODES, type HotspotTool } from "./ToolRail";

export const touchButtonClassName =
  "min-h-11 min-w-11 border border-line-3 px-2 py-1.5 text-sm leading-tight text-ink-strong hover:border-accent aria-pressed:border-brand aria-pressed:bg-[#102b31] disabled:cursor-default disabled:opacity-45";

export type HotspotPanel = "add" | "presets" | "properties" | "list";
export type OpenHotspotPanel = (panel: HotspotPanel, event: MouseEvent<HTMLButtonElement>) => void;

export const PANEL_TITLES: Record<HotspotPanel, string> = {
  add: "Add hotspot",
  presets: "Hotspot presets",
  properties: "Properties",
  list: "Hotspot list",
};

export function CompactToolbar({ openPanel }: { openPanel: OpenHotspotPanel }) {
  const { t } = usePlaygroundLanguage();
  const { tool, active, selectTool } = useHotspotBenchStore(
    useShallow((state) => ({
      tool: state.tool,
      active: selectPlacementTool(state) || selectDrawingPath(state),
      selectTool: state.selectTool,
    })),
  );

  if (tool === "polygon" || tool === "polyline") return <DrawingControls compact />;

  if (active) {
    const option = HOTSPOT_TOOLS.find(({ type }) => type === tool);
    return (
      <div className="flex items-center justify-between gap-2">
        <strong className="text-sm text-ink">{t("Place {type}", { type: t(option?.label ?? "Hotspot") })}</strong>
        <button
          className={touchButtonClassName}
          onClick={() => selectTool("navigate", "Hotspot placement cancelled.")}
          type="button"
        >{t("Cancel")}</button>
      </div>
    );
  }

  return (
    <div role="group" aria-label={t("Hotspot tools")} className="grid grid-cols-4 gap-1.5">
      {MODES.map((mode) => (
        <button
          aria-pressed={tool === mode.type}
          className={touchButtonClassName}
          key={mode.type}
          onClick={() => selectTool(mode.type, mode.hint)}
          type="button"
        >{t(mode.label)}</button>
      ))}
      <button aria-haspopup="dialog" className={touchButtonClassName} onClick={(event) => openPanel("add", event)} type="button">
        {t("Add")}
      </button>
      <button aria-haspopup="dialog" className={touchButtonClassName} onClick={(event) => openPanel("presets", event)} type="button">
        {t("Presets")}
      </button>
    </div>
  );
}

export function DrawingControls({ compact = false }: { compact?: boolean }) {
  const { t } = usePlaygroundLanguage();
  const {
    tool, count, filled, toggleFill, undo, finish, cancel,
  } = useHotspotBenchStore(useShallow((state) => ({
    tool: state.tool,
    count: state.draftVertices.length,
    filled: state.draftPolygonFilled,
    toggleFill: state.toggleDraftFill,
    undo: state.undoDraftVertex,
    finish: state.finishPolygonDraft,
    cancel: state.cancelPolygonDraft,
  })));
  if (tool !== "polygon" && tool !== "polyline") return null;

  const polygon = tool === "polygon";
  const button = compact ? touchButtonClassName : cn(segmentedButtonClassName, "disabled:opacity-45");

  return (
    <div className={cn(
      "flex items-center gap-1.5",
      compact ? "flex-wrap justify-between" : "ml-auto flex-wrap justify-end",
    )} role="group" aria-label={t(polygon ? "Drawing polygon" : "Drawing polyline")}>
      <span className="py-1 text-xs text-ink">
        {compact && <strong className="mr-2">{t(polygon ? "Polygon" : "Polyline")}</strong>}
        {count === 1 ? t("1 vertex") : t("{count} vertices", { count })}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {polygon && (
          <button aria-pressed={filled} className={button} onClick={toggleFill} type="button">
            {filled ? t("Fill on") : t("Outline only")}
          </button>
        )}
        <button
          className={button}
          disabled={count === 0}
          onClick={undo}
          type="button"
        >{t("Undo vertex")}</button>
        <button className={button} onClick={cancel} type="button">{t("Cancel")}</button>
        <button
          className={cn(button, compact && "border-brand bg-brand text-canvas")}
          disabled={count < (polygon ? 3 : 2)}
          onClick={finish}
          type="button"
        >{compact ? t("Finish") : t(polygon ? "Finish polygon" : "Finish polyline")}</button>
      </div>
    </div>
  );
}

export function HotspotSummary({ openPanel }: { openPanel: OpenHotspotPanel }) {
  const { t } = usePlaygroundLanguage();
  const { selected, type, count, drawing } = useHotspotBenchStore(useShallow((state) => {
    const point = selectSelected(state);
    const polygon = selectSelectedPolygon(state);
    const path = selectSelectedPolyline(state);
    return {
      selected: point ?? polygon ?? path,
      type: point?.type ?? (polygon ? "polygon" : path ? "polyline" : null),
      count: selectHotspotCount(state),
      drawing: selectDrawingPath(state),
    };
  }));

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex-1 basis-28">
        {type && <p className="m-0 text-xs text-accent">{t(type)}</p>}
        <p className="m-0 truncate text-sm font-medium" title={selected?.label}>
          {selected ? t(selected.label) : t(drawing ? "Drawing in progress" : "No hotspot selected")}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          aria-haspopup="dialog"
          className={touchButtonClassName}
          disabled={!selected || drawing}
          onClick={(event) => openPanel("properties", event)}
          type="button"
        >{t("Properties")}</button>
        <button
          aria-haspopup="dialog"
          className={touchButtonClassName}
          disabled={drawing}
          onClick={(event) => openPanel("list", event)}
          type="button"
        >{t("Hotspot list")} ({count})</button>
      </div>
    </div>
  );
}

export function HotspotTypePicker({ onChoose }: { onChoose: (option: HotspotTool) => void }) {
  const { t } = usePlaygroundLanguage();
  return (
    <div className="grid grid-cols-3 gap-1.5 p-2 sm:gap-2 sm:p-3">
      {HOTSPOT_TOOLS.map((option) => (
        <button
          className={cn(touchButtonClassName, "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs wrap-anywhere")}
          key={option.type}
          onClick={() => onChoose(option)}
          type="button"
        >
          <span aria-hidden="true" className="text-base text-accent">{option.icon}</span>
          {t(option.label)}
        </button>
      ))}
    </div>
  );
}

export function HotspotPanelDialog({
  panel,
  closePanel,
  restoreFocus,
  exitFullscreen,
  children,
}: {
  panel: HotspotPanel | null;
  closePanel: () => void;
  restoreFocus: () => void;
  exitFullscreen: () => void;
  children: ReactNode;
}) {
  const { t } = usePlaygroundLanguage();
  const { portalContainer, visibleRect, isFullscreen } = usePanoOverlay();
  const closeRef = useRef<HTMLButtonElement>(null);
  usePanoModal(panel !== null);

  return (
    <Dialog.Root open={panel !== null} onOpenChange={(open) => { if (!open) closePanel(); }}>
      {portalContainer && panel && (
        <Dialog.Portal container={portalContainer}>
          <Dialog.Overlay className="pointer-events-auto absolute inset-0 z-20 bg-black/60" />
          <Dialog.Content
            aria-describedby={undefined}
            className="hotspot-panel pointer-events-auto absolute z-30 grid -translate-x-1/2 -translate-y-full grid-rows-[auto_minmax(0,1fr)] overflow-hidden border border-line-3 bg-canvas text-ink shadow-xl"
            style={{
              top: visibleRect.top + visibleRect.height - 6,
              left: visibleRect.left + visibleRect.width / 2,
              width: Math.max(0, Math.min(520, visibleRect.width - 12)),
              maxHeight: Math.max(0, visibleRect.height - 12),
            }}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              closeRef.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              restoreFocus();
            }}
          >
            <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5">
              <Dialog.Title className="m-0 text-base font-semibold">{t(PANEL_TITLES[panel])}</Dialog.Title>
              <div className="flex items-center gap-1.5">
                {isFullscreen && (
                  <button className={touchButtonClassName} onClick={exitFullscreen} type="button">
                    {t("Exit fullscreen")}
                  </button>
                )}
                <Dialog.Close ref={closeRef} aria-label={t("Close")} className={touchButtonClassName} type="button">
                  <span aria-hidden="true">×</span>
                </Dialog.Close>
              </div>
            </header>
            <div className="min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">{children}</div>
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </Dialog.Root>
  );
}
