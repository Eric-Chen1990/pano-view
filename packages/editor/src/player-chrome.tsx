import {
  PanoSceneMenu,
  PanoTourControls,
  resolvePlayerChrome,
  type LoadedPanoProject,
  type PanoOverlayAlign,
  type PanoPlayerSkin,
} from "@ericchen1990/pano-view";
import type { CSSProperties } from "react";

function sceneThumbnail(scene: LoadedPanoProject["scenes"][number]["scene"]): string {
  switch (scene.type) {
    case "sphere":
    case "tile":
    case "sphereTile":
      return scene.previewUrl;
    case "video":
      return scene.poster ?? "";
    default: {
      const exhaustive: never = scene;
      return exhaustive;
    }
  }
}

export function playerChromeStyle(skin: PanoPlayerSkin | undefined): CSSProperties | undefined {
  return resolvePlayerChrome(skin).style;
}

function coveredAnchor(align: PanoOverlayAlign) {
  return {
    align,
    inset: {
      top: "12px",
      right: "12px",
      bottom: "calc(12px + var(--pne-appearance-cover, 0px))",
      left: "12px",
    },
  };
}

/** Scene menu and tour controls shared by the editor preview and the standalone site. */
export function PlayerChrome({
  project,
  activeSceneId,
  onSelectScene,
  avoidCover = false,
}: {
  project: Pick<LoadedPanoProject, "scenes" | "tour" | "skin">;
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
  /** Keep the menu above a compact settings sheet. */
  avoidCover?: boolean;
}) {
  const chrome = resolvePlayerChrome(project.skin);
  const menuAlign = chrome.menuAnchor?.align ?? "bottom";
  const anchor = avoidCover ? coveredAnchor(menuAlign) : chrome.menuAnchor;
  const items = project.scenes.map(({ scene, title }) => ({
    id: scene.id,
    title: title ?? scene.id,
    thumbnailUrl: sceneThumbnail(scene),
  }));
  return (
    <>
      {project.tour?.steps.length ? <PanoTourControls className="pne-player-tour" anchor={chrome.tourAnchor} /> : null}
      {items.length > 1 ? (
        <PanoSceneMenu
          key={chrome.menuKey}
          className="pne-player-menu"
          items={items}
          activeId={activeSceneId}
          onSelect={onSelectScene}
          collapsible
          showArrows
          defaultExpanded={chrome.menuExpanded}
          anchor={anchor}
          appearance={chrome.menuAppearance}
          width="max-content"
        />
      ) : null}
    </>
  );
}

/** Labeled stand-in used when the real scene menu stays hidden. */
export function AppearanceSample({
  skin,
  label,
  reason,
  floating = true,
}: {
  skin?: PanoPlayerSkin;
  label: string;
  reason: string;
  floating?: boolean;
}) {
  const chrome = resolvePlayerChrome(skin);
  const edge = chrome.menuAnchor?.align ?? "bottom";
  const appearance = chrome.menuAppearance;
  const radius = appearance?.borderRadius ?? 8;
  const vertical = edge === "left" || edge === "right";
  const menu = chrome.menuExpanded ? (
    <div
      className="pne-skin-sample-menu"
      data-vertical={vertical ? "true" : "false"}
      style={{
        background: appearance?.background ?? "rgba(16, 16, 16, 0.72)",
        color: appearance?.labelColor ?? "#ffffff",
        borderRadius: radius,
      }}
    >
      <span style={{ boxShadow: `inset 0 0 0 2px ${appearance?.selectionColor ?? "#ffffff"}` }}>1</span>
      <span>2</span>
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
