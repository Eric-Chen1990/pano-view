import { usePlaygroundLanguage } from "../../i18n/language";
import { panelLabelClassName } from "../../ui";
import { ToolButton } from "../ToolButton";
import { selectHotspotCount, useHotspotBenchStore } from "./store";

export const HOTSPOT_TOOLS = [
  { type: "image", label: "Image", detail: "Bitmap", icon: "▧", hint: "Click the panorama to place an image hotspot." },
  { type: "graphic", label: "Graphic", detail: "Vector", icon: "◇", hint: "Click the panorama to place a graphic hotspot." },
  { type: "sequence", label: "Sequence", detail: "Sprite sheet", icon: "▤", hint: "Click the panorama to place a sprite-sheet sequence." },
  { type: "video", label: "Video", detail: "WebM", icon: "▷", hint: "Click the panorama to place a video hotspot." },
  { type: "audio", label: "Audio", detail: "MP3", icon: "♫", hint: "Click the panorama to place a directional audio hotspot." },
  { type: "text", label: "Text", detail: "Caption", icon: "T", hint: "Click the panorama to place a text hotspot." },
  { type: "iframe", label: "Iframe", detail: "Embed", icon: "↗", hint: "Click the panorama to place an iframe hotspot." },
  { type: "polygon", label: "Polygon", detail: "Draw + edit", icon: "⬠", hint: "Click the panorama to add polygon vertices." },
  { type: "polyline", label: "Polyline", detail: "Draw + edit", icon: "⌁", hint: "Click the panorama to add polyline vertices." },
] as const;

export type HotspotTool = (typeof HOTSPOT_TOOLS)[number];

export const MODES = [
  { type: "navigate", label: "Navigate", detail: "Orbit", hint: "Navigation restored." },
  { type: "select", label: "Select", detail: "Drag", hint: "Select a hotspot, then drag it in the panorama." },
] as const;

export function activateHotspotTool(tool: HotspotTool) {
  const state = useHotspotBenchStore.getState();
  if (tool.type === "polygon") return state.startPolygon();
  if (tool.type === "polyline") return state.startPolyline();
  state.selectTool(tool.type, tool.hint);
}

export function ToolRail() {
  const { t } = usePlaygroundLanguage();
  const tool = useHotspotBenchStore((state) => state.tool);
  const selectTool = useHotspotBenchStore((state) => state.selectTool);
  const hotspotCount = useHotspotBenchStore(selectHotspotCount);
  const hasDraft = useHotspotBenchStore((state) => state.draftVertices.length > 0);

  return (
    <aside
      aria-label={t("Hotspot tools")}
      className="hotspot-desktop min-h-full border-r border-line-2 bg-canvas/70 p-[17px]"
    >
      <p className={panelLabelClassName}>{t("MODE")}</p>
      {MODES.map((mode) => (
        <ToolButton
          key={mode.type}
          active={tool === mode.type}
          detail={t(mode.detail)}
          label={t(mode.label)}
          onClick={() => selectTool(mode.type, mode.hint)}
        />
      ))}
      <p className={`mt-4 ${panelLabelClassName}`}>{t("ADD")}</p>
      {HOTSPOT_TOOLS.map((option) => (
        <ToolButton
          key={option.type}
          active={tool === option.type}
          detail={t(option.detail)}
          label={t(option.label)}
          onClick={() => activateHotspotTool(option)}
        />
      ))}
      {hasDraft && (
        <p className="mt-2 text-xs text-muted-2">
          {t("Finish or cancel the current drawing before choosing another tool.")}
        </p>
      )}
      <div className="mt-5 grid gap-1">
        <span className="font-mono text-lg text-ink">{hotspotCount}</span>
        <small className={panelLabelClassName}>{t("HOTSPOTS")}</small>
      </div>
    </aside>
  );
}
