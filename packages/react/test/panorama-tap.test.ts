import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPanoramaTap,
  PANORAMA_TAP_MAX_HOLD_MS,
  PANORAMA_TAP_SLOP_PX,
  pointerMovedBeyondTapSlop,
} from "../src/video/panorama-tap";

function pointer(overrides: Partial<PointerEvent> = {}): PointerEvent {
  return {
    button: 0,
    clientX: 100,
    clientY: 100,
    detail: 1,
    isPrimary: true,
    pointerId: 1,
    timeStamp: 1_000,
    ...overrides,
  } as PointerEvent;
}

test("consumes a single completed tap and keeps its activation event identities", () => {
  const tap = createPanoramaTap();
  const down = pointer();
  const up = pointer({ clientX: 103, timeStamp: 1_100 });
  tap.start(down);
  tap.move(up);
  tap.end(up);
  const gesture = tap.take(pointer({ clientX: 103, timeStamp: 1_100 }));
  assert.equal(gesture?.start, down);
  assert.equal(gesture?.end, up);
  assert.equal(tap.take(pointer()), undefined);
});

test("rejects a drag that returns to its starting point", () => {
  const tap = createPanoramaTap();
  tap.start(pointer());
  tap.move(pointer({ clientX: 100 + PANORAMA_TAP_SLOP_PX + 1, timeStamp: 1_050 }));
  tap.move(pointer({ timeStamp: 1_080 }));
  tap.end(pointer({ timeStamp: 1_100 }));
  assert.equal(tap.take(pointer({ timeStamp: 1_100 })), undefined);
});

test("rejects additional contacts, cancellation, and clicks outside the pointer gesture", () => {
  const tap = createPanoramaTap();
  tap.start(pointer());
  tap.clear(); // A second pointerdown or pointercancel clears the current gesture.
  tap.start(pointer({ isPrimary: false, pointerId: 2 }));
  tap.end(pointer());
  assert.equal(tap.take(pointer()), undefined);

  tap.start(pointer());
  tap.end(pointer({ pointerId: 2 }));
  assert.equal(tap.take(pointer()), undefined);

  tap.start(pointer());
  tap.end(pointer());
  assert.equal(tap.take(pointer({ detail: 0 })), undefined);

  tap.start(pointer({ button: 2 }));
  tap.end(pointer({ button: 2 }));
  assert.equal(tap.take(pointer({ button: 2 })), undefined);
});

test("rejects a long press that stays inside the tap slop", () => {
  const tap = createPanoramaTap();
  const down = pointer({ timeStamp: 1_000 });
  const up = pointer({ clientX: 102, timeStamp: 1_000 + PANORAMA_TAP_MAX_HOLD_MS + 1 });
  tap.start(down);
  tap.end(up);
  assert.equal(tap.take(pointer({ clientX: 102, timeStamp: up.timeStamp })), undefined);
});

test("accepts a short tap at the edge of the slop", () => {
  const tap = createPanoramaTap();
  const down = pointer({ timeStamp: 2_000 });
  const up = pointer({
    clientX: 100 + PANORAMA_TAP_SLOP_PX,
    timeStamp: 2_000 + PANORAMA_TAP_MAX_HOLD_MS,
  });
  tap.start(down);
  tap.move(up);
  tap.end(up);
  assert.ok(tap.take(pointer({
    clientX: 100 + PANORAMA_TAP_SLOP_PX,
    timeStamp: up.timeStamp,
  })));
});

test("pointerMovedBeyondTapSlop matches the shared CSS-pixel threshold", () => {
  assert.equal(
    pointerMovedBeyondTapSlop({ clientX: 10, clientY: 10 }, { clientX: 10, clientY: 10 }),
    false,
  );
  assert.equal(
    pointerMovedBeyondTapSlop(
      { clientX: 10, clientY: 10 },
      { clientX: 10 + PANORAMA_TAP_SLOP_PX, clientY: 10 },
    ),
    false,
  );
  assert.equal(
    pointerMovedBeyondTapSlop(
      { clientX: 10, clientY: 10 },
      { clientX: 10 + PANORAMA_TAP_SLOP_PX + 1, clientY: 10 },
    ),
    true,
  );
});
