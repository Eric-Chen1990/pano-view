import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePanoProject } from "../src/data";
import { parsePlayerSkin, resolvePlayerChrome } from "../src/player-skin";

const scene = {
  id: "entrance",
  source: {
    viewerConfig: {
      type: "sphereTile",
      multires: { tileSize: 2, levels: [{ width: 4, height: 2 }] },
      indexBase: 0,
      previewUrl: "p.jpg",
      urlTemplate: "%l/%v_%h.jpg",
    },
  },
};

test("a skin stores a template and only valid overrides", () => {
  const skin = {
    template: "simple-light",
    overrides: { accent: "#1d6fbf", radius: 16, menuEdge: "top", menuExpanded: false },
  };
  const parsed = parsePanoProject({ schemaVersion: 1, scenes: [scene], skin });
  assert.deepEqual(parsed.skin, skin);
  assert.equal(parsePanoProject({ schemaVersion: 1, scenes: [scene] }).skin, undefined);
  assert.deepEqual(parsePlayerSkin({ template: "classic-dark", overrides: {} }), { template: "classic-dark" });
  for (const value of [
    { template: "custom" },
    { template: "classic-dark", overrides: { accent: "red" } },
    { template: "classic-dark", overrides: { accent: "#12" } },
    { template: "classic-dark", overrides: { radius: 33 } },
    { template: "classic-dark", overrides: { menuEdge: "center" } },
    { template: "classic-dark", css: "body{}" },
  ]) {
    assert.throws(() => parsePlayerSkin(value), /skin/);
  }
});

test("chrome mapping stays absent without a skin and moves the tour off a top menu", () => {
  const plain = resolvePlayerChrome(undefined);
  assert.equal(plain.style, undefined);
  assert.equal(plain.menuExpanded, true);
  assert.equal(plain.tourAnchor, "top");
  const light = resolvePlayerChrome({
    template: "simple-light",
    overrides: { accent: "#fff", menuEdge: "top", menuExpanded: false },
  });
  assert.equal(light.menuExpanded, false);
  assert.equal(light.tourAnchor, "bottom");
  assert.equal(light.menuAnchor?.align, "top");
  assert.equal(light.menuAppearance?.selectionColor, "#fff");
  assert.equal(light.style?.["--pano-tour-accent-color"], "#102018");
  assert.equal(light.style?.["--pano-dialog-radius"], "16px");
});

test("v2 project readers preserve sparse phone overrides and explicit false values", async () => {
  const { loadPanoProject } = await import("../src/data");
  const { playerDeviceForSize } = await import("../src/player-skin");
  const definition = {
    schemaVersion: 2,
    scenes: [scene],
    skin: {
      template: "classic-dark",
      overrides: { menuItemWidth: 144, menuShowArrows: true },
      devices: { phone: { menuExpanded: false, menuItemWidth: 96, menuShowArrows: false } },
    },
  };
  const parsed = parsePanoProject(definition);
  assert.equal(parsed.schemaVersion, 2);
  assert.deepEqual(parsed.skin, definition.skin);
  for (const project of [
    await loadPanoProject(definition, { baseUrl: "https://example.test/" }),
    await loadPanoProject(definition, { baseUrl: "https://example.test/", mode: "lazy" }),
  ]) {
    const phone = resolvePlayerChrome(project.skin, playerDeviceForSize(844, 390));
    assert.equal(phone.menuExpanded, false);
    assert.equal(phone.menuShowArrows, false);
    assert.equal(phone.menuAppearance?.itemWidth, 96);
    const tablet = resolvePlayerChrome(project.skin, playerDeviceForSize(768, 1024));
    assert.equal(tablet.menuExpanded, true);
    assert.equal(tablet.menuShowArrows, true);
    assert.equal(tablet.menuAppearance?.itemWidth, 144);
  }
  assert.throws(() => parsePlayerSkin({ template: "classic-dark", devices: { phone: { menuItemWidth: 999 } } }), /menuItemWidth/);
  assert.throws(() => parsePanoProject({ ...definition, schemaVersion: 3 }), /Unsupported project schemaVersion/);
});
