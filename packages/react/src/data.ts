export type { HotspotChromaKey } from "../../../shared/chroma-key";
export { PanoDataError } from "./data/errors";
export type { PanoDataErrorCode } from "./data/errors";
export { sceneFromViewerConfig, loadSceneFromJson } from "./data/viewer";
export type {
  AssetUrlContext,
  AssetUrlResolver,
  JsonRequestOptions,
  SceneFromViewerConfigOptions,
  LoadSceneFromJsonOptions,
} from "./data/viewer";
export {
  parsePanoProject,
  loadPanoProject,
  isLazyPanoProject,
  projectNeighborSceneIds,
} from "./data/project";
export type {
  PanoProjectDefinition,
  PanoProjectSceneDefinition,
  PanoFloorDefinition,
  LoadedPanoProject,
  LoadedProjectScene,
  LoadPanoProjectOptions,
  LazyPanoProject,
  LazyPanoProjectSceneIndex,
  LoadLazySceneOptions,
  ProjectSceneQuery,
} from "./data/project";
export type {
  PanoSceneKeyframe,
  PanoSceneTimeline,
  PanoHotspotTimeRange,
  PanoTourDefinition,
  PanoTourStep,
} from "./tour/timeline";
export {
  hotspotActiveAt,
  normalizeTourYaw,
  sampleSceneKeyframes,
  shortestTourYawDelta,
} from "./tour/timeline";
export {
  findProjectScenePath,
  projectFloorMap,
  queryProjectScenes,
} from "./data/project-links";
export { buildScaleProject, measureProjectCatalog } from "./data/project-scale";
export type { ProjectCatalogMeasurement, ProjectCatalogSource } from "./data/project-scale";
export type { ProjectHotspotDefinition, ProjectHotspotAction, ProjectHotspotLeafAction, ProjectHotspotBranchAction, ProjectHotspotCondition, ProjectHotspotTrigger, ProjectCustomHotspotAction, HotspotActionContext, JsonObject, JsonValue, HotspotSizing, HotspotSizingOptions } from "./data/hotspots";
export { parseHotspotSizing } from "./data/hotspots";
export type { PortalHotspotDefinition } from "./hotspot/definitions";
export type { PortalHotspotFrame, PortalHotspotShape } from "./hotspot/portal-geometry";
export { resolveHotspotAssets as resolveProjectHotspotAssets } from "./data/hotspots";
export type {
  ViewerConfig,
  ViewerDocument,
  CubemapViewerConfig,
  SphereViewerConfig,
  EquirectCoverage,
} from "../../../shared/viewer-config";
export { viewerDocument } from "../../../shared/viewer-config";
export {
  applyPanoramaCalibration,
  calibrationFromGPano,
  parseGPanoXmp,
  parsePanoramaCalibration,
  readJpegContainer,
  verticalFovFromHorizontal,
  type PanoramaCalibration,
} from "../../../shared/equirect-coverage";

export { resolveProjectPopupAssets } from "./data/popups";
export type { ProjectPopupDefinition, ProjectPopupBlock, PopupAssetUrlContext, PopupAssetUrlResolver } from "./data/popups";

export { parsePanoMap, resolvePanoMapAssets } from "./data/map";
export type {
  PanoMapDefinition,
  PanoMapSpotDefinition,
  PanoMapSectorDefinition,
  PanoMapSectorGradient,
  PanoMapGradientStop,
  PanoMapControlsDefinition,
  PanoMapLength,
  PanoMapPresentation,
  PanoMapPanelPresentation,
  PanoMapDialogPresentation,
  PanoDragMotion,
} from "./data/map";

export { toLeveledPanoPosition, toSourcePanoPosition, type PanoLevelCorrection } from "./level-correction";
export type { PanoViewLimits } from "./view-limits";

export {
  actionCopyIssue,
  actionReferencesPopup,
  actionReferencesScene,
  actionSceneTargets,
  actionWithoutPopup,
  actionWithoutScene,
  hotspotAction,
  hotspotCustomActions,
  hotspotLeafActions,
  projectHotspotTriggers,
  resolveHotspotAction,
  retargetActionScenes,
  setHotspotAction,
} from "./data/hotspots";
export type { PanoPlayerSkin, PanoPlayerSkinOverrides, PanoPlayerSkinTemplateId, PanoPlayerMenuEdge, ResolvedPlayerChrome } from "./player-skin";
export { parsePlayerSkin, resolvePlayerChrome, PANO_PLAYER_MENU_EDGES, PANO_PLAYER_SKIN_TEMPLATES } from "./player-skin";

export { parsePanoGeoMap, resolvePanoGeoMapAssets, PANO_GEO_COORDINATE_SYSTEMS } from "./data/geo-map";
export type { PanoGeoMapDefinition, PanoGeoMapSpot, PanoGeoPosition, PanoGeoCoordinateSystem } from "./data/geo-map";

export type { PanoBlurRegion, PanoBlurStrength } from "./blur/regions";
