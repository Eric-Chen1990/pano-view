import { useFrame, useThree } from "@react-three/fiber";
import { createContext, useContext, useLayoutEffect, useMemo, useRef } from "react";
import { Matrix4, Quaternion, Vector3 } from "three";
import { getMaxTextureSize } from "../renderer-capabilities";
import { PanoramaViewContext } from "../panorama-view-runtime";
import { automaticPixelRatio, canReduceLargeDrawingBuffer, createDprAdaptor, DPR_SETTLE_MS } from "./device";

const MOTION_SAMPLE_GRACE_MS = 120;

export type AdaptiveResolution = { ratio: number; target: number };
export const PanoramaDetailDpr = createContext<number | null>(null);

export function detailPixelRatio(renderDpr: number, target: number | null) {
  // Keep detail close to the display target during brief drawing-buffer
  // reductions, while still lowering tile demand under sustained pressure.
  return target === null ? renderDpr : Math.max(renderDpr, Math.min(target, renderDpr + 0.5));
}

export function AdaptiveDpr({
  multiPass,
  onChange,
}: {
  multiPass: boolean;
  onChange: (resolution: AdaptiveResolution) => void;
}) {
  const gl = useThree((state) => state.gl);
  const controls = useContext(PanoramaViewContext);
  const invalidate = useThree((state) => state.invalidate);
  const scratch = useMemo(() => ({
    position: new Vector3(),
    rotation: new Quaternion(),
    projection: new Matrix4(),
    viewValid: false,
  }), []);
  const runtime = useRef<{
    adaptor: ReturnType<typeof createDprAdaptor>;
    target: number;
    previous: number;
    width: number;
    height: number;
    movingAt: number;
    published: number;
    pointerMotionAt: number;
  } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const maxDimension = useMemo(() => getMaxTextureSize(gl), [gl]);

  function cancelRecovery() {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
  }

  useLayoutEffect(() => {
    function reset() {
      cancelRecovery();
      scratch.viewValid = false;
      runtime.current = null;
      if (!document.hidden) invalidate();
    }
    // Detect pixel density changes even if a demand viewer has stopped drawing.
    let query: MediaQueryList;
    function watchDpr() {
      query?.removeEventListener("change", watchDpr);
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener("change", watchDpr);
      reset();
    }
    watchDpr();
    document.addEventListener("visibilitychange", reset);
    return () => {
      query.removeEventListener("change", watchDpr);
      document.removeEventListener("visibilitychange", reset);
      cancelRecovery();
    };
  }, [invalidate, scratch]);

  // The camera runtime updates at priority 0. This later subscription also
  // sees wheel, inertia, gyro and programmatic motion without listening to input.
  useFrame(({ camera, size, frameloop }) => {
    if (document.hidden || size.width <= 0 || size.height <= 0) return;
    const now = performance.now();
    const target = automaticPixelRatio(window.devicePixelRatio, size.width, size.height, maxDimension, multiPass);
    const moving = scratch.viewValid && (
      scratch.position.distanceToSquared(camera.position) > 1e-12 ||
      1 - Math.abs(scratch.rotation.dot(camera.quaternion)) > 1e-10 ||
      !scratch.projection.equals(camera.projectionMatrix)
    );
    scratch.position.copy(camera.position);
    scratch.rotation.copy(camera.quaternion);
    scratch.projection.copy(camera.projectionMatrix);
    scratch.viewValid = true;

    let state = runtime.current;
    if (!state || state.target !== target || state.width !== size.width || state.height !== size.height) {
      cancelRecovery();
      runtime.current = {
        adaptor: createDprAdaptor(target, target > 2 ? 1.5 : 1),
        target,
        previous: now,
        width: size.width,
        height: size.height,
        movingAt: -Infinity,
        pointerMotionAt: -Infinity,
        published: target,
      };
      onChange({ ratio: target, target });
      return;
    }

    const interval = now - state.previous;
    state.previous = now;
    const pointerMotion = controls?.current?.isPointerMotion() === true;
    const passiveRotation = !pointerMotion &&
      now - (controls?.current?.lastAutoRotationAt() ?? -Infinity) < MOTION_SAMPLE_GRACE_MS;
    if (moving) {
      state.movingAt = now;
      if (pointerMotion) state.pointerMotionAt = now;
    }
    const sinceMotion = now - state.movingAt;
    const settled = sinceMotion >= DPR_SETTLE_MS;
    // Input and camera updates can land on different frames, especially
    // with touch or gyro. Ignore short gaps within one continuous gesture.
    const allowSubUnity = !multiPass &&
      (!moving || pointerMotion) && now - state.pointerMotionAt < DPR_SETTLE_MS &&
      canReduceLargeDrawingBuffer(size.width, size.height, target);
    const ratio = settled || passiveRotation
      ? state.adaptor.reset(now)
      : state.adaptor.sample(now, interval, sinceMotion < MOTION_SAMPLE_GRACE_MS, allowSubUnity);
    if (ratio !== state.published) {
      state.published = ratio;
      onChange({ ratio, target });
    }
    if (frameloop !== "demand" || ratio === target) return;

    cancelRecovery();
    // Wake once the view settles even if the last motion frame was also the
    // final frame Fiber scheduled. The usual frame path restores the target.
    timer.current = window.setTimeout(invalidate, Math.max(1, DPR_SETTLE_MS - sinceMotion));
  });
  return null;
}
