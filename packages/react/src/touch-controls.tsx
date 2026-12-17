import { useFrame, useThree } from "@react-three/fiber";
import { useContext, useEffect, useRef } from "react";
import { createPointerDrag } from "./pointer-drag";
import { recentMotionVelocity, rememberMotion, type MotionSample } from "./panorama-motion";
import { useClaimControlChannel } from "./control-claims";
import {
  getIphoneLandscapeFullscreenSnapshot,
  subscribeIphoneLandscapeFullscreen,
} from "./ios-landscape-fullscreen";
import { PanoramaViewContext } from "./panorama-view-runtime";
import type { TouchControlsOptions } from "./types";

const DEFAULT_ROTATE_SPEED = 0.35;
const PINCH_SAMPLE_SCALE = 400;

export type TouchControlsProps = TouchControlsOptions;

type PointerSample = { x: number; y: number };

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
    const pinchSamples: MotionSample[] = [];
    const startPinch = (at: number) => {
      const [first, second] = pointersRef.current.values();
      pinchDistanceRef.current = pointerDistance(first!, second!);
      pinchId.current = {};
      pinchSamples.length = 0;
      if (pinchDistanceRef.current > 0) {
        rememberMotion(pinchSamples, { x: Math.log(pinchDistanceRef.current) * PINCH_SAMPLE_SCALE, y: 0 }, at);
      }
    };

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
      pinchSamples.length = 0;
      pending.clear();
      const pointerIds = [...pointersRef.current.keys()];
      pointersRef.current.clear();
      for (const pointerId of pointerIds) {
        if (element.hasPointerCapture?.(pointerId)) {
          element.releasePointerCapture?.(pointerId);
        }
      }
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

    // Safari and some Chromium builds still apply page pinch-zoom unless the
    // default is cancelled. Limit this to gestures that begin on this canvas.
    const suppressBrowserGesture = (event: Event) => {
      if (allowsDocumentScroll) {
        return;
      }
      event.preventDefault();
    };
    const suppressMultiTouchMove = (event: TouchEvent) => {
      if (allowsDocumentScroll || event.touches.length < 2) {
        return;
      }
      event.preventDefault();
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
      });
      try {
        element.setPointerCapture?.(event.pointerId);
      } catch {
        // The pointer can already be inactive if it was released immediately.
      }
      const count = pointersRef.current.size;
      if (count <= 2) controlsRef.current?.setPointerActive("touch", true);
      if (count === 1) {
        drag.start({ x: event.clientX, y: event.clientY }, pointerAt(event));
        dragMoved = false;
      } else if (count === 2) {
        drag.suspend();
        startPinch(pointerAt(event));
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
      };
      pointersRef.current.set(event.pointerId, next);

      const pointers = Array.from(pointersRef.current.values());
      if (pointers.length >= 2) {
        drag.suspend();
        const [first, second] = pointers as [PointerSample, PointerSample, ...PointerSample[]];
        if (!optionsRef.current.pinchZoom || (next !== first && next !== second)) {
          return;
        }
        const distance = pointerDistance(first, second);
        const previousDistance = pinchDistanceRef.current;
        pinchDistanceRef.current = distance;
        if (distance > 0) {
          rememberMotion(pinchSamples, { x: Math.log(distance) * PINCH_SAMPLE_SCALE, y: 0 }, pointerAt(event));
        } else {
          pinchSamples.length = 0;
        }
        if (previousDistance && distance > 0 && pinchId.current) {
          controlsRef.current?.applyViewDelta({}, {
            source: "touch", zoomEvent: event,
            gestureZoom: { delta: Math.log(distance / previousDistance) },
            pinch: { id: pinchId.current, clientX: (first.x + second.x) / 2, clientY: (first.y + second.y) / 2 },
          });
        }
        return;
      }

      const speed = resolveSpeed(optionsRef.current.rotateSpeed, DEFAULT_ROTATE_SPEED);
      if (next.x === previous.x && next.y === previous.y) return;
      if (!dragMoved && pinchSamples.length) {
        pinchSamples.length = 0;
        controlsRef.current?.setPointerActive("touch", true);
      }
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
      const releasedFromPair = [...pointersRef.current.keys()].slice(0, 2).includes(event.pointerId);
      const cancelled = event.type !== "pointerup";
      if (cancelled) {
        clearPointers();
        return;
      }
      if (!pinch && dragMoved) drag.release(pointerAt(event));
      else if (releasedFromPair) drag.clear();
      pointersRef.current.delete(event.pointerId);
      if (element.hasPointerCapture?.(event.pointerId)) {
        element.releasePointerCapture?.(event.pointerId);
      }
      if (pointersRef.current.size < 2) {
        if (pinchId.current) controlsRef.current?.endPortalPinch(pinchId.current, false);
        pinchId.current = null;
        pinchDistanceRef.current = null;
      } else if (releasedFromPair) {
        if (pinchId.current) controlsRef.current?.endPortalPinch(pinchId.current, true);
        controlsRef.current?.setPointerActive("touch", true);
        drag.start(pointersRef.current.values().next().value!, pointerAt(event));
        drag.suspend();
        startPinch(pointerAt(event));
      }
      const remaining = pointersRef.current.values().next().value;
      // Normal pinch releases may arrive separately. Keep the zoom sample until
      // the last finger lifts, another gesture starts, or the sample expires.
      if (!remaining) {
        const velocity = recentMotionVelocity(pinchSamples, pointerAt(event), 1).x / PINCH_SAMPLE_SCALE;
        controlsRef.current?.setPointerActive("touch", false, { zoomVelocity: velocity });
        pinchSamples.length = 0;
      }
      if (remaining && pointersRef.current.size === 1) {
        drag.start(remaining, pointerAt(event));
        dragMoved = false;
      }
    };

    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", releasePointer);
    element.addEventListener("pointercancel", releasePointer);
    element.addEventListener("lostpointercapture", releasePointer);
    element.addEventListener("gesturestart", suppressBrowserGesture, { passive: false });
    element.addEventListener("gesturechange", suppressBrowserGesture, { passive: false });
    element.addEventListener("touchmove", suppressMultiTouchMove, { passive: false });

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
      element.removeEventListener("gesturestart", suppressBrowserGesture);
      element.removeEventListener("gesturechange", suppressBrowserGesture);
      element.removeEventListener("touchmove", suppressMultiTouchMove);
      clearPointers();
    };
  }, [controlsRef, enabled, gl, camera, invalidate]);

  return null;
}
