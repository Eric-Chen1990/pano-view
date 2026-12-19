import { PLAYER_ASSET_FIELDS, isPopupMediaBlock, type PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import { mapCursorAssets } from "../../../shared/cursor-assets";

type AssetReference = {
  path: string;
  label: string;
  sceneId?: string;
  hotspotId?: string;
  write: (path: string) => void;
};

export function assetReferences(project: PanoProjectDefinition): AssetReference[] {
  const references: AssetReference[] = [];
  let location: Pick<AssetReference, "sceneId" | "hotspotId" | "label"> = { label: "" };
  const add = (path: string | undefined, write: AssetReference["write"]) => {
    if (path) references.push({ ...location, path, write });
  };
  const css = (value: string | undefined, write: AssetReference["write"]) => {
    if (!value) return;
    const paths = new Set<string>();
    mapCursorAssets(value, (path) => { paths.add(path); return path; });
    for (const path of paths) add(path, (next) => write(mapCursorAssets(value, (item) => item === path ? next : item)));
  };
  const player = project.player;
  if (player) {
    location = { label: "Player" };
    for (const field of PLAYER_ASSET_FIELDS) add(player[field], (path) => { player[field] = path; });
  }
  for (const scene of project.scenes) {
    const label = scene.title || scene.id;
    location = { sceneId: scene.id, label };
    const playback = scene.playback;
    if (playback) add(playback.audio, (path) => { playback.audio = path; });
    const source = scene.source;
    if ("type" in source) {
      add(source.src, (path) => { source.src = path; });
      if (source.type === "sphere") add(source.previewUrl, (path) => { source.previewUrl = path; });
      else {
        add(source.poster, (path) => { source.poster = path; });
        for (const track of source.tracks ?? []) add(track.src, (path) => { track.src = path; });
        for (const variant of source.variants ?? []) {
          add(variant.poster, (path) => { variant.poster = path; });
          for (const file of variant.sources) add(file.src, (path) => { file.src = path; });
        }
      }
    }
    for (const hotspot of scene.hotspots ?? []) {
      location = { sceneId: scene.id, hotspotId: hotspot.id, label: `${label} / ${hotspot.label || hotspot.id}` };
      if ("src" in hotspot) {
        if (Array.isArray(hotspot.src)) {
          for (const [index, path] of hotspot.src.entries()) add(path, (value) => {
            if (Array.isArray(hotspot.src)) hotspot.src[index] = value;
          });
        } else add(hotspot.src, (path) => { hotspot.src = path; });
      }
      if ("poster" in hotspot) add(hotspot.poster, (path) => { hotspot.poster = path; });
      if ("icon" in hotspot) add(hotspot.icon, (path) => { hotspot.icon = path; });
      if ("playingIcon" in hotspot) add(hotspot.playingIcon, (path) => { hotspot.playingIcon = path; });
      if (hotspot.type === "graphic" && hotspot.graphic.kind === "svg") {
        const graphic = hotspot.graphic;
        add(graphic.src, (path) => { graphic.src = path; });
      }
      if (hotspot.type === "portal" && hotspot.frame) {
        const frame = hotspot.frame;
        add(frame.src, (path) => { frame.src = path; });
      }
      if (hotspot.type === "callout") add(hotspot.content.image, (path) => { hotspot.content.image = path; });
      const tooltip = hotspot.tooltip;
      if (typeof tooltip === "object") add(tooltip.image, (path) => { tooltip.image = path; });
      css(hotspot.cursor, (value) => { hotspot.cursor = value; });
      const appearance = hotspot.tooltipAppearance;
      if (appearance) css(appearance.background, (value) => { appearance.background = value; });
    }
  }
  for (const popup of project.popups ?? []) {
    location = { label: popup.title || popup.id };
    for (const block of popup.blocks) {
      if (isPopupMediaBlock(block)) add(block.src, (path) => { block.src = path; });
      if (block.type === "video") add(block.poster, (path) => { block.poster = path; });
      if (block.type === "gallery") for (const image of block.images) add(image.src, (path) => { image.src = path; });
    }
  }
  for (const entry of [{ title: "Floor plan", map: project.map }, ...(project.floors ?? [])]) {
    const map = entry.map;
    if (!map) continue;
    location = { label: entry.title ?? "Floor plan" };
    add(map.image, (path) => { map.image = path; });
    for (const spot of map.spots) add(spot.icon, (path) => { spot.icon = path; });
  }
  location = { label: "Online map" };
  for (const spot of project.geoMap?.spots ?? []) add(spot.icon, (path) => { spot.icon = path; });
  return references;
}

export function replaceAssetReferences(project: PanoProjectDefinition, from: string, to: string): PanoProjectDefinition {
  if (from === to) return project;
  const next = structuredClone(project);
  const references = assetReferences(next).filter(({ path }) => path === from);
  for (const reference of references) reference.write(to);
  return next;
}

export function replaceAssetReferenceAt(project: PanoProjectDefinition, from: string, to: string, index: number): PanoProjectDefinition {
  if (from === to) return project;
  const next = structuredClone(project);
  const reference = assetReferences(next).filter(({ path }) => path === from)[index];
  reference?.write(to);
  return next;
}
