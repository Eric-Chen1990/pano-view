import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createGyroControlClaims,
  gyroViewIsControlled,
  ordinaryGyroShouldDrive,
  setGyroControlClaim,
} from "../src/gyro-control";

test("VR exit restores ordinary gyro only when that session is still enabled", () => {
  const claims = createGyroControlClaims();
  setGyroControlClaim(claims, "ordinary", true);
  assert.equal(gyroViewIsControlled(claims), true);

  setGyroControlClaim(claims, "vr", true);
  assert.equal(ordinaryGyroShouldDrive("mobilevr"), false);
  assert.equal(ordinaryGyroShouldDrive("fake"), false);
  assert.equal(ordinaryGyroShouldDrive("webxr"), false);
  assert.equal(gyroViewIsControlled(claims), true);

  setGyroControlClaim(claims, "vr", false);
  assert.equal(ordinaryGyroShouldDrive(null), true);
  assert.equal(claims.ordinary, true);
  assert.equal(gyroViewIsControlled(claims), true);
});

test("disabling ordinary gyro during VR leaves the view uncontrolled after exit", () => {
  const claims = createGyroControlClaims();
  setGyroControlClaim(claims, "ordinary", true);
  setGyroControlClaim(claims, "vr", true);
  setGyroControlClaim(claims, "ordinary", false);
  assert.equal(gyroViewIsControlled(claims), true);
  setGyroControlClaim(claims, "vr", false);
  assert.equal(gyroViewIsControlled(claims), false);
});

test("repeated VR enter and exit keeps ordinary gyro control across sessions", () => {
  const claims = createGyroControlClaims();
  setGyroControlClaim(claims, "ordinary", true);
  for (let session = 0; session < 3; session += 1) {
    setGyroControlClaim(claims, "vr", true);
    assert.equal(gyroViewIsControlled(claims), true);
    setGyroControlClaim(claims, "vr", false);
    assert.equal(gyroViewIsControlled(claims), true);
    assert.equal(claims.ordinary, true);
  }
});

test("fake VR without an ordinary gyro session turns control off on exit", () => {
  const claims = createGyroControlClaims();
  setGyroControlClaim(claims, "vr", true);
  assert.equal(gyroViewIsControlled(claims), true);
  const exit = setGyroControlClaim(claims, "vr", false);
  assert.equal(exit.effectiveChanged, true);
  assert.equal(gyroViewIsControlled(claims), false);
});
