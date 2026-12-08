import assert from "node:assert/strict";
import test from "node:test";
import { decodeAnnotations, encodeAnnotations, equalAnnotationData, type PanoAnnotationData } from "../src/annotations/data";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { anchorPaths, anchorPoint, annotationPaths, createAnnotation, drawingPaths, hitsPaths, projectAnchor, projectPaths } from "../src/annotations/geometry";

const size = { width: 800, height: 450 };

function cameraAt(yaw: number, fov = 75, roll = 0) {
  const camera = new PerspectiveCamera(fov, size.width / size.height, 0.1, 2000);
  camera.position.z = 0.01;
  camera.rotation.set(0.2, MathUtils.degToRad(yaw), roll, "YXZ");
  camera.updateMatrixWorld();
  return camera;
}

test("annotations round-trip through the actual camera, including roll and the yaw seam", () => {
  const source = cameraAt(179, 80, 0.27);
  const points = [{ x: 180, y: 120 }, { x: 610, y: 350 }];
  const box = drawingPaths("rectangle", points, 4);
  const world = anchorPaths(box, size, source);
  const restored = projectPaths(world, source, size);
  for (const [i, point] of box[0]!.entries()) {
    assert.ok(Math.hypot(restored[0]![i]!.x - point.x, restored[0]![i]!.y - point.y) < 1e-6);
  }

  const moved = projectPaths(world, cameraAt(-179, 55, 0.27), size);
  assert.ok(moved.length > 0);
  assert.ok(moved[0]![0]!.x < restored[0]![0]!.x);
  assert.deepEqual(projectPaths(world, cameraAt(-1), size), []);
  assert.deepEqual(projectPaths(world, source, size), restored);
});

test("clipping hides behind-camera paths and preserves visible parts for selection", () => {
  const camera = new PerspectiveCamera(90, size.width / size.height, 0.1, 2000);
  camera.updateMatrixWorld();
  const paths = [[
    new Vector3(-500, 0, 500),
    new Vector3(0, 0, -100),
    new Vector3(500, 0, -100),
  ]];
  const visible = projectPaths(paths, camera, size);
  assert.equal(visible.length, 1);
  assert.ok(Math.abs(visible[0]![0]!.x) < 1e-6);
  assert.ok(Math.abs(visible[0]!.at(-1)!.x - size.width) < 1e-6);
  assert.ok(hitsPaths({ x: 420, y: 228 }, visible, 4));
  assert.ok(!hitsPaths({ x: 420, y: 240 }, visible, 4));
});

test("a text anchor tracks the viewport through zoom and the yaw seam and hides outside the view", () => {
  const point = { x: 530, y: 260 };
  const source = cameraAt(179, 80, 0.27);
  const anchor = anchorPoint(point, size, source);
  const original = projectAnchor(anchor, source, size)!;
  assert.ok(Math.hypot(original.x - point.x, original.y - point.y) < 1e-6);
  const seam = projectAnchor(anchor, cameraAt(-179, 80, 0.27), size)!;
  assert.ok(Math.abs(seam.x - original.x) < 40);
  const zoomed = projectAnchor(anchor, cameraAt(-179, 45, 0.27), size)!;
  assert.ok(Math.abs(zoomed.x - size.width / 2) > Math.abs(seam.x - size.width / 2));
  assert.equal(projectAnchor(anchor, cameraAt(-179, 10, 0.27), size), null);
  assert.equal(projectAnchor(anchor, cameraAt(-1), size), null);
  const edge = projectAnchor(anchorPoint({ x: 0, y: size.height }, size, source), source, size)!;
  assert.ok(Math.hypot(edge.x, edge.y - size.height) < 1e-6);
});

test("circle uses the drag origin as center and the arrowhead meets the drag end", () => {
  const start = { x: 100, y: 80 };
  const end = { x: 130, y: 120 };
  const circle = drawingPaths("circle", [start, end], 4)[0]!;
  for (const point of circle) assert.ok(Math.abs(Math.hypot(point.x - start.x, point.y - start.y) - 50) < 1e-6);
  const arrow = drawingPaths("arrow", [start, end], 4);
  assert.equal(arrow[0]![1], end);
  assert.equal(arrow[1]![1], end);
});


test("editing arrow width resizes its head like drawing a new arrow and preserves the shaft anchors", () => {
  const camera = cameraAt(179, 80, 0.27);
  const points = [{ x: 180, y: 120 }, { x: 610, y: 350 }];
  const style = { color: "#fff", width: 2, opacity: 1 };
  const thin = { ...createAnnotation("arrow", points, size, camera, style), id: 1 };
  const thick = createAnnotation("arrow", points, size, camera, { ...style, width: 16 });

  const edited = annotationPaths(thin, 16);
  assert.equal(edited[0], thin.paths[0]);
  assert.notDeepEqual(edited[1], thin.paths[1]);
  assert.deepEqual(edited, thick.paths);

  const editedMark = { ...thin, paths: edited, width: 16 };
  assert.deepEqual(annotationPaths(editedMark, 2), thin.paths);
  assert.equal(annotationPaths(thin, 2), thin.paths);
});

test("classroom snapshots restore text anchoring and allow a reloaded arrow to be restyled", () => {
  const camera = cameraAt(179, 80, 0.27);
  const points = [{ x: 180, y: 120 }, { x: 610, y: 350 }];
  const style = { color: "#cc3322", width: 2, opacity: 0.8 };
  const arrow = { ...createAnnotation("arrow", points, size, camera, style), id: 1 };
  const anchor = anchorPoint(points[1]!, size, camera);
  const snapshot = encodeAnnotations([
    arrow,
    { kind: "text", id: 2, text: "Look here", anchor, style: { color: style.color, opacity: 1, fontSize: 24 }, width: 120 },
  ]);
  const saved: PanoAnnotationData[] = JSON.parse(JSON.stringify(snapshot, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).reverse()) : value
  ));
  assert.ok(equalAnnotationData(snapshot, saved));
  const [restoredArrow, restoredText] = decodeAnnotations(saved);
  assert.equal(restoredArrow?.kind, "stroke");
  assert.equal(restoredText?.kind, "text");
  assert.equal(restoredText.text, "Look here");
  assert.equal(restoredText.width, 120);
  assert.ok(restoredText.anchor.distanceTo(anchor) < 0.00001);

  const edited = annotationPaths(restoredArrow, 16);
  const original = annotationPaths(arrow, 16);
  assert.ok(edited[0]![0]!.distanceTo(original[0]![0]!) < 0.00001);
  assert.ok(edited[1]![0]!.distanceTo(original[1]![0]!) < 0.00001);
});
