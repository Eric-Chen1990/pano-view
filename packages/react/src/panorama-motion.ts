import { MathUtils } from "three";

export const GESTURE_SAMPLE_WINDOW_MS = 50;
export const GESTURE_RELEASE_MAX_AGE_MS = 64;
export const ROTATION_BRAKE_SECONDS = 0.096;
const RELEASE_GRACE_MS = 16;

export type MotionPoint = { x: number; y: number };
export type MotionSample = MotionPoint & { at: number };

export function rememberMotion(samples: MotionSample[], point: MotionPoint, at: number) {
  const last = samples[samples.length - 1];
  if (last && at <= last.at) {
    if (at === last.at) Object.assign(last, point);
    return;
  }
  samples.push({ ...point, at });
  // Keep one sample outside the window for input with sparse events.
  while (samples.length > 2 && samples[1]!.at < at - GESTURE_SAMPLE_WINDOW_MS) samples.shift();
}

/** Measure the last stroke, ignoring subpixel noise at the end of a gesture. */
export function recentMotionVelocity(
  samples: readonly MotionSample[],
  at: number,
  minDistance: number,
  maxSampleSpanMs = GESTURE_RELEASE_MAX_AGE_MS,
): MotionPoint {
  const stopped = { x: 0, y: 0 };
  const end = samples[samples.length - 1];
  if (!end) return stopped;
  const age = at - end.at;
  if (age < 0 || age >= GESTURE_RELEASE_MAX_AGE_MS) return stopped;

  let index = samples.length - 2;
  for (; index >= 0; index--) {
    const sample = samples[index]!;
    if (end.at - sample.at > maxSampleSpanMs) return stopped;
    if (Math.hypot(end.x - sample.x, end.y - sample.y) >= minDistance) break;
  }
  if (index < 0) return stopped;
  let start = samples[index]!;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  while (index > 0) {
    const previous = samples[index - 1]!;
    if (end.at - previous.at > GESTURE_SAMPLE_WINDOW_MS) break;
    const segmentX = start.x - previous.x;
    const segmentY = start.y - previous.y;
    // A turn greater than 60° starts a new stroke.
    if (segmentX * dx + segmentY * dy <= 0.5 * Math.hypot(segmentX, segmentY) * Math.hypot(dx, dy)) break;
    start = previous;
    index--;
  }
  const seconds = Math.max((end.at - start.at) / 1000, 1 / 120);
  const freshness = 1 - MathUtils.smoothstep(age, RELEASE_GRACE_MS, GESTURE_RELEASE_MAX_AGE_MS);
  return { x: (end.x - start.x) / seconds * freshness, y: (end.y - start.y) / seconds * freshness };
}

/** Integrate exponential friction up to the exact time at which motion stops. */
export function stepCoast(velocity: number, damping: number, stopSpeed: number, dt: number) {
  const speed = Math.abs(velocity);
  if (speed <= stopSpeed) return { travel: 0, velocity: 0 };
  const stopTime = stopSpeed > 0 ? Math.log(speed / stopSpeed) / damping : Infinity;
  const elapsed = Math.min(dt, stopTime);
  const decay = Math.exp(-damping * elapsed);
  return {
    travel: velocity * -Math.expm1(-damping * elapsed) / damping,
    velocity: dt >= stopTime ? 0 : velocity * decay,
  };
}

/** Linear deceleration keeps the last part of a regrab moving until the stop. */
export function rotationBrakeTravel(from: number, to: number) {
  const start = Math.max(0, 1 - from / ROTATION_BRAKE_SECONDS);
  const end = Math.max(0, 1 - to / ROTATION_BRAKE_SECONDS);
  return (start ** 2 - end ** 2) * ROTATION_BRAKE_SECONDS / 2;
}

type BrakeMotion = { travel: number; velocity: number; elapsed: number };

export function pendingRotationTravel(brake: BrakeMotion, elapsed: number) {
  return brake.travel + brake.velocity * rotationBrakeTravel(brake.elapsed, elapsed);
}

/** Include the unrendered part of the coast only on the first frame after the press. */
export function advanceRotationBrake(
  brake: BrakeMotion,
  elapsed: number,
) {
  const travel = pendingRotationTravel(brake, elapsed);
  brake.travel = 0;
  brake.elapsed = elapsed;
  return travel;
}

/** Logarithm of the perspective camera's magnification at the screen center. */
export function fovToZoom(fov: number): number {
  return -Math.log(Math.tan(MathUtils.degToRad(MathUtils.clamp(fov, 1, 179)) / 2));
}

export function zoomToFov(zoom: number): number {
  return MathUtils.radToDeg(2 * Math.atan(Math.exp(-zoom)));
}

export function wheelZoomDelta(deltaY: number, deltaMode: number, height: number, speed: number) {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? height : 1;
  const pixels = MathUtils.clamp(deltaY * unit, -240, 240);
  // Match the previous wheel sensitivity to first order at 75°.
  return -MathUtils.degToRad(pixels * speed) / Math.sin(MathUtils.degToRad(75));
}

export function wheelZoomPrecision(
  event: Pick<WheelEvent, "deltaMode" | "deltaY" | "ctrlKey">,
  interval: number,
  previous: number,
) {
  if (event.deltaMode !== 0) return 0;
  if (event.ctrlKey) return 1;
  const size = 1 - MathUtils.smoothstep(Math.abs(event.deltaY), 10, 50);
  const cadence = 1 - MathUtils.smoothstep(interval, 18, 45);
  const estimated = size * (0.65 + 0.35 * cadence);
  return interval > 100 ? estimated : MathUtils.lerp(previous, estimated, 0.35);
}
