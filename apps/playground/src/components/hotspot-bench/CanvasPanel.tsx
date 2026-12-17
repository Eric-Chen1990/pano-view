import {
  PanoOverlay,
  PanoSceneLoadProgress,
  PanoViewer,
  Tile,
  usePanoOverlay,
  usePanoViewer,
  type HotspotPosition,
} from "@ericchen1990/pano-view";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { cn } from "../../cn";
import { cubeTileProps, INITIAL_VIEW } from "../../constants";
import { usePlaygroundLanguage } from "../../i18n/language";
import { playgroundWorkspaceHeightClassName, segmentedButtonClassName } from "../../ui";
import {
  CompactToolbar,
  DrawingControls,
  HotspotPanelDialog,
  HotspotSummary,
  HotspotTypePicker,
  touchButtonClassName,
  type HotspotPanel,
  type OpenHotspotPanel,
} from "./HotspotControls";
import { HotspotLayer } from "./HotspotLayer";
import { HotspotList, HotspotProperties } from "./Inspector";
import {
  selectDrawingPath,
  selectPlacementTool,
  useHotspotBenchStore,
} from "./store";
import { activateHotspotTool, HOTSPOT_TOOLS, type HotspotTool } from "./ToolRail";

const VIEWER_CONTROLS = { inertia: true, keyboard: true };
const PLACING_CURSORS = { default: "crosshair", dragging: "crosshair" } as const;
const TILE_PROPS = cubeTileProps(4);
const PREVIEW_SRC = `${TILE_PROPS.baseUrl}/${TILE_PROPS.previewUrl}`;

export function CanvasPanel() {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const canvasFrame = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const clickedByTouch = useRef(false);
  const [panel, setPanel] = useState<HotspotPanel | null>(null);
  const progress = useSyncExternalStore(
    viewer.subscribeSceneLoadProgress,
    viewer.getSceneLoadProgress,
    viewer.getSceneLoadProgress,
  );
  const sceneReady = progress.status === "ready";
  const {
    placement, drawing, lastAction, addHotspot, finishPolygonDraft,
  } = useHotspotBenchStore(useShallow((state) => ({
    placement: selectPlacementTool(state),
    drawing: selectDrawingPath(state),
    lastAction: state.lastAction,
    addHotspot: state.addHotspot,
    finishPolygonDraft: state.finishPolygonDraft,
  })));
  const authoring = placement || drawing;

  useEffect(() => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.fetchPriority = "high";
    image.src = PREVIEW_SRC;
  }, []);

  const openPanel: OpenHotspotPanel = (next, event) => {
    opener.current = event.currentTarget;
    // The toolbar and summary sit outside the canvas. Reveal the viewer-local
    // dialog surface if the user reached either one by scrolling.
    if (!event.currentTarget.closest("[data-pano-viewer]")) {
      canvasFrame.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
    setPanel(next);
  };

  const closePanel = () => setPanel(null);
  const locate = (position: HotspotPosition | undefined) => {
    if (position) void viewer.lookTo(position, { fov: 75 });
  };

  const choosePreset = (option: HotspotTool) => {
    const id = useHotspotBenchStore.getState().selectPreset(option.type);
    if (!id) return;
    const { hotspots, polygons, polylines } = useHotspotBenchStore.getState();
    const point = hotspots.find((entry) => entry.id === id);
    const path = polygons.find((entry) => entry.id === id) ??
      polylines.find((entry) => entry.id === id);
    closePanel();
    locate(point?.position ?? path?.vertices[0]);
  };

  return (
    <section aria-label={t("Panorama canvas")} className="min-w-0 bg-canvas/80">
      <div className="hotspot-compact border-b border-line p-2">
        <CompactToolbar openPanel={openPanel} />
      </div>

      <div className="hotspot-desktop flex flex-wrap gap-2 border-b border-line p-4" role="group" aria-label={t("Hotspot presets")}>
        {HOTSPOT_TOOLS.map((option) => (
          <button
            type="button"
            className={segmentedButtonClassName}
            key={option.type}
            onClick={() => choosePreset(option)}
          >{t(option.label)}{" " + t("preset")}</button>
        ))}
      </div>
      <div className="hotspot-desktop flex items-center gap-4 border-b border-line-2 px-[17px] py-[15px]">
        <button
          className={segmentedButtonClassName}
          onClick={() => void viewer.toggleFullscreen()}
          type="button"
        >{t("Fullscreen")}</button>
        {drawing && <DrawingControls />}
      </div>

      <div
        ref={canvasFrame}
        className={cn("hotspot-canvas relative overflow-hidden bg-[#020607]", playgroundWorkspaceHeightClassName)}
      >
        <PanoViewer
          ref={viewer.ref}
          aria-label={t("Panorama hotspot editor")}
          className={cn("h-full w-full", sceneReady && authoring && "cursor-crosshair")}
          controls={authoring ? false : VIEWER_CONTROLS}
          cursors={sceneReady && authoring ? PLACING_CURSORS : undefined}
          initialView={INITIAL_VIEW}
          onPanoramaClick={sceneReady && authoring ? ({ position, nativeEvent }) => {
            clickedByTouch.current = "pointerType" in nativeEvent && nativeEvent.pointerType === "touch";
            addHotspot(position);
          } : undefined}
          onPanoramaDoubleClick={sceneReady && drawing ? () => {
            if (!clickedByTouch.current) finishPolygonDraft();
          } : undefined}
        >
          <Tile {...TILE_PROPS} />
          {sceneReady ? <HotspotLayer /> : null}
          <PanoOverlay>
            {progress.status === "error" ? (
              <p className="pointer-events-none absolute inset-0 m-0 grid place-items-center bg-black/70 px-4 text-center text-sm text-ink" role="alert">
                {t("Could not load the panorama.")}
              </p>
            ) : <PanoSceneLoadProgress showDelayMs={300} label={t("Loading…")} />}
            <CanvasChrome
              status={t(lastAction)}
              openPanel={openPanel}
              toggleFullscreen={() => void viewer.toggleFullscreen()}
            >
              <HotspotPanelDialog
                panel={panel}
                closePanel={closePanel}
                exitFullscreen={() => {
                  closePanel();
                  void viewer.exitFullscreen();
                }}
                restoreFocus={() => {
                  // A tool selection can replace the button with its active mode controls.
                  const target = opener.current;
                  if (target?.isConnected && !target.disabled && target.getClientRects().length) {
                    target.focus({ preventScroll: true });
                  } else {
                    canvasFrame.current?.querySelector("canvas")?.focus({ preventScroll: true });
                  }
                  opener.current = null;
                }}
              >
                {panel === "add" && (
                  <HotspotTypePicker onChoose={(option) => {
                    activateHotspotTool(option);
                    closePanel();
                  }} />
                )}
                {panel === "presets" && <HotspotTypePicker onChoose={choosePreset} />}
                {panel === "properties" && <HotspotProperties />}
                {panel === "list" && (
                  <HotspotList onLocate={(position) => {
                    closePanel();
                    locate(position);
                  }} />
                )}
              </HotspotPanelDialog>
            </CanvasChrome>
          </PanoOverlay>
        </PanoViewer>
      </div>

      <div className="hotspot-compact border-t border-line p-2">
        <HotspotSummary openPanel={openPanel} />
      </div>
    </section>
  );
}

function CanvasChrome({
  status,
  openPanel,
  toggleFullscreen,
  children,
}: {
  status: string;
  openPanel: OpenHotspotPanel;
  toggleFullscreen: () => void;
  children: ReactNode;
}) {
  const { t } = usePlaygroundLanguage();
  const { isFullscreen } = usePanoOverlay();
  const [showTools, setShowTools] = useState(true);
  return (
    <>
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2">
        {isFullscreen ? (
          <div className="grid gap-2 self-start pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)]">
            <div className="pointer-events-auto flex flex-wrap gap-1.5 justify-self-start">
              <button
                aria-expanded={showTools}
                className={cn(touchButtonClassName, "bg-canvas/95")}
                onClick={() => setShowTools(!showTools)}
                type="button"
              >{t(showTools ? "Hide tools" : "Show tools")}</button>
              <button className={cn(touchButtonClassName, "bg-canvas/95")} onClick={toggleFullscreen} type="button">
                {t("Exit fullscreen")}
              </button>
            </div>
            {showTools && (
              <div className="pointer-events-auto max-w-lg border border-line bg-canvas/95 p-1.5">
                <CompactToolbar openPanel={openPanel} />
              </div>
            )}
          </div>
        ) : (
          <button
            aria-label={t("Fullscreen")}
            className={cn(touchButtonClassName, "hotspot-compact pointer-events-auto self-end bg-canvas/90 text-lg")}
            onClick={toggleFullscreen}
            type="button"
          ><span aria-hidden="true">⛶</span></button>
        )}

        <div className="mt-auto grid min-w-0 gap-1.5 self-start pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
          <p className="m-0 justify-self-start border border-line-3 bg-canvas/90 px-2.5 py-1.5 text-xs wrap-break-word text-ink" role="status">
            {status}
          </p>
          {isFullscreen && showTools && (
            <div className="pointer-events-auto border border-line bg-canvas/95 p-1.5">
              <HotspotSummary openPanel={openPanel} />
            </div>
          )}
        </div>
      </div>
      {children}
    </>
  );
}
