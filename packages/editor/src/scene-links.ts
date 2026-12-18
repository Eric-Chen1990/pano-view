import { toSourcePanoPosition } from "@ericchen1990/pano-view";
import {
  hotspotAction,
  projectHotspotTriggers,
  setHotspotAction,
  type PanoGeoCoordinateSystem,
  type PanoGeoMapSpot,
  type PanoGeoPosition,
  type PanoProjectDefinition,
  type PanoProjectSceneDefinition,
} from "@ericchen1990/pano-view/data";
import { createHotspot, newId } from "./document";
import type { Translate } from "./i18n";

export type SceneLinkProposal = {
  id: string;
  fromSceneId: string;
  toSceneId: string;
  distance: number;
  unit: "percent" | "meter";
  yaw?: number;
  pitch?: number;
  status: "ready" | "existing" | "orientation";
};

export type SceneLinkSkip = {
  reason:
    | "ambiguous-spot"
    | "missing-position"
    | "cross-floor"
    | "mixed-floor"
    | "coincident"
    | "image-size"
    | "coordinate-system";
  sceneId?: string;
  otherSceneId?: string;
};

export type SceneLinkReport = {
  proposals: SceneLinkProposal[];
  skipped: SceneLinkSkip[];
  coordinateSystem?: PanoGeoCoordinateSystem;
};

const EARTH_RADIUS_METERS = 6_371_008.8;
const COORDINATE_ORDER = ["wgs84", "gcj02", "bd09"] as const;

export function chooseCoordinateSystem(
  spots: readonly PanoGeoMapSpot[],
  preferred?: PanoGeoCoordinateSystem,
): PanoGeoCoordinateSystem | undefined {
  const counts = new Map(COORDINATE_ORDER.map((system) => [
    system,
    spots.filter((spot) => spot.positions[system]).length,
  ]));
  if (preferred && (counts.get(preferred) ?? 0) >= 2) return preferred;
  let best: PanoGeoCoordinateSystem | undefined;
  let bestCount = 1;
  for (const system of COORDINATE_ORDER) {
    const count = counts.get(system) ?? 0;
    if (count > bestCount) {
      best = system;
      bestCount = count;
    }
  }
  return best;
}

export function geoDistanceMeters(from: PanoGeoPosition, to: PanoGeoPosition): number {
  const fromLat = from.lat * Math.PI / 180;
  const toLat = to.lat * Math.PI / 180;
  const lat = (to.lat - from.lat) * Math.PI / 180;
  const lng = (to.lng - from.lng) * Math.PI / 180;
  const arc = Math.sin(lat / 2) ** 2 + Math.cos(fromLat) * Math.cos(toLat) * Math.sin(lng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(arc)));
}

/** Clockwise degrees from true north. */
export function geoBearing(from: PanoGeoPosition, to: PanoGeoPosition): number {
  const fromLat = from.lat * Math.PI / 180;
  const toLat = to.lat * Math.PI / 180;
  const lng = (to.lng - from.lng) * Math.PI / 180;
  const y = Math.sin(lng) * Math.cos(toLat);
  const x = Math.cos(fromLat) * Math.sin(toLat) - Math.sin(fromLat) * Math.cos(toLat) * Math.cos(lng);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function hasSceneLink(scene: PanoProjectSceneDefinition, targetId: string): boolean {
  return (scene.hotspots ?? []).some((hotspot) => projectHotspotTriggers.some((trigger) => {
    const action = hotspotAction(hotspot, trigger);
    return action?.type === "scene" && action.sceneId === targetId;
  }));
}

function floorIssue(from?: string, to?: string): "cross-floor" | "mixed-floor" | undefined {
  if (from === undefined && to === undefined) return undefined;
  if (from === undefined || to === undefined) return "mixed-floor";
  return from === to ? undefined : "cross-floor";
}

type LinkPoint = {
  sceneId: string;
  floorId?: string;
  heading?: number;
  northYaw?: number;
  levelCorrection?: PanoProjectSceneDefinition["levelCorrection"];
  x: number;
  y: number;
};

function pairKey(from: string, to: string): string {
  return from < to ? `${from}\0${to}` : `${to}\0${from}`;
}

export function suggestSceneLinks(
  project: PanoProjectDefinition,
  options: {
    source: "map" | "geo";
    maxNeighbors: number;
    maxDistance: number;
    image?: { width: number; height: number };
    coordinateSystem?: PanoGeoCoordinateSystem;
  },
): SceneLinkReport {
  if (!Number.isFinite(options.maxNeighbors) || options.maxNeighbors < 1 ||
    !Number.isFinite(options.maxDistance) || options.maxDistance <= 0) {
    return { proposals: [], skipped: [] };
  }
  const scenes = new Map(project.scenes.map((scene) => [scene.id, scene]));
  if (options.source === "map") {
    const image = options.image;
    if (!image || !(image.width > 0) || !(image.height > 0))
      return { proposals: [], skipped: [{ reason: "image-size" }] };
    const diagonal = Math.hypot(image.width, image.height);
    return linkPoints(project, mapPoints(project, scenes), {
      unit: "percent",
      maxNeighbors: options.maxNeighbors,
      maxDistance: options.maxDistance,
      epsilon: 0.5 / diagonal * 100,
      measure: (from, to) => {
        const dx = (to.x - from.x) * image.width;
        const dy = (to.y - from.y) * image.height;
        return Math.hypot(dx, dy) / diagonal * 100;
      },
      bearing: (from, to) => {
        const dx = (to.x - from.x) * image.width;
        const dy = (to.y - from.y) * image.height;
        return (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
      },
      yaw: (bearing, point) => point.heading === undefined ? undefined : bearing - point.heading,
    });
  }
  const system = chooseCoordinateSystem(project.geoMap?.spots ?? [], options.coordinateSystem);
  if (!system) return { proposals: [], skipped: [{ reason: "coordinate-system" }], coordinateSystem: options.coordinateSystem };
  const position = (point: LinkPoint): PanoGeoPosition => ({ lat: point.y, lng: point.x });
  return {
    ...linkPoints(project, geoPoints(project, scenes, system), {
      unit: "meter",
      maxNeighbors: options.maxNeighbors,
      maxDistance: options.maxDistance,
      epsilon: 0.05,
      measure: (from, to) => geoDistanceMeters(position(from), position(to)),
      bearing: (from, to) => geoBearing(position(from), position(to)),
      yaw: (bearing, point) => point.northYaw !== undefined ? bearing + point.northYaw
        : point.heading !== undefined ? bearing - point.heading : undefined,
    }),
    coordinateSystem: system,
  };
}

function mapPoints(
  project: PanoProjectDefinition,
  scenes: ReadonlyMap<string, PanoProjectSceneDefinition>,
): { points: LinkPoint[]; skipped: SceneLinkSkip[] } {
  const skipped: SceneLinkSkip[] = [];
  const grouped = new Map<string, NonNullable<PanoProjectDefinition["map"]>["spots"]>();
  for (const spot of project.map?.spots ?? []) {
    const list = grouped.get(spot.sceneId) ?? [];
    list.push(spot);
    grouped.set(spot.sceneId, list);
  }
  const points: LinkPoint[] = [];
  for (const [sceneId, spots] of grouped) {
    const scene = scenes.get(sceneId);
    if (!scene || spots.length !== 1) {
      skipped.push({ reason: "ambiguous-spot", sceneId });
      continue;
    }
    const spot = spots[0]!;
    if (!Number.isFinite(spot.x) || !Number.isFinite(spot.y) || !Number.isFinite(spot.heading)) {
      skipped.push({ reason: "missing-position", sceneId });
      continue;
    }
    points.push({
      sceneId,
      floorId: scene.floorId,
      heading: spot.heading,
      levelCorrection: scene.levelCorrection,
      x: spot.x,
      y: spot.y,
    });
  }
  return { points, skipped };
}

function geoPoints(
  project: PanoProjectDefinition,
  scenes: ReadonlyMap<string, PanoProjectSceneDefinition>,
  system: PanoGeoCoordinateSystem,
): { points: LinkPoint[]; skipped: SceneLinkSkip[] } {
  const skipped: SceneLinkSkip[] = [];
  const grouped = new Map<string, PanoGeoMapSpot[]>();
  for (const spot of project.geoMap?.spots ?? []) {
    const list = grouped.get(spot.sceneId) ?? [];
    list.push(spot);
    grouped.set(spot.sceneId, list);
  }
  const points: LinkPoint[] = [];
  for (const [sceneId, spots] of grouped) {
    const scene = scenes.get(sceneId);
    if (!scene || spots.length !== 1) {
      skipped.push({ reason: "ambiguous-spot", sceneId });
      continue;
    }
    const position = spots[0]!.positions[system];
    if (!position) {
      skipped.push({ reason: "missing-position", sceneId });
      continue;
    }
    points.push({
      sceneId,
      floorId: scene.floorId,
      heading: spots[0]!.heading,
      northYaw: scene.northYaw,
      levelCorrection: scene.levelCorrection,
      x: position.lng,
      y: position.lat,
    });
  }
  return { points, skipped };
}

function linkPoints(
  project: PanoProjectDefinition,
  input: { points: LinkPoint[]; skipped: SceneLinkSkip[] },
  options: {
    unit: SceneLinkProposal["unit"];
    maxNeighbors: number;
    maxDistance: number;
    epsilon: number;
    measure: (from: LinkPoint, to: LinkPoint) => number;
    bearing: (from: LinkPoint, to: LinkPoint) => number;
    yaw: (bearing: number, point: LinkPoint) => number | undefined;
  },
): SceneLinkReport {
  const skipped = [...input.skipped];
  const rejected = new Set<string>();
  for (let index = 0; index < input.points.length; index += 1) {
    for (const to of input.points.slice(index + 1)) {
      const from = input.points[index]!;
      const key = pairKey(from.sceneId, to.sceneId);
      const floors = floorIssue(from.floorId, to.floorId);
      if (floors) {
        skipped.push({ reason: floors, sceneId: from.sceneId, otherSceneId: to.sceneId });
        rejected.add(key);
        continue;
      }
      if (options.measure(from, to) <= options.epsilon) {
        skipped.push({ reason: "coincident", sceneId: from.sceneId, otherSceneId: to.sceneId });
        rejected.add(key);
      }
    }
  }
  const proposals: SceneLinkProposal[] = [];
  for (const from of input.points) {
    const ranked = input.points
      .filter((to) => to.sceneId !== from.sceneId && !rejected.has(pairKey(from.sceneId, to.sceneId)))
      .map((to) => ({ to, distance: options.measure(from, to) }))
      .filter((item) => item.distance <= options.maxDistance)
      .sort((a, b) => a.distance - b.distance || a.to.sceneId.localeCompare(b.to.sceneId))
      .slice(0, options.maxNeighbors);
    const scene = project.scenes.find((item) => item.id === from.sceneId);
    for (const item of ranked) {
      const yaw = options.yaw(options.bearing(from, item.to), from);
      const corrected = yaw === undefined ? undefined : toSourcePanoPosition({ yaw, pitch: 0 }, from.levelCorrection);
      const existing = scene ? hasSceneLink(scene, item.to.sceneId) : false;
      proposals.push({
        id: `${from.sceneId}>${item.to.sceneId}`,
        fromSceneId: from.sceneId,
        toSceneId: item.to.sceneId,
        distance: item.distance,
        unit: options.unit,
        ...(corrected ? { yaw: corrected.yaw, pitch: corrected.pitch } : {}),
        status: existing ? "existing" : corrected ? "ready" : "orientation",
      });
    }
  }
  return { proposals, skipped };
}

export function applySceneLinks(
  project: PanoProjectDefinition,
  links: readonly { fromSceneId: string; toSceneId: string; yaw: number; pitch: number }[],
  options: { createId?: () => string; t?: Translate } = {},
): PanoProjectDefinition {
  const createId = options.createId ?? newId;
  let changed = false;
  const scenes = project.scenes.map((scene) => ({ ...scene, hotspots: scene.hotspots ? [...scene.hotspots] : [] }));
  for (const link of links) {
    if (!Number.isFinite(link.yaw) || !Number.isFinite(link.pitch)) continue;
    const scene = scenes.find((item) => item.id === link.fromSceneId);
    const target = project.scenes.find((item) => item.id === link.toSceneId);
    if (!scene || !target || scene.id === target.id || hasSceneLink(scene, target.id)) continue;
    const created = createHotspot("graphic", { yaw: link.yaw, pitch: link.pitch }, "", {
      hotspots: scene.hotspots,
      t: options.t,
    });
    const label = target.title?.trim() || target.id;
    scene.hotspots.push(setHotspotAction({
      ...created,
      id: createId(),
      label,
      tooltip: label,
    }, "click", { type: "scene", sceneId: target.id }));
    changed = true;
  }
  return changed ? { ...project, scenes } : project;
}
