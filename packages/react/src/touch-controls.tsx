import { useFrame, useThree } from "@react-three/fiber";
import { useContext, useEffect, useRef } from "react";
import { createPointerDrag } from "./pointer-drag";
import { useClaimControlChannel } from "./control-claims";
import {
  getIphoneLandscapeFullscreenSnapshot,
  subscribeIphoneLandscapeFullscreen,
} from "./ios-landscape-fullscreen";
import { PanoramaViewContext } from "./panorama-view-runtime";
import type { TouchControlsOptions } from "./types";

const DEFAULT_ROTATE_SPEED = 0.35;

export type TouchControlsProps = TouchControlsOptions;

type PointerSample = {
  x: number;
  y: number;
  at: number;
};

function pointerAt(event: PointerEvent): number {
  return event.timeStamp > 0 ? event.timeStamp : performance.now();
}

function resolveSpeed(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) && value! >= 0 ? value! : fallback;
}

function pointerDistance(a: PointerSample, b: PointerSample): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Adds touch drag and pinch-zoom navigation to the nearest PanoViewer.
 * Enabled by default; render this component only to override properties.
 */
export function TouchControls({
  enabled = true,
  rotateSpeed = DEFAULT_ROTATE_SPEED,
  invert = false,
  pinchZoom = true,
}: TouchControlsProps) {
  useClaimControlChannel("touch");
  const controlsRef = useContext(PanoramaViewContext);
  const { gl, camera, invalidate } = useThree();
  const validateDragRef = useRef<((delta: number) => void) | undefined>(undefined);
  useFrame((_, delta) => validateDragRef.current?.(delta), -1);
  const pointersRef = useRef(new Map<number, PointerSample>());
  const pinchDistanceRef = useRef<number | null>(null);
  const pinchId = useRef<object | null>(null);
  const optionsRef = useRef({ rotateSpeed, invert, pinchZoom });

  if (!controlsRef) {
    throw new Error("<TouchControls> must be rendered inside <PanoViewer>.");
  }

  optionsRef.current = { rotateSpeed, invert, pinchZoom };

  useEffect(() => {
    const element = gl.domElement;
    const drag = createPointerDrag(camera, element, () => controlsRef.current, "touch");

    const pending = new Set<number>();
    let disposed = false;
    const canScrollDocument = () => {
      const { allowsDocumentScroll, element: fullscreenViewer } = getIphoneLandscapeFullscreenSnapshot();
      return allowsDocumentScroll && fullscreenViewer === element.closest("[data-pano-viewer]");
    };
    let allowsDocumentScroll = canScrollDocument();
    let dragMoved = false;
    const clearPointers = () => {
      if (pinchId.current) controlsRef.current?.endPortalPinch(pinchId.current, true);
      pinchId.current = null;
      pending.clear();
      for (const pointerId of pointersRef.current.keys()) {
        if (element.hasPointerCapture?.(pointerId)) {
          element.releasePointerCapture?.(pointerId);
        }
      }
      pointersRef.current.clear();
      drag.clear();
      pinchDistanceRef.current = null;
      controlsRef.current?.setPointerActive("touch", false, { cancelled: true });
    };

    validateDragRef.current = (delta) => {
      if (pointersRef.current.size && !drag.valid()) clearPointers();
      else drag.flush(delta);
    };

    if (!enabled) {
      clearPointers();
      return;
    }

    const previousTouchAction = element.style.touchAction;
    element.style.touchAction = allowsDocumentScroll ? "pan-y" : "none";
    const unsubscribeIphone = subscribeIphoneLandscapeFullscreen(() => {
      const next = canScrollDocument();
      if (next === allowsDocumentScroll) {
        return;
      }
      allowsDocumentScroll = next;
      element.style.touchAction = next ? "pan-y" : "none";
      if (next) {
        clearPointers();
      }
    });

    const syncActive = (cancelled = false) => {
      controlsRef.current?.setPointerActive(
        "touch",
        pointersRef.current.size > 0,
        { cancelled },
      );
    };

    const beginPointer = (event: PointerEvent) => {
      if (disposed || controlsRef.current?.isInteractionLocked()) {
        return;
      }
      if (allowsDocumentScroll) {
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
      syncActive();
      drag.start({ x: event.clientX, y: event.clientY }, pointerAt(event));
      dragMoved = false;

      if (pointersRef.current.size >= 2) {
        drag.suspend();
        if (!pinchId.current) pinchId.current = {};
        const [first, second] = Array.from(pointersRef.current.values());
        pinchDistanceRef.current = pointerDistance(first!, second!);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") {
        return;
      }
      if (controlsRef.current?.isInteractionLocked()) {
        return;
      }
      if (allowsDocumentScroll) {
        return;
      }

      event.preventDefault();
      // Same turn as mouse controls: a hotspot locks this pointerdown before
      // the view drag may capture it. See MouseControls.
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
      if (event.pointerType !== "touch") {
        return;
      }
      if (controlsRef.current?.isInteractionLocked()) {
        return;
      }
      const previous = pointersRef.current.get(event.pointerId);
      if (!previous) {
        return;
      }
      if (allowsDocumentScroll) {
        return;
      }

      event.preventDefault();
      const next: PointerSample = {
        x: event.clientX,
        y: event.clientY,
        at: performance.now(),
      };
      pointersRef.current.set(event.pointerId, next);

      const pointers = Array.from(pointersRef.current.values());
      if (pointers.length >= 2) {
        drag.suspend();
        if (!optionsRef.current.pinchZoom) {
          return;
        }
        const distance = pointerDistance(pointers[0]!, pointers[1]!);
        const previousDistance = pinchDistanceRef.current;
        pinchDistanceRef.current = distance;
        if (previousDistance && distance > 0 && pinchId.current) {
          const view = controlsRef.current?.getTargetView();
          if (view) {
            const nextFov = view.fov * (previousDistance / distance);
            const [first, second] = pointers as [PointerSample, PointerSample, ...PointerSample[]];
            controlsRef.current?.applyViewDelta(
              { fov: nextFov - view.fov },
              {
                recordVelocity: true, source: "touch", zoomEvent: event,
                pinch: { id: pinchId.current, clientX: (first.x + second.x) / 2, clientY: (first.y + second.y) / 2 },
              },
            );
          }
        }
        return;
      }

      const speed = resolveSpeed(optionsRef.current.rotateSpeed, DEFAULT_ROTATE_SPEED);
      dragMoved = true;
      drag.move(next, previous, speed, optionsRef.current.invert, pointerAt(event));
      // The move is applied by the next frame's flush; demand mode needs a wake.
      invalidate();
    };

    const releasePointer = (event: PointerEvent) => {
      pending.delete(event.pointerId);
      if (!pointersRef.current.has(event.pointerId)) {
        return;
      }
      const pinch = pointersRef.current.size >= 2;
      const cancelled = event.type !== "pointerup";
      if (!cancelled && !pinch && dragMoved) drag.release();
      else drag.clear();
      pointersRef.current.delete(event.pointerId);
      if (element.hasPointerCapture?.(event.pointerId)) {
        element.releasePointerCapture?.(event.pointerId);
      }
      if (pointersRef.current.size < 2) {
        if (pinchId.current) controlsRef.current?.endPortalPinch(pinchId.current, cancelled);
        pinchId.current = null;
        pinchDistanceRef.current = null;
      } else if (pinch) {
        if (pinchId.current) controlsRef.current?.endPortalPinch(pinchId.current, true);
        pinchId.current = {};
        const [first, second] = Array.from(pointersRef.current.values());
        pinchDistanceRef.current = pointerDistance(first!, second!);
      }
      const remaining = pointersRef.current.values().next().value;
      // Normal pinch releases may arrive separately. Keep the zoom sample until
      // the last finger lifts, another gesture starts, or the sample expires.
      if (!remaining || cancelled) syncActive(cancelled);
      if (remaining) {
        drag.start(remaining, pointerAt(event));
        dragMoved = false;
      }
    };

    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", releasePointer);
    element.addEventListener("pointercancel", releasePointer);
    element.addEventListener("lostpointercapture", releasePointer);

    return () => {
      disposed = true;
      validateDragRef.current = undefined;
      unsubscribeIphone();
      element.style.touchAction = previousTouchAction;
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", releasePointer);
      element.removeEventListener("pointercancel", releasePointer);
      element.removeEventListener("lostpointercapture", releasePointer);
      clearPointers();
    };
  }, [controlsRef, enabled, gl, camera, invalidate]);

  return null;
}
