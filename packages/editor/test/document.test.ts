import assert from "node:assert/strict";
import { applyStyleToHotspot, removeContentStyle } from "../src/content-style-document";
import { test } from "node:test";
import {
  loadPanoProject,
  parsePanoProject,
  resolveContentHotspot,
  resolveContentMarker,
  resolveContentPopup,
  setHotspotAction,
  type PanoProjectDefinition,
  type ProjectContentStyle,
  type ProjectHotspotDefinition,
  type ViewerConfig,
} from "@ericchen1990/pano-view/data";
import {
  exportDocument,
  removeScene,
  moveScene,
  readDocument,
  emptyProject,
} from "../src/document";
import { DocumentHistory } from "../src/history";
import type { HotspotCorners } from "@ericchen1990/pano-view";

const config: ViewerConfig = {
  type: "tile",
  multires: { tileSize: 512, levels: [512] },
  previewUrl: "preview.webp",
  urlTemplate: "tiles/%s/%l/%v_%h.webp",
  previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
};
const point = { position: { yaw: 10, pitch: 5 } };

test("deleting a portal destination preserves the doorway for rebinding and undo", () => {
  const source = { viewerConfig: config };
  const portal: ProjectHotspotDefinition = {
    id: "door", type: "portal", ...point, width: 10, height: 16,
    events: { click: { type: "scene", sceneId: "b" } },
  };
  const project: PanoProjectDefinition = { schemaVersion: 1, scenes: [
    { id: "a", source, hotspots: [portal] }, { id: "b", source }, { id: "c", source },
  ] };
  const history = new DocumentHistory(project);
  const deleted = readDocument(removeScene(project, "b"));
  history.commit(deleted);
  const unbound = deleted.scenes[0]!.hotspots![0]!;
  assert.equal(unbound.type, "portal");
  assert.deepEqual(unbound.position, portal.position);
  assert.equal(unbound.events, undefined);
  assert.throws(() => exportDocument(deleted), /requires a target scene/);
  assert.deepEqual(history.undo().scenes[0]!.hotspots, [portal]);
  const rebound = setHotspotAction(unbound, "click", { type: "scene", sceneId: "c" });
  deleted.scenes[0]!.hotspots = [rebound];
  assert.deepEqual(readDocument(JSON.parse(exportDocument(deleted))).scenes[0]!.hotspots, [rebound]);
});
const hotspots: ProjectHotspotDefinition[] = [
  {
    id: "image",
    type: "image",
    ...point,
    src: "media/marker.webp",
    referenceFov: 60,
    tooltip: { image: "media/tooltip.webp", imageAlt: "An image" },
  },
  {
    id: "graphic",
    type: "graphic",
    ...point,
    graphic: {
      kind: "path",
      path: "M0 0H10V10Z",
      viewBox: [0, 0, 10, 10],
      strokeWidth: 3,
    },
  },
  {
    id: "sequence",
    type: "sequence",
    ...point,
    src: "media/sprite.webp",
    frameCount: 8,
    fps: 10,
  },
  {
    id: "video",
    type: "video",
    ...point,
    src: "media/movie.mp4",
    poster: "media/poster.webp",
    crossOrigin: "use-credentials",
    playsInline: true,
  },
  {
    id: "audio",
    type: "audio",
    format: ["mp3", "ogg"],
    ...point,
    src: ["media/audio.mp3", "media/audio.ogg"],
    icon: "media/icon.svg",
    pauseWhenHidden: false,
  },
  {
    id: "text",
    type: "text",
    ...point,
    text: "blob: can appear in prose",
    fontWeight: "bold",
    padding: 8,
    lineHeight: 1.5,
    borderRadius: 3,
    tooltipAppearance: { border: "1px solid red", letterSpacing: 1 },
  },
  {
    id: "iframe",
    type: "iframe",
    ...point,
    src: "media/card.html",
    allow: "fullscreen",
    sandbox: "allow-scripts",
    referrerPolicy: "no-referrer",
  },
  {
    id: "polygon",
    type: "polygon",
    vertices: [
      { yaw: -10, pitch: 0 },
      { yaw: 10, pitch: 0 },
      { yaw: 0, pitch: 10 },
    ],
    strokeGapSize: 3,
    fillOpacity: 0.2,
  },
  {
    id: "polyline",
    type: "polyline",
    vertices: [
      { yaw: -10, pitch: -5 },
      { yaw: 10, pitch: -5 },
    ],
    strokeDashSize: 5,
    action: { type: "scene", sceneId: "b" },
  },
];
function project(): PanoProjectDefinition {
  return {
    schemaVersion: 1,
    title: "Roundtrip",
    initialSceneId: "a",
    scenes: [
      {
        id: "a",
        source: { viewerConfig: config, baseUrl: "panos/a/" },
        hotspots: structuredClone(hotspots),
      },
      {
        id: "b",
        source: { viewerConfig: config, baseUrl: "panos/b/" },
        hotspots: [],
      },
    ],
  };
}

test("all nine hotspot types roundtrip unchanged and exported JSON loads as a static tour", async () => {
  const original = project();
  const before = structuredClone(original);
  original.scenes[0]!.hotspots![0]!.label = "Edited image";
  const saved = JSON.parse(exportDocument(original)) as PanoProjectDefinition;
  assert.deepEqual(parsePanoProject(saved), { ...parsePanoProject(original), schemaVersion: 2 });
  assert.deepEqual(
    saved.scenes[0]!.hotspots!.slice(1),
    before.scenes[0]!.hotspots!.slice(1),
  );
  const loaded = await loadPanoProject(saved, {
    baseUrl: "https://static.test/tour/",
  });
  assert.equal(
    loaded.scenes[0]!.scene.previewUrl,
    "https://static.test/tour/panos/a/preview.webp",
  );
  const image = loaded.scenes[0]!.hotspots[0]!;
  assert.equal(
    "src" in image && image.src,
    "https://static.test/tour/media/marker.webp",
  );
  assert.equal(loaded.scenes[0]!.hotspots.length, 9);
  assert.ok(!exportDocument(original).includes("pano-editor.invalid"));
});

test("image and video anchors roundtrip through project JSON and reject invalid shapes", () => {
  const corners: HotspotCorners = [
    { yaw: 174, pitch: 8 }, { yaw: -176, pitch: 9 },
    { yaw: -172, pitch: -6 }, { yaw: 170, pitch: -8 },
  ];
  const original = project();
  original.scenes[0]!.hotspots = [
    { id: "image", type: "image", ...point, src: "media/image.webp", corners },
    { id: "video", type: "video", ...point, src: "media/movie.mp4", poster: "media/poster.webp", corners },
  ];
  assert.deepEqual(readDocument(JSON.parse(exportDocument(original))).scenes[0]!.hotspots, original.scenes[0]!.hotspots);
  const [a, b, c, d] = corners;
  const image = original.scenes[0]!.hotspots[0]!;
  original.scenes[0]!.hotspots[0] = { ...image, type: "image", src: "media/image.webp", corners: [a, c, b, d] };
  assert.throws(() => readDocument(original), /hotspots\[0\]\.corners/);
});

test("image point anchor and animation roundtrip through project JSON", () => {
  const original = project();
  original.scenes[0]!.hotspots = [
    {
      id: "pin",
      type: "image",
      ...point,
      src: "media/pin.webp",
      anchor: { x: 0.37, y: 0.82 },
      animation: { preset: "breathe", periodMs: 2400, intensity: 0.55 },
    },
  ];
  const loaded = readDocument(JSON.parse(exportDocument(original)));
  assert.deepEqual(loaded.scenes[0]!.hotspots, original.scenes[0]!.hotspots);
});

test("scene deletion clears incoming actions atomically and undo restores them", () => {
  const history = new DocumentHistory(project());
  history.commit(removeScene(history.current, "b"));
  assert.equal(history.current.scenes.length, 1);
  assert.equal(history.current.scenes[0]!.hotspots!.at(-1)!.action, undefined);
  assert.equal(
    history.undo().scenes[0]!.hotspots!.at(-1)!.action?.sceneId,
    "b",
  );
  history.redo();
  assert.equal(history.current.scenes.length, 1);
  assert.equal(removeScene(history.current, "a").initialSceneId, undefined);
});

test("scene deletion removes map spots that target the scene", () => {
  const original = project();
  original.map = {
    image: "maps/floor.svg",
    spots: [
      { id: "a-spot", sceneId: "a", x: 0.2, y: 0.3, heading: 0 },
      { id: "b-spot", sceneId: "b", x: 0.7, y: 0.4, heading: 90 },
    ],
  };
  const next = removeScene(original, "b");
  assert.deepEqual(
    next.map?.spots.map((spot) => spot.id),
    ["a-spot"],
  );
});

test("scene reordering preserves scene data, the initial scene and links, and supports undo", () => {
  const original = project();
  original.scenes.push({ id: "c", source: { viewerConfig: config } });
  const history = new DocumentHistory(original);
  history.commit(moveScene(history.current, "a", "c"));
  assert.deepEqual(history.current.scenes.map((scene) => scene.id), ["b", "a", "c"]);
  assert.equal(history.current.initialSceneId, "a");
  assert.equal(history.current.scenes[1], original.scenes[0]);
  assert.equal(history.current.scenes[1]!.hotspots!.at(-1)!.action?.sceneId, "b");
  assert.deepEqual(original.scenes.map((scene) => scene.id), ["a", "b", "c"]);
  history.commit(moveScene(history.current, "c", "b"));
  assert.deepEqual(history.current.scenes.map((scene) => scene.id), ["c", "b", "a"]);
  history.commit(moveScene(history.current, "c"));
  assert.deepEqual(history.current.scenes.map((scene) => scene.id), ["b", "a", "c"]);
  assert.deepEqual(history.undo().scenes.map((scene) => scene.id), ["c", "b", "a"]);
  assert.deepEqual(history.redo().scenes.map((scene) => scene.id), ["b", "a", "c"]);
});

test("invalid and unchanged reorder targets preserve the original document", () => {
  const original = project();
  assert.equal(moveScene(original, "a", "a"), original);
  assert.equal(moveScene(original, "a", "b"), original);
  assert.equal(moveScene(original, "b"), original);
  assert.equal(moveScene(original, "missing", "a"), original);
  assert.equal(moveScene(original, "a", "missing"), original);
});

test("gesture history coalesces frames, clears redo, and does not share state between instances", () => {
  const first = new DocumentHistory(project());
  const second = new DocumentHistory(project());
  first.begin();
  first.commit({ ...first.current, title: "frame 1" });
  first.commit({ ...first.current, title: "frame 2" });
  first.end();
  assert.equal(first.past.length, 1);
  assert.equal(first.undo().title, "Roundtrip");
  first.commit({ ...first.current, title: "another edit" });
  assert.equal(first.future.length, 0);
  assert.equal(second.current.title, "Roundtrip");
  first.begin();
  first.end();
  assert.equal(first.past.length, 1);
});

test("empty authoring sessions are valid drafts but cannot export; invalid references, geometry and transient URLs fail", () => {
  assert.deepEqual(readDocument(emptyProject()), emptyProject());
  assert.deepEqual(
    readDocument({ ...emptyProject(), title: "" }),
    emptyProject(),
  );
  assert.throws(() => exportDocument(emptyProject()), /nonempty/);
  const invalid = project();
  invalid.scenes[0]!.hotspots![0]!.action = {
    type: "scene",
    sceneId: "missing",
  };
  assert.throws(() => exportDocument(invalid), /does not exist/);
  const temporary = project();
  temporary.scenes[0]!.hotspots![0] = {
    id: "x",
    type: "image",
    ...point,
    src: "blob:session",
  };
  assert.throws(() => exportDocument(temporary), /temporary/);
  temporary.scenes[0]!.hotspots![0] = {
    id: "x",
    type: "graphic",
    ...point,
    graphic: { kind: "svg", src: "file:///Users/private.svg" },
  };
  assert.throws(() => exportDocument(temporary), /local machine/);
  const geometry = project();
  geometry.scenes[0]!.hotspots = [
    {
      id: "shape",
      type: "polygon",
      vertices: [
        { yaw: -10, pitch: -10 },
        { yaw: 10, pitch: 10 },
        { yaw: -10, pitch: 10 },
        { yaw: 10, pitch: -10 },
      ],
    },
  ];
  assert.throws(() => exportDocument(geometry), /edges cannot cross/i);
});

test("shared content survives empty authoring, scene deletion and history, while popup deletion clears references", async () => {
  const { removePopup, popupReferences } = await import("../src/document");
  const popup = { id: "story", title: "Story", blocks: [{ id: "words", type: "text" as const, text: "Original" }] };
  const source: PanoProjectDefinition = {
    schemaVersion: 1, popups: [popup], scenes: [{ id: "a", source: { viewerConfig: config }, hotspots: [
      { id: "info", type: "text", text: "Info", ...point, action: { type: "popup", popupId: "story" } },
      { id: "copy", type: "text", text: "Copy", ...point, action: { type: "popup", popupId: "story" } },
    ] }],
  };
  assert.equal(popupReferences(source, "story").length, 2);
  const deleted = removePopup(source, "story");
  assert.deepEqual(deleted.popups, []);
  assert.equal(popupReferences(deleted, "story").length, 0);
  assert.ok(deleted.scenes[0]!.hotspots!.every((hotspot) => hotspot.action === undefined));
  const history = new DocumentHistory(readDocument(source));
  history.commit(readDocument({ ...history.current, popups: [{ ...popup, title: "Updated" }] }));
  assert.equal(history.undo().popups?.[0]?.title, "Story");
  assert.equal(history.redo().popups?.[0]?.title, "Updated");
  const empty = readDocument(removeScene(history.current, "a"));
  assert.equal(empty.popups?.[0]?.title, "Updated");
  assert.throws(() => exportDocument(empty));
  assert.deepEqual(removePopup(empty, "story").popups, []);
});

test("popup deletion clears all scene triggers and shadowed legacy references in one undo step", async () => {
  const { removePopup, popupReferences } = await import("../src/document");
  const source: PanoProjectDefinition = {
    schemaVersion: 1,
    popups: [{ id: "remove", title: "Remove", blocks: [] }, { id: "keep", title: "Keep", blocks: [] }],
    scenes: ["a", "b"].map((id) => ({ id, source: { viewerConfig: config }, hotspots: [
      { id: "all", type: "text", text: "All", ...point, events: {
        click: { type: "popup", popupId: "remove" },
        pointerenter: { type: "popup", popupId: "remove" },
        pointerleave: { type: "popup", popupId: "remove" },
      } },
      { id: "shadowed", type: "text", text: "Shadowed", ...point,
        action: { type: "popup", popupId: "remove" },
        events: { click: { type: "popup", popupId: "keep" }, pointerenter: { type: "scene", sceneId: "a" } } },
    ] })),
  };
  const before = structuredClone(source);
  const history = new DocumentHistory(source);
  history.commit(removePopup(history.current, "remove"));
  assert.deepEqual(source, before);
  assert.deepEqual(history.current.popups, [source.popups![1]]);
  assert.equal(popupReferences(history.current, "remove").length, 0);
  for (const scene of history.current.scenes) {
    assert.equal(scene.hotspots![0]!.events, undefined);
    assert.equal(scene.hotspots![1]!.action, undefined);
    assert.deepEqual(scene.hotspots![1]!.events, source.scenes[0]!.hotspots![1]!.events);
  }
  assert.doesNotThrow(() => exportDocument(history.current));
  const deleted = history.current;
  assert.deepEqual(history.undo(), source);
  assert.deepEqual(history.redo(), deleted);
});

test("popup drafts permit incomplete media but export rejects it and never rejects URL-like prose", () => {
  const project: PanoProjectDefinition = { schemaVersion: 1, scenes: [{ id: "a", source: { viewerConfig: config } }], popups: [
    { id: "story", title: "Story", blocks: [{ id: "words", type: "text", text: "blob: is prose" }, { id: "image", type: "image", src: "" }] },
  ] };
  assert.equal(readDocument(project).popups?.length, 1);
  assert.throws(() => exportDocument(project));
  project.popups![0]!.blocks[1] = { id: "image", type: "image", src: "blob:temporary" };
  assert.throws(() => exportDocument(project), /temporary or local/);
  project.popups![0]!.blocks[1] = { id: "image", type: "image", src: "media/image.png" };
  assert.match(exportDocument(project), /blob: is prose/);
});

test("scene limits survive editing history and JSON export without changing authored initial view", () => {
  const project: PanoProjectDefinition = { schemaVersion: 1, scenes: [{ id: "a", source: { viewerConfig: config }, initialView: { yaw: 0, pitch: 0, fov: 75 } }] };
  const history = new DocumentHistory(readDocument(project));
  const viewLimits = { yaw: { min: 170, max: -170 }, pitch: { min: -10, max: 10 }, fov: { min: 60, max: 60 } };
  history.commit(readDocument({ ...project, scenes: [{ ...project.scenes[0]!, viewLimits }] }));
  assert.deepEqual(JSON.parse(exportDocument(history.current)).scenes[0].viewLimits, viewLimits);
  assert.deepEqual(history.current.scenes[0]!.initialView, project.scenes[0]!.initialView);
  assert.equal(history.undo().scenes[0]!.viewLimits, undefined);
  assert.deepEqual(history.redo().scenes[0]!.viewLimits, viewLimits);
});

test("chroma key settings round-trip through editor JSON", () => {
  const project: PanoProjectDefinition = {
    schemaVersion: 1,
    scenes: [{
      id: "a", source: { viewerConfig: config },
      hotspots: ["image", "video"].map((type) => ({
        id: type, type: type as "image" | "video", src: "media",
        position: { yaw: 0, pitch: 0 },
        chromaKey: { color: "#00B140", threshold: 0.15, smoothing: 0 },
      })),
    }],
  };
  const imported = readDocument(JSON.parse(exportDocument(project)));
  assert.deepEqual(imported.scenes[0]?.hotspots, project.scenes[0]?.hotspots);
});

test("removing a scene clears online marks and undo preserves all coordinate systems", () => {
  const source = { viewerConfig: config };
  const project: PanoProjectDefinition = {
    schemaVersion: 1,
    scenes: [{ id: "a", source }, { id: "b", source }],
    geoMap: { controlsLayout: "vertical", spots: [
      { id: "spot", sceneId: "a", positions: { wgs84: { lat: 1, lng: 2 }, gcj02: { lat: 3, lng: 4 } } },
    ] },
  };
  const history = new DocumentHistory(project);
  history.commit(removeScene(project, "a"));
  assert.deepEqual(history.current.geoMap?.spots, []);
  assert.deepEqual(readDocument(JSON.parse(exportDocument(history.undo()))).geoMap, project.geoMap);
});
test("opening a v1 project and saving only the title writes v2 without rewriting viewer.json", () => {
  const opened = readDocument({ schemaVersion: 1, title: "Hall", scenes: [{ id: "a", source: { viewerConfig: config } }] });
  assert.equal(opened.schemaVersion, 2);
  const saved = JSON.parse(exportDocument({ ...opened, title: "Lobby" })) as PanoProjectDefinition;
  assert.equal(saved.schemaVersion, 2);
  assert.equal(saved.title, "Lobby");
  assert.equal(saved.scenes[0]?.source && "viewerConfig" in saved.scenes[0].source, true);
  assert.equal(JSON.parse(exportDocument(readDocument(saved))).schemaVersion, 2);
});

test("applying and detaching a style preserves chosen local fields and each device's appearance", () => {
  const base: ProjectContentStyle = { id: "default", name: "Default", default: true, target: "text", values: { color: "#334455", opacity: 1 } };
  const named: ProjectContentStyle = {
    id: "exhibit", name: "Exhibit", target: "text", values: { color: "#112233", fontSize: 24 },
    devices: { phone: { color: "#778899", fontSize: 18, opacity: 0 } },
  };
  const styles = [base, named];
  const hotspot: ProjectHotspotDefinition = {
    id: "label", type: "text", position: { yaw: 15, pitch: 0 }, text: "Exhibit",
    color: "#ff0000", fontSize: 32, styleDevices: { phone: { color: "#000000" } },
  };
  const linked = applyStyleToHotspot(hotspot, named, ["fontSize"]);
  const phone = resolveContentHotspot(linked, styles, "phone");
  assert.equal(phone.type === "text" && phone.fontSize, 32);
  assert.equal(phone.type === "text" && phone.color, "#778899");
  assert.equal(phone.type === "text" && phone.opacity, 0);
  const document = { schemaVersion: 2 as const, scenes: [
    { id: "room", source: { viewerConfig: config }, hotspots: [linked] },
  ], contentStyles: styles };
  const detached = removeContentStyle(document, named);
  const next = detached.scenes[0]!.hotspots![0]!;
  assert.equal(next.styleId, undefined);
  for (const device of ["desktop", "tablet", "phone"] as const) {
    const original = resolveContentHotspot(linked, styles, device);
    const resolved = resolveContentHotspot(next, detached.contentStyles, device);
    assert.equal(resolved.type === "text" && resolved.color, original.type === "text" && original.color);
    assert.equal(resolved.type === "text" && resolved.fontSize, original.type === "text" && original.fontSize);
    assert.equal(resolved.type === "text" && resolved.opacity, original.type === "text" && original.opacity);
  }
  assert.equal(applyStyleToHotspot({ ...hotspot, locked: true }, named, []).styleId, undefined);
});

test("removing a default style keeps named bindings live and only freezes values that style contributed", () => {
  const base: ProjectContentStyle = {
    id: "base", name: "Base", default: true, target: "text", values: { fontSize: 24 },
    devices: { phone: { fontSize: 18 } },
  };
  const named: ProjectContentStyle = { id: "special", name: "Special", target: "text", values: { color: "#ff0000" } };
  const hotspot: ProjectHotspotDefinition = {
    id: "label", type: "text", position: { yaw: 15, pitch: 0 }, text: "Exhibit", styleId: named.id,
  };
  const document: PanoProjectDefinition = {
    schemaVersion: 2,
    scenes: [{ id: "room", source: { viewerConfig: config }, hotspots: [hotspot] }],
    contentStyles: [base, named],
    popups: [{ id: "card", title: "Card", styleId: "popup-named", blocks: [{ id: "copy", type: "text", text: "Hi" }] }],
    map: { image: "map.webp", spots: [{ id: "pin", sceneId: "room", x: 0.2, y: 0.3, heading: 0, styleId: "pin-named" }] },
  };
  document.contentStyles = [
    ...document.contentStyles!,
    { id: "popup-base", name: "Popup base", default: true, target: "popup", values: { width: 480 } },
    { id: "popup-named", name: "Popup named", target: "popup", values: { background: "#112233" } },
    { id: "pin-base", name: "Pin base", default: true, target: "mapMarker", values: { iconSize: 24 } },
    { id: "pin-named", name: "Pin named", target: "mapMarker", values: { color: "#abcdef" } },
  ];
  const history = new DocumentHistory(document);
  const detached = removeContentStyle(document, base);
  history.commit(detached);
  const next = detached.scenes[0]!.hotspots![0]!;
  assert.equal(next.styleId, named.id);
  assert.equal(next.type === "text" && next.color, undefined);
  assert.equal(next.type === "text" && next.fontSize, 24);
  assert.equal(next.styleDevices?.phone?.fontSize, 18);
  const recolored = [{ ...named, values: { color: "#0000ff" } }];
  for (const device of ["desktop", "tablet", "phone"] as const) {
    const before = resolveContentHotspot(hotspot, document.contentStyles, device);
    const after = resolveContentHotspot(next, detached.contentStyles, device);
    assert.equal(after.type === "text" && after.color, before.type === "text" && before.color);
    assert.equal(after.type === "text" && after.fontSize, before.type === "text" && before.fontSize);
    const live = resolveContentHotspot(next, recolored, device);
    assert.equal(live.type === "text" && live.color, "#0000ff");
  }
  const popupDetached = removeContentStyle(document, document.contentStyles!.find((style) => style.id === "popup-base")!);
  const popup = popupDetached.popups![0]!;
  assert.equal(popup.styleId, "popup-named");
  assert.equal(popup.appearance?.background, undefined);
  assert.equal(popup.appearance?.width, 480);
  assert.equal(resolveContentPopup(popup, [{ id: "popup-named", name: "Popup named", target: "popup", values: { background: "#000000" } }], "desktop").background, "#000000");
  const pinDetached = removeContentStyle(document, document.contentStyles!.find((style) => style.id === "pin-base")!);
  const pin = pinDetached.map!.spots[0]!;
  assert.equal(pin.styleId, "pin-named");
  assert.equal(pin.color, undefined);
  assert.equal(pin.iconSize, 24);
  assert.equal(resolveContentMarker(pin, [{ id: "pin-named", name: "Pin named", target: "mapMarker", values: { color: "#ffffff" } }], "desktop").color, "#ffffff");
  assert.deepEqual(history.undo(), document);
});
