import assert from "node:assert/strict";
import { test } from "node:test";
import { EDITOR_CUSTOM_PANEL_MIN_WIDTH } from "../src/panel-splitter";

test("custom panel widths only apply above the 950px container-query band", () => {
  assert.equal(EDITOR_CUSTOM_PANEL_MIN_WIDTH, 951);
  assert.ok(
    EDITOR_CUSTOM_PANEL_MIN_WIDTH > 950,
    "inline --pne-*-width must not override @container (max-width: 950px)",
  );
});
