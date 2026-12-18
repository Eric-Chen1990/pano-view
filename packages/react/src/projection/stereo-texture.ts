import type { WebGLRenderer } from "three";
import type { Texture } from "three";
import { equirectStereoTransform, stereoEyeIndex, type StereoEye, type StereoFrame } from "../../../../shared/stereo-frame";

export function applyEquirectStereo(
  texture: Texture,
  frame: StereoFrame | undefined,
  eye: StereoEye,
): void {
  const transform = equirectStereoTransform(frame, eye);
  texture.offset.set(transform.offsetX, transform.offsetY);
  texture.repeat.set(transform.repeatX, transform.repeatY);
  texture.updateMatrix();
}

export function stereoEyeFromRender(
  renderer: WebGLRenderer,
  camera: { userData?: Record<string, unknown> },
  previewEye: StereoEye,
): StereoEye {
  const tagged = camera.userData?.panoStereoEye;
  const xr = renderer.xr;
  const presented = xr?.isPresenting ? xr.getCamera() : undefined;
  const cameras = presented && "cameras" in presented ? presented.cameras as readonly unknown[] : undefined;
  return stereoEyeIndex(tagged, cameras, previewEye);
}
