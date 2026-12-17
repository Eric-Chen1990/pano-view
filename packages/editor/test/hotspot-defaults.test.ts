import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProjectHotspotDefinition } from "@ericchen1990/pano-view";
import {
  createHotspot,
  hotspotKinds,
  exportDocument,
  readDocument,
} from "../src/document";
import { Field, getField, setHotspotField } from "../src/fields";
import { fieldValue, hotspotFieldDefault } from "../src/hotspot-defaults";
import { HotspotInspector } from "../src/inspector";
import { translator } from "../src/i18n";
import { DocumentHistory } from "../src/history";

const position = { yaw: 10, pitch: 5 };
const noop = () => {};

test("all creation presets have localized unique names and ready-to-use tooltips", () => {
  for (const kind of hotspotKinds) {
    const first = createHotspot(kind, position, "media/resource", {
      t: translator("zh-CN"),
    });
    const second = createHotspot(kind, position, "media/resource", {
      t: translator("zh-CN"),
      hotspots: [first],
    });
    assert.equal(first.label, `${translator("zh-CN")(kind)} 1`);
    assert.equal(second.label, `${translator("zh-CN")(kind)} 2`);
    if (kind === "callout") {
      assert.equal(first.tooltip, undefined);
      assert.equal(first.tooltipTrigger, undefined);
      assert.equal(first.type, "callout");
      if (first.type === "callout") {
        assert.equal(first.trigger, "hover");
        assert.equal(first.content.title, first.label);
      }
    } else {
      assert.equal(first.tooltip, kind === "text" ? undefined : first.label);
      assert.equal(first.tooltipTrigger, "always");
      assert.equal(first.tooltipPlacement, "top");
      assert.equal(first.tooltipOffset, 12);
      assert.equal(first.tooltipAppearance, undefined);
    }
    assert.notEqual(first.id, second.id);
    if ("position" in first) assert.deepEqual(first.position, position);
    else assert.deepEqual(first.vertices, []);
  }
  const first = createHotspot("graphic", position);
  assert.equal(first.label, "Graphic 1");
  const third = { ...first, label: "Graphic 3" };
  assert.equal(
    createHotspot("graphic", position, "", { hotspots: [first, third] }).label,
    "Graphic 2"
  );
  assert.equal(
    createHotspot("graphic", position, "", { hotspots: [third] }).label,
    "Graphic 1"
  );
});

test("name changes and duplication keep customized or cleared tooltip content independent", () => {
  const original = createHotspot("graphic", position);
  const renamed = setHotspotField(original, "label", "A new name");
  assert.equal(renamed.tooltip, original.tooltip);
  const customized = setHotspotField(renamed, "tooltip.text", "Visitor text");
  assert.equal(customized.label, "A new name");
  const image = setHotspotField(
    customized,
    "tooltip.image",
    "media/tooltip.webp"
  );
  assert.deepEqual(image.tooltip, {
    text: "Visitor text",
    image: "media/tooltip.webp",
  });
  const cleared = setHotspotField(image, "tooltip.text", "");
  assert.deepEqual(cleared.tooltip, { text: "", image: "media/tooltip.webp" });
  const hidden = setHotspotField(cleared, "tooltip.image", "");
  const duplicate = { ...structuredClone(hidden), id: "copy" };
  assert.deepEqual(duplicate.tooltip, { text: "", image: "" });
  assert.deepEqual(original.tooltip, original.label);
});

test("defaults follow each viewer type and preserve explicit false, zero and empty text", () => {
  const graphic = createHotspot("graphic", position);
  const polygon = createHotspot("polygon", position);
  assert.equal(hotspotFieldDefault(graphic, "renderOrder"), 0);
  assert.equal(hotspotFieldDefault(polygon, "renderOrder"), 10);
  assert.equal(hotspotFieldDefault(graphic, "width"), 10);
  assert.equal(
    hotspotFieldDefault(createHotspot("video", position), "width"),
    16
  );
  assert.equal(
    hotspotFieldDefault(createHotspot("sequence", position), "loop"),
    true
  );
  assert.equal(
    hotspotFieldDefault(createHotspot("video", position), "muted"),
    false
  );
  assert.equal(
    hotspotFieldDefault(createHotspot("audio", position), "muted"),
    false
  );
  assert.equal(hotspotFieldDefault(graphic, "tooltipOffset"), 12);
  assert.equal(hotspotFieldDefault(graphic, "src"), undefined);
  assert.equal(
    hotspotFieldDefault(createHotspot("iframe", position), "sandbox"),
    undefined
  );
  assert.equal(fieldValue(false, true), false);
  assert.equal(fieldValue(0, 12), 0);
  assert.equal(fieldValue("", "default"), "");
  assert.equal(fieldValue(undefined, 12), 12);

  const overridden = setHotspotField(graphic, "scale", 2);
  const reset = setHotspotField(overridden, "scale", undefined);
  assert.equal("scale" in reset, false);
  assert.equal(
    fieldValue(getField(reset, "scale"), hotspotFieldDefault(reset, "scale")),
    1
  );
});

test("new videos start paused with audio while explicit mute settings round-trip", () => {
  const video = createHotspot("video", position, "media/movie.mp4");
  if (video.type !== "video") assert.fail("expected a video hotspot");
  assert.equal(video.muted, false);
  assert.equal(video.playing ?? hotspotFieldDefault(video, "playing"), false);
  const muted = { ...video, muted: true };
  const document = readDocument({
    schemaVersion: 1,
    scenes: [{ id: "scene", source: { viewerUrl: "pano/viewer.json" }, hotspots: [muted] }],
  });
  assert.deepEqual(JSON.parse(exportDocument(document)).scenes[0].hotspots[0], muted);
});

test("field rendering displays effective defaults without committing them", () => {
  const render = (
    type: "number" | "boolean" | undefined,
    value: unknown,
    defaultValue: unknown
  ) =>
    renderToStaticMarkup(
      createElement(Field, {
        spec: { name: "example", type, defaultValue },
        value,
        onChange: () => assert.fail("render must not commit defaults"),
        onBegin: noop,
        onEnd: noop,
        t: translator("en"),
      })
    );
  assert.match(render("number", undefined, 12), /value="12"/);
  assert.match(render("number", 0, 12), /value="0"/);
  assert.match(render(undefined, "", "fallback"), /value=""/);
  assert.match(render("boolean", undefined, true), /checked=""/);
  assert.doesNotMatch(render("boolean", false, true), /checked=/);
});

test("opening old hotspots presents translated defaults without changing project data or history", () => {
  const old: ProjectHotspotDefinition = {
    id: "legacy",
    type: "sequence",
    label: "Original",
    position,
    src: "media/sprite.webp",
    frameCount: 4,
  };
  const project = {
    schemaVersion: 1 as const,
    scenes: [
      {
        id: "scene",
        source: { viewerUrl: "pano/viewer.json" },
        hotspots: [old],
      },
    ],
  };
  const document = readDocument(project);
  const history = new DocumentHistory(document);
  const before = JSON.stringify(document);
  for (const locale of ["en", "zh-CN"] as const) {
    const html = renderToStaticMarkup(
      createElement(HotspotInspector, {
        hotspot: old,
        scenes: document.scenes,
        t: translator(locale),
        onChange: () => assert.fail("opening inspector must not commit"),
        onBegin: noop,
        onEnd: noop,
        onPick: noop,
        getViewPosition: () => position,
      })
    );
    assert.match(html, /value="always" selected=""/);
    assert.match(html, /value="top" selected=""/);
    assert.match(html, /value="12"/);
    assert.ok(html.includes(translator(locale)("Using default style")));
    assert.ok(html.includes(translator(locale)("Hotspot name")));
    assert.ok(html.includes(translator(locale)("On hover or focus")));
  }
  assert.equal(JSON.stringify(document), before);
  assert.equal(history.past.length, 0);
  assert.equal(old.tooltip, undefined);
  assert.equal(old.loop, undefined);
  assert.equal(old.tooltipTrigger, undefined);
  assert.deepEqual(
    JSON.parse(exportDocument(document)).scenes[0].hotspots[0],
    old
  );

  const edited = {
    ...document,
    scenes: [
      {
        ...document.scenes[0]!,
        hotspots: [setHotspotField(old, "tooltip.text", "")],
      },
    ],
  };
  history.commit(edited);
  assert.equal(history.undo().scenes[0]!.hotspots![0]!.tooltip, undefined);
  assert.equal(history.redo().scenes[0]!.hotspots![0]!.tooltip, "");
  assert.equal(
    readDocument(JSON.parse(exportDocument(edited))).scenes[0]!.hotspots![0]!
      .tooltip,
    ""
  );
});

test("enum defaults have concrete selections without duplicate reset options, while inheritance remains explicit", () => {
  const render = (spec: import("../src/fields").FieldSpec, value: unknown) => renderToStaticMarkup(createElement(Field, {
    spec, value, onChange: noop, onBegin: noop, onEnd: noop, t: translator("en"),
  }));
  const concrete = render({ name: "tooltipTrigger", defaultValue: "always", options: ["always", "hover", "click"] }, undefined);
  assert.match(concrete, /value="always" selected=""/);
  assert.doesNotMatch(concrete, /<option value=""|Use default|Reset:/);
  const override = render({ name: "tooltipOffset", type: "number", defaultValue: 12 }, 0);
  assert.match(override, /value="0"/);
  assert.match(override, /Reset: TooltipOffset|Reset:/);
  assert.match(render({ name: "cursor", options: ["pointer"] }, undefined), /Use viewer default/);
});

test("mode-dependent camera fields are disabled until their controlling mode applies", () => {
  const hotspot = { ...createHotspot("graphic", position), mode: "surface" as const, scaleMode: "fov" as const };
  const render = (value: ProjectHotspotDefinition) => renderToStaticMarkup(createElement(HotspotInspector, {
    hotspot: value, scenes: [], onChange: noop, onBegin: noop, onEnd: noop, onPick: noop, getViewPosition: () => position, t: translator("en"),
  }));
  const html = render(hotspot);
  const inputs = [...html.matchAll(/<input[^>]+>/g)].map((match) => match[0]);
  assert.ok(inputs.some((input) => input.includes('value="10"') && input.includes("disabled")));
  assert.ok(inputs.some((input) => input.includes('value="75"') && !input.includes("disabled")));
  const active = render({ ...hotspot, mode: "billboard", scaleMode: "fixed" });
  assert.doesNotMatch(active, /<input[^>]*disabled[^>]*value="(?:10|75)"/);
});


test("surface controls show effective scaling without rewriting explicit saved preferences", () => {
  const hotspot = { ...createHotspot("graphic", position), mode: "surface" as const, scaleMode: "fixed" as const, tooltipMode: "surface" as const, tooltipScaleMode: "fixed" as const };
  const before = JSON.stringify(hotspot);
  const html = renderToStaticMarkup(createElement(HotspotInspector, { hotspot, scenes: [], t: translator("en"), onChange: () => assert.fail("render must not commit"), onBegin: noop, onEnd: noop, onPick: noop, getViewPosition: () => position }));
  assert.equal((html.match(/<select[^>]*disabled[^>]*>[\s\S]*?<option value="fov" selected=""/g) ?? []).length, 2);
  assert.equal(JSON.stringify(hotspot), before);
  assert.equal(hotspotFieldDefault(createHotspot("graphic", position), "scaleMode"), "fixed");
  for (const kind of ["polygon", "polyline"] as const) {
    const pathHtml = renderToStaticMarkup(createElement(HotspotInspector, { hotspot: createHotspot(kind, position), scenes: [], t: translator("en"), onChange: noop, onBegin: noop, onEnd: noop, onPick: noop, getViewPosition: () => position }));
    assert.ok(!pathHtml.includes("Placement mode"));
    assert.ok(!pathHtml.includes("Camera distance"));
    assert.ok(pathHtml.includes("Tooltip mode"));
  }
});

test("tooltip overrides survive export, history and snippet generation for points and paths", async () => {
  const { buildHotspotBenchSnippet } = await import("../../../apps/playground/src/components/hotspot-bench/build-hotspot-snippet");
  const { cloneDemoHotspots, cloneDemoPolygons, cloneDemoPolylines } = await import("../../../apps/playground/src/utils");
  const hotspots = cloneDemoHotspots().map(h => ({ ...h, tooltipMode: "surface" as const, tooltipScaleMode: "fixed" as const }));
  const polygons = cloneDemoPolygons().map(h => ({ ...h, tooltipMode: "surface" as const, tooltipScaleMode: "fixed" as const }));
  const polylines = cloneDemoPolylines().map(h => ({ ...h, tooltipMode: "surface" as const, tooltipScaleMode: "fixed" as const }));
  for (const item of [...hotspots, ...polygons, ...polylines]) {
    const { code } = buildHotspotBenchSnippet({ selectedId: item.id, hotspots, polygons, polylines });
    assert.ok(code.includes('tooltipMode="surface"'));
    assert.ok(code.includes('tooltipScaleMode="fixed"'));
  }
  for (const label of ['Door "A"', "A &amp; B", "Entry\nNext"]) {
    const hotspot = { ...hotspots[0]!, label };
    const snippet = buildHotspotBenchSnippet({ selectedId: hotspot.id, hotspots: [hotspot], polygons, polylines });
    assert.ok(snippet.code.includes(`ariaLabel={${JSON.stringify(label)}}`));
    assert.equal(snippet.value.label, label);
  }

  const original = createHotspot("polygon", position);
  const doc = readDocument({schemaVersion: 1, scenes: [{id: "s", source: {viewerUrl: "viewer.json"}, hotspots: [{...original, vertices: [position, {yaw:20,pitch:0}, {yaw:20,pitch:20}]}]}]});
  const history = new DocumentHistory(doc);
  const changed = setHotspotField(setHotspotField(doc.scenes[0]!.hotspots![0]!, "tooltipMode", "surface"), "tooltipScaleMode", "fixed");
  const next = {...doc, scenes: [{...doc.scenes[0]!, hotspots: [changed]}]};
  history.commit(next);
  assert.equal(history.undo().scenes[0]!.hotspots![0]!.tooltipMode, undefined);
  assert.equal(history.redo().scenes[0]!.hotspots![0]!.tooltipScaleMode, "fixed");
  assert.deepEqual(readDocument(JSON.parse(exportDocument(next))).scenes[0]!.hotspots![0], changed);
});

test("project and hotspot sizing export only when set and round-trip", () => {
  const graphic = createHotspot("graphic", position);
  const withSizing = { ...graphic, id: `${graphic.id}-off`, sizing: false as const };
  const document = readDocument({
    schemaVersion: 1,
    hotspotSizing: { targetSizePx: 48, maxScale: 1.5 },
    scenes: [
      {
        id: "scene",
        source: { viewerUrl: "pano/viewer.json" },
        hotspots: [withSizing, graphic],
      },
    ],
  });
  const exported = JSON.parse(exportDocument(document));
  assert.deepEqual(exported.hotspotSizing, { targetSizePx: 48, maxScale: 1.5 });
  assert.equal(exported.scenes[0].hotspots[0].sizing, false);
  assert.equal("sizing" in exported.scenes[0].hotspots[1], false);
  assert.deepEqual(readDocument(exported).hotspotSizing, {
    targetSizePx: 48,
    maxScale: 1.5,
  });

  const plain = readDocument({
    schemaVersion: 1,
    scenes: [
      { id: "scene", source: { viewerUrl: "pano/viewer.json" }, hotspots: [graphic] },
    ],
  });
  assert.equal("hotspotSizing" in JSON.parse(exportDocument(plain)), false);
});
