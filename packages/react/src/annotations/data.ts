import { PerspectiveCamera, Vector3 } from "three";
import type { Annotation, AnnotationTextStyle, Point, Size, StrokeStyle } from "./geometry";

type Position = [x: number, y: number, z: number];

export type PanoAnnotationData =
  | (StrokeStyle & {
      kind: "stroke";
      id: number;
      paths: Position[][];
      arrow?: {
        points: [Point, Point];
        size: Size;
        worldMatrix: number[];
        projectionMatrix: number[];
      };
    })
  | {
      kind: "text";
      id: number;
      text: string;
      anchor: Position;
      style: AnnotationTextStyle;
      width?: number;
    };

function position({ x, y, z }: Vector3): Position {
  return [Number(x.toFixed(5)), Number(y.toFixed(5)), Number(z.toFixed(5))];
}

export function encodeAnnotations(marks: readonly Annotation[]): readonly PanoAnnotationData[] {
  return marks.map((mark) => {
    if (mark.kind === "text") return { ...mark, anchor: position(mark.anchor) };
    const { paths, arrow, ...style } = mark;
    return {
      ...style,
      paths: paths.map((path) => path.map(position)),
      ...(arrow && {
        arrow: {
          points: arrow.points,
          size: arrow.size,
          worldMatrix: arrow.camera.matrixWorld.toArray(),
          projectionMatrix: arrow.camera.projectionMatrix.toArray(),
        },
      }),
    };
  });
}

export function decodeAnnotations(marks: readonly PanoAnnotationData[]): readonly Annotation[] {
  return marks.map((mark) => {
    if (mark.kind === "text") return { ...mark, anchor: new Vector3(...mark.anchor) };
    const { paths, arrow, ...style } = mark;
    const camera = arrow && new PerspectiveCamera();
    if (camera && arrow) {
      camera.matrixWorld.fromArray(arrow.worldMatrix);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      camera.projectionMatrix.fromArray(arrow.projectionMatrix);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    return {
      ...style,
      paths: paths.map((path) => path.map((point) => new Vector3(...point))),
      ...(arrow && camera && { arrow: { points: arrow.points, size: arrow.size, camera } }),
    };
  });
}

/** A saved snapshot can round-trip through storage that reorders object properties. */
export function equalAnnotationData(a: readonly PanoAnnotationData[], b: readonly PanoAnnotationData[]): boolean {
  if (a.length !== b.length) return false;
  const stringify = (data: readonly PanoAnnotationData[]) => JSON.stringify(data, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const object = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(object).sort().map((key) => [key, object[key]]));
  });
  return stringify(a) === stringify(b);
}
