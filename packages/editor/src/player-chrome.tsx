import {
  PanoSceneMenu,
  PanoTourControls,
  resolvePlayerChrome,
  type LoadedPanoProject,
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

/** Scene menu and tour controls shared by the editor preview and the standalone site. */
export function PlayerChrome({
  project,
  activeSceneId,
  onSelectScene,
}: {
  project: Pick<LoadedPanoProject, "scenes" | "tour" | "skin">;
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
}) {
  const chrome = resolvePlayerChrome(project.skin);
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
          anchor={chrome.menuAnchor}
          appearance={chrome.menuAppearance}
          width="max-content"
        />
      ) : null}
    </>
  );
}
