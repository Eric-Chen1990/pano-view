import { Raycaster, Vector2, type PerspectiveCamera } from "three";
import type { Point, Size } from "../annotations/geometry";
import { normalizePanoYaw } from "../hotspot/position-math";
import { blurBasis, blurPosition, direction, sourceBlurPosition } from "./geometry";
import type { PanoBlurRegion, PanoBlurStrength } from "./regions";
import type { PanoLevelCorrection } from "../level-correction";

export type BlurTool = "rectangle" | "ellipse" | "brush";
export type BlurGesture = {
  id: string;
  start: Point;
  current: Point;
  tool: BlurTool;
  circle: boolean;
  path: { yaw: number; pitch: number }[];
};

export function makeBlurGesture(
  point: Point, size: Size, camera: PerspectiveCamera, correction?: PanoLevelCorrection, yawOffset?: number,
) {
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(point.x / size.width * 2 - 1, 1 - point.y / size.height * 2), camera);
  return sourceBlurPosition(blurPosition(raycaster.ray.direction), correction, yawOffset);
}

export function blurGestureRegion(
  gesture: BlurGesture, strength: PanoBlurStrength, radius: number,
  at: (point: Point) => ReturnType<typeof makeBlurGesture>,
): PanoBlurRegion | null {
  const { id, start, current, tool, circle, path } = gesture;
  if (tool === "brush") return { id, type: "brush", strength, radius, path: [...path] };
  let dx = current.x - start.x, dy = current.y - start.y;
  if (circle && tool === "ellipse") {
    const edge = Math.min(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx) * edge;
    dy = Math.sign(dy) * edge;
  }
  if (Math.abs(dx) < 3 || Math.abs(dy) < 3) return null;
  const x = start.x + dx / 2, y = start.y + dy / 2;
  const center = at({ x, y });
  const { axis, right, up } = blurBasis(center);
  const east = direction(at({ x: x + Math.abs(dx) / 2, y }));
  const south = direction(at({ x, y: y + Math.abs(dy) / 2 }));
  const rotation = normalizePanoYaw(Math.atan2(-east.dot(up), east.dot(right)) * 180 / Math.PI);
  const width = Math.min(179, axis.angleTo(east) * 360 / Math.PI);
  const height = circle && tool === "ellipse" ? width : Math.min(179, axis.angleTo(south) * 360 / Math.PI);
  if (width <= 0 || height <= 0) return null;
  return { id, type: tool, strength, center, width, height, rotation };
}
