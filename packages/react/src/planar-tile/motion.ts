import {
  clampAxis, constrainDragPosition, DRAG_RUBBER_CONSTANT, integrateAxis, resolveDragMotion,
  resolveInertiaDamping, resolveInertiaStrength, WHEEL_ZOOM_INERTIA_DAMPING, type PanoDragMotion,
} from "../drag-motion";
import type { MapPoint as Point, MapRect as Rect } from "../map/geometry";
import { anchorView, constrainView, type PlanarView, type PlanarZoomRange } from "./geometry";
import type { Size } from "./manifest";

export type PlanarVelocity = Point & { zoom: number };
export const NO_VELOCITY: PlanarVelocity = { x: 0, y: 0, zoom: 0 };
export type PlanarDragMotion = PanoDragMotion & {
  /** Pan release speed multiplier from 0 to 3. Defaults to 1. Also used for zoom if zoomInertiaStrength is omitted. */
  inertiaStrength?: number;
  /** Pan release damping in 1/s, from 1 to 32. Defaults to 12. Also used for pinch if zoomInertiaDamping is omitted. */
  inertiaDamping?: number;
  /** Wheel and pinch zoom coasting strength from 0 to 3. Defaults to inertiaStrength. */
  zoomInertiaStrength?: number;
  /** Zoom coasting deceleration in 1/s, from 1 to 32. Wheel defaults to 6. Pinch defaults to inertiaDamping. */
  zoomInertiaDamping?: number;
};

const PLANAR_INERTIA_DAMPING = 12;
export const DEFAULT_PLANAR_FOLLOW_DAMPING = 1 / 0.055;

export function resolvePlanarDragMotion(options?: PlanarDragMotion | false) {
  const tuning = options || undefined;
  const inertiaStrength = resolveInertiaStrength(tuning?.inertiaStrength);
  const inertiaDamping = resolveInertiaDamping(tuning?.inertiaDamping, PLANAR_INERTIA_DAMPING);
  return {
    ...resolveDragMotion(options),
    inertiaStrength,
    inertiaDamping,
    zoomInertiaStrength: resolveInertiaStrength(tuning?.zoomInertiaStrength, inertiaStrength),
    zoomInertiaDamping: resolveInertiaDamping(tuning?.zoomInertiaDamping, inertiaDamping),
    wheelInertiaDamping: resolveInertiaDamping(tuning?.zoomInertiaDamping, WHEEL_ZOOM_INERTIA_DAMPING),
  };
}

const DEFAULT_MOTION = resolvePlanarDragMotion();
export const GESTURE_SAMPLE_WINDOW_MS = 100;
const PAN_DIRECTION_WINDOW_MS = 50;
const PAN_RELEASE_GRACE_MS = 16;
const PAN_RELEASE_MAX_AGE_MS = 64;
const PAN_RELEASE_GAIN = 0.55;
const PAN_RETURN_GAIN = 0.12;
export const PAN_SPEED_LIMIT = 1800;
const PAN_FRICTION_STOP = 2;

// Express logarithmic zoom in units comparable to CSS pixels for damping and springs.
export const ZOOM_MOTION_SCALE = 200;
export const ZOOM_SPEED_LIMIT = 600;
const ZOOM_BAND = 22;

export function estimatePlanarPanVelocity(
  samples: readonly (Point & { t: number })[], releasedAt: number, strength = 1, origin?: Point,
): PlanarVelocity {
  const latest = samples[samples.length - 1];
  if (!latest || samples.length < 2) return NO_VELOCITY;
  const age = releasedAt - latest.t;
  if (age < 0 || age >= PAN_RELEASE_MAX_AGE_MS) return NO_VELOCITY;

  // Use a measurable interval even when consecutive pointer events share a timestamp.
  let index = samples.length - 2;
  while (index > 0 && latest.t - samples[index]!.t < 1) index--;
  let start = samples[index]!;
  if (latest.t - start.t < 1) return NO_VELOCITY;
  const dx = latest.x - start.x;
  const dy = latest.y - start.y;
  while (index > 0) {
    const previous = samples[index - 1]!;
    if (latest.t - previous.t > PAN_DIRECTION_WINDOW_MS) break;
    // Stop at turns so the previous direction cannot cancel the release velocity.
    if ((start.x - previous.x) * dx + (start.y - previous.y) * dy <= 0) break;
    start = previous;
    index--;
  }

  const travelX = latest.x - start.x;
  const travelY = latest.y - start.y;
  const travelSquared = travelX * travelX + travelY * travelY;
  if (!travelSquared) return NO_VELOCITY;
  const first = samples[0]!;
  // A return toward the starting point should carry little momentum, while keeping the final direction.
  const projectedTravel = (from: Point) => (latest.x - from.x) * travelX + (latest.y - from.y) * travelY;
  const progress = clampAxis(Math.min(projectedTravel(first), projectedTravel(origin ?? first)) / travelSquared, 0, 1);
  const gain = PAN_RETURN_GAIN + (PAN_RELEASE_GAIN - PAN_RETURN_GAIN) * progress;
  const remaining = 1 - Math.max(0, age - PAN_RELEASE_GRACE_MS) / (PAN_RELEASE_MAX_AGE_MS - PAN_RELEASE_GRACE_MS);
  const seconds = (latest.t - start.t) / 1000;
  const speed = (distance: number) =>
    clampAxis(distance / seconds * gain * strength, -PAN_SPEED_LIMIT, PAN_SPEED_LIMIT) * remaining;
  return { x: speed(travelX), y: speed(travelY), zoom: 0 };
}

function panLimit(viewport: number, image: number) {
  return Math.max(0, (image - viewport) / 2);
}

function panBand(viewport: number) {
  return Math.min(42, viewport * 0.12);
}

/** Convert the displayed offset back to its unresisted value before adding input. */
function unband(position: number, min: number, max: number, dimension: number) {
  const edge = clampAxis(position, min, max);
  const offset = position - edge;
  const band = Math.max(1, dimension);
  return edge + offset / Math.max(0.05, 1 - Math.abs(offset) * DRAG_RUBBER_CONSTANT / band);
}

function clampGestureZoom(zoom: number, range: PlanarZoomRange) {
  if (range.min === range.max || (range.hardMin && zoom <= range.min)) return range.min;
  if (range.hardMax && zoom >= range.max) return range.max;
  return undefined;
}

export function dragPlanarView(
  view: PlanarView, fit: Rect, viewport: Size, range: PlanarZoomRange,
  from: Point, to: Point, factor: number,
): PlanarView {
  const min = Math.log(range.min) * ZOOM_MOTION_SCALE;
  const max = Math.log(range.max) * ZOOM_MOTION_SCALE;
  const raw = unband(Math.log(view.zoom) * ZOOM_MOTION_SCALE, min, max, ZOOM_BAND);
  const nextZoom = factor === 1 ? view.zoom : Math.exp(constrainDragPosition(
    raw + Math.log(factor) * ZOOM_MOTION_SCALE, min, max, ZOOM_BAND, true,
  ) / ZOOM_MOTION_SCALE);
  const zoom = clampGestureZoom(nextZoom, range) ?? nextZoom;
  const candidate = anchorView(view, fit, viewport, from, to, zoom);

  function axis(center: number, nextCenter: number, fitted: number, size: number) {
    const oldSize = fitted * view.zoom;
    const newSize = fitted * zoom;
    const oldLimit = panLimit(size, oldSize);
    const limit = panLimit(size, newSize);
    const band = panBand(size);
    const oldPosition = (0.5 - center) * oldSize;
    const extra = unband(oldPosition, -oldLimit, oldLimit, band) - oldPosition;
    const position = constrainDragPosition(
      (0.5 - nextCenter) * newSize + extra * zoom / view.zoom, -limit, limit, band, true,
    );
    return 0.5 - position / newSize;
  }

  return {
    zoom,
    center: {
      x: axis(view.center.x, candidate.center.x, fit.width, viewport.width),
      y: axis(view.center.y, candidate.center.y, fit.height, viewport.height),
    },
  };
}

export function coastPlanarView(
  view: PlanarView, velocity: PlanarVelocity, anchor: Point,
  fit: Rect, viewport: Size, range: PlanarZoomRange, dt: number, motion = DEFAULT_MOTION,
) {
  const min = Math.log(range.min) * ZOOM_MOTION_SCALE;
  const max = Math.log(range.max) * ZOOM_MOTION_SCALE;
  const zoomPosition = Math.log(view.zoom) * ZOOM_MOTION_SCALE;
  const zoomMotion = integrateAxis({ position: zoomPosition, velocity: motion.zoomInertiaStrength === 0 ? 0 : velocity.zoom }, dt, {
    ...motion, min, max,
    damping: zoomPosition >= min && zoomPosition <= max ? motion.zoomInertiaDamping : undefined,
  });
  const nextZoom = Math.exp(zoomMotion.position / ZOOM_MOTION_SCALE);
  const edge = clampGestureZoom(nextZoom, range);
  const zoom = edge ?? nextZoom;
  const candidate = zoom === view.zoom ? view : anchorView(view, fit, viewport, anchor, anchor, zoom);

  function axis(center: number, speed: number, image: number, size: number) {
    const limit = panLimit(size, image);
    const position = (0.5 - center) * image;
    const withinBounds = Math.abs(position) <= limit;
    return integrateAxis({ position, velocity: motion.inertiaStrength === 0 ? 0 : speed }, dt, {
      ...motion, min: -limit, max: limit,
      damping: withinBounds ? motion.inertiaDamping : undefined,
      frictionStop: withinBounds ? PAN_FRICTION_STOP : undefined,
    });
  }

  const width = fit.width * zoom;
  const height = fit.height * zoom;
  const x = axis(candidate.center.x, velocity.x, width, viewport.width);
  const y = axis(candidate.center.y, velocity.y, height, viewport.height);
  const settled = x.settled && y.settled && (edge !== undefined || zoomMotion.settled);
  const next = { zoom, center: { x: 0.5 - x.position / width, y: 0.5 - y.position / height } };
  return {
    view: settled ? constrainView(next, viewport, fit, range) : next,
    velocity: { x: x.velocity, y: y.velocity, zoom: edge === undefined ? zoomMotion.velocity : 0 },
    settled,
  };
}

/** Blend image translation and scale together so a zoom anchor stays under the pointer. */
export function followPlanarView(
  view: PlanarView, target: PlanarView, fit: Rect, viewport: Size, range: PlanarZoomRange, dt: number,
  damping = DEFAULT_PLANAR_FOLLOW_DAMPING,
) {
  if (damping === 0) return { view: target, settled: true };
  const blend = 1 - Math.exp(-damping * dt);
  const remaining = 1 - blend;
  const zoom = view.zoom * remaining + target.zoom * blend;
  const next = constrainView({
    zoom,
    center: {
      x: (view.center.x * view.zoom * remaining + target.center.x * target.zoom * blend) / zoom,
      y: (view.center.y * view.zoom * remaining + target.center.y * target.zoom * blend) / zoom,
    },
  }, viewport, fit, range);
  const settled =
    Math.abs(next.zoom - target.zoom) * Math.max(fit.width, fit.height) < 0.5 &&
    Math.abs(next.center.x - target.center.x) * fit.width * zoom < 0.5 &&
    Math.abs(next.center.y - target.center.y) * fit.height * zoom < 0.5;
  return { view: settled ? target : next, settled };
}
