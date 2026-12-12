import { useFrame, useThree } from "@react-three/fiber";
import { useContext, useEffect, useRef } from "react";
import { createPointerDrag } from "./pointer-drag";
import { wheelZoomDelta, wheelZoomPrecision } from "./panorama-motion";
import { useClaimControlChannel } from "./control-claims";
import { PanoramaViewContext } from "./panorama-view-runtime";
import { WebVRRuntimeContext } from "./webvr/host";
import type { MouseControlButton, MouseControlsOptions } from "./types";

const DEFAULT_ROTATE_SPEED = 0.35;
const DEFAULT_ZOOM_SPEED = 0.08;

const BUTTON_FLAG: Record<MouseControlButton, number> = {
  left: 0,
  middle: 1,
  right: 2,
};

export type MouseControlsProps = MouseControlsOptions & {
  /**
   * Maximum FOV change rate in degrees per second for wheel zoom. When
   * omitted, no extra rate cap is applied. Usually supplied by PanoViewer from
   * `controls.fovSpeed`.
   */
  fovSpeed?: number;
};

function resolveSpeed(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) && value! >= 0 ? value! : fallback;
}

function pointerAt(event: PointerEvent): number {
  return event.timeStamp > 0 ? event.timeStamp : performance.now();
}

function resolveButtons(
  buttons: readonly MouseControlButton[] | undefined,
): Set<number> {
  const list = buttons && buttons.length > 0 ? buttons : (["left"] as const);
  return new Set(list.map((button) => BUTTON_FLAG[button]));
}

/**
 * Adds mouse (and pen) drag / wheel navigation to the nearest PanoViewer.
 * Enabled by default; render this component only to override properties.
 */
export function MouseControls({
  enabled = true,
  rotateSpeed = DEFAULT_ROTATE_SPEED,
  zoomSpeed = DEFAULT_ZOOM_SPEED,
  wheel = true,
  invert = false,
  buttons,
  fovSpeed,
}: MouseControlsProps) {
  useClaimControlChannel("mouse");
  const vrHost = useContext(WebVRRuntimeContext)?.host;
  const controlsRef = useContext(PanoramaViewContext);
  const { gl, camera, invalidate } = useThree();
  const validateDragRef = useRef<((delta: number) => void) | undefined>(undefined);
  useFrame((_, delta) => validateDragRef.current?.(delta), -1);
  const pointersRef = useRef(
    new Map<number, { x: number; y: number; at: number }>(),
  );
  const optionsRef = useRef({
    rotateSpeed,
    zoomSpeed,
    wheel,
    invert,
    fovSpeed,
  });

  if (!controlsRef) {
    throw new Error("<MouseControls> must be rendered inside <PanoViewer>.");
  }

  optionsRef.current = {
    rotateSpeed,
    zoomSpeed,
    wheel,
    invert,
    fovSpeed,
  };

  useEffect(() => {
    const element = gl.domElement;
    const drag = createPointerDrag(camera, element, () => controlsRef.current, "mouse");
    const allowedButtons = resolveButtons(buttons);
    let lastWheelAt = -Infinity;
    let wheelPrecision = 0;

    const pending = new Set<number>();
    let disposed = false;
    const clearPointers = () => {
      pending.clear();
      for (const pointerId of pointersRef.current.keys()) {
        if (element.hasPointerCapture?.(pointerId)) {
          element.releasePointerCapture?.(pointerId);
        }
      }
      pointersRef.current.clear();
      drag.clear();
      controlsRef.current?.setPointerActive("mouse", false, { cancelled: true });
    };

    validateDragRef.current = (delta) => {
      if (pointersRef.current.size && !drag.valid()) clearPointers();
      else drag.flush(delta);
    };

    if (!enabled) {
      clearPointers();
      return;
    }

    const isMouseLike = (event: PointerEvent) =>
      event.pointerType === "mouse" || event.pointerType === "pen";

    const syncActive = (cancelled = false, brakeOnRegrab = false) => {
      controlsRef.current?.setPointerActive(
        "mouse",
        pointersRef.current.size > 0,
        { cancelled, brakeOnRegrab },
      );
    };

    const beginPointer = (event: PointerEvent) => {
      if (disposed || controlsRef.current?.isInteractionLocked()) {
        return;
      }
      if (pointersRef.current.has(event.pointerId)) {
        return;
      }
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        at: performance.now(),
      });
      try {
        element.setPointerCapture?.(event.pointerId);
      } catch {
        // The pointer can already be inactive if it was released immediately.
      }
      const speed = resolveSpeed(optionsRef.current.rotateSpeed, DEFAULT_ROTATE_SPEED);
      syncActive(false, event.pointerType === "mouse" && speed > 0);
      drag.start({ x: event.clientX, y: event.clientY }, pointerAt(event), event.pointerType);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!isMouseLike(event)) {
        return;
      }
      if (controlsRef.current?.isInteractionLocked()) {
        return;
      }
      if (!allowedButtons.has(event.button)) {
        return;
      }

      event.preventDefault();
      // Hotspot handlers on this same pointerdown acquire the interaction lock
      // synchronously, but this listener runs first. Capturing now makes the
      // next frame drop the pointer, and that lostpointercapture cancels the
      // hotspot drag before it can move. Wait until those handlers have run.
      const pointerId = event.pointerId;
      pending.add(pointerId);
      queueMicrotask(() => {
        if (!pending.delete(pointerId)) {
          return;
        }
        beginPointer(event);
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!isMouseLike(event)) {
        return;
      }
      if (controlsRef.current?.isInteractionLocked()) {
        return;
      }
      const previous = pointersRef.current.get(event.pointerId);
      if (!previous) {
        return;
      }

      event.preventDefault();
      const next = {
        x: event.clientX,
        y: event.clientY,
        at: performance.now(),
      };
      pointersRef.current.set(event.pointerId, next);

      const speed = resolveSpeed(optionsRef.current.rotateSpeed, DEFAULT_ROTATE_SPEED);
      drag.move(next, previous, speed, optionsRef.current.invert, pointerAt(event));
      // The move is applied by the next frame's flush; demand mode needs a wake.
      invalidate();
    };

    const releasePointer = (event: PointerEvent) => {
      pending.delete(event.pointerId);
      const previous = pointersRef.current.get(event.pointerId);
      if (!previous) return;
      if (event.type === "pointerup") {
        const at = pointerAt(event);
        // The last mouse position can arrive on pointerup without a matching move.
        if (event.pointerType === "mouse" && (event.clientX !== previous.x || event.clientY !== previous.y)) {
          const speed = resolveSpeed(optionsRef.current.rotateSpeed, DEFAULT_ROTATE_SPEED);
          drag.move({ x: event.clientX, y: event.clientY }, previous, speed, optionsRef.current.invert, at);
        }
        drag.release(at);
      } else {
        drag.clear();
      }
      pointersRef.current.delete(event.pointerId);
      if (element.hasPointerCapture?.(event.pointerId)) {
        element.releasePointerCapture?.(event.pointerId);
      }
      syncActive(event.type !== "pointerup");
    };

    const onWheel = (event: WheelEvent) => {
      if (!optionsRef.current.wheel) {
        return;
      }
      event.preventDefault();
      if (vrHost?.snapshot.mode) {
        return;
      }

      const speed = resolveSpeed(
        optionsRef.current.zoomSpeed,
        DEFAULT_ZOOM_SPEED,
      );
      const deltaMode = event.deltaMode;
      const delta = wheelZoomDelta(event.deltaY, deltaMode, element.clientHeight, speed);
      if (!delta || !Number.isFinite(delta)) return;
      const at = performance.now();
      wheelPrecision = wheelZoomPrecision(event, at - lastWheelAt, wheelPrecision);
      lastWheelAt = at;
      controlsRef.current?.applyViewDelta({}, {
        source: "mouse", zoomEvent: event,
        gestureZoom: { delta, precision: wheelPrecision, fovCap: optionsRef.current.fovSpeed },
      });
    };

    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", releasePointer);
    element.addEventListener("pointercancel", releasePointer);
    element.addEventListener("lostpointercapture", releasePointer);
    element.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      disposed = true;
      validateDragRef.current = undefined;
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", releasePointer);
      element.removeEventListener("pointercancel", releasePointer);
      element.removeEventListener("lostpointercapture", releasePointer);
      element.removeEventListener("wheel", onWheel);
      clearPointers();
    };
  }, [buttons, controlsRef, enabled, gl, camera, invalidate, vrHost]);

  return null;
}
