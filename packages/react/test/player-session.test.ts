import assert from "node:assert/strict";
import { test } from "node:test";
import { sceneNavigationDisabled, shouldAutoStartTour, visitorOpeningRequired } from "../src/ui/player-session";

test("scene navigation uses the scene index rather than the toolbar button order", () => {
  assert.equal(sceneNavigationDisabled("previous", 0, 2), true);
  assert.equal(sceneNavigationDisabled("next", 0, 2), false);
  assert.equal(sceneNavigationDisabled("previous", 1, 2), false);
  assert.equal(sceneNavigationDisabled("next", 1, 2), true);
  assert.equal(sceneNavigationDisabled("previous", 0, 2, true), false);
  assert.equal(sceneNavigationDisabled("next", 1, 2, true), false);
  assert.equal(sceneNavigationDisabled("next", 0, 1), false);
});

test("visitor sessions skip the opening for the current view and start the tour only after entering", () => {
  assert.equal(visitorOpeningRequired(true, true), false);
  assert.equal(visitorOpeningRequired(false, true), true);
  assert.equal(visitorOpeningRequired(false, false), false);
  assert.equal(shouldAutoStartTour({ startTour: true, skipOpening: true, started: true }), false);
  assert.equal(shouldAutoStartTour({ startTour: true, skipOpening: false, started: false }), false);
  assert.equal(shouldAutoStartTour({ startTour: true, skipOpening: false, started: true }), true);
  assert.equal(shouldAutoStartTour({ startTour: false, skipOpening: false, started: true }), false);
});
