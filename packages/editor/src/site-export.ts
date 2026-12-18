import {
  hotspotAction,
  hotspotCustomActions,
  projectHotspotTriggers,
  type PanoProjectDefinition,
  type ProjectHotspotTrigger,
} from "@ericchen1990/pano-view/data";

export type SiteExportImpact =
  | { kind: "geoMap" }
  | {
      kind: "customAction";
      scene: string;
      hotspot: string;
      trigger: ProjectHotspotTrigger;
      actionId: string;
    };

/** Describe host-owned features that the standalone site cannot run. */
export function siteExportImpacts(
  project: PanoProjectDefinition,
): SiteExportImpact[] {
  const impacts: SiteExportImpact[] = [];
  if (project.geoMap) impacts.push({ kind: "geoMap" });
  for (const scene of project.scenes) {
    for (const hotspot of scene.hotspots ?? []) {
      for (const trigger of projectHotspotTriggers) {
        for (const action of hotspotCustomActions(hotspotAction(hotspot, trigger))) {
          impacts.push({
            kind: "customAction",
            scene: scene.title ?? scene.id,
            hotspot: hotspot.label ?? hotspot.id,
            trigger,
            actionId: action.actionId,
          });
        }
      }
    }
  }
  return impacts;
}
