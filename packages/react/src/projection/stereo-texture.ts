import type { WebGLRenderer } from "three";
import type { Texture } from "three";
import {
  equirectStereoTransform,
  sphereTileStereoTransform,
  stereoEyeIndex,
  type StereoEye,
  type StereoFrame,
} from "../../../../shared/stereo-frame";

function applyTextureTransform(
  texture: Texture,
  transform: { offsetX: number; offsetY: number; repeatX: number; repeatY: number },
): void {
  if (
    texture.offset.x === transform.offsetX &&
    texture.offset.y === transform.offsetY &&
    texture.repeat.x === transform.repeatX &&
    texture.repeat.y === transform.repeatY
  ) {
    return;
  }
  texture.offset.set(transform.offsetX, transform.offsetY);
  texture.repeat.set(transform.repeatX, transform.repeatY);
  texture.updateMatrix();
}

export function applyEquirectStereo(
  texture: Texture,
  frame: StereoFrame | undefined,
  eye: StereoEye,
): void {
  applyTextureTransform(texture, equirectStereoTransform(frame, eye));
}

export function applySphereTileStereo(
  texture: Texture,
  frame: StereoFrame | undefined,
  eye: StereoEye,
): void {
  applyTextureTransform(texture, sphereTileStereoTransform(frame, eye));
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
