import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector2, Vector3, type Object3D } from "three";
import type { PanoViewerState } from "../types";
import type { HotspotPosition } from "./types";
import { portalOutline } from "./portal-geometry";

export const DEFAULT_PORTAL_VIEW: PanoViewerState = { yaw: 0, pitch: 0, fov: 75 };
export const PORTAL_PREVIEW_PIXELS = 512 * 512;
export const PORTAL_LOAD_TIMEOUT_MS = 12_000;

export type PortalAperture = {
  corners: Vector2[];
  bounds: { x: number; y: number; width: number; height: number };
  focus: Vector2;
  area: number;
  zoom: number;
};

function clipPolygon(points: Vector2[], axis: "x" | "y", edge: number, sign: number) {
  return points.flatMap((point, index) => {
    const previous = points[(index + points.length - 1) % points.length]!;
    const inside = sign * (point[axis] - edge) >= 0;
    const wasInside = sign * (previous[axis] - edge) >= 0;
    const intersection = inside === wasInside ? [] : [
      previous.clone().lerp(point, (edge - previous[axis]) / (point[axis] - previous[axis])),
    ];
    return inside ? [...intersection, point] : intersection;
  });
}

const rectangularOutline = portalOutline("rectangle");

/** The aperture is measured in viewport UVs with the origin at the lower left. */
export function projectPortal(
  mesh: Object3D, camera: PerspectiveCamera, outline: readonly Vector2[] = rectangularOutline,
): PortalAperture | null {
  mesh.updateWorldMatrix(true, false);
  const corners: Vector2[] = [];
  for (const { x, y } of outline) {
    const view = new Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    if (view.z >= -camera.near) return null;
    view.applyMatrix4(camera.projectionMatrix);
    corners.push(new Vector2(view.x * 0.5 + 0.5, view.y * 0.5 + 0.5));
  }
  let clipped = clipPolygon(corners, "x", 0, 1);
  clipped = clipPolygon(clipped, "x", 1, -1);
  clipped = clipPolygon(clipped, "y", 0, 1);
  clipped = clipPolygon(clipped, "y", 1, -1);
  const area = Math.abs(clipped.reduce((sum, point, index) =>
    sum + point.cross(clipped[(index + 1) % clipped.length]!), 0)) / 2;
  if (area < 1e-8) return null;
  const x = Math.min(...clipped.map((point) => point.x));
  const y = Math.min(...clipped.map((point) => point.y));
  const width = Math.max(...clipped.map((point) => point.x)) - x;
  const height = Math.max(...clipped.map((point) => point.y)) - y;
  const focus = clipped.reduce((center, point) => center.add(point), new Vector2()).divideScalar(clipped.length);
  const distance = Math.min(...corners.map((corner, index) => {
    const edge = corners[(index + 1) % corners.length]!.clone().sub(corner);
    return Math.abs(edge.cross(focus.clone().sub(corner))) / edge.length();
  }));
  return { corners, bounds: { x, y, width, height }, focus, area, zoom: Math.SQRT1_2 / distance * 1.05 };
}

const viewEuler = new Euler(0, 0, 0, "YXZ");

export function portalViewRotation(view: HotspotPosition, out: Quaternion) {
  return out.setFromEuler(viewEuler.set(MathUtils.degToRad(view.pitch), MathUtils.degToRad(-view.yaw), 0));
}

export function portalCameraRotation(
  source: Quaternion, door: HotspotPosition, destination: HotspotPosition, out: Quaternion,
) {
  const relative = portalViewRotation(door, new Quaternion()).invert().multiply(source).normalize();
  // The viewer rotates at a fixed origin. Pure reprojection would keep every
  // point on the aperture mapped to the same destination ray as the user pans.
  return portalViewRotation(destination, out).multiply(
    new Quaternion().slerp(relative, 0.65),
  ).multiply(relative);
}

export function setPortalCameraProjection(
  camera: PerspectiveCamera, fov: number, viewport: { width: number; height: number },
  crop?: PortalAperture["bounds"],
): void {
  // Zooming the source panorama moves the mask, while the destination keeps its lens.
  camera.fov = fov;
  camera.zoom = 1;
  const width = Math.max(1, viewport.width);
  const height = Math.max(1, viewport.height);
  if (crop) {
    camera.setViewOffset(width, height,
      crop.x * width, (1 - crop.y - crop.height) * height, crop.width * width, crop.height * height);
  } else {
    camera.aspect = width / height;
    camera.clearViewOffset();
  }
}

export function portalReadyForZoomEntry(
  aperture: PortalAperture | undefined, zoomAmount: number, continuedAtLimit: boolean,
): boolean {
  const bounds = aperture?.bounds;
  return zoomAmount >= 0.09 && (continuedAtLimit || Boolean(bounds && Math.max(bounds.width, bounds.height) >= 0.75));
}

type ZoomCandidate = {
  aperture: Pick<PortalAperture, "bounds" | "corners">;
  depthAt: () => number;
  canSnap?: boolean;
};

export function selectPortalZoomTarget<T extends ZoomCandidate>(
  candidates: readonly T[], focus: { x: number; y: number },
  size: { width: number; height: number }, tolerance: number,
): T | undefined {
  const direct: T[] = [];
  const nearby: T[] = [];
  for (const candidate of candidates) {
    const { corners, bounds } = candidate.aperture;
    let positive = false;
    let negative = false;
    let distance = Infinity;
    const margin = Math.min(tolerance, 0.15 * Math.min(bounds.width * size.width, bounds.height * size.height));
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]!;
      const b = corners[(i + 1) % corners.length]!;
      const dx = (b.x - a.x) * size.width;
      const dy = (b.y - a.y) * size.height;
      const x = (focus.x - a.x) * size.width;
      const y = (focus.y - a.y) * size.height;
      const side = dx * y - dy * x;
      positive ||= side > 0;
      negative ||= side < 0;
      const t = MathUtils.clamp((x * dx + y * dy) / (dx * dx + dy * dy), 0, 1);
      distance = Math.min(distance, Math.hypot(x - dx * t, y - dy * t));
    }
    if (!positive || !negative) direct.push(candidate);
    else if (candidate.canSnap !== false && distance <= margin) nearby.push(candidate);
  }
  if (direct.length === 1) return direct[0];
  if (!direct.length) return nearby.length === 1 ? nearby[0] : undefined;
  const hits = direct.map(candidate => ({ candidate, depth: candidate.depthAt() })).sort((a, b) => a.depth - b.depth);
  const front = hits[0]!;
  return hits[1]!.depth - front.depth > 1e-4 ? front.candidate : undefined;
}

export function portalTargetSize(width: number, height: number, maxPixels: number) {
  const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)));
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))] as const;
}
