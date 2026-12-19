import { resolveContentMarker, type ProjectContentStyle } from "../data/content-styles";
import { playerDeviceForSize, type PanoPlayerDevice } from "../player-skin";
import { useId, useState, type ReactNode } from "react";
import type { PanoMapLength } from "../data/map";
import { PanoMapDialogShell } from "../map/pano-map-overlay";
import {
  overlayBoxStyle,
  resolveOverlayAnchor,
  resolveOverlayLength,
  type PanoOverlayAnchor,
} from "../overlay/align";
import { usePanoOverlay } from "../overlay/pano-overlay";
import { PanoGeoMap, type PanoGeoMapProps } from "./pano-geo-map";

export type PanoGeoMapOverlayProps = PanoGeoMapProps & {
  presentation?: "panel" | "dialog";
  contentStyles?: readonly ProjectContentStyle[];
  device?: PanoPlayerDevice;
  anchor?: PanoOverlayAnchor;
  width?: PanoMapLength;
  height?: PanoMapLength;
  openLabel?: string;
  title?: ReactNode;
  closeLabel?: string;
  /** Replace the dialog launcher button contents. Defaults to `openLabel` or "Online map". */
  launcher?: ReactNode;
  /** Replace the dialog close button contents. Defaults to the built-in X icon. */
  close?: ReactNode;
  /** Show a larger surface for editing inside the viewer. */
  editorSurface?: boolean;
};

export function PanoGeoMapOverlay({
  geoMap, contentStyles, device, presentation, anchor, width, height, openLabel, title, closeLabel, launcher, close,
  className, style, editorSurface, ...props
}: PanoGeoMapOverlayProps) {
  const { size } = usePanoOverlay();
  const [open, setOpen] = useState(false);
  const id = useId();
  const t = props.translate ?? ((value: string) => value);
  const saved = geoMap.presentation;
  const mode = editorSurface ? "panel" : presentation ?? saved?.mode ?? "panel";
  const align = resolveOverlayAnchor({ ...saved?.anchor, ...anchor }, {
    align: "bottom-left", inset: 16,
  });
  const rawWidth =
    width ??
    (editorSurface ? Math.max(220, size.width * 0.57) : saved?.width) ??
    320;
  const rawHeight =
    height ??
    (editorSurface ? Math.max(200, size.height * 0.62) : saved?.height) ??
    230;
  const panelWidth = resolveOverlayLength(rawWidth, size.width, 320);
  const panelHeight = resolveOverlayLength(rawHeight, size.height, 230);
  const resolvedOpenLabel = openLabel ?? t("Online map");
  const map = <PanoGeoMap {...props} geoMap={geoMap}
    markerAppearance={(spot) => resolveContentMarker(spot, contentStyles, device ?? playerDeviceForSize(size.width, size.height))} viewSize={props.viewSize ?? size}
    onSelectScene={(sceneId, spot) => {
      props.onSelectScene?.(sceneId, spot);
      if (mode === "dialog" && !props.onEdit) setOpen(false);
    }} />;
  if (mode === "dialog") {
    return <>
      <button type="button" className={`pano-map-launcher ${className ?? ""}`}
        id={id} aria-haspopup="dialog" aria-expanded={open} aria-label={resolvedOpenLabel}
        style={{ ...overlayBoxStyle(align.align, align.inset, 106, 44), position: "absolute", pointerEvents: "auto", ...style }}
        onClick={() => setOpen(true)}>
        {launcher === undefined ? resolvedOpenLabel : launcher}
      </button>
      <PanoMapDialogShell open={open} onOpenChange={setOpen} title={title ?? t("Online map")}
        closeLabel={closeLabel ?? t("Close")} close={close}
        dialogWidth={width ?? saved?.width ?? 720} dialogHeight={height ?? saved?.height ?? 520}>
        {map}
      </PanoMapDialogShell>
    </>;
  }
  return <div className={`pano-geo-map-overlay ${className ?? ""}`}
    style={{ ...overlayBoxStyle(
      align.align,
      align.inset,
      typeof rawWidth === "string" ? rawWidth : panelWidth,
      typeof rawHeight === "string" ? rawHeight : panelHeight,
    ),
      maxWidth: Math.max(0, size.width - 32), maxHeight: Math.max(0, size.height - 32),
      position: "absolute", pointerEvents: "auto", ...style }}>
    {map}
  </div>;
}
