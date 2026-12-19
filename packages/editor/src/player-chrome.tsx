import {
  resolvePlayerChrome,
  type PanoPlayerDevice,
  type PanoPlayerSkin,
} from "@ericchen1990/pano-view";

export { PanoPlayerChrome as PlayerChrome } from "@ericchen1990/pano-view";

/** Labeled stand-in used when the real scene menu stays hidden. */
export function AppearanceSample({
  skin,
  label,
  reason,
  floating = true,
  device,
}: {
  skin?: PanoPlayerSkin;
  label: string;
  reason: string;
  floating?: boolean;
  device?: PanoPlayerDevice;
}) {
  const chrome = resolvePlayerChrome(skin, device);
  const edge = chrome.menuAnchor?.align ?? "bottom";
  const appearance = chrome.menuAppearance;
  const radius = appearance?.borderRadius ?? 8;
  const vertical = edge === "left" || edge === "right";
  const itemStyle = {
    width: appearance?.itemWidth ?? 128,
    height: appearance?.itemHeight ?? 80,
    textAlign: appearance?.labelAlign ?? "start",
  } as const;
  const menu = chrome.menuExpanded ? (
    <div
      className="pne-skin-sample-menu"
      data-vertical={vertical ? "true" : "false"}
      data-arrows={chrome.menuShowArrows ? "true" : "false"}
      style={{
        background: appearance?.background ?? "rgba(16, 16, 16, 0.72)",
        color: appearance?.labelColor ?? "#ffffff",
        borderRadius: radius,
      }}
    >
      {chrome.menuShowArrows ? <span aria-hidden="true">‹</span> : null}
      <span style={{ ...itemStyle, boxShadow: `inset 0 0 0 2px ${appearance?.selectionColor ?? "#ffffff"}` }}>1</span>
      <span style={itemStyle} data-visited={chrome.menuShowVisited ? "true" : undefined}>2</span>
      {chrome.menuShowArrows ? <span aria-hidden="true">›</span> : null}
    </div>
  ) : (
    <div
      className="pne-skin-sample-toggle"
      style={{
        background: appearance?.controlBackground ?? "rgba(255, 255, 255, 0.12)",
        color: appearance?.controlColor ?? "#ffffff",
        borderRadius: radius,
      }}
    >
      {label}
    </div>
  );
  if (!floating) {
    return (
      <div className="pne-skin-empty">
        <div className="pne-skin-sample" data-edge="bottom" role="img" aria-label={`${label}. ${reason}`}>
          {menu}
        </div>
        <p className="pne-hint">{reason}</p>
      </div>
    );
  }
  return (
    <>
      <div className="pne-skin-sample" data-edge={edge} role="img" aria-label={`${label}. ${reason}`}>
        {menu}
      </div>
      <p className="pne-skin-note" data-place={edge === "top" ? "bottom" : "top"}>
        <strong>{label}</strong>
        {reason}
      </p>
    </>
  );
}
