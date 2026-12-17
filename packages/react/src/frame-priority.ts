/**
 * Mouse, touch, and gyro callbacks run at -1. Camera and projection callbacks
 * run before drawing. R3F treats any positive priority as a render takeover.
 */
export const PANORAMA_CAMERA_FRAME_PRIORITY = -0.9;
export const STEREO_CAMERA_FRAME_PRIORITY = -0.75;
export const HOTSPOT_CONTENT_FRAME_PRIORITY = -0.25;

export function hotspotProjectionFramePriority(
  vrMode: string | null | undefined,
): number {
  return vrMode === "webxr" ? -75 : -0.5;
}

export function hotspotContentFramePriority(
  vrMode: string | null | undefined,
): number {
  return vrMode === "webxr" ? -70 : HOTSPOT_CONTENT_FRAME_PRIORITY;
}
