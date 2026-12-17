/**
 * R3F `useFrame` priority for hotspot projection that depends on the committed
 * panorama camera. Must run after `PanoramaViewRuntime` (0 in ordinary mode,
 * -0.9 with fallback stereo) and before `WebGPUFrame` (1).
 */
export function hotspotProjectionFramePriority(
  vrMode: string | null | undefined,
): number {
  if (vrMode === "webxr") return -75;
  if (vrMode) return -0.5;
  return 0.5;
}
