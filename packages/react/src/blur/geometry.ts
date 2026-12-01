import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { normalizePanoYaw, panoPositionToXYZ } from "../hotspot/position-math";
import type { HotspotPosition } from "../hotspot/types";
import { toLeveledPanoPosition, toSourcePanoPosition, type PanoLevelCorrection } from "../level-correction";
import { DEFAULT_PANORAMA_RADIUS } from "../panorama-radius";
import type { PanoBlurRegion } from "./regions";

const RAD = Math.PI / 180;
const STEP = 3 * RAD;
export type BlurShape = Exclude<PanoBlurRegion, { type: "brush" }>;

export function direction(position: HotspotPosition): Vector3 {
  return new Vector3(...panoPositionToXYZ(position));
}

export function blurPosition(ray: Vector3): HotspotPosition {
  return {
    yaw: normalizePanoYaw(Math.atan2(ray.x, -ray.z) / RAD),
    pitch: Math.atan2(ray.y, Math.hypot(ray.x, ray.z)) / RAD,
  };
}

export function sourceBlurPosition(position: HotspotPosition, correction?: PanoLevelCorrection, yawOffset = 0) {
  const source = toSourcePanoPosition(position, correction);
  return { ...source, yaw: normalizePanoYaw(source.yaw - yawOffset) };
}

export function leveledBlurPosition(position: HotspotPosition, correction?: PanoLevelCorrection, yawOffset = 0) {
  return toLeveledPanoPosition({ ...position, yaw: normalizePanoYaw(position.yaw + yawOffset) }, correction);
}

export function blurBasis(center: HotspotPosition, rotation = 0) {
  const axis = direction(center);
  const bearing = center.yaw * RAD;
  const east = new Vector3(Math.cos(bearing), 0, Math.sin(bearing));
  const north = east.clone().cross(axis);
  const angle = rotation * RAD;
  return {
    axis,
    right: east.clone().multiplyScalar(Math.cos(angle)).addScaledVector(north, -Math.sin(angle)),
    up: north.multiplyScalar(Math.cos(angle)).addScaledVector(east, Math.sin(angle)),
  };
}

export function shapeRay(shape: BlurShape, x: number, y: number) {
  const { axis, right, up } = blurBasis(shape.center, shape.rotation);
  return axis.addScaledVector(right, x * Math.tan(shape.width * RAD / 2))
    .addScaledVector(up, y * Math.tan(shape.height * RAD / 2)).normalize();
}

function circleRay(axis: Vector3, across: Vector3, along: Vector3, angle: number, radius: number) {
  return axis.clone().multiplyScalar(Math.cos(radius))
    .addScaledVector(across, Math.sin(radius) * Math.cos(angle))
    .addScaledVector(along, Math.sin(radius) * Math.sin(angle));
}

function circleSteps(radius: number) {
  return Math.max(32, Math.ceil(2 * Math.PI * Math.sin(radius) / STEP));
}

export function blurOutline(region: PanoBlurRegion): Vector3[][] {
  if (region.type === "brush") {
    // The centerline and brush tip keep the edit overlay readable on long strokes.
    const tip = region.path[region.path.length - 1]!;
    const { axis, right, up } = blurBasis(tip);
    const count = circleSteps(region.radius * RAD);
    return [region.path.map(direction), Array.from({ length: count + 1 }, (_, index) =>
      circleRay(axis, right, up, index * 2 * Math.PI / count, region.radius * RAD))];
  }
  if (region.type === "rectangle") {
    const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
    return [corners.map(([x, y]) => shapeRay(region, x, y))];
  }
  const count = circleSteps(Math.max(region.width, region.height) * RAD / 2);
  return [Array.from({ length: count + 1 }, (_, index) => {
    const t = index * 2 * Math.PI / count;
    return shapeRay(region, Math.cos(t), Math.sin(t));
  })];
}

const cubeAxes = [
  new Vector3(1, 0, 0), new Vector3(-1, 0, 0),
  new Vector3(0, 1, 0), new Vector3(0, -1, 0),
  new Vector3(0, 0, 1), new Vector3(0, 0, -1),
];
const cubeFaces = cubeAxes.map((axis) => ({
  axis, planes: cubeAxes.filter((side) => axis.dot(side) === 0).map((side) => axis.clone().sub(side)),
}));

function clipFace(vertices: Vector3[], plane: Vector3) {
  const clipped: Vector3[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]!, b = vertices[(i + 1) % vertices.length]!;
    const da = plane.dot(a), db = plane.dot(b);
    if (da >= 0) clipped.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
  }
  return clipped;
}

export function compileBlurGeometry(regions: readonly PanoBlurRegion[], cube: boolean): BufferGeometry {
  const positions: number[] = [];
  const offsets: number[] = [];
  // The image sphere is tessellated and sits slightly inside its nominal radius.
  const radius = DEFAULT_PANORAMA_RADIUS - (cube ? 1 : 4);
  let spread = 0;
  function append(ray: Vector3, scale: number) {
    positions.push(ray.x * scale, ray.y * scale, ray.z * scale);
    offsets.push(spread);
  }
  function triangle(a: Vector3, b: Vector3, c: Vector3) {
    if (!cube) {
      append(a, radius); append(b, radius); append(c, radius);
      return;
    }
    // Cut at the cube-face boundaries so the mask stays on the image surface.
    for (const { axis, planes } of cubeFaces) {
      let points = [a, b, c];
      for (const plane of planes) {
        points = clipFace(points, plane);
        if (points.length < 3) break;
      }
      for (let i = 1; i < points.length - 1; i++) {
        for (const point of [points[0]!, points[i]!, points[i + 1]!]) append(point, radius / axis.dot(point));
      }
    }
  }
  function grid(rows: number, columns: number, point: (column: number, row: number) => Vector3) {
    let previous = Array.from({ length: columns + 1 }, (_, column) => point(column / columns, 0));
    for (let row = 1; row <= rows; row++) {
      const current = Array.from({ length: columns + 1 }, (_, column) => point(column / columns, row / rows));
      for (let column = 0; column < columns; column++) {
        const a = previous[column]!, b = previous[column + 1]!;
        const c = current[column]!, d = current[column + 1]!;
        triangle(a, b, c); triangle(b, d, c);
      }
      previous = current;
    }
  }

  for (const region of regions) {
    const extent = region.type === "brush" ? region.radius : Math.min(region.width, region.height) / 2;
    const strength = { low: 0.35, medium: 0.75, high: 1.4 }[region.strength];
    spread = Math.tan(Math.min(20, extent * strength) * RAD);
    if (region.type !== "brush") {
      const { width, height } = region;
      const basis = blurBasis(region.center, region.rotation);
      const xScale = Math.tan(width * RAD / 2), yScale = Math.tan(height * RAD / 2);
      const ray = (x: number, y: number) => basis.axis.clone()
        .addScaledVector(basis.right, x * xScale).addScaledVector(basis.up, y * yScale).normalize();
      if (region.type === "rectangle") {
        grid(Math.ceil(height * RAD / STEP), Math.ceil(width * RAD / STEP), (x, y) => ray(2 * x - 1, 2 * y - 1));
      } else {
        grid(Math.ceil(Math.max(width, height) * RAD / (2 * STEP)), circleSteps(Math.max(width, height) * RAD / 2),
          (u, v) => ray(Math.cos(2 * Math.PI * u) * v, Math.sin(2 * Math.PI * u) * v));
      }
      continue;
    }
    const r = region.radius * RAD;
    const rows = Math.ceil(r / STEP);
    const steps = circleSteps(r);
    const path = region.path.map(direction);
    for (let index = 0; index < path.length; index++) {
      const a = path[index]!;
      const b = path[index + 1];
      const { right, up } = blurBasis(region.path[index]!);
      grid(rows, steps, (u, v) => circleRay(a, right, up, u * 2 * Math.PI, v * r));
      if (!b) continue;
      const cross = a.clone().cross(b);
      const distance = a.angleTo(b);
      if (distance < 1e-8) continue;
      // Opposite points have more than one shortest arc. Use the starting bearing.
      if (cross.lengthSq() < 1e-16) cross.copy(a).cross(right);
      const normal = cross.normalize();
      const tangent = normal.clone().cross(a);
      grid(Math.ceil(distance / STEP), rows * 2, (u, v) => {
        const t = v * distance;
        const lateral = (2 * u - 1) * r;
        return a.clone().multiplyScalar(Math.cos(t)).addScaledVector(tangent, Math.sin(t))
          .multiplyScalar(Math.cos(lateral)).addScaledVector(normal, Math.sin(lateral));
      });
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("blurSpread", new Float32BufferAttribute(offsets, 1));
  return geometry;
}

function brushContains(region: Extract<PanoBlurRegion, { type: "brush" }>, ray: Vector3) {
  const threshold = Math.cos(region.radius * RAD);
  let previous: Vector3 | undefined;
  for (const position of region.path) {
    const point = direction(position);
    if (ray.dot(point) >= threshold) return true;
    if (previous) {
      const normal = previous.clone().cross(point);
      if (normal.lengthSq() < 1e-16 && previous.dot(point) < 0) {
        normal.copy(previous).cross(blurBasis(blurPosition(previous)).right);
      }
      if (normal.lengthSq() > 1e-16) {
        normal.normalize();
        const closest = ray.clone().addScaledVector(normal, -ray.dot(normal)).normalize();
        if (ray.dot(closest) >= threshold &&
            previous.clone().cross(closest).dot(normal) >= 0 &&
            closest.clone().cross(point).dot(normal) >= 0) return true;
      }
    }
    previous = point;
  }
  return false;
}

export function blurRegionAt(regions: readonly PanoBlurRegion[], position: HotspotPosition) {
  const ray = direction(position);
  const priority = { low: 0, medium: 1, high: 2 };
  let hit: PanoBlurRegion | undefined;
  for (const region of regions) {
    if (hit && priority[hit.strength] > priority[region.strength]) continue;
    if (region.type === "brush") {
      if (brushContains(region, ray)) hit = region;
      continue;
    }
    const { axis, right, up } = blurBasis(region.center, region.rotation);
    const depth = axis.dot(ray);
    if (depth <= 0) continue;
    const x = right.dot(ray) / (depth * Math.tan(region.width * RAD / 2));
    const y = up.dot(ray) / (depth * Math.tan(region.height * RAD / 2));
    const inside = region.type === "ellipse" ? x * x + y * y <= 1 : Math.max(Math.abs(x), Math.abs(y)) <= 1;
    if (inside) hit = region;
  }
  return hit;
}
