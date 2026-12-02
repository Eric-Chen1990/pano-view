import { Matrix4, Raycaster, Sphere, Vector2, Vector3, Vector4, type PerspectiveCamera } from "three";
import { DEFAULT_PANORAMA_RADIUS } from "../panorama-radius";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type DrawingTool = "pen" | "arrow" | "rectangle" | "circle";
export type StrokeStyle = { color: string; width: number; opacity: number };
type ArrowDrawing = {
  points: [Point, Point];
  size: Size;
  camera: PerspectiveCamera;
};

export type StrokeAnnotation = StrokeStyle & {
  kind: "stroke";
  id: number;
  paths: Vector3[][];
  arrow?: ArrowDrawing;
};

export type AnnotationTextStyle = { fontSize: number; color: string; opacity: number };
export type TextAnnotation = { kind: "text"; id: number; text: string; anchor: Vector3; style: AnnotationTextStyle; width?: number };
export type Annotation = StrokeAnnotation | TextAnnotation;

export function drawingPaths(tool: DrawingTool, points: Point[], width: number): Point[][] {
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);

  switch (tool) {
    case "pen":
      return [points];
    case "rectangle":
      return [[start, { x: end.x, y: start.y }, end, { x: start.x, y: end.y }, start]];
    case "circle": {
      const count = Math.min(256, Math.max(24, Math.ceil(Math.PI * length / 4)));
      return [Array.from({ length: count + 1 }, (_, index) => {
        const angle = index / count * 2 * Math.PI;
        return { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length };
      })];
    }
    case "arrow": {
      if (length < 1) return [[start, end]];
      const head = Math.min(length * 0.45, Math.max(12, width * 3));
      const x = dx / length * head;
      const y = dy / length * head;
      return [[start, end], [
        { x: end.x - x - y * 0.55, y: end.y - y + x * 0.55 },
        end,
        { x: end.x - x + y * 0.55, y: end.y - y - x * 0.55 },
      ]];
    }
  }
}

function createAnchor(size: Size, camera: PerspectiveCamera) {
  const sphere = new Sphere(new Vector3(), DEFAULT_PANORAMA_RADIUS);
  const ray = new Raycaster();
  const ndc = new Vector2();

  return ({ x, y }: Point) => {
    ndc.set(x / size.width * 2 - 1, 1 - y / size.height * 2);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectSphere(sphere, new Vector3()) ?? ray.ray.at(DEFAULT_PANORAMA_RADIUS, new Vector3());
  };
}

export function anchorPoint(point: Point, size: Size, camera: PerspectiveCamera): Vector3 {
  return createAnchor(size, camera)(point);
}

export function anchorPaths(paths: Point[][], size: Size, camera: PerspectiveCamera): Vector3[][] {
  const anchor = createAnchor(size, camera);
  return paths.map((path) => path.map(anchor));
}

export function projectAnchor(anchor: Vector3, camera: PerspectiveCamera, size: Size, clip = new Vector4()): Point | null {
  if (size.width <= 0 || size.height <= 0) return null;
  clip.set(anchor.x, anchor.y, anchor.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  const { x, y, w } = clip;
  if (w <= 1e-4 || Math.abs(x / w) > 1 + 1e-8 || Math.abs(y / w) > 1 + 1e-8) return null;
  return clampPoint({ x: (x / w + 1) * size.width / 2, y: (1 - y / w) * size.height / 2 }, size);
}

export function createAnnotation(
  tool: DrawingTool,
  points: Point[],
  size: Size,
  camera: PerspectiveCamera,
  style: StrokeStyle,
): Omit<StrokeAnnotation, "id"> {
  const paths = anchorPaths(drawingPaths(tool, points, style.width), size, camera);
  if (tool !== "arrow") return { ...style, kind: "stroke", paths };
  // Rebuild the head in the original drawing view so the arrow stays attached to the panorama.
  return { ...style, kind: "stroke", paths, arrow: { points: [points[0]!, points[points.length - 1]!], size, camera } };
}

export function annotationPaths(mark: StrokeAnnotation, width: number): Vector3[][] {
  if (!mark.arrow || width === mark.width) return mark.paths;
  const { points, size, camera } = mark.arrow;
  const [, head] = drawingPaths("arrow", points, width);
  if (!head) return mark.paths;
  const [anchoredHead] = anchorPaths([head], size, camera);
  return [mark.paths[0]!, anchoredHead!];
}

function clipDistances(point: Vector4) {
  return [
    point.w - 1e-4,
    point.w + point.x, point.w - point.x,
    point.w + point.y, point.w - point.y,
  ];
}

/** Clip before perspective division so segments crossing the horizon never wrap across the viewport. */
function clipSegment(from: Vector4, to: Vector4): [number, number] | null {
  let start = 0;
  let end = 1;
  const fromDistances = clipDistances(from);
  const toDistances = clipDistances(to);
  for (let i = 0; i < fromDistances.length; i++) {
    const a = fromDistances[i]!;
    const b = toDistances[i]!;
    if (a < 0 && b < 0) return null;
    if (a < 0) start = Math.max(start, a / (a - b));
    else if (b < 0) end = Math.min(end, a / (a - b));
    if (start > end) return null;
  }
  return [start, end];
}

export function projectPaths(
  paths: Vector3[][],
  camera: PerspectiveCamera,
  size: Size,
): Point[][] {
  const projected: Point[][] = [];
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const from = new Vector4();
  const to = new Vector4();
  const at = (fraction: number) => {
    const w = from.w + (to.w - from.w) * fraction;
    const x = from.x + (to.x - from.x) * fraction;
    const y = from.y + (to.y - from.y) * fraction;
    return { x: (x / w + 1) * size.width / 2, y: (1 - y / w) * size.height / 2 };
  };
  for (const path of paths) {
    let visiblePath: Point[] | undefined;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!;
      const b = path[i]!;
      from.set(a.x, a.y, a.z, 1).applyMatrix4(matrix);
      to.set(b.x, b.y, b.z, 1).applyMatrix4(matrix);
      const clip = clipSegment(from, to);
      if (!clip) {
        visiblePath = undefined;
        continue;
      }
      if (!visiblePath || clip[0] > 0) {
        visiblePath = [at(clip[0])];
        projected.push(visiblePath);
      }
      visiblePath.push(at(clip[1]));
      if (clip[1] < 1) visiblePath = undefined;
    }
  }
  return projected;
}

export function hitsPaths(point: Point, paths: Point[][], tolerance: number): boolean {
  return paths.some((path) => path.some((a, index) => {
    const b = path[index + 1];
    if (!b) return false;
    const x = b.x - a.x;
    const y = b.y - a.y;
    const squaredLength = x * x + y * y;
    const fraction = squaredLength === 0 ? 0 : Math.max(0, Math.min(1,
      ((point.x - a.x) * x + (point.y - a.y) * y) / squaredLength,
    ));
    return Math.hypot(point.x - a.x - x * fraction, point.y - a.y - y * fraction) <= tolerance;
  }));
}

export function clampPoint(point: Point, size: Size): Point {
  return {
    x: Math.max(0, Math.min(size.width, point.x)),
    y: Math.max(0, Math.min(size.height, point.y)),
  };
}
