import { useFrame, useThree } from "@react-three/fiber";
import { useXR, XROrigin } from "@react-three/xr";
import { useEffect, useRef } from "react";
import { Group, Matrix4, Quaternion } from "three";
import type { XRAudioPose } from "../audio/xr-audio-pose";
import { createTileEye, createWebVRHotspotView, setWebVRHotspotProjection, type WebVRHotspotView } from "./stereo-view";

export const createWebXRHeadView = createWebVRHotspotView;

/**
 * Keeps the WebXR eye midpoint at the panorama origin. Positional tracking
 * would otherwise move the camera away from the center of a monoscopic sphere.
 */
export function PanoramaXROrigin({ headView, audioPose }: {
  headView: WebVRHotspotView;
  audioPose: XRAudioPose;
}) {
  const originRef = useRef<Group>(null);
  const originRotation = useRef(new Quaternion());
  const projections = useRef<Matrix4[]>([]);
  const viewSession = useRef<XRSession | null>(null);
  const audioSpace = useRef<XRReferenceSpace | null>(null);
  const session = useXR((state) => state.session);
  const gl = useThree((state) => state.gl);

  useEffect(() => () => {
    audioSpace.current?.removeEventListener("reset", audioPose.recenter);
    audioSpace.current = null;
    audioPose.valid = false;
    audioPose.recenter();
  }, [audioPose]);

  useFrame(({ camera: renderCamera }, _, frame) => {
    const currentSession = gl.xr.isPresenting ? session ?? null : null;
    if (viewSession.current !== currentSession) {
      viewSession.current = currentSession;
      headView.projectionScaleY = null;
      headView.poseValid = false;
      headView.tileEyes.length = 0;
      audioPose.valid = false;
      audioPose.recenter();
    }
    const referenceSpace = currentSession ? gl.xr.getReferenceSpace() : null;
    if (audioSpace.current !== referenceSpace) {
      audioSpace.current?.removeEventListener("reset", audioPose.recenter);
      audioSpace.current = referenceSpace;
      referenceSpace?.addEventListener("reset", audioPose.recenter);
      audioPose.valid = false;
      audioPose.recenter();
    }
    const origin = originRef.current;
    if (!currentSession || !origin) {
      return;
    }
    const pose = frame && referenceSpace ? frame.getViewerPose(referenceSpace) : null;
    if (!pose) {
      // Keep the last valid eyes so tile LOD does not fall back to the desktop camera.
      headView.poseValid = false;
      return;
    }
    // XR poses are local to the reference space, independent of the prior origin.
    const { x, y, z } = pose.transform.position;
    origin.position.set(-x, -y, -z);
    origin.updateMatrixWorld();
    const rotation = origin.getWorldQuaternion(originRotation.current);
    audioPose.update(pose.transform, rotation, pose.emulatedPosition);

    const matrices = projections.current;
    for (let i = 0; i < pose.views.length; i++) {
      (matrices[i] ??= new Matrix4()).fromArray(pose.views[i]!.projectionMatrix);
    }
    matrices.length = pose.views.length;
    if (!setWebVRHotspotProjection(headView, renderCamera, matrices)) {
      headView.poseValid = false;
      headView.tileEyes.length = 0;
      return;
    }
    headView.poseValid = true;
    // Three updates the real XR eye viewports before invoking the frame callback.
    const eyes = gl.xr.getCamera().cameras;
    headView.renderHeight = eyes.reduce(
      (height, eye) => Math.max(height, eye.viewport?.w ?? 0), 0,
    );
    headView.tileEyes.length = pose.views.length;
    for (let i = 0; i < pose.views.length; i++) {
      const view = pose.views[i]!;
      const eye = headView.tileEyes[i] ??= createTileEye();
      eye.projection.copy(matrices[i]!);
      eye.world.fromArray(view.transform.matrix).premultiply(origin.matrixWorld);
      eye.width = eyes[i]?.viewport?.z ?? 0;
      eye.height = eyes[i]?.viewport?.w ?? 0;
    }

    const { camera } = headView;
    const orientation = pose.transform.orientation;
    camera.position.set(x, y, z).applyMatrix4(origin.matrixWorld);
    camera.quaternion
      .set(orientation.x, orientation.y, orientation.z, orientation.w)
      .premultiply(rotation);
    camera.updateMatrixWorld();
  }, -100);

  return <XROrigin ref={originRef} />;
}
