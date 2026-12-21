import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EDITOR_CUSTOM_PANEL_MIN_WIDTH,
  EDITOR_INSPECTOR_MIN_WIDTH,
  EDITOR_LIBRARY_MIN_WIDTH,
  EDITOR_MIN_CENTER_WIDTH,
  clampEditorPanelWidths,
  editorPanelDragMax,
} from "../src/panel-splitter";

test("custom panel widths only apply above the 950px container-query band", () => {
  assert.equal(EDITOR_CUSTOM_PANEL_MIN_WIDTH, 951);
  assert.ok(
    EDITOR_CUSTOM_PANEL_MIN_WIDTH > 950,
    "inline --pne-*-width must not override @container (max-width: 950px)",
  );
});

test("wide layouts keep preferred panel widths when the center still fits", () => {
  assert.deepEqual(
    clampEditorPanelWidths({
      workspaceWidth: 1280,
      libraryWidth: 252,
      inspectorWidth: 286,
      libraryOpen: true,
      inspectorOpen: true,
    }),
    { libraryWidth: 252, inspectorWidth: 286 },
  );
});

test("wide layouts shrink both open panels so the canvas keeps a minimum width", () => {
  const next = clampEditorPanelWidths({
    workspaceWidth: 1000,
    libraryWidth: 420,
    inspectorWidth: 480,
    libraryOpen: true,
    inspectorOpen: true,
  });
  assert.ok(next.libraryWidth >= EDITOR_LIBRARY_MIN_WIDTH);
  assert.ok(next.inspectorWidth >= EDITOR_INSPECTOR_MIN_WIDTH);
  assert.equal(
    1000 - 48 - 4 - 4 - next.libraryWidth - next.inspectorWidth >= EDITOR_MIN_CENTER_WIDTH,
    true,
  );
});

test("a closed inspector lets the library use the remaining budget", () => {
  const next = clampEditorPanelWidths({
    workspaceWidth: 1000,
    libraryWidth: 420,
    inspectorWidth: 480,
    libraryOpen: true,
    inspectorOpen: false,
  });
  assert.equal(next.libraryWidth, 420);
  assert.equal(1000 - 48 - 4 - next.libraryWidth >= EDITOR_MIN_CENTER_WIDTH, true);
});

test("dragging a panel cannot consume the reserved canvas width", () => {
  assert.equal(
    editorPanelDragMax({
      side: "library",
      workspaceWidth: 1000,
      libraryWidth: 252,
      inspectorWidth: 286,
      libraryOpen: true,
      inspectorOpen: true,
    }),
    1000 - 48 - 4 - 4 - 286 - EDITOR_MIN_CENTER_WIDTH,
  );
  assert.equal(
    editorPanelDragMax({
      side: "inspector",
      workspaceWidth: 1000,
      libraryWidth: 252,
      inspectorWidth: 286,
      libraryOpen: true,
      inspectorOpen: true,
    }),
    1000 - 48 - 4 - 4 - 252 - EDITOR_MIN_CENTER_WIDTH,
  );
});
