import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ProjectHotspotSource,
  acceptLazySceneLoad,
  handleProjectHotspotClick,
  lazyScenePresentation,
  retainLoadedProjectScenes,
} from "../src/project-scenes";
import {
  loadPanoProject,
  projectNeighborSceneIds,
  type ProjectHotspotDefinition,
  type ViewerConfig,
} from "../src/data";
import type { HotspotInteractionEvent } from "../src/hotspot/types";
import { ImageHotspot } from "../src/hotspot/image-hotspot";
import { GraphicHotspot } from "../src/hotspot/graphic-hotspot";
import { SequenceHotspot } from "../src/hotspot/sequence-hotspot";
import { VideoHotspot } from "../src/hotspot/video-hotspot";
import { AudioHotspot } from "../src/hotspot/audio-hotspot";
import { TextHotspot } from "../src/hotspot/text-hotspot";
import { IframeHotspot } from "../src/hotspot/iframe-hotspot";
import { CalloutHotspot } from "../src/hotspot/callout-hotspot";
import { PolygonHotspot } from "../src/hotspot/polygon-hotspot";
import { PolylineHotspot } from "../src/hotspot/polyline-hotspot";
import { PortalHotspot } from "../src/hotspot/portal-hotspot";

const position = { yaw: 0, pitch: 0 };
const point = { id: "marker", position, label: "Marker" };
const media: ProjectHotspotDefinition = {
  ...point,
  type: "audio",
  src: "sound.mp3",
};
const interaction = (): HotspotInteractionEvent => ({
  id: "marker",
  position,
  source: "keyboard",
  nativeEvent: new Event("click", { cancelable: true }) as MouseEvent,
});

test("default project renderer reuses every hotspot component and strips project-only properties", () => {
  const items: Array<[ProjectHotspotDefinition, unknown]> = [
    [{ ...point, type: "image", src: "image.webp" }, ImageHotspot],
    [{ ...point, type: "portal" }, PortalHotspot],
    [{ ...point, type: "graphic", graphic: { kind: "arrow" } }, GraphicHotspot],
    [
      { ...point, type: "sequence", src: "sprite.webp", frameCount: 8 },
      SequenceHotspot,
    ],
    [{ ...point, type: "video", src: "video.mp4" }, VideoHotspot],
    [media, AudioHotspot],
    [{ ...point, type: "text", text: "Hello" }, TextHotspot],
    [{ ...point, type: "iframe", src: "embed.html" }, IframeHotspot],
    [
      {
        ...point,
        type: "callout",
        content: { title: "Info", text: "Details" },
      },
      CalloutHotspot,
    ],
    [
      {
        id: "polygon",
        type: "polygon",
        vertices: [position, { yaw: 10, pitch: 0 }, { yaw: 5, pitch: 10 }],
      },
      PolygonHotspot,
    ],
    [
      {
        id: "polyline",
        type: "polyline",
        vertices: [position, { yaw: 10, pitch: 0 }],
      },
      PolylineHotspot,
    ],
  ];
  const onClick = () => {};
  const onEnded = () => {};
  const onError = () => {};
  for (const [hotspot, component] of items) {
    const element = ProjectHotspotSource({
      hotspot: { ...hotspot, action: { type: "scene", sceneId: "next" } },
      playing: true,
      onClick,
      onEnded,
      onError,
    });
    assert.equal(element.type, component);
    assert.equal(element.props.ariaLabel, hotspot.label || hotspot.id);
    assert.equal(element.props.onClick, onClick);
    assert.equal(element.props.action, undefined);
    assert.equal(element.props.type, undefined);
    assert.equal(element.props.label, undefined);
    if (hotspot.type === "portal") assert.equal(element.props.targetSceneId, "next");
    if (["sequence", "video", "audio"].includes(hotspot.type)) {
      assert.equal(element.props.playing, true);
      assert.equal(element.props.onEnded, onEnded);
    }
  }
});

test("the default project renderer forwards media hotspot corners", () => {
  const corners = [
    { yaw: -6, pitch: 4 }, { yaw: 5, pitch: 6 },
    { yaw: 8, pitch: -5 }, { yaw: -7, pitch: -4 },
  ] as const;
  for (const type of ["image", "video"] as const) {
    const element = ProjectHotspotSource({
      hotspot: { ...point, type, corners, src: "media" },
      playing: false,
      onClick: () => {},
      onEnded: () => {},
      onError: () => {},
    });
    assert.equal(element.props.corners, corners);
  }
});

test("click callbacks can suppress navigation or playback; scene actions take priority", () => {
  const navigated: string[] = [];
  let toggled = 0;
  const navigate = (id: string) => navigated.push(id);
  const toggle = () => toggled++;
  const link: ProjectHotspotDefinition = {
    ...media,
    action: { type: "scene", sceneId: "hall" },
  };
  handleProjectHotspotClick(
    link,
    "entrance",
    interaction(),
    (event) => {
      assert.equal(event.sceneId, "entrance");
      assert.equal(event.hotspot.id, "marker");
      event.preventDefault();
    },
    navigate,
    toggle
  );
  assert.deepEqual(navigated, []);
  handleProjectHotspotClick(
    link,
    "entrance",
    interaction(),
    undefined,
    navigate,
    toggle
  );
  assert.deepEqual(navigated, ["hall"]);
  assert.equal(toggled, 0);
  handleProjectHotspotClick(
    media,
    "entrance",
    interaction(),
    undefined,
    navigate,
    toggle
  );
  assert.equal(toggled, 1);
  handleProjectHotspotClick(
    media,
    "entrance",
    interaction(),
    (event) => event.interaction.nativeEvent.preventDefault(),
    navigate,
    toggle
  );
  assert.equal(toggled, 1);
  const keyboardEvent = interaction();
  keyboardEvent.nativeEvent.preventDefault();
  handleProjectHotspotClick(
    link,
    "entrance",
    keyboardEvent,
    undefined,
    navigate,
    toggle
  );
  assert.deepEqual(navigated, ["hall", "hall"]);
});

test("project neighbor selection prefers hotspot targets then list order", async () => {
  const cube = {
    type: "tile",
    multires: { tileSize: 512, levels: [512, 1024] },
    previewUrl: "previews/cube.webp",
    previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
    urlTemplate: "tiles/%s/l%l/%v_%h.webp",
  } satisfies ViewerConfig;
  const project = await loadPanoProject(
    {
      schemaVersion: 1,
      scenes: [
        {
          id: "a",
          source: { viewerConfig: cube },
          hotspots: [{
            id: "jump",
            type: "graphic",
            position,
            graphic: { kind: "arrow" },
            action: { type: "scene", sceneId: "c" },
          }],
        },
        { id: "b", source: { viewerConfig: cube } },
        { id: "c", source: { viewerConfig: cube } },
      ],
    },
    { baseUrl: "https://cdn.test/" },
  );
  assert.deepEqual(projectNeighborSceneIds(project, "a"), ["c"]);
  assert.deepEqual(projectNeighborSceneIds(project, "b"), ["a", "c"]);
  assert.deepEqual(projectNeighborSceneIds(project, "b", ["c"]), ["c", "a"]);
});

test("lazy presentation distinguishes waiting, the last view, and an unknown id", () => {
  assert.deepEqual(lazyScenePresentation({
    desiredId: "hall",
    displayId: null,
    catalogHasDesired: true,
  }), { sceneId: null, unknown: false });
  assert.deepEqual(lazyScenePresentation({
    desiredId: "missing",
    displayId: "hall",
    catalogHasDesired: false,
  }), { sceneId: "hall", unknown: true });
  assert.deepEqual(lazyScenePresentation({
    desiredId: "",
    displayId: null,
    catalogHasDesired: false,
  }), { sceneId: null, unknown: true });
});

test("a finished description is ignored after a newer selection or cancellation", () => {
  assert.equal(acceptLazySceneLoad("hall", "hall", false), true);
  assert.equal(acceptLazySceneLoad("hall", "stair", false), false);
  assert.equal(acceptLazySceneLoad("hall", "hall", true), false);
});

test("visited scene descriptions stay bounded for both controlled and uncontrolled selection", () => {
  let entries = new Map<string, { id: string }>();
  let previous: string | null = null;
  let display: string | null = null;
  for (let index = 0; index < 500; index += 1) {
    const desired = String(index);
    entries.set(desired, { id: desired });
    const neighbors = [String(index + 1), String(Math.max(0, index - 1))];
    for (const neighbor of neighbors) entries.set(neighbor, { id: neighbor });
    entries = retainLoadedProjectScenes(entries, [previous, display, desired], neighbors);
    previous = display;
    display = desired;
    assert.ok(entries.has(desired));
    if (previous) assert.ok(entries.has(previous));
  }
  assert.ok(entries.size <= 5);
  assert.equal(entries.has("0"), false);
  assert.equal(entries.has("499"), true);
});
