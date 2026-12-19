import type { PlayerAppearance } from "./data/player-settings";
import { useState } from "react";
import { type LazyPanoProject, type LoadedPanoProject, type LoadedProjectScene } from "./data/project";
import { usePanoOverlay } from "./overlay/pano-overlay";
import { PanoSceneMenu } from "./pano-scene-menu";
import { playerDeviceForSize, resolvePlayerChrome, type PanoPlayerDevice } from "./player-skin";
import { PanoTourControls } from "./tour/driver";

type PlayerChromeProject = Pick<LoadedPanoProject, "scenes" | "skin" | "tour"> | LazyPanoProject;

function thumbnail(entry: LoadedProjectScene | undefined) {
  const scene = entry?.scene;
  if (!scene) return "";
  return scene.type === "video" ? scene.poster ?? "" : scene.previewUrl;
}

function playerMenuItems(project: PlayerChromeProject) {
  return "sceneIndex" in project
    ? project.sceneIndex.map(({ id, title }) => ({ id, title, thumbnailUrl: thumbnail(project.getLoadedScene(id)) }))
    : project.scenes.map((entry) => ({ id: entry.scene.id, title: entry.title, thumbnailUrl: thumbnail(entry) }));
}

/** Shared scene menu and guided tour controls. Mount inside a PanoOverlay. */
export function PanoPlayerChrome({
  project,
  activeSceneId,
  onSelectScene,
  avoidCover,
  device,
  appearance,
  loop,
}: {
  project: PlayerChromeProject;
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
  /** Editor sheets can reserve space with --pne-appearance-cover. */
  avoidCover?: boolean;
  /** Authoring preview with a locked layout size. */
  device?: PanoPlayerDevice;
  appearance?: PlayerAppearance;
  loop?: boolean;
}) {
  const { size } = usePanoOverlay();
  const chrome = resolvePlayerChrome(project.skin, device ?? playerDeviceForSize(size.width, size.height));
  const [visitorExpanded, setVisitorExpanded] = useState<boolean>();
  const items = playerMenuItems(project);
  const anchor = avoidCover ? {
    align: chrome.menuAnchor?.align ?? "bottom",
    inset: { top: 12, right: 12, bottom: "calc(12px + var(--pne-appearance-cover, 0px))", left: 12 },
  } as const : chrome.menuAnchor;
  return (
    <>
      {project.tour?.steps.length && appearance?.tourVisible !== false
        ? <PanoTourControls className="pne-player-tour" anchor={appearance?.tourEdge ?? chrome.tourAnchor}
            showProgress={appearance?.tourProgress} showStepNavigation={appearance?.tourStepNavigation} showProgressBar={appearance?.tourProgressBar} />
        : null}
      {items.length > 1 ? (
        <PanoSceneMenu
          className="pne-player-menu"
          items={items}
          activeId={activeSceneId}
          onSelect={onSelectScene}
          collapsible
          loop={loop}
          showArrows={chrome.menuShowArrows}
          showVisited={chrome.menuShowVisited}
          expanded={(avoidCover ? undefined : visitorExpanded) ?? chrome.menuExpanded}
          onExpandedChange={avoidCover ? undefined : setVisitorExpanded}
          anchor={anchor}
          appearance={chrome.menuAppearance}
        />
      ) : null}
    </>
  );
}
