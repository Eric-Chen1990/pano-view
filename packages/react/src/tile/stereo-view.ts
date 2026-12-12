import { Frustum, Matrix4, Quaternion, Vector3, type Box3 } from "three";
import type { WebVRHotspotView } from "../webvr/stereo-view";

export type TileFrustum = Pick<Frustum, "intersectsBox">;

export function stereoTileSignature(head: WebVRHotspotView | null) {
  if (!head?.projectionScaleY || !head.tileEyes.length) return "";
  let signature = "stereo";
  for (const { width, height, projection: { elements } } of head.tileEyes) {
    if (!(width > 0 && height > 0 && elements[0]! > 0 && elements[5]! > 0)) return "";
    signature += `:${width}/${height}/${elements[0]}/${elements[5]}/${elements[8]}/${elements[9]}/${elements[10]}/${elements[14]}`;
  }
  return signature;
}

export function createStereoTileView() {
  const eyes = [0, 1].map(() => ({
    visible: new Frustum(), padded: new Frustum(), direction: new Vector3(),
  }));
  const view = new Matrix4();
  const inverseRotation = new Matrix4();
  const projection = new Matrix4();
  const scale = new Matrix4();
  const clip = new Matrix4();
  let count = 0;
  const union = (kind: "visible" | "padded"): TileFrustum => ({
    intersectsBox(bounds: Box3) {
      for (let i = 0; i < count; i++) if (eyes[i]![kind].intersectsBox(bounds)) return true;
      return false;
    },
  });
  const visible = union("visible");
  const padded = union("padded");
  return {
    visible, padded,
    cubeRequired: 0,
    sphereRequired: 0,
    alignment(center: Vector3) {
      let best = -Infinity;
      for (let i = 0; i < count; i++) best = Math.max(best, eyes[i]!.direction.dot(center));
      return best;
    },
    update(head: WebVRHotspotView, rotation: Quaternion | null, padding: number) {
      count = 0;
      this.cubeRequired = this.sphereRequired = 0;
      if (rotation) inverseRotation.makeRotationFromQuaternion(rotation);
      const coordinateSystem = head.camera.coordinateSystem;
      const reversedDepth = head.camera.reversedDepth;
      for (const eye of head.tileEyes) {
        const { width, height } = eye;
        const { elements } = eye.projection;
        const [x, y, shiftX, shiftY] = [elements[0]!, elements[5]!, elements[8]!, elements[9]!];
        const scratch = eyes[count] ??= { visible: new Frustum(), padded: new Frustum(), direction: new Vector3() };
        view.copy(eye.world);
        if (rotation) view.premultiply(inverseRotation);
        scratch.direction.set(0, 0, -1).transformDirection(view);
        view.invert();
        scratch.visible.setFromProjectionMatrix(clip.multiplyMatrices(eye.projection, view), coordinateSystem, reversedDepth);
        const pad = (factor: number) => {
          const angle = Math.atan(1 / factor);
          return 1 / (factor * Math.tan(Math.min(Math.PI * 0.499, angle + padding * Math.PI / 360)));
        };
        scale.makeScale(pad(x), pad(y), 1);
        projection.multiplyMatrices(scale, eye.projection);
        scratch.padded.setFromProjectionMatrix(clip.multiplyMatrices(projection, view), coordinateSystem, reversedDepth);
        const edgeX = (1 + Math.abs(shiftX)) / x;
        const edgeY = (1 + Math.abs(shiftY)) / y;
        const edge = Math.max(edgeX, edgeY);
        const density = Math.max(width * x, height * y);
        this.cubeRequired = Math.max(this.cubeRequired, density * Math.max(1, edge * edge));
        this.sphereRequired = Math.max(this.sphereRequired, density * Math.PI * (1 + edge * edge) / 2);
        count++;
      }
    },
  };
}
