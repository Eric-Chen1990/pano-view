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

const STYLE_DEVICES = ["desktop", "tablet", "phone"] as const;

function remainingContentStyles(
  styles: readonly ProjectContentStyle[] | undefined, preset: ProjectContentStyle, replacement?: ProjectContentStyle,
) {
  return styles?.filter((style) => style.id !== preset.id).map((style) =>
    preset.default && style.id === replacement?.id ? { ...style, default: true } : style);
}

function bakeRemovedFields<T>(
  target: ContentStyleTarget,
  current: Record<(typeof STYLE_DEVICES)[number], ContentStyleValues>,
  unbound: T,
  appearance: (object: T, device: (typeof STYLE_DEVICES)[number]) => ContentStyleValues,
  applyDesktop: (object: T, local: ContentStyleValues) => T,
  local: ContentStyleValues,
  devices: ContentStyleDevices | undefined,
) {
  const nextLocal = { ...local };
  const desktopAfter = appearance(unbound, "desktop");
  for (const field of CONTENT_STYLE_FIELDS[target]) {
    if (current.desktop[field] !== desktopAfter[field] && current.desktop[field] !== undefined) {
      (nextLocal as Record<string, string | number | undefined>)[field] = current.desktop[field];
    }
  }
  const bakedDesktop = applyDesktop(unbound, nextLocal);
  const nextDevices: ContentStyleDevices = { ...devices };
  for (const device of ["tablet", "phone"] as const) {
    const resolved = appearance(bakedDesktop, device);
    const patch = { ...nextDevices[device] };
    let wrote = false;
    for (const field of CONTENT_STYLE_FIELDS[target]) {
      if (current[device][field] !== resolved[field] && current[device][field] !== undefined) {
        (patch as Record<string, string | number | undefined>)[field] = current[device][field];
        wrote = true;
      }
    }
    if (wrote) nextDevices[device] = patch;
  }
  return {
    object: bakedDesktop,
    local: nextLocal,
    devices: nextDevices.tablet || nextDevices.phone ? nextDevices : undefined,
  };
}

function hotspotAppearance(
  hotspot: ProjectHotspotDefinition, styles: readonly ProjectContentStyle[] | undefined, device: (typeof STYLE_DEVICES)[number],
) {
  return hotspotStyleFields(resolveContentHotspot(hotspot, styles, device));
}

function detachHotspot(
  hotspot: ProjectHotspotDefinition, styles: readonly ProjectContentStyle[] | undefined,
  remaining: readonly ProjectContentStyle[] | undefined, remainingId: string | undefined,
): ProjectHotspotDefinition {
  const current = {
    desktop: hotspotAppearance(hotspot, styles, "desktop"),
    tablet: hotspotAppearance(hotspot, styles, "tablet"),
    phone: hotspotAppearance(hotspot, styles, "phone"),
  };
  const unbound = { ...hotspot };
  if (remainingId) unbound.styleId = remainingId;
  else delete unbound.styleId;
  const baked = bakeRemovedFields(hotspot.type, current, unbound,
    (object, device) => hotspotAppearance(object, remaining, device),
    (object, local) => applyHotspotStyleFields(object, local),
    hotspotStyleFields(unbound), unbound.styleDevices);
  const next = baked.object;
  if (baked.devices) next.styleDevices = baked.devices;
  else delete next.styleDevices;
  return next;
}

function detachPopup(
  popup: ProjectPopupDefinition, styles: readonly ProjectContentStyle[] | undefined,
  remaining: readonly ProjectContentStyle[] | undefined, remainingId: string | undefined,
): ProjectPopupDefinition {
  const current = {
    desktop: resolveContentPopup(popup, styles, "desktop"),
    tablet: resolveContentPopup(popup, styles, "tablet"),
    phone: resolveContentPopup(popup, styles, "phone"),
  };
  const unbound = { ...popup };
  if (remainingId) unbound.styleId = remainingId;
  else delete unbound.styleId;
  const baked = bakeRemovedFields("popup", current, unbound,
    (object, device) => resolveContentPopup(object, remaining, device),
    (object, local) => ({ ...object, appearance: Object.keys(local).length ? local : undefined }),
    unbound.appearance ?? {}, unbound.devices);
  return { ...baked.object, devices: baked.devices };
}

function markerAppearance(marker: Marker, styles: readonly ProjectContentStyle[] | undefined, device: (typeof STYLE_DEVICES)[number]) {
  const resolved = resolveContentMarker(marker, styles, device);
  return {
    ...(resolved.iconSize === undefined ? {} : { iconSize: resolved.iconSize }),
    ...(resolved.color === undefined ? {} : { color: resolved.color }),
  };
}

function detachMarker<T extends Marker>(
  marker: T, styles: readonly ProjectContentStyle[] | undefined,
  remaining: readonly ProjectContentStyle[] | undefined, remainingId: string | undefined,
): T {
  const current = {
    desktop: markerAppearance(marker, styles, "desktop"),
    tablet: markerAppearance(marker, styles, "tablet"),
    phone: markerAppearance(marker, styles, "phone"),
  };
  const unbound = { ...marker };
  if (remainingId) unbound.styleId = remainingId;
  else delete unbound.styleId;
  const baked = bakeRemovedFields("mapMarker", current, unbound,
    (object, device) => markerAppearance(object, remaining, device),
    (object, local) => ({ ...object, iconSize: local.iconSize, color: local.color }),
    {
      ...(unbound.iconSize === undefined ? {} : { iconSize: unbound.iconSize }),
      ...(unbound.color === undefined ? {} : { color: unbound.color }),
    }, unbound.styleDevices);
  return { ...baked.object, styleDevices: baked.devices };
}

export function detachHotspotKeepingAppearance(
  hotspot: ProjectHotspotDefinition, styles: readonly ProjectContentStyle[] | undefined,
): ProjectHotspotDefinition {
  if (!hotspot.styleId || hotspot.locked) return hotspot;
  return detachHotspot(hotspot, styles, styles, undefined);
}

export function detachPopupKeepingAppearance(
  popup: ProjectPopupDefinition, styles: readonly ProjectContentStyle[] | undefined,
): ProjectPopupDefinition {
  if (!popup.styleId) return popup;
  return detachPopup(popup, styles, styles, undefined);
}

export function detachMarkerKeepingAppearance<T extends Marker>(
  marker: T, styles: readonly ProjectContentStyle[] | undefined,
): T {
  if (!marker.styleId) return marker;
  return detachMarker(marker, styles, styles, undefined);
}

export function removeContentStyle(
  project: PanoProjectDefinition, preset: ProjectContentStyle, replacement?: ProjectContentStyle,
): PanoProjectDefinition {
  if (replacement && (replacement.target !== preset.target || replacement.id === preset.id)) return project;
  const styles = project.contentStyles;
  const remaining = remainingContentStyles(styles, preset, replacement);
  const affects = (object: StyleObject, target: ContentStyleTarget) =>
    preset.target === target && (preset.id === object.styleId || preset.default);
  const nextId = (object: StyleObject) => object.styleId === preset.id ? replacement?.id : object.styleId;
  const mapMarker = <T extends Marker>(spot: T): T => {
    if (!affects(spot, "mapMarker")) return spot;
    if (replacement) return { ...spot, styleId: nextId(spot) };
    return detachMarker(spot, styles, remaining, nextId(spot));
  };
  return {
    ...project,
    contentStyles: remaining,
    scenes: project.scenes.map((scene) => ({ ...scene, hotspots: scene.hotspots?.map((hotspot) => {
      if (!affects(hotspot, hotspot.type)) return hotspot;
      if (replacement) return { ...hotspot, styleId: nextId(hotspot) };
      return detachHotspot(hotspot, styles, remaining, nextId(hotspot));
    }) })),
    popups: project.popups?.map((popup) => {
      if (!affects(popup, "popup")) return popup;
      if (replacement) return { ...popup, styleId: nextId(popup) };
      return detachPopup(popup, styles, remaining, nextId(popup));
    }),
    map: project.map ? { ...project.map, spots: project.map.spots.map(mapMarker) } : undefined,
    geoMap: project.geoMap ? { ...project.geoMap, spots: project.geoMap.spots.map(mapMarker) } : undefined,
    floors: project.floors?.map((floor) => floor.map
      ? { ...floor, map: { ...floor.map, spots: floor.map.spots.map(mapMarker) } } : floor),
  };
}
