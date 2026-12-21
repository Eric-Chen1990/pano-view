import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import Ajv2020 from "ajv/dist/2020.js";
import {
  sceneFromViewerConfig,
  loadSceneFromJson,
  parsePanoProject,
  loadPanoProject,
  isLazyPanoProject,
  projectNeighborSceneIds,
  findProjectScenePath,
  queryProjectScenes,
  projectFloorMap,
  measureProjectCatalog,
  PanoDataError,
  type ViewerConfig,
  type ProjectHotspotDefinition,
  type LazyPanoProject,
} from "../src/data";
import { lazyProjectSceneRevision, subscribeLazyProjectScenes } from "../src/data/lazy-loader";
import { resolveRelativeTileUrl } from "../src/tile/multires";

const cube = {
  type: "tile",
  multires: { tileSize: 512, levels: [512, 1024] },
  previewUrl: "previews/cube.webp",
  previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
  urlTemplate: "tiles/%s/l%l/%v_%h.webp",
} satisfies ViewerConfig;
const sphere = {
  type: "sphereTile",
  multires: {
    tileSize: 512,
    levels: [
      { width: 512, height: 256 },
      { width: 1024, height: 512 },
    ],
  },
  previewUrl: "preview.webp",
  urlTemplate: "tiles/%l/%00h_%v.webp",
  indexBase: 1,
} satisfies ViewerConfig;
const errorCode = (code: string) => (error: unknown) =>
  error instanceof PanoDataError && error.code === code;
function json(
  value: unknown,
  url = "https://cdn.test/redirect/room/viewer.json"
) {
  const response = new Response(JSON.stringify(value), {
    headers: { "content-type": "application/json" },
  });
  Object.defineProperty(response, "url", { value: url });
  return response;
}
const project = () => ({
  schemaVersion: 1 as const,
  scenes: [
    { id: "a", source: { viewerConfig: cube } },
    { id: "b", source: { viewerConfig: sphere } },
  ],
});

const skillReferences = join(__dirname, "../../../skills/pano-view-project/references");
const ajv = new Ajv2020({ strict: true, allErrors: true });
const validateProjectSchema = ajv.compile(JSON.parse(readFileSync(join(skillReferences, "project.schema.json"), "utf8")));
const validateViewerSchema = ajv.compile(JSON.parse(readFileSync(join(skillReferences, "viewer.schema.json"), "utf8")));

test("portable configs preserve layout, clone inputs and map final cube/sphere URLs", () => {
  const original = structuredClone(cube);
  const a = sceneFromViewerConfig(cube, {
    id: "a",
    baseUrl: "https://cdn.test/root",
  });
  assert.equal(a.previewUrl, "https://cdn.test/root/previews/cube.webp");
  assert.equal(a.baseUrl, "https://cdn.test/root/");
  assert.equal(a.resolveTileUrl, undefined);
  assert.deepEqual(cube, original);
  assert.notEqual(a.multires, cube.multires);
  for (const config of [cube, sphere]) {
    const seen: string[] = [];
    const scene = sceneFromViewerConfig(config, {
      id: "a",
      baseUrl: "https://cdn.test/root/",
      resolveAssetUrl(path, context) {
        seen.push(path);
        assert.equal(context.sceneId, "a");
        assert.ok(context.defaultUrl.startsWith("https://cdn.test/root/"));
        return `https://signed.test/${path}?signature=abc%2F123`;
      },
    });
    const address = {
      face: "f" as const,
      level: 1,
      row: 2,
      col: 3,
      faceSize: 1024,
      imageWidth: 1024,
      imageHeight: 512,
      tileSize: 512,
      width: 512,
      height: 512,
    };
    const url = scene.resolveTileUrl!(address);
    assert.ok(url.endsWith("?signature=abc%2F123"));
    assert.equal(
      seen[1],
      config.type === "tile" ? "tiles/f/l1/2_3.webp" : "tiles/2/004_3.webp"
    );
    assert.equal(resolveRelativeTileUrl(scene.baseUrl, url), url);
  }
  assert.equal(
    resolveRelativeTileUrl("https://cdn.test/a", "/tile.webp"),
    "/tile.webp"
  );
  assert.equal(
    resolveRelativeTileUrl("https://cdn.test/a/", "tile.webp"),
    "https://cdn.test/a/tile.webp"
  );
});

test("remote viewer documents use final response directories, preserve request options and override roots", async (t) => {
  const controller = new AbortController();
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (_url: unknown, init?: RequestInit) => {
      assert.equal(init?.credentials, "include");
      assert.equal(init?.signal, controller.signal);
      return json(
        { schemaVersion: 1, ...cube },
        "https://cdn.test/final/room/viewer.json?token=secret"
      );
    }
  );
  const options = {
    id: "room",
    requestInit: { credentials: "include" as const, signal: controller.signal },
  };
  const a = await loadSceneFromJson("https://api.test/viewer", options);
  assert.equal(a.baseUrl, "https://cdn.test/final/room/");
  assert.ok(!a.previewUrl.includes("token="));
  const b = await loadSceneFromJson("https://api.test/viewer", {
    ...options,
    baseUrl: "https://assets.test/prefix",
  });
  assert.equal(b.previewUrl, "https://assets.test/prefix/previews/cube.webp");
  assert.equal(mock.mock.callCount(), 2);
});

test("JSON loaders distinguish version, structure, HTTP, syntax, network and cancellation errors", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    json({ schemaVersion: 2, ...cube })
  );
  await assert.rejects(
    loadSceneFromJson("https://cdn.test/viewer.json", { id: "a" }),
    errorCode("UNSUPPORTED_SCHEMA_VERSION")
  );
  mock.mock.mockImplementation(async () =>
    json({ schemaVersion: 1, ...cube, type: "planar" })
  );
  await assert.rejects(
    loadSceneFromJson("https://cdn.test/viewer.json", { id: "a" }),
    errorCode("UNSUPPORTED_PROJECTION")
  );
  mock.mock.mockImplementation(
    async () => new Response("missing", { status: 404 })
  );
  await assert.rejects(
    loadSceneFromJson("https://cdn.test/viewer.json", { id: "a" }),
    (error: unknown) =>
      error instanceof PanoDataError &&
      error.code === "HTTP_ERROR" &&
      error.status === 404
  );
  mock.mock.mockImplementation(async () => new Response("<html>login</html>"));
  await assert.rejects(
    loadSceneFromJson("https://cdn.test/viewer.json", { id: "a" }),
    errorCode("INVALID_JSON")
  );
  mock.mock.mockImplementation(async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(
    loadSceneFromJson("https://cdn.test/viewer.json", { id: "a" }),
    errorCode("FETCH_FAILED")
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    loadSceneFromJson("https://cdn.test/viewer.json", {
      id: "a",
      requestInit: { signal: controller.signal },
    }),
    errorCode("ABORTED")
  );
  assert.throws(
    () =>
      sceneFromViewerConfig(
        { ...cube, multires: { tileSize: 512, levels: [1024, 512] } },
        { id: "a", baseUrl: "https://cdn.test/" }
      ),
    errorCode("INVALID_CONFIG")
  );
  assert.throws(
    () =>
      sceneFromViewerConfig(
        { ...sphere, indexBase: 4 },
        { id: "a", baseUrl: "https://cdn.test/" }
      ),
    errorCode("INVALID_CONFIG")
  );
  await assert.rejects(
    loadSceneFromJson("/viewer.json", { id: "a" }),
    errorCode("INVALID_OPTIONS")
  );
});

const position = { yaw: 0, pitch: 0 };
const hotspots: ProjectHotspotDefinition[] = [
  {
    type: "image",
    id: "image",
    position,
    src: "card.webp",
    tooltip: { image: "tip.webp" },
  },
  {
    type: "graphic",
    id: "graphic",
    position,
    graphic: { kind: "svg", src: "icon.svg" },
  },
  {
    type: "sequence",
    id: "sequence",
    position,
    src: "sprite.webp",
    frameCount: 8,
  },
  {
    type: "video",
    id: "video",
    position,
    src: "clip.mp4",
    poster: "poster.webp",
  },
  {
    type: "audio",
    id: "audio",
    format: ["mp3", "ogg"],
    position,
    src: ["clip.mp3", "clip.ogg"],
    icon: "sound.webp",
    playingIcon: "playing.webp",
    spatialAudio: true,
    soundDistance: 4.5,
  },
  {
    type: "text",
    id: "text",
    position,
    text: "card.webp stays text",
    tooltipAppearance: { fontSize: 16 },
  },
  {
    type: "iframe",
    id: "iframe",
    position,
    src: "embed.html",
    pointerPolicy: "content",
  },
  {
    type: "callout",
    id: "callout",
    position,
    content: {
      title: "Default style",
      text: "A callout",
      image: "callout.webp",
    },
    trigger: "hover",
    line: { angle: 45, length: 96, color: "#ffffff" },
  },
  {
    type: "polygon",
    id: "polygon",
    vertices: [position, { yaw: 10, pitch: 0 }, { yaw: 5, pitch: 10 }],
  },
  {
    type: "polyline",
    id: "polyline",
    vertices: [position, { yaw: 10, pitch: 0 }],
  },
];

test("projects validate all hotspot variants and resolve nested resources without modifying input", async () => {
  const definition = {
    ...project(),
    scenes: [{ id: "a", source: { viewerConfig: cube }, hotspots }],
  };
  assert.ok(validateProjectSchema(definition), ajv.errorsText(validateProjectSchema.errors));
  const before = structuredClone(definition);
  const loaded = await loadPanoProject(definition, {
    baseUrl: "https://cdn.test/tour/",
    resolveAssetUrl(path, context) {
      if (context.kind === "hotspot") {
        assert.ok(context.hotspotId);
        return `https://hotspots.test/${path}`;
      }
      return context.defaultUrl;
    },
  });
  assert.deepEqual(definition, before);
  const hs = loaded.scenes[0]!.hotspots;
  assert.equal(hs.length, 10);
  assert.equal(
    (hs[0] as Extract<ProjectHotspotDefinition, { type: "image" }>).src,
    "https://hotspots.test/card.webp"
  );
  assert.equal(
    (hs[2] as Extract<ProjectHotspotDefinition, { type: "sequence" }>).src,
    "https://hotspots.test/sprite.webp"
  );
  assert.deepEqual(
    (hs[4] as Extract<ProjectHotspotDefinition, { type: "audio" }>).src,
    ["https://hotspots.test/clip.mp3", "https://hotspots.test/clip.ogg"]
  );
  assert.deepEqual(
    (hs[4] as Extract<ProjectHotspotDefinition, { type: "audio" }>).format,
    ["mp3", "ogg"]
  );
  assert.equal(hs[4]?.type, "audio");
  if (hs[4]?.type === "audio") {
    assert.equal(hs[4].spatialAudio, true);
    assert.equal(hs[4].soundDistance, 4.5);
  }
  assert.equal(
    (hs[5] as Extract<ProjectHotspotDefinition, { type: "text" }>).text,
    "card.webp stays text"
  );
  assert.equal(hs[7]?.type, "callout");
  if (hs[7]?.type === "callout") {
    assert.equal(hs[7].content.image, "https://hotspots.test/callout.webp");
    assert.equal(hs[7].trigger, "hover");
  }
  assert.equal(loaded.initialSceneId, "a");
});

test("authoring schemas accept SDK fixtures and the Skill's two-scene project", () => {
  const quickstart = readFileSync(join(skillReferences, "quickstart.md"), "utf8");
  const example = /^```json\n([\s\S]*?)^```/m.exec(quickstart);
  assert.ok(example);
  const tour = JSON.parse(example[1]!);
  assert.ok(validateProjectSchema(tour), ajv.errorsText(validateProjectSchema.errors));
  assert.equal(parsePanoProject(tour).scenes.length, 2);
  for (const config of [cube, sphere]) {
    assert.ok(validateViewerSchema({ schemaVersion: 1, ...config }), ajv.errorsText(validateViewerSchema.errors));
    assert.equal(sceneFromViewerConfig(config, { id: "room", baseUrl: "https://cdn.test/" }).type, config.type);
    assert.equal(validateViewerSchema(config), false);
  }

  const base = project();
  const definition = {
    ...base,
    scenes: [
      {
        ...base.scenes[0]!,
        hotspots: [
          { type: "portal", id: "portal", position, events: { click: { type: "scene", sceneId: "b" } } },
          {
            type: "text", id: "labels", position, text: "Enter",
            events: {
              click: { type: "popup", popupId: "details" },
              pointerenter: { type: "custom", actionId: "show", params: { ui: [null, { size: 3 }] } },
              pointerleave: { type: "view", view: { ...position, fov: 90 } },
            },
          },
        ],
      },
      base.scenes[1]!,
    ],
    popups: [{ id: "details", title: "Details", blocks: [{ id: "photo", type: "image", src: "details.webp" }] }],
    map: {
      image: "floor.webp",
      presentation: { mode: "panel", width: "40%", anchor: { inset: { top: 10 } } },
      spots: [{ id: "point", sceneId: "a", x: 0.1, y: 1, heading: 0 }],
    },
    geoMap: {
      sector: false,
      spots: [{ id: "geo", sceneId: "a", positions: { wgs84: { lat: 90, lng: 180 } } }],
    },
  };
  assert.ok(validateProjectSchema(definition), ajv.errorsText(validateProjectSchema.errors));
  assert.equal(parsePanoProject(definition).geoMap?.spots.length, 1);
});

test("authoring schemas reject structural errors and leave project semantics to the SDK", () => {
  const scene = project().scenes[0]!;
  const single = (input: unknown) => ({ schemaVersion: 1, scenes: [input] });
  const portal = { type: "portal", id: "portal", position };
  assert.ok(validateProjectSchema({ ...project(), schemaVersion: 2 }));
  for (const input of [
    { ...project(), schemaVersion: 3 },
    { ...project(), scenes: [] },
    single({ ...scene, source: { viewerUrl: "viewer.json", viewerConfig: cube } }),
    single({ ...scene, source: { viewerConfig: { schemaVersion: 1, ...cube } } }),
    single({ ...scene, initialView: { fov: 180 } }),
    single({ ...scene, hotspots: [{ ...hotspots[0], tooltipAppearance: { fonSize: 12 } }] }),
    single({ ...scene, hotspots: [portal] }),
    single({ ...scene, hotspots: [{ ...portal, action: { type: "scene", sceneId: "a" }, events: { click: { type: "popup", popupId: "a" } } }] }),
  ]) assert.equal(validateProjectSchema(input), false);

  assert.equal(validateViewerSchema({ schemaVersion: 1, ...cube, urlTemplate: "tiles/%q.webp" }), false);
  assert.equal(validateViewerSchema({ schemaVersion: 1, ...sphere, urlTemplate: "tiles/%s.webp" }), false);
  assert.equal(validateViewerSchema({ schemaVersion: 1, ...cube, previewFaceOrder: ["f", "f", "b", "l", "u", "d"] }), false);

  for (const [input, error] of [
    [{ ...project(), scenes: [scene, scene] }, /duplicate scene ID/],
    [{ ...project(), initialSceneId: "missing" }, /scene does not exist/],
    [single({ ...scene, hotspots: [{ ...portal, action: { type: "scene", sceneId: "a" } }] }), /must be a different scene/],
    [single({ ...scene, hotspots: [{ ...hotspots[0], action: { type: "popup", popupId: "missing" } }] }), /target popup does not exist/],
  ] as const) {
    assert.ok(validateProjectSchema(input), ajv.errorsText(validateProjectSchema.errors));
    assert.throws(() => parsePanoProject(input), error);
  }

  const unordered = { schemaVersion: 1, ...cube, multires: { tileSize: 512, levels: [1024, 512] } };
  assert.ok(validateViewerSchema(unordered), ajv.errorsText(validateViewerSchema.errors));
  assert.throws(() => sceneFromViewerConfig(unordered, { id: "room", baseUrl: "https://cdn.test/" }), /face sizes must increase/);

  const legacy = single({ ...scene, ignoredMetadata: true });
  assert.equal(validateProjectSchema(legacy), false);
  assert.equal(parsePanoProject(legacy).scenes[0]?.id, scene.id);
});

test("callout hotspots require content and reject empty cards", () => {
  const withCallout = (hotspot: unknown) => ({
    ...project(),
    scenes: [{ id: "a", source: { viewerConfig: cube }, hotspots: [hotspot] }],
  });
  const parsed = parsePanoProject(
    withCallout({
      type: "callout",
      id: "info",
      position,
      content: { title: "Hello" },
      trigger: "look",
      lookAngle: 8,
      lookDelay: 100,
      line: { angle: 30, length: 120, color: "#ff0", width: 3 },
      appearance: {
        titleBackground: "#800",
        width: 200,
        titleFontSize: 18,
        fontSize: 14,
        fontFamily: "Georgia, serif",
      },
      animation: { lineDuration: 200, contentDuration: 100 },
      marker: { color: "#fff" },
    }),
  ).scenes[0]?.hotspots?.[0];
  assert.equal(parsed?.type, "callout");
  if (parsed?.type === "callout") {
    assert.equal(parsed.content.title, "Hello");
    assert.equal(parsed.trigger, "look");
    assert.equal(parsed.lookAngle, 8);
    assert.equal(parsed.appearance?.titleFontSize, 18);
    assert.equal(parsed.appearance?.fontSize, 14);
    assert.equal(parsed.appearance?.fontFamily, "Georgia, serif");
  }
  assert.throws(
    () =>
      parsePanoProject(
        withCallout({
          type: "callout",
          id: "empty",
          position,
          content: { title: "  ", text: "" },
        }),
      ),
    /content/,
  );
  assert.throws(
    () =>
      parsePanoProject(
        withCallout({
          type: "callout",
          id: "missing",
          position,
        }),
      ),
    /content/,
  );
  assert.throws(
    () =>
      parsePanoProject(
        withCallout({
          type: "callout",
          id: "bad-trigger",
          position,
          content: { text: "x" },
          trigger: "focus",
        }),
      ),
    /trigger/,
  );
});

test("older audio definitions omit 3D sound settings and new distances must be positive", () => {
  const audio = { type: "audio", id: "sound", src: "sound.mp3", position };
  const withAudio = (hotspot: unknown) => ({
    ...project(),
    scenes: [{ id: "a", source: { viewerConfig: cube }, hotspots: [hotspot] }],
  });
  const hotspot = parsePanoProject(withAudio(audio)).scenes[0]?.hotspots?.[0];
  assert.deepEqual(hotspot, audio);
  assert.throws(() => parsePanoProject(withAudio({ ...audio, soundDistance: 0 })), /soundDistance/);
  assert.throws(() => parsePanoProject(withAudio({ ...audio, spatialAudio: "true" })), /spatialAudio/);
});

test("project references, inline configs and per-scene roots have separate URL bases", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: unknown) => {
    calls.push(String(input));
    return calls.length === 1
      ? json(
          {
            schemaVersion: 1,
            initialSceneId: "b",
            scenes: [
              {
                id: "a",
                source: {
                  viewerUrl: "rooms/a/viewer.json",
                  baseUrl: "assets/a",
                },
              },
              {
                id: "b",
                source: { viewerConfig: sphere },
                initialView: { yaw: 30 },
              },
            ],
          },
          "https://cdn.test/prefix/project.json"
        )
      : json({ schemaVersion: 1, ...cube });
  });
  const loaded = await loadPanoProject("https://api.test/project");
  assert.equal(calls[1], "https://cdn.test/prefix/rooms/a/viewer.json");
  assert.equal(
    loaded.scenes[0]!.scene.baseUrl,
    "https://cdn.test/prefix/assets/a/"
  );
  assert.equal(loaded.scenes[1]!.scene.baseUrl, "https://cdn.test/prefix/");
  assert.deepEqual(loaded.scenes[1]!.initialView, {
    yaw: 30,
    pitch: 0,
    fov: 75,
  });
  assert.equal(loaded.initialSceneId, "b");
});

test("invalid projects fail with scene/field context instead of silently dropping data", async () => {
  assert.throws(
    () => parsePanoProject({ schemaVersion: 1, scenes: [] }),
    errorCode("INVALID_PROJECT")
  );
  assert.throws(
    () => parsePanoProject({ ...project(), initialSceneId: "missing" }),
    errorCode("INVALID_REFERENCE")
  );
  assert.throws(
    () =>
      parsePanoProject({
        ...project(),
        scenes: [project().scenes[0], project().scenes[0]],
      }),
    errorCode("INVALID_PROJECT")
  );
  const invalid = {
    schemaVersion: 1,
    scenes: [
      {
        id: "a",
        source: { viewerConfig: cube },
        hotspots: [
          {
            type: "graphic",
            id: "link",
            position,
            graphic: { kind: "arrow" },
            action: { type: "scene", sceneId: "missing" },
          },
        ],
      },
    ],
  };
  assert.throws(
    () => parsePanoProject(invalid),
    (error: unknown) =>
      error instanceof PanoDataError &&
      error.code === "INVALID_REFERENCE" &&
      error.sceneId === "a" &&
      error.field === "scenes[0].hotspots[0].action.sceneId"
  );
  assert.throws(
    () =>
      parsePanoProject({
        schemaVersion: 1,
        scenes: [
          {
            id: "a",
            source: { viewerConfig: cube },
            hotspots: [{ ...hotspots[0], position: { yaw: 0, pitch: 100 } }],
          },
        ],
      }),
    errorCode("INVALID_PROJECT")
  );
  assert.throws(
    () =>
      parsePanoProject({
        schemaVersion: 1,
        scenes: [
          {
            id: "a",
            source: { viewerConfig: cube },
            hotspots: [hotspots[0], hotspots[0]],
          },
        ],
      }),
    errorCode("INVALID_PROJECT")
  );
  await assert.rejects(
    loadPanoProject(project()),
    errorCode("INVALID_OPTIONS")
  );
});

test("project loading bounds concurrency, cancels in flight and stops scheduling after failure", async (t) => {
  let running = 0,
    peak = 0,
    calls = 0;
  const mock = t.mock.method(globalThis, "fetch", async () => {
    calls++;
    running++;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    return json({ schemaVersion: 1, ...cube });
  });
  const definition = {
    schemaVersion: 1 as const,
    scenes: Array.from({ length: 9 }, (_, i) => ({
      id: String(i),
      source: { viewerUrl: `${i}/viewer.json` },
    })),
  };
  await loadPanoProject(definition, { baseUrl: "https://cdn.test/" });
  assert.equal(calls, 9);
  assert.equal(peak, 4);
  calls = 0;
  mock.mock.mockImplementation(async (_input: unknown, init?: RequestInit) => {
    calls++;
    if (calls === 1) return new Response("forbidden", { status: 403 });
    return new Promise<Response>((_resolve, reject) =>
      init?.signal?.addEventListener(
        "abort",
        () => reject(new Error("aborted")),
        { once: true }
      )
    );
  });
  await assert.rejects(
    loadPanoProject(definition, { baseUrl: "https://cdn.test/" }),
    (error: unknown) =>
      error instanceof PanoDataError &&
      error.code === "HTTP_ERROR" &&
      error.sceneId === "0"
  );
  assert.ok(calls <= 4);
  const controller = new AbortController();
  mock.mock.mockImplementation(
    async (_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
          { once: true }
        );
        queueMicrotask(() => controller.abort());
      })
  );
  await assert.rejects(
    loadPanoProject(definition, {
      baseUrl: "https://cdn.test/",
      requestInit: { signal: controller.signal },
    }),
    errorCode("ABORTED")
  );
});

test("lazy mode indexes large projects without fetching scene descriptions", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return json({ schemaVersion: 1, ...cube });
  });
  const definition = {
    schemaVersion: 1 as const,
    initialSceneId: "42",
    scenes: Array.from({ length: 1000 }, (_, i) => ({
      id: String(i),
      title: `Scene ${i}`,
      source: { viewerUrl: `${i}/viewer.json` },
      hotspots: i === 42
        ? [{
            id: "to-next",
            type: "graphic" as const,
            position,
            graphic: { kind: "arrow" as const },
            action: { type: "scene" as const, sceneId: "43" },
          }]
        : undefined,
    })),
  };
  const project = await loadPanoProject(definition, {
    baseUrl: "https://cdn.test/",
    mode: "lazy",
  });
  assert.ok(isLazyPanoProject(project));
  assert.equal(calls, 0);
  assert.equal(project.sceneIndex.length, 1000);
  assert.equal(project.initialSceneId, "42");
  assert.equal(project.sceneIndex[42]?.title, "Scene 42");
  assert.equal(project.getLoadedScene("42"), undefined);

  const loaded = await project.loadScene("42");
  assert.equal(calls, 1);
  assert.equal(loaded.scene.id, "42");
  assert.equal(project.getLoadedScene("42"), loaded);
  assert.deepEqual(project.neighborSceneIds("42"), ["43"]);
  assert.deepEqual(projectNeighborSceneIds(project, "0"), ["1"]);
});

test("lazy cache writes notify subscribers while reads keep the revision", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({ schemaVersion: 1, ...cube }));
  const project = await loadPanoProject({
    schemaVersion: 1 as const,
    initialSceneId: "entrance",
    scenes: [
      { id: "entrance", title: "Entrance", source: { viewerUrl: "3/viewer.json" } },
      { id: "hall", title: "Hall", source: { viewerUrl: "4/viewer.json" } },
    ],
  }, { baseUrl: "https://cdn.test/", mode: "lazy" });
  assert.ok(isLazyPanoProject(project));
  let notices = 0;
  const unsubscribe = subscribeLazyProjectScenes(project, () => {
    notices += 1;
  });
  assert.equal(lazyProjectSceneRevision(project), 0);
  await project.loadScene("entrance");
  assert.equal(notices, 1);
  assert.equal(lazyProjectSceneRevision(project), 1);
  project.getLoadedScene("entrance");
  await project.loadScene("entrance");
  assert.equal(notices, 1);
  assert.equal(lazyProjectSceneRevision(project), 1);
  await project.loadScene("hall");
  assert.equal(notices, 2);
  assert.equal(project.getLoadedScene("hall")?.scene.id, "hall");
  unsubscribe();
  await project.loadScene("hall");
  assert.equal(notices, 2);
});

test("lazy cache eviction notifies subscribers so menus drop unloaded thumbnails", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({ schemaVersion: 1, ...cube }));
  const project = await loadPanoProject({
    schemaVersion: 1 as const,
    initialSceneId: "s0",
    scenes: Array.from({ length: 17 }, (_, i) => ({
      id: `s${i}`,
      title: `Scene ${i}`,
      source: { viewerUrl: `${i}/viewer.json` },
    })),
  }, { baseUrl: "https://cdn.test/", mode: "lazy" });
  assert.ok(isLazyPanoProject(project));
  let notices = 0;
  subscribeLazyProjectScenes(project, () => {
    notices += 1;
  });
  for (let i = 0; i < 16; i++) await project.loadScene(`s${i}`);
  assert.equal(project.cachedSceneCount(), 16);
  const beforeEviction = notices;
  await project.loadScene("s16");
  assert.equal(project.cachedSceneCount(), 16);
  assert.equal(project.getLoadedScene("s0"), undefined);
  assert.equal(project.getLoadedScene("s16")?.scene.id, "s16");
  assert.ok(notices > beforeEviction);
});

test("lazy mode isolates scene failures and retries without caching errors", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    calls++;
    const url = String(input);
    if (url.includes("/bad/")) return new Response("missing", { status: 404 });
    return json({ schemaVersion: 1, ...cube });
  });
  const definition = {
    schemaVersion: 1 as const,
    scenes: [
      { id: "ok", source: { viewerUrl: "ok/viewer.json" } },
      { id: "bad", source: { viewerUrl: "bad/viewer.json" } },
      {
        id: "broken-config",
        source: {
          viewerConfig: { type: "tile", multires: "nope" } as unknown as ViewerConfig,
        },
      },
    ],
  };
  const project = await loadPanoProject(definition, {
    baseUrl: "https://cdn.test/",
    mode: "lazy",
  }) as LazyPanoProject;
  const ok = await project.loadScene("ok");
  assert.equal(ok.scene.id, "ok");
  await assert.rejects(
    project.loadScene("bad"),
    (error: unknown) =>
      error instanceof PanoDataError &&
      error.code === "HTTP_ERROR" &&
      error.sceneId === "bad"
  );
  assert.equal(project.getLoadedScene("bad"), undefined);
  await assert.rejects(project.loadScene("broken-config"), errorCode("INVALID_CONFIG"));
  assert.equal(calls, 2);

  const recovered = await project.loadScene("ok");
  assert.equal(recovered.scene.id, "ok");
  assert.equal(calls, 2);
});

test("lazy mode merges in-flight requests and bounds background concurrency", async (t) => {
  let running = 0;
  let peak = 0;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    running++;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 20));
    running--;
    return json({ schemaVersion: 1, ...cube });
  });
  const definition = {
    schemaVersion: 1 as const,
    scenes: Array.from({ length: 6 }, (_, i) => ({
      id: String(i),
      source: { viewerUrl: `${i}/viewer.json` },
    })),
  };
  const project = await loadPanoProject(definition, {
    baseUrl: "https://cdn.test/",
    mode: "lazy",
  }) as LazyPanoProject;

  const first = project.loadScene("0");
  const duplicate = project.loadScene("0");
  const background = Array.from({ length: 5 }, (_, i) =>
    project.loadScene(String(i + 1), { priority: "background" })
  );
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls, 3);
  assert.ok(peak <= 3);

  const [a, b, ...rest] = await Promise.all([first, duplicate, ...background]);
  assert.equal(a.scene.id, "0");
  assert.equal(b.scene.id, "0");
  assert.equal(rest.length, 5);
  assert.equal(calls, 6);
  assert.ok(peak <= 3);
});

test("tour hotspot times must belong to the visited scene", async () => {
  const project = {
    schemaVersion: 2 as const,
    scenes: [{
      id: "lobby",
      source: { viewerConfig: cube },
      hotspots: [{ id: "door", type: "text" as const, text: "Door", position }],
    }],
    tour: { steps: [{ sceneId: "lobby", duration: 5, hotspotTimes: [{ hotspotId: "missing", range: { start: 0, end: 1 } }] }] },
  };
  assert.throws(() => parsePanoProject(project), (error: unknown) =>
    error instanceof PanoDataError && error.code === "INVALID_REFERENCE" && error.sceneId === "lobby");
  assert.equal(parsePanoProject(project, { draft: true }).tour?.steps[0]?.hotspotTimes?.[0]?.hotspotId, "missing");
  const lazy = await loadPanoProject(project, { baseUrl: "https://cdn.test/", mode: "lazy" }) as LazyPanoProject;
  assert.equal(lazy.sceneIndex.length, 1);
  await assert.rejects(lazy.loadScene("lobby"), (error: unknown) =>
    error instanceof PanoDataError && error.code === "INVALID_REFERENCE" && error.sceneId === "lobby");
});

test("lazy index keeps shared validation strict while deferring scene bodies", async () => {
  const invalidEntry = {
    schemaVersion: 1 as const,
    initialSceneId: "missing",
    scenes: [{ id: "a", source: { viewerUrl: "a/viewer.json" } }],
  };
  await assert.rejects(
    loadPanoProject(invalidEntry, { baseUrl: "https://cdn.test/", mode: "lazy" }),
    errorCode("INVALID_REFERENCE")
  );

  const withBadHotspot = {
    schemaVersion: 1 as const,
    scenes: [{
      id: "a",
      source: { viewerConfig: cube },
      hotspots: [{
        id: "link",
        type: "graphic" as const,
        position,
        graphic: { kind: "arrow" as const },
        action: { type: "scene" as const, sceneId: "missing" },
      }],
    }],
  };
  const project = await loadPanoProject(withBadHotspot, {
    baseUrl: "https://cdn.test/",
    mode: "lazy",
  }) as LazyPanoProject;
  assert.equal(project.sceneIndex.length, 1);
  await assert.rejects(
    project.loadScene("a"),
    (error: unknown) =>
      error instanceof PanoDataError &&
      error.code === "INVALID_REFERENCE" &&
      error.sceneId === "a"
  );
});

test("lazy subscriptions cancel only after the last caller leaves", async (t) => {
  let calls = 0;
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    await gate;
    return json({ schemaVersion: 1, ...cube });
  });
  const definition = {
    schemaVersion: 1 as const,
    scenes: [
      { id: "0", source: { viewerUrl: "0/viewer.json" } },
      { id: "1", source: { viewerUrl: "1/viewer.json" } },
    ],
  };
  const project = await loadPanoProject(definition, {
    baseUrl: "https://cdn.test/",
    mode: "lazy",
  }) as LazyPanoProject;
  const controller = new AbortController();
  const first = project.loadScene("0", { signal: controller.signal });
  const second = project.loadScene("0");
  controller.abort();
  await assert.rejects(first, errorCode("ABORTED"));
  release?.();
  assert.equal((await second).scene.id, "0");
  assert.equal(calls, 1);
  assert.equal(project.cachedSceneCount(), 1);
});

test("lazy loadScene rejects an aborted project signal without throwing", async () => {
  const controller = new AbortController();
  const project = await loadPanoProject({
    schemaVersion: 1,
    scenes: [{ id: "entrance", source: { viewerConfig: cube } }],
  }, { baseUrl: "https://localhost/map", mode: "lazy", requestInit: { signal: controller.signal } }) as LazyPanoProject;
  controller.abort();
  const pending = project.loadScene("entrance");
  await assert.rejects(pending, errorCode("ABORTED"));
});

test("cancelling the only caller lets an immediate retry load the same scene", async () => {
  const project = await loadPanoProject({
    schemaVersion: 1,
    scenes: [{ id: "entrance", source: { viewerConfig: cube } }],
  }, { baseUrl: "https://localhost/map", mode: "lazy" }) as LazyPanoProject;
  const firstController = new AbortController();
  const first = project.loadScene("entrance", { signal: firstController.signal });
  firstController.abort();
  const retryController = new AbortController();
  const retry = project.loadScene("entrance", { signal: retryController.signal });
  const [firstResult, retryResult] = await Promise.allSettled([first, retry]);
  assert.equal(firstResult.status, "rejected");
  assert.ok(firstResult.status === "rejected" && errorCode("ABORTED")(firstResult.reason));
  assert.equal(retryController.signal.aborted, false);
  assert.equal(retryResult.status, "fulfilled");
  if (retryResult.status === "fulfilled") assert.equal(retryResult.value.scene.id, "entrance");
  assert.equal(project.cachedSceneCount(), 1);
});

test("a cancelled description cannot reject or replace its successor", async (t) => {
  let calls = 0;
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    await gate;
    return json({ schemaVersion: 1, ...cube });
  });
  const project = await loadPanoProject({
    schemaVersion: 1,
    scenes: [
      { id: "0", source: { viewerUrl: "0/viewer.json" } },
      { id: "1", source: { viewerUrl: "1/viewer.json" } },
    ],
  }, { baseUrl: "https://cdn.test/", mode: "lazy" }) as LazyPanoProject;
  const controller = new AbortController();
  const cancelled = project.loadScene("0", { signal: controller.signal });
  controller.abort();
  const first = project.loadScene("0");
  const second = project.loadScene("0");
  assert.equal(calls, 2);
  release?.();
  await assert.rejects(cancelled, errorCode("ABORTED"));
  const [firstScene, secondScene] = await Promise.all([first, second]);
  assert.equal(firstScene.scene.id, "0");
  assert.equal(secondScene, firstScene);
  calls = 0;
  assert.equal((await project.loadScene("0")).scene.id, "0");
  assert.equal((await project.loadScene("1")).scene.id, "1");
  assert.equal(calls, 1);
  assert.equal(project.cachedSceneCount(), 2);
});

test("a queued description is dropped when its only caller cancels", async (t) => {
  let calls = 0;
  const pending: Array<() => void> = [];
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    await new Promise<void>((resolve) => pending.push(resolve));
    return json({ schemaVersion: 1, ...cube });
  });
  const definition = {
    schemaVersion: 1 as const,
    scenes: Array.from({ length: 5 }, (_, index) => ({
      id: String(index),
      source: { viewerUrl: `${index}/viewer.json` },
    })),
  };
  const project = await loadPanoProject(definition, {
    baseUrl: "https://cdn.test/",
    mode: "lazy",
  }) as LazyPanoProject;
  const blockers = [0, 1, 2, 3].map((index) => project.loadScene(String(index)));
  const controller = new AbortController();
  const queued = project.loadScene("4", { signal: controller.signal, priority: "background" });
  controller.abort();
  await assert.rejects(queued, errorCode("ABORTED"));
  assert.equal(calls, 4);
  pending.splice(0).forEach((finish) => finish());
  await Promise.all(blockers);
  assert.equal(calls, 4);
});

test("foreground loading promotes a queued background description", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return json({ schemaVersion: 1, ...cube });
  });
  const definition = {
    schemaVersion: 1 as const,
    scenes: Array.from({ length: 4 }, (_, index) => ({
      id: String(index),
      source: { viewerUrl: `${index}/viewer.json` },
    })),
  };
  const project = await loadPanoProject(definition, {
    baseUrl: "https://cdn.test/",
    mode: "lazy",
  }) as LazyPanoProject;
  const background = ["0", "1", "2"].map((id) => project.loadScene(id, { priority: "background" }));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls, 2);
  const promoted = project.loadScene("2");
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls, 3);
  await Promise.all([...background, promoted]);
});

test("returning to a cached scene does not fetch its description again", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return json({ schemaVersion: 1, ...cube });
  });
  const project = await loadPanoProject({
    schemaVersion: 1,
    scenes: [
      { id: "a", source: { viewerUrl: "a/viewer.json" } },
      { id: "b", source: { viewerUrl: "b/viewer.json" } },
    ],
  }, { baseUrl: "https://cdn.test/", mode: "lazy" }) as LazyPanoProject;
  await project.loadScene("a");
  await project.loadScene("b");
  calls = 0;
  assert.equal((await project.loadScene("a")).scene.id, "a");
  assert.equal(calls, 0);
});

test("the description cache stays bounded after hundreds of scenes", async (t) => {
  t.mock.method(globalThis, "fetch", async () => json({ schemaVersion: 1, ...cube }));
  const project = await loadPanoProject({
    schemaVersion: 1,
    scenes: Array.from({ length: 500 }, (_, index) => ({
      id: String(index),
      source: { viewerConfig: cube },
    })),
  }, { baseUrl: "https://cdn.test/", mode: "lazy" }) as LazyPanoProject;
  for (let index = 0; index < 500; index += 1) await project.loadScene(String(index));
  assert.equal(project.cachedSceneCount(), 16);
  assert.equal(project.getLoadedScene("0"), undefined);
  assert.equal(project.getLoadedScene("499")?.scene.id, "499");
});

test("catalog search and pathfinding do not fetch scene descriptions", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return json({ schemaVersion: 1, ...cube });
  });
  const floor = {
    image: "/fixtures/maps/floor.svg",
    spots: [] as { id: string; sceneId: string; x: number; y: number; heading: number }[],
  };
  const project = await loadPanoProject({
    schemaVersion: 1,
    floors: [
      { id: "lower", title: "Lower", map: { ...floor, spots: [
        { id: "hall-spot", sceneId: "hall", x: 0.2, y: 0.5, heading: 0 },
      ] } },
      { id: "upper", title: "Upper", map: { ...floor, spots: [
        { id: "stair-spot", sceneId: "stair", x: 0.4, y: 0.4, heading: 90 },
        { id: "gallery-spot", sceneId: "gallery", x: 0.7, y: 0.4, heading: 180 },
      ] } },
    ],
    scenes: [
      {
        id: "hall", title: "Hall", floorId: "lower", zone: "public",
        source: { viewerUrl: "hall/viewer.json" },
        hotspots: [
          link("to-entry", "entry"),
          link("to-stair", "stair"),
          link("to-gallery", "gallery"),
        ],
      },
      {
        id: "entry", title: "Entry", floorId: "lower", zone: "entry",
        source: { viewerUrl: "entry/viewer.json" },
        hotspots: [link("to-hall", "hall")],
      },
      {
        id: "stair", title: "Stair", floorId: "upper", zone: "circulation",
        source: { viewerUrl: "stair/viewer.json" },
        hotspots: [link("to-gallery", "gallery")],
      },
      {
        id: "gallery", title: "Gallery", floorId: "upper", zone: "public",
        source: { viewerUrl: "gallery/viewer.json" },
        hotspots: [link("to-stair", "stair")],
      },
      {
        id: "roof", title: "Roof plant", floorId: "upper", zone: "service",
        source: { viewerUrl: "roof/viewer.json" },
        hotspots: [
          { ...link("broken", "missing"), id: "broken" },
          { ...link("hidden", "hall"), id: "hidden", interactive: false },
        ],
      },
    ],
  }, { baseUrl: "https://cdn.test/", mode: "lazy" }) as LazyPanoProject;

  assert.equal(calls, 0);
  assert.deepEqual(project.sceneLinks("hall"), ["entry", "stair", "gallery"]);
  assert.deepEqual(project.neighborSceneIds("hall"), ["entry", "stair"]);
  assert.deepEqual(project.neighborSceneIds("hall", ["gallery"]), ["gallery", "entry"]);
  assert.deepEqual(findProjectScenePath(project, "entry", "gallery"), ["entry", "hall", "gallery"]);
  assert.deepEqual(findProjectScenePath(project, "gallery", "entry"), null);
  assert.equal(findProjectScenePath(project, "entry", "roof"), null);
  assert.deepEqual(findProjectScenePath(project, "hall", "gallery", { avoid: ["stair"] }), ["hall", "gallery"]);
  assert.deepEqual(
    queryProjectScenes(project, { text: "plant", floorId: "upper", zone: "service" }).map((scene) => scene.id),
    ["roof"],
  );
  assert.equal(queryProjectScenes(project, { floorId: "upper", limit: 1 }).length, 1);
  assert.equal(projectFloorMap(project, "upper")?.spots[0]?.sceneId, "stair");
  assert.equal(projectFloorMap(project, "missing"), undefined);
  assert.equal(calls, 0);
  await assert.rejects(project.loadScene("roof"), errorCode("INVALID_REFERENCE"));
  assert.equal(calls, 0);
});

test("old projects stay valid and floor references are checked", () => {
  const parsed = parsePanoProject({
    schemaVersion: 1,
    map: {
      image: "floor.svg",
      spots: [{ id: "spot", sceneId: "a", x: 0.5, y: 0.5, heading: 0 }],
    },
    scenes: [{ id: "a", source: { viewerConfig: cube } }],
  });
  assert.equal(parsed.floors, undefined);
  assert.equal(projectFloorMap(parsed, undefined)?.image, "floor.svg");
  assert.throws(
    () => parsePanoProject({
      schemaVersion: 1,
      floors: [{ id: "upper", map: {
        image: "upper.svg",
        spots: [{ id: "spot", sceneId: "lower-room", x: 0.5, y: 0.5, heading: 0 }],
      } }],
      scenes: [{ id: "lower-room", floorId: "lower", source: { viewerConfig: cube } }],
    }),
    errorCode("INVALID_REFERENCE"),
  );
});

test("catalog measurements index large projects without resident descriptions", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return json({ schemaVersion: 1, ...cube });
  });
  const counts = [100, 1000, 3000];
  const linked = [];
  const embedded = [];
  for (const sceneCount of counts) {
    linked.push(await measureProjectCatalog({ sceneCount, source: "viewerUrl", viewerConfig: cube }));
    embedded.push(await measureProjectCatalog({ sceneCount, source: "viewerConfig", viewerConfig: cube }));
  }
  for (const [index, measurement] of linked.entries()) {
    assert.equal(measurement.cachedSceneCount, 0);
    assert.ok(measurement.parseMs >= 0);
    assert.ok(measurement.manifestBytes > 0);
    assert.ok(embedded[index]!.manifestBytes > measurement.manifestBytes);
    if (index > 0) assert.ok(measurement.manifestBytes > linked[index - 1]!.manifestBytes);
  }
  assert.equal(calls, 0);
});

function link(id: string, sceneId: string) {
  return {
    id,
    type: "graphic" as const,
    position,
    graphic: { kind: "arrow" as const },
    action: { type: "scene" as const, sceneId },
  };
}

test("direct sphere and video scenes keep old viewer projects working", async () => {
  const legacy = parsePanoProject(project());
  assert.equal(legacy.tour, undefined);
  assert.equal(legacy.scenes[0]?.source && "viewerConfig" in legacy.scenes[0].source, true);

  const definition = {
    schemaVersion: 1 as const,
    scenes: [
      {
        id: "still",
        source: { type: "sphere" as const, src: "still.webp", previewUrl: "still-preview.webp" },
        timeline: {
          duration: 4,
          keyframes: [
            { time: 0, yaw: 170, pitch: 0, easing: "easeInOut" },
            { time: 4, yaw: -170, pitch: 0 },
          ],
        },
        hotspots: [{
          id: "note",
          type: "graphic" as const,
          position: { yaw: 0, pitch: 0 },
          graphic: { kind: "arrow" as const },
          timeRange: { start: 1, end: 3, enter: { effect: "fade", duration: 0.3 }, exit: { effect: "fade", duration: 0.4 } },
        }],
      },
      { id: "tiles", source: { viewerConfig: cube, baseUrl: "cube/" } },
      { id: "clip", source: { type: "video" as const, src: "clip.mp4", poster: "poster.webp", muted: true } },
    ],
    tour: {
      steps: [
        { sceneId: "still", duration: 4 },
        { sceneId: "tiles", duration: 3 },
        { sceneId: "clip" },
      ],
    },
  };
  assert.equal(validateProjectSchema(definition), true, JSON.stringify(validateProjectSchema.errors));
  const parsed = parsePanoProject(definition);
  assert.equal(parsed.scenes[0]?.hotspots?.[0]?.timeRange?.end, 3);
  assert.equal(parsed.scenes[0]?.hotspots?.[0]?.timeRange?.enter?.duration, 0.3);
  assert.equal(parsed.scenes[0]?.hotspots?.[0]?.timeRange?.exit?.effect, "fade");
  assert.throws(() => parsePanoProject({
    ...definition,
    tour: { steps: [{ sceneId: "tiles" }] },
  }), /requires a duration/);

  const loaded = await loadPanoProject(definition, { baseUrl: "https://cdn.test/tour/" });
  assert.equal(loaded.scenes[0]?.scene.type, "sphere");
  assert.equal(loaded.scenes[1]?.scene.type, "tile");
  assert.equal(loaded.scenes[2]?.scene.type, "video");
  if (loaded.scenes[2]?.scene.type === "video") {
    assert.equal(loaded.scenes[2].scene.src, "https://cdn.test/tour/clip.mp4");
  }
  assert.equal(loaded.tour?.steps[2]?.sceneId, "clip");
  assert.equal(loaded.scenes[0]?.scene.timeline?.keyframes[1]?.yaw, -170);
  assert.equal(parsed.scenes[0]?.timeline?.keyframes[0]?.easing, "easeInOut");
  assert.equal(validateProjectSchema({
    schemaVersion: 1,
    scenes: [{ id: "hold", source: { type: "sphere", src: "still.webp", previewUrl: "still-preview.webp" }, timeline: { duration: 5, keyframes: [] } }],
  }), true, JSON.stringify(validateProjectSchema.errors));
  assert.equal(parsePanoProject({
    schemaVersion: 1,
    scenes: [{ id: "hold", source: { type: "sphere", src: "still.webp", previewUrl: "still-preview.webp" }, timeline: { duration: 5, keyframes: [] } }],
  }).scenes[0]?.timeline?.duration, 5);
  assert.equal(validateProjectSchema({
    schemaVersion: 1,
    scenes: [{ id: "hold", source: { type: "sphere", src: "still.webp", previewUrl: "still-preview.webp" }, timeline: { keyframes: [] } }],
  }), false);
});
