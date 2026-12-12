import { Euler, MathUtils, PerspectiveCamera, Vector3 } from "three";
import type { Camera } from "three";
import type { PanoramaViewRuntimeHandle } from "./panorama-view-runtime";
import { recentMotionVelocity, rememberMotion, ROTATION_BRAKE_SECONDS, type MotionPoint, type MotionSample } from "./panorama-motion";
import type { PanoViewerState } from "./types";
import { normalizeViewYaw } from "./view-limits";

export const DEFAULT_POINTER_DRAG_SPEED = 0.35;
const POINTER_FOLLOW_TIME_SECONDS = 0.01;
const MOUSE_REGRAB_DISTANCE_PX = 1.5;
const DIRECT_REGRAB_DISTANCE_PX = 12;
const REGRAB_DIRECTION_COSINE = 0.9;
type Point = MotionPoint;
type Rect = { left: number; top: number; width: number; height: number };
type ReleaseVelocity = { yaw: number; pitch: number; stopSpeed: number };

/** Recent pointer motion, in degrees per second. A pause before release is zero. */
export function pointerReleaseVelocity(
  samples: readonly MotionSample[],
  releasedAt: number,
  solve: (point: Point) => { yaw: number; pitch: number },
  pointerType: string = "touch",
  maxSampleSpanMs?: number,
): ReleaseVelocity {
  const newest = samples[samples.length - 1];
  const { x, y } = recentMotionVelocity(samples, releasedAt, 1.5, maxSampleSpanMs);
  const speed = Math.hypot(x, y);
  if (!newest || speed <= 35) return { yaw: 0, pitch: 0, stopSpeed: 0 };
  // A short mouse stroke can otherwise fall below the coast stop speed.
  // Keep tap-sized movements and slow adjustments on the precision curve.
  const flick = pointerType === "mouse" && speed > 60 &&
    samples.some(sample => Math.hypot(newest.x - sample.x, newest.y - sample.y) > 5);
  const gain = 0.78 * Math.max(
    MathUtils.smoothstep(speed, 35, flick ? 400 : 900),
    flick ? 0.36 * MathUtils.smoothstep(speed, 60, 150) : 0,
  );
  const cappedSpeed = Math.min(speed, 1800);
  // Measure the projection at release, using a one-pixel step along the flick.
  const from = solve(newest);
  const to = solve({ x: newest.x + x / speed, y: newest.y + y / speed });
  const yawPerPixel = normalizeViewYaw(to.yaw - from.yaw);
  const pitchPerPixel = to.pitch - from.pitch;
  return {
    yaw: yawPerPixel * cappedSpeed * gain,
    pitch: pitchPerPixel * cappedSpeed * gain,
    stopSpeed: 12 * Math.hypot(yawPerPixel, pitchPerPixel),
  };
}

/** A fixed world ray, rather than accumulated rotations, makes paths reversible. */
export class PointerDragAnchor {
  private readonly anchor: Vector3;
  private readonly baseAzimuth: number;
  private readonly baseElevation: number;
  /** The press can lie past a pole, where only the supplementary pitch root matches the view. */
  private readonly useSupplementary: boolean;
  private readonly local = new Vector3();
  private readonly rotation = new Euler(0, 0, 0, "YXZ");

  constructor(
    readonly start: Point,
    readonly origin: PanoViewerState,
    readonly rect: Rect,
    private readonly projection: PerspectiveCamera,
  ) {
    const startRay = this.ray(start).clone();
    this.baseAzimuth = Math.atan2(startRay.x, -startRay.z);
    this.baseElevation = Math.atan2(startRay.y, -startRay.z);
    this.anchor = startRay.clone().applyEuler(this.rotation.set(
      MathUtils.degToRad(origin.pitch), MathUtils.degToRad(-origin.yaw), 0, "YXZ",
    ));
    const originPitch = MathUtils.degToRad(origin.pitch);
    const roots = this.pitchRoots(startRay, originPitch);
    this.useSupplementary = Math.abs(roots.supplementary - originPitch) + 1e-6 < Math.abs(roots.principal - originPitch);
  }

  private ray(point: Point): Vector3 {
    return this.local.set(
      (point.x - this.rect.left) / Math.max(this.rect.width, 1) * 2 - 1,
      1 - (point.y - this.rect.top) / Math.max(this.rect.height, 1) * 2,
      0.5,
    ).applyMatrix4(this.projection.projectionMatrixInverse).normalize();
  }

  /** Pitch roots of the level-camera constraint. The supplementary root is unwrapped toward the press. */
  private pitchRoots(ray: Vector3, originPitch: number): { principal: number; supplementary: number } {
    const latitude = Math.asin(MathUtils.clamp(
      this.anchor.y / Math.max(Math.hypot(ray.y, ray.z), 1e-12),
      -1,
      1,
    ));
    const offset = Math.atan2(ray.y, -ray.z);
    const principal = latitude - offset;
    const turned = Math.PI - latitude - offset;
    return {
      principal,
      supplementary: originPitch + Math.atan2(Math.sin(turned - originPitch), Math.cos(turned - originPitch)),
    };
  }

  solve(point: Point, speed = DEFAULT_POINTER_DRAG_SPEED, invert = false): { yaw: number; pitch: number } {
    const multiplier = (Number.isFinite(speed) && speed >= 0 ? speed : DEFAULT_POINTER_DRAG_SPEED) /
      DEFAULT_POINTER_DRAG_SPEED * (invert ? -1 : 1);
    if (multiplier === 0) return { yaw: 0, pitch: 0 };
    const ray = this.ray({
      x: this.start.x + (point.x - this.start.x) * multiplier,
      y: this.start.y + (point.y - this.start.y) * multiplier,
    });
    const originPitch = MathUtils.degToRad(this.origin.pitch);
    const roots = this.pitchRoots(ray, originPitch);
    // Keep the root chosen at the press. Switching toward the original pitch flips the view.
    const exactPitch = MathUtils.clamp(
      this.useSupplementary ? roots.supplementary : roots.principal,
      -Math.PI / 2,
      Math.PI / 2,
    );
    const stablePitch = originPitch - (Math.atan2(ray.y, -ray.z) - this.baseElevation);
    // A grabbed point near a pole makes point-lock pitch and yaw swing as the pointer passes it.
    const fromPole = Math.asin(Math.min(1, Math.hypot(this.anchor.x, this.anchor.z)));
    const pointerLock = MathUtils.smoothstep(fromPole, MathUtils.degToRad(8), MathUtils.degToRad(18));
    const pitchTurn = Math.atan2(Math.sin(exactPitch - stablePitch), Math.cos(exactPitch - stablePitch));
    const pitch = MathUtils.clamp(
      pointerLock >= 1 ? exactPitch : stablePitch + pointerLock * pitchTurn,
      -Math.PI / 2,
      Math.PI / 2,
    );
    const pitchedZ = Math.sin(exactPitch) * ray.y + Math.cos(exactPitch) * ray.z;
    const exactYaw = Math.atan2(this.anchor.x, -this.anchor.z) - Math.atan2(ray.x, -pitchedZ);
    const stableYaw = MathUtils.degToRad(this.origin.yaw) + Math.atan2(ray.x, -ray.z) - this.baseAzimuth;
    const yawTurn = Math.atan2(Math.sin(exactYaw - stableYaw), Math.cos(exactYaw - stableYaw));
    const yaw = MathUtils.radToDeg(stableYaw + pointerLock * yawTurn);
    return { yaw: normalizeViewYaw(yaw - this.origin.yaw), pitch: MathUtils.radToDeg(pitch) - this.origin.pitch };
  }
}

/** Shared mouse / single-touch lifecycle; gyro retains its relative offset input. */
export function createPointerDrag(
  camera: Camera,
  element: HTMLCanvasElement,
  runtime: () => PanoramaViewRuntimeHandle | null,
  source: "mouse" | "touch",
) {
  let anchor: PointerDragAnchor | undefined;
  let revision = -1;
  let projectionKey = "";
  let pending: { point: Point; previous: Point; direction?: Point; speed: number; invert: boolean } | undefined;
  let displayed: Point | undefined;
  let lastPoint: Point | undefined;
  let lastFrameDelta = 1 / 60;
  let samples: MotionSample[] = [];
  let reversed = false;
  let rebaseOnMove = false;
  let regrabUntil = 0;
  let gestureSpeed = DEFAULT_POINTER_DRAG_SPEED;
  let gestureInvert = false;
  let pointerType: string = source;
  const key = (rect: Rect) => `${rect.left},${rect.top},${rect.width},${rect.height},${camera.projectionMatrix.elements.join(",")}`;
  const place = (point: Point) => {
    const handle = runtime();
    displayed = { ...point };
    lastPoint = { ...point };
    pending = undefined;
    const state = handle?.getPointerDragState();
    revision = state?.revision ?? -1;
    anchor = undefined;
    if (!(camera instanceof PerspectiveCamera) || !handle || !state?.anchored) return;
    const rect = element.getBoundingClientRect();
    projectionKey = key(rect);
    anchor = new PointerDragAnchor(point, handle.getView(), rect, camera.clone());
    return state;
  };
  const apply = (
    point: Point,
    previous: Point,
    speed: number,
    invert: boolean,
    releaseVelocity?: ReleaseVelocity,
  ) => {
    const handle = runtime();
    if (!handle) return;
    const rect = element.getBoundingClientRect();
    if (anchor && key(rect) !== projectionKey) {
      const queued = pending;
      place(displayed ?? previous);
      pending = queued;
    }
    const options = {
      source,
      ...(releaseVelocity ? { velocity: releaseVelocity } : {}),
    };
    if (anchor) {
      handle.applyViewDelta(anchor.solve(point, speed, invert), {
        ...options,
        pointerOrigin: anchor.origin,
      });
    } else {
      handle.applyViewDelta({
        yaw: -(point.x - previous.x) * 360 * speed / Math.max(rect.width, 1) * (invert ? -1 : 1),
        pitch: (point.y - previous.y) * 180 * speed / Math.max(rect.height, 1) * (invert ? -1 : 1),
      }, options);
    }
  };
  const valid = () => revision === (runtime()?.getPointerDragState().revision ?? -1) && !runtime()?.isInteractionLocked();
  // Anchor the unconsumed pointer movement to the pose currently on screen.
  const rebaseRegrab = () => {
    if (!rebaseOnMove || !pending) return;
    const queued = pending;
    rebaseOnMove = false;
    const state = place(queued.previous);
    pending = queued;
    return state;
  };
  const clear = () => {
    anchor = undefined;
    revision = -1;
    pending = undefined;
    displayed = undefined;
    samples = [];
    rebaseOnMove = false;
  };
  return {
    start(point: Point, at = performance.now(), type: string = source) {
      pointerType = type;
      gestureSpeed = DEFAULT_POINTER_DRAG_SPEED;
      gestureInvert = false;
      samples = [];
      reversed = false;
      rememberMotion(samples, point, at);
      const state = place(point);
      rebaseOnMove = source === "mouse" && state?.brakeStep !== undefined;
      regrabUntil = rebaseOnMove ? at + ROTATION_BRAKE_SECONDS * 1000 : 0;
    },
    valid,
    clear,
    suspend: () => { anchor = undefined; pending = undefined; displayed = undefined; samples = []; },
    move(point: Point, previous: Point, speed: number, invert: boolean, at = performance.now()) {
      if (rebaseOnMove && !pending && samples.length === 1 && lastPoint &&
          Math.hypot(point.x - lastPoint.x, point.y - lastPoint.y) < MOUSE_REGRAB_DISTANCE_PX) {
        // Keep one recent velocity baseline without moving the press anchor or
        // letting jitter alone form a stroke.
        samples.length = 0;
        rememberMotion(samples, point, at);
        return;
      }
      gestureSpeed = speed;
      gestureInvert = invert;
      const before = samples[samples.length - 2];
      const last = samples[samples.length - 1];
      let direction: Point | undefined;
      if (last) {
        const x = point.x - last.x;
        const y = point.y - last.y;
        if (Math.hypot(x, y) >= 1.5) {
          direction = { x, y };
          if (before && x * (last.x - before.x) + y * (last.y - before.y) < 0) reversed = true;
        }
      }
      rememberMotion(samples, point, at);
      pending = { point, previous: lastPoint ?? previous, direction, speed, invert };
    },
    flush(deltaSeconds = lastFrameDelta, immediate = false, releaseVelocity?: ReleaseVelocity) {
      if (deltaSeconds > 0) lastFrameDelta = deltaSeconds;
      const rebased = rebaseRegrab();
      if (!pending) return;
      const sample = pending;
      if (!anchor || immediate) {
        pending = undefined;
        apply(sample.point, sample.previous, sample.speed, sample.invert, releaseVelocity);
        lastPoint = sample.point;
        displayed = sample.point;
        return;
      }
      const dt = deltaSeconds > 0 ? deltaSeconds : lastFrameDelta;
      const previousDisplay = displayed ?? sample.previous;
      let dx = sample.point.x - previousDisplay.x;
      let dy = sample.point.y - previousDisplay.y;
      const direction = sample.direction;
      sample.direction = undefined;
      if (direction) {
        const along = dx * direction.x + dy * direction.y;
        if (along < 0) {
          // The new stroke may still be inside the old following gap.
          // Hold that component for this frame instead of moving against the input.
          const projection = along / (direction.x ** 2 + direction.y ** 2);
          dx -= projection * direction.x;
          dy -= projection * direction.y;
        }
      }
      const distance = Math.hypot(dx, dy);
      let direct = rebased ? MathUtils.smoothstep(distance, MOUSE_REGRAB_DISTANCE_PX, DIRECT_REGRAB_DISTANCE_PX) : 0;
      const brake = rebased?.brakeStep;
      if (brake && !reversed) {
        const turn = anchor.solve(sample.point, sample.speed, sample.invert);
        const along = turn.yaw * brake.yaw + turn.pitch * brake.pitch;
        const length = Math.hypot(turn.yaw, turn.pitch);
        if (along > REGRAB_DIRECTION_COSINE * length * Math.hypot(brake.yaw, brake.pitch)) {
          // The runtime advances the brake after this flush. Let it cover a slower
          // same-direction start, then grab the new pose without replaying the move.
          if (along > length * length) {
            lastPoint = sample.point;
            pending = undefined;
            rebaseOnMove = true;
            return;
          }
          // Blend from the projected brake displacement to normal pointer following.
          direct = along / (length * length);
        }
      }
      // A time-based filter keeps steady-motion lag near 10ms across refresh rates.
      const ratio = distance > 0.01 && !reversed
        ? (1 - direct) * POINTER_FOLLOW_TIME_SECONDS / (POINTER_FOLLOW_TIME_SECONDS + dt)
        : 0;
      const point = { x: previousDisplay.x + dx * (1 - ratio), y: previousDisplay.y + dy * (1 - ratio) };
      apply(point, sample.previous, sample.speed, sample.invert);
      reversed = false;
      lastPoint = sample.point;
      displayed = point;
      if (Math.hypot(sample.point.x - point.x, sample.point.y - point.y) < 1e-6) pending = undefined;
    },
    release(at = performance.now()) {
      const handle = runtime();
      if (!handle || !valid()) {
        clear();
        return;
      }
      rebaseRegrab();
      const rect = element.getBoundingClientRect();
      if (anchor && key(rect) !== projectionKey) {
        const queued = pending;
        place(displayed ?? anchor.start);
        pending = queued;
      }
      const newestAt = samples[samples.length - 1]?.at ?? at;
      // A regrab may produce only one move before release. Allow the distance
      // from the press over the brake interval, keeping the normal release timeout.
      const singleRegrabMove = samples.length === 2 && newestAt <= regrabUntil;
      const velocity = pointerReleaseVelocity(samples, Math.max(at, newestAt), (point) => {
        if (anchor) return anchor.solve(point, gestureSpeed, gestureInvert);
        const origin = samples[0] ?? point;
        const rect = element.getBoundingClientRect();
        const sign = gestureInvert ? -1 : 1;
        return {
          yaw: -(point.x - origin.x) * 360 * gestureSpeed / Math.max(rect.width, 1) * sign,
          pitch: (point.y - origin.y) * 180 * gestureSpeed / Math.max(rect.height, 1) * sign,
        };
      }, pointerType, singleRegrabMove ? ROTATION_BRAKE_SECONDS * 1000 : undefined);
      if (pending) this.flush(lastFrameDelta, true, velocity);
      else handle.applyViewDelta({}, { velocity, source });
      clear();
    },
  };
}
