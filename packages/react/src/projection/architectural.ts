import { Euler, MathUtils, PerspectiveCamera } from "three";
import { architecturalCamera } from "../../../../shared/view-projection";

const EULER = new Euler();

type ProjectionView = { yaw: number; pitch: number; fov: number };

/** Point the camera directly at the logical view and rebuild its perspective matrix. */
export function applyPerspectiveProjection(
  camera: PerspectiveCamera,
  view: ProjectionView,
  roll: number,
): void {
  EULER.set(
    MathUtils.degToRad(view.pitch),
    MathUtils.degToRad(-view.yaw),
    MathUtils.degToRad(roll),
    "YXZ",
  );
  camera.quaternion.setFromEuler(EULER);
  if (camera.fov !== view.fov) camera.fov = view.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** Apply the active flat projection, including a zero-strength return to perspective. */
export function commitViewProjection(
  camera: PerspectiveCamera,
  view: ProjectionView,
  roll: number,
  architectural: number,
): void {
  if (architectural > 0) applyArchitecturalProjection(camera, view, roll, architectural);
  else applyPerspectiveProjection(camera, view, roll);
}

/** Point a level camera through the logical view and shift its frustum vertically. */
export function applyArchitecturalProjection(
  camera: PerspectiveCamera,
  view: ProjectionView,
  roll: number,
  strength: number,
): void {
  const { cameraPitch, projectionOffsetY } = architecturalCamera(view.pitch, view.fov, strength);
  EULER.set(
    MathUtils.degToRad(cameraPitch),
    MathUtils.degToRad(-view.yaw),
    MathUtils.degToRad(roll),
    "YXZ",
  );
  camera.quaternion.setFromEuler(EULER);
  if (camera.fov !== view.fov) camera.fov = view.fov;
  camera.updateProjectionMatrix();
  if (projectionOffsetY !== 0) {
    camera.projectionMatrix.elements[9] = projectionOffsetY;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  camera.updateMatrixWorld();
}
