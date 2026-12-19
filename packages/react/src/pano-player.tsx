import type { PlayerAppearance } from "./data/player-settings";
import { useState, useSyncExternalStore } from "react";
import { lazyProjectSceneRevision, subscribeLazyProjectScenes } from "./data/lazy-loader";
import { isLazyPanoProject, type LazyPanoProject, type LoadedPanoProject, type LoadedProjectScene } from "./data/project";
import { usePanoOverlay } from "./overlay/pano-overlay";
import { PanoSceneMenu, type PanoSceneMenuItem } from "./pano-scene-menu";
import { playerDeviceForSize, resolvePlayerChrome, type PanoPlayerDevice } from "./player-skin";
import { PREVIEW_FACE_ORDER } from "./tile/face-layout";
import { PanoTourControls } from "./tour/driver";

type PlayerChromeProject = Pick<LoadedPanoProject, "scenes" | "skin" | "tour"> | LazyPanoProject;

/** Internal menu item. Cube atlas crop stays off the public `PanoSceneMenuItem` type. */
export type PlayerMenuItem = PanoSceneMenuItem & {
  cubeAtlasFaceIndex?: number;
};

function cubeAtlasFaceIndex(scene: LoadedProjectScene["scene"]) {
  if (scene.type !== "tile") return undefined;
  const index = (scene.previewFaceOrder ?? PREVIEW_FACE_ORDER).indexOf("f");
  return index >= 0 ? index : undefined;
}

function thumbnail(entry: LoadedProjectScene | undefined): Pick<PlayerMenuItem, "thumbnailUrl" | "cubeAtlasFaceIndex"> {
  const scene = entry?.scene;
  if (!scene) return { thumbnailUrl: "" };
  const thumbnailUrl = scene.type === "video" ? scene.poster ?? "" : scene.previewUrl;
  const faceIndex = cubeAtlasFaceIndex(scene);
  return faceIndex === undefined ? { thumbnailUrl } : { thumbnailUrl, cubeAtlasFaceIndex: faceIndex };
}

export function playerMenuItems(project: PlayerChromeProject): PlayerMenuItem[] {
  return "sceneIndex" in project
    ? project.sceneIndex.map(({ id, title }) => ({ id, title, ...thumbnail(project.getLoadedScene(id)) }))
    : project.scenes.map((entry) => ({ id: entry.scene.id, title: entry.title, ...thumbnail(entry) }));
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
  const lazyProject = isLazyPanoProject(project as LoadedPanoProject | LazyPanoProject)
    ? project as LazyPanoProject
    : null;
  const loadedSceneRevision = useSyncExternalStore(
    (onStoreChange) => lazyProject ? subscribeLazyProjectScenes(lazyProject, onStoreChange) : () => {},
    () => lazyProject ? lazyProjectSceneRevision(lazyProject) : 0,
    () => 0,
  );
  const items = playerMenuItems(project);
  void loadedSceneRevision;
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
