import {
  CONTENT_STYLE_FIELDS, applyHotspotStyleFields, resolveContentHotspot,
  resolveContentMarker, resolveContentPopup, hotspotStyleFields,
  type ContentStyleDevices, type ContentStyleTarget, type ContentStyleValues,
  type PanoProjectDefinition, type ProjectContentStyle, type ProjectHotspotDefinition, type ProjectPopupDefinition,
  type PanoMapSpotDefinition, type PanoGeoMapSpot,
} from "@ericchen1990/pano-view/data";

type Marker = PanoMapSpotDefinition | PanoGeoMapSpot;
type StyleObject = ProjectHotspotDefinition | ProjectPopupDefinition | Marker;
type Field = keyof ContentStyleValues;

export function appliedStyleFields(style: ProjectContentStyle): Field[] {
  const fields = new Set<Field>();
  for (const values of [style.values, style.devices?.tablet, style.devices?.phone]) {
    for (const key of Object.keys(values ?? {}) as Field[]) fields.add(key);
  }
  return [...fields];
}

function retainDevices<T extends ContentStyleDevices>(devices: T | undefined, keep: readonly Field[], covered: readonly Field[]): T | undefined {
  if (!devices) return undefined;
  const next: ContentStyleDevices = {};
  for (const device of ["phone", "tablet"] as const) {
    const values = devices[device];
    if (!values) continue;
    const remaining = { ...values };
    for (const field of covered) if (!keep.includes(field)) delete remaining[field];
    if (Object.keys(remaining).length) next[device] = remaining;
  }
  return Object.keys(next).length ? next as T : undefined;
}

export function applyStyleToHotspot(hotspot: ProjectHotspotDefinition, preset: ProjectContentStyle, keep: readonly Field[]) {
  if (hotspot.type !== preset.target || hotspot.locked) return hotspot;
  const covered = appliedStyleFields(preset);
  const remove = covered.filter((field) => !keep.includes(field));
  return {
    ...applyHotspotStyleFields(hotspot, {}, remove),
    styleId: preset.id,
    styleDevices: retainDevices(hotspot.styleDevices, keep, covered),
  };
}

export function applyStyleToPopup(popup: ProjectPopupDefinition, preset: ProjectContentStyle, keep: readonly Field[]): ProjectPopupDefinition {
  if (preset.target !== "popup") return popup;
  const covered = appliedStyleFields(preset);
  const appearance = { ...popup.appearance } as ContentStyleValues;
  for (const field of covered) if (!keep.includes(field)) delete appearance[field];
  return {
    ...popup, styleId: preset.id, appearance, devices: retainDevices(popup.devices, keep, covered),
  };
}

export function applyStyleToMarker<T extends Marker>(marker: T, preset: ProjectContentStyle, keep: readonly Field[]): T {
  if (preset.target !== "mapMarker") return marker;
  const covered = appliedStyleFields(preset);
  return {
    ...marker, styleId: preset.id,
    color: covered.includes("color") && !keep.includes("color") ? undefined : marker.color,
    iconSize: covered.includes("iconSize") && !keep.includes("iconSize") ? undefined : marker.iconSize,
    styleDevices: retainDevices(marker.styleDevices, keep, covered),
  };
}

export function styleReferences(project: PanoProjectDefinition, preset: ProjectContentStyle) {
  const references: string[] = [];
  const add = (object: StyleObject, target: ContentStyleTarget, label: string) => {
    if (target === preset.target && (object.styleId === preset.id || preset.default)) references.push(label);
  };
  for (const scene of project.scenes) {
    for (const hotspot of scene.hotspots ?? []) add(hotspot, hotspot.type, `${scene.title ?? scene.id} / ${hotspot.label ?? hotspot.id}`);
  }
  for (const popup of project.popups ?? []) add(popup, "popup", popup.title);
  for (const map of [project.map, project.geoMap, ...(project.floors ?? []).map((floor) => floor.map)]) {
    for (const spot of map?.spots ?? []) add(spot, "mapMarker", `${spot.sceneId} / ${spot.id}`);
  }
  return references;
}

export function removeContentStyle(
  project: PanoProjectDefinition, preset: ProjectContentStyle, replacement?: ProjectContentStyle,
): PanoProjectDefinition {
  if (replacement && (replacement.target !== preset.target || replacement.id === preset.id)) return project;
  const styles = project.contentStyles;
  const affects = (object: StyleObject, target: ContentStyleTarget) =>
    preset.target === target && (preset.id === object.styleId || preset.default);
  const nextId = (object: StyleObject) => object.styleId === preset.id ? replacement?.id : object.styleId;
  const devices = <T extends ContentStyleValues>(target: ContentStyleTarget, general: T, tablet: T, phone: T) => {
    const result: ContentStyleDevices = {};
    for (const [device, values] of [["tablet", tablet], ["phone", phone]] as const) {
      const changed: Record<string, unknown> = {};
      for (const field of CONTENT_STYLE_FIELDS[target]) if (values[field] !== undefined && general[field] !== values[field]) changed[field] = values[field];
      if (Object.keys(changed).length) result[device] = changed as ContentStyleValues;
    }
    return Object.keys(result).length ? result : undefined;
  };
  const mapMarker = <T extends Marker>(spot: T): T => {
    if (!affects(spot, "mapMarker")) return spot;
    if (replacement) return { ...spot, styleId: nextId(spot) };
    const general = resolveContentMarker(spot, styles, "desktop");
    return { ...general, styleId: nextId(spot), styleDevices: devices("mapMarker", general,
      resolveContentMarker(spot, styles, "tablet"), resolveContentMarker(spot, styles, "phone")) };
  };
  return {
    ...project,
    contentStyles: styles?.filter((style) => style.id !== preset.id).map((style) =>
      preset.default && style.id === replacement?.id ? { ...style, default: true } : style),
    scenes: project.scenes.map((scene) => ({ ...scene, hotspots: scene.hotspots?.map((hotspot) => {
      if (!affects(hotspot, hotspot.type)) return hotspot;
      if (replacement) return { ...hotspot, styleId: nextId(hotspot) };
      const general = resolveContentHotspot(hotspot, styles, "desktop");
      return { ...general, styleId: nextId(hotspot), styleDevices: devices(hotspot.type, hotspotStyleFields(general),
        hotspotStyleFields(resolveContentHotspot(hotspot, styles, "tablet")),
        hotspotStyleFields(resolveContentHotspot(hotspot, styles, "phone"))) };
    }) })),
    popups: project.popups?.map((popup) => {
      if (!affects(popup, "popup")) return popup;
      if (replacement) return { ...popup, styleId: nextId(popup) };
      const general = resolveContentPopup(popup, styles, "desktop");
      return { ...popup, styleId: nextId(popup), appearance: general, devices: devices("popup", general,
        resolveContentPopup(popup, styles, "tablet"), resolveContentPopup(popup, styles, "phone")) };
    }),
    map: project.map ? { ...project.map, spots: project.map.spots.map(mapMarker) } : undefined,
    geoMap: project.geoMap ? { ...project.geoMap, spots: project.geoMap.spots.map(mapMarker) } : undefined,
    floors: project.floors?.map((floor) => floor.map
      ? { ...floor, map: { ...floor.map, spots: floor.map.spots.map(mapMarker) } } : floor),
  };
}
