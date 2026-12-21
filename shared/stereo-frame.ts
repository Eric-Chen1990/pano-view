/** Packed stereo equirectangular frame. `firstEye` is the left half or the top half. */
export type StereoFrame = {
  packing: "sbs" | "tb";
  firstEye: "left" | "right";
};

export type StereoEye = 0 | 1;

export function parseStereoFrame(value: unknown): StereoFrame | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("stereo: expected packing and firstEye");
  const record = value as Record<string, unknown>;
  if (record.packing !== "sbs" && record.packing !== "tb")
    throw new Error("stereo.packing: expected sbs or tb");
  if (record.firstEye !== "left" && record.firstEye !== "right")
    throw new Error("stereo.firstEye: expected left or right");
  return { packing: record.packing, firstEye: record.firstEye };
}

export function stereoEyeIndex(cameraEye: unknown, presentingEyes: readonly unknown[] | undefined, previewEye: StereoEye): StereoEye {
  if (cameraEye === 0 || cameraEye === 1) return cameraEye;
  const index = presentingEyes?.indexOf(cameraEye) ?? -1;
  if (index === 0 || index === 1) return index;
  return previewEye;
}

/**
 * Equirectangular sampling transform. Horizontal coordinates stay mirrored,
 * matching a full panorama's `repeat.x = -1`.
 */
export function equirectStereoTransform(frame: StereoFrame | undefined, eye: StereoEye) {
  if (!frame) return { offsetX: 1, offsetY: 0, repeatX: -1, repeatY: 1 };
  const first = frame.firstEye === "left" ? eye === 0 : eye === 1;
  if (frame.packing === "sbs") {
    const start = first ? 0 : 0.5;
    return { offsetX: start + 0.5, offsetY: 0, repeatX: -0.5, repeatY: 1 };
  }
  const start = first ? 0.5 : 0;
  return { offsetX: 1, offsetY: start, repeatX: -1, repeatY: 0.5 };
}

/**
 * Sphere-tile UVs already run left to right. Keep that orientation and only
 * crop packed stereo eyes. A missing frame restores the identity transform.
 */
export function sphereTileStereoTransform(frame: StereoFrame | undefined, eye: StereoEye) {
  if (!frame) return { offsetX: 0, offsetY: 0, repeatX: 1, repeatY: 1 };
  const first = frame.firstEye === "left" ? eye === 0 : eye === 1;
  if (frame.packing === "sbs") {
    const start = first ? 0 : 0.5;
    return { offsetX: start, offsetY: 0, repeatX: 0.5, repeatY: 1 };
  }
  const start = first ? 0.5 : 0;
  return { offsetX: 0, offsetY: start, repeatX: 1, repeatY: 0.5 };
}
