import assert from "node:assert/strict";
import { test } from "node:test";
import { createVREnterGate, shouldForwardGyroDenied } from "../src/webvr/enter-gate";

test("a new enter attempt cancels the previous one", () => {
  const gate = createVREnterGate();
  const first = gate.begin();
  const second = gate.begin();
  assert.equal(gate.outcome(first, true, true), "cancel");
  assert.equal(gate.outcome(second, true, true), "enter");
});

test("leaving or unmounting during permission does not report a denial", () => {
  const gate = createVREnterGate();
  const request = gate.begin();
  gate.invalidate();
  assert.equal(gate.outcome(request, true, true), "cancel");
  assert.equal(gate.outcome(request, false, true), "cancel");
  const active = gate.begin();
  assert.equal(gate.outcome(active, false, false), "cancel");
});

test("one permission denial is reported by the enter attempt and not by gyro", () => {
  const gate = createVREnterGate();
  const request = gate.begin();
  assert.equal(gate.outcome(request, false, true), "deny");
  assert.equal(gate.outcome(request, false, true), "deny");
  assert.equal(shouldForwardGyroDenied(true, false), false);
  assert.equal(shouldForwardGyroDenied(false, false), false);
  assert.equal(shouldForwardGyroDenied(false, true), true);
});
