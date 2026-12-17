/** CSS-pixel travel allowed before a press counts as a drag instead of a tap. */
export const PANORAMA_TAP_SLOP_PX = 5;

/** Presses held longer than this are treated as long-press, not a tap. */
export const PANORAMA_TAP_MAX_HOLD_MS = 500;

export function pointerMovedBeyondTapSlop(
  start: { clientX: number; clientY: number },
  point: { clientX: number; clientY: number },
  slop = PANORAMA_TAP_SLOP_PX,
): boolean {
  return Math.hypot(point.clientX - start.clientX, point.clientY - start.clientY) > slop;
}

function pointerHoldMs(start: PointerEvent, end: { timeStamp: number }): number {
  const startAt = start.timeStamp > 0 ? start.timeStamp : 0;
  const endAt = end.timeStamp > 0 ? end.timeStamp : startAt;
  return Math.max(0, endAt - startAt);
}

/** Match a surface click to one completed pointer gesture, including its full travel. */
export function createPanoramaTap() {
  let down: PointerEvent | undefined;
  let up: PointerEvent | undefined;

  const clear = () => {
    down = undefined;
    up = undefined;
  };

  return {
    clear,
    start(event: PointerEvent) {
      if (event.isPrimary && event.button === 0) down = event;
    },
    move(event: PointerEvent) {
      if (down && !up && down.pointerId === event.pointerId && pointerMovedBeyondTapSlop(down, event)) {
        clear();
      }
    },
    end(event: PointerEvent) {
      if (!down || down.pointerId !== event.pointerId) return;
      if (
        event.button !== 0 ||
        pointerMovedBeyondTapSlop(down, event) ||
        pointerHoldMs(down, event) > PANORAMA_TAP_MAX_HOLD_MS
      ) {
        clear();
      } else {
        up = event;
      }
    },
    take(event: MouseEvent) {
      const start = down;
      const end = up;
      clear();
      if (!start || !end || event.button !== 0 || event.detail === 0) return;
      if (pointerMovedBeyondTapSlop(start, event)) return;
      if (pointerHoldMs(start, end) > PANORAMA_TAP_MAX_HOLD_MS) return;
      if ("pointerId" in event && event.pointerId !== start.pointerId) return;
      return { start, end };
    },
  };
}
