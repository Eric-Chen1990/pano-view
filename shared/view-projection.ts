export type ViewProjectionMode = "perspective" | "architectural" | "fisheye";

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Keep the camera level and shift the frustum so vertical lines stay vertical.
 * The shift fades out toward the zenith and nadir, where a level camera cannot
 * represent the requested view.
 */
export function architecturalCamera(pitch: number, fov: number, strength: number) {
  const applied = clamp01(strength) * (1 - smoothstep(60, 85, Math.abs(pitch)));
  const cameraPitch = pitch * (1 - applied);
  const half = Math.min(89.5, Math.max(0.5, fov / 2));
  const offset = Math.tan(cameraPitch * Math.PI / 180) === 0 && applied === 0
    ? 0
    : Math.tan(pitch * applied * Math.PI / 180) / Math.tan(half * Math.PI / 180);
  return { cameraPitch, projectionOffsetY: Number.isFinite(offset) ? offset : 0, applied };
}

export function fisheyeAngle(radius: number, fov: number, strength: number): number {
  const half = Math.min(179, Math.max(1, fov)) * Math.PI / 360;
  const perspective = Math.atan(Math.max(0, radius) * Math.tan(half));
  const fisheye = 2 * Math.atan(Math.max(0, radius) * Math.tan(half / 2));
  return perspective + (fisheye - perspective) * clamp01(strength);
}

/** Camera-space ray for an NDC point. -Z is the view center. */
export function fisheyeDirection(ndcX: number, ndcY: number, aspect: number, fov: number, strength: number) {
  const x = ndcX * Math.max(aspect, 0.01);
  const y = ndcY;
  const radius = Math.hypot(x, y);
  const angle = fisheyeAngle(radius, fov, strength);
  const scale = radius < 1e-8 ? 0 : Math.sin(angle) / radius;
  return { x: x * scale, y: y * scale, z: -Math.cos(angle) };
}

/** Inverse of `fisheyeDirection`. Returns null when the direction is outside the lens. */
export function fisheyeNdc(
  direction: { x: number; y: number; z: number },
  aspect: number,
  fov: number,
  strength: number,
): { x: number; y: number } | null {
  const lateral = Math.hypot(direction.x, direction.y);
  const angle = Math.atan2(lateral, -direction.z);
  if (!Number.isFinite(angle) || angle < 0) return null;
  let low = 0;
  let high = Math.max(aspect, 1) * 8;
  if (fisheyeAngle(high, fov, strength) < angle) return null;
  for (let step = 0; step < 28; step += 1) {
    const middle = (low + high) / 2;
    if (fisheyeAngle(middle, fov, strength) < angle) low = middle;
    else high = middle;
  }
  const radius = (low + high) / 2;
  const scale = lateral < 1e-8 ? 0 : radius / lateral;
  return { x: direction.x * scale / Math.max(aspect, 0.01), y: direction.y * scale };
}
