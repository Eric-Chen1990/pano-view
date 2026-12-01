import { isRecord, requiredString } from "../../../../shared/viewer-config";
import { normalizePanoYaw } from "../hotspot/position-math";
import type { HotspotPosition } from "../hotspot/types";

export const PANO_BLUR_STRENGTHS = ["low", "medium", "high"] as const;
export type PanoBlurStrength = (typeof PANO_BLUR_STRENGTHS)[number];

type BlurRegionBase = { id: string; strength: PanoBlurStrength };

/** Source-relative directions and sizes in degrees. Rotation is clockwise from local horizontal. */
export type PanoBlurRegion = BlurRegionBase & (
  | { type: "rectangle" | "ellipse"; center: HotspotPosition; width: number; height: number; rotation: number }
  | { type: "brush"; path: readonly HotspotPosition[]; radius: number }
);

function angle(value: unknown, field: string, min: number, max: number, exclusive = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) ||
      (exclusive ? value <= min || value >= max : value < min || value > max))
    throw new Error(`${field}: expected an angle ${exclusive ? "strictly " : ""}between ${min} and ${max}`);
  return value;
}

function position(value: unknown, field: string): HotspotPosition {
  if (!isRecord(value)) throw new Error(`${field}: expected yaw and pitch`);
  return {
    yaw: normalizePanoYaw(angle(value.yaw, `${field}.yaw`, -180, 180)),
    pitch: angle(value.pitch, `${field}.pitch`, -90, 90),
  };
}

export function parseBlurRegions(value: unknown): PanoBlurRegion[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("blurRegions: expected an array");
  const ids = new Set<string>();
  return value.map((entry: unknown, index): PanoBlurRegion => {
    const field = `blurRegions[${index}]`;
    if (!isRecord(entry)) throw new Error(`${field}: expected a region object`);
    const id = requiredString(entry.id, `${field}.id`);
    if (ids.has(id)) throw new Error(`${field}.id: duplicate blur region ID`);
    ids.add(id);
    const { type, strength } = entry;
    if (strength !== "low" && strength !== "medium" && strength !== "high")
      throw new Error(`${field}.strength: expected low, medium, or high`);
    if (type === "brush") {
      if (!Array.isArray(entry.path) || !entry.path.length)
        throw new Error(`${field}.path: expected at least one point`);
      return {
        id, type, strength,
        path: entry.path.map((point, i) => position(point, `${field}.path[${i}]`)),
        radius: angle(entry.radius, `${field}.radius`, 0, 90, true),
      };
    }
    if (type !== "rectangle" && type !== "ellipse")
      throw new Error(`${field}.type: expected rectangle, ellipse, or brush`);
    return {
      id, type, strength,
      center: position(entry.center, `${field}.center`),
      width: angle(entry.width, `${field}.width`, 0, 180, true),
      height: angle(entry.height, `${field}.height`, 0, 180, true),
      rotation: normalizePanoYaw(angle(entry.rotation, `${field}.rotation`, -180, 180)),
    };
  });
}
