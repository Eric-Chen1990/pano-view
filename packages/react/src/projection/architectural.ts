import { Euler, MathUtils, PerspectiveCamera } from "three";
import { architecturalCamera } from "../../../../shared/view-projection";

const EULER = new Euler();

/** Point a level camera through the logical view and shift its frustum vertically. */
export function applyArchitecturalProjection(
  camera: PerspectiveCamera,
  view: { yaw: number; pitch: number; fov: number },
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
