import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  Vector3,
} from "three";
import { collectGazeTargets, dispatchGazeHotspotClick, isGazeHotspotClick, resolveGazeTarget, type R3FObject } from "../src/webvr/gaze-target";
import { createGazeActionState } from "../src/spatial/gaze-action";
function fixture() {
  const scene = new Group();
  const hotspot = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial()
  ) as R3FObject;
  hotspot.position.z = -4;
  hotspot.__r3f = { handlers: { onClick: () => {}, onPointerOver: () => {} } };
  const panel = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial());
  panel.position.set(3, 0, -2);
  panel.userData.panoGazeResolve = () => ({
    id: "control",
    activate: () => {},
  });
  scene.add(hotspot, panel);
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1));
  const hits = () => {
    scene.updateMatrixWorld(true);
    return ray.intersectObjects(scene.children, true);
  };
  const dispose = () => {
    hotspot.geometry.dispose();
    hotspot.material.dispose();
    panel.geometry.dispose();
    panel.material.dispose();
  };
  return { hotspot, panel, hits, dispose };
}
test("an off-axis nonmodal control bar leaves centered hotspot gaze available", () => {
  const f = fixture();
  try {
    const route = resolveGazeTarget(f.hits(), {
      modalOpen: false,
      panelsOpen: true,
    });
    assert.equal(route.channel, "hotspot");
    if (route.channel === "hotspot")
      assert.equal(route.target?.eventObject, f.hotspot);
  } finally {
    f.dispose();
  }
});
test("hitting a control bar takes priority over the hotspot behind it", () => {
  const f = fixture();
  try {
    f.panel.position.x = 0;
    const route = resolveGazeTarget(f.hits(), {
      modalOpen: false,
      panelsOpen: true,
    });
    assert.equal(route.channel, "spatial");
    if (route.channel === "spatial") assert.equal(route.action?.id, "control");
    f.panel.userData.panoGazeResolve = () => null;
    assert.deepEqual(
      resolveGazeTarget(f.hits(), { modalOpen: false, panelsOpen: true }),
      { channel: "spatial", action: null }
    );
  } finally {
    f.dispose();
  }
});
test("an open dialog allows background hotspot gaze outside its bounds", () => {
  const f = fixture();
  try {
    const route = resolveGazeTarget(f.hits(), { modalOpen: true, panelsOpen: false });
    assert.equal(route.channel, "hotspot");
    if (route.channel === "hotspot") assert.equal(route.target?.eventObject, f.hotspot);
  } finally {
    f.dispose();
  }
});

test("dialog content, including blank or disabled areas, blocks hotspots behind it", () => {
  const f = fixture();
  try {
    f.panel.position.x = 0;
    const route = resolveGazeTarget(f.hits(), { modalOpen: true, panelsOpen: false });
    assert.equal(route.channel, "spatial");
    if (route.channel === "spatial") assert.equal(route.action?.id, "control");
    f.panel.userData.panoGazeResolve = () => null;
    assert.deepEqual(resolveGazeTarget(f.hits(), { modalOpen: true, panelsOpen: false }), { channel: "spatial", action: null });
    f.panel.position.x = 3;
    f.hotspot.position.x = 3;
    assert.deepEqual(resolveGazeTarget(f.hits(), { modalOpen: true, panelsOpen: false }), { channel: "hotspot", target: null });
  } finally {
    f.dispose();
  }
});

test("completed gaze closes the old stack top first before activating once and keeps new dialogs", () => {
  const calls: string[] = [];
  const newSurface = { close: () => calls.push("close new") };
  const bottom = { close: () => calls.push("close bottom") };
  const top = { close: () => { calls.push("close top"); surfaces.delete(bottom); surfaces.add(newSurface); } };
  const surfaces = new Set([bottom, top]);
  const event = new Event("click");
  const ordinary = new Event("click");
  const state = createGazeActionState();
  const target = { id: "hotspot", activate: () => dispatchGazeHotspotClick(surfaces, event, () => {
    assert.equal(isGazeHotspotClick(event), true);
    assert.equal(isGazeHotspotClick(ordinary), false);
    assert.ok(surfaces.has(top), "React has not unregistered the old surface yet");
    calls.push("activate");
  }) };
  state.tick(target, 0.02, 100);
  state.tick(target, 0.02, 100);
  state.tick(null, 0.02, 100);
  assert.deepEqual(calls, [], "passing over a hotspot does not close dialogs");
  for (let i = 0; i < 5; i++) state.tick(target, 0.02, 100);
  assert.deepEqual(calls, [], "incomplete dwell does not close dialogs");
  for (let i = 0; i < 10; i++) state.tick(target, 0.02, 100);
  assert.deepEqual(calls, ["close top", "close bottom", "activate"]);
  assert.ok(surfaces.has(newSurface));
  assert.equal(isGazeHotspotClick(event), false, "only the current dispatch is exempt from the modal guard");
});

test("a hidden foreground hotspot does not intercept the visible target behind it", () => {
  const f = fixture();
  const hidden = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial()) as R3FObject;
  hidden.position.z = -2;
  hidden.__r3f = { handlers: { onClick: () => {}, onPointerOver: () => {} } };
  const group = new Group();
  group.visible = false;
  group.add(hidden);
  f.hotspot.parent?.add(group);
  try {
    const route = resolveGazeTarget(f.hits(), { modalOpen: false, panelsOpen: false });
    assert.equal(route.channel, "hotspot");
    if (route.channel === "hotspot") assert.equal(route.target?.eventObject, f.hotspot);
  } finally {
    hidden.geometry.dispose();
    hidden.material.dispose();
    f.dispose();
  }
});

test("hiding the current gaze target during dwell drops it from the route", () => {
  const f = fixture();
  const state = createGazeActionState();
  try {
    const first = resolveGazeTarget(f.hits(), { modalOpen: false, panelsOpen: false });
    assert.equal(first.channel, "hotspot");
    if (first.channel !== "hotspot" || !first.target) throw new Error("expected hotspot");
    const action = { id: first.target.eventObject, activate: () => {} };
    state.tick(action, 0.02, 100);
    f.hotspot.visible = false;
    const hidden = resolveGazeTarget(f.hits(), { modalOpen: false, panelsOpen: false });
    assert.deepEqual(hidden, { channel: "hotspot", target: null });
    assert.equal(state.tick(hidden.channel === "hotspot" && hidden.target ? action : null, 0.02, 100), 0);
  } finally {
    f.dispose();
  }
});

test("gaze collection skips panorama meshes and hidden hotspot trees", () => {
  const scene = new Group();
  const sphere = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial());
  const hotspot = new Group() as Group & R3FObject;
  hotspot.__r3f = { handlers: { onClick: () => {}, onPointerOver: () => {} } };
  hotspot.add(new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial()));
  const hidden = new Group();
  hidden.visible = false;
  const hiddenHotspot = new Group() as Group & R3FObject;
  hiddenHotspot.__r3f = { handlers: { onClick: () => {}, onPointerOver: () => {} } };
  hidden.add(hiddenHotspot);
  const panel = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial());
  panel.userData.panoGazeResolve = () => null;
  scene.add(sphere, hotspot, hidden, panel);
  const targets = collectGazeTargets(scene);
  assert.deepEqual(targets, [hotspot, panel]);
  sphere.geometry.dispose();
  (sphere.material as MeshBasicMaterial).dispose();
  hotspot.children[0]!.geometry.dispose();
  ((hotspot.children[0] as Mesh).material as MeshBasicMaterial).dispose();
  panel.geometry.dispose();
  (panel.material as MeshBasicMaterial).dispose();
});

test("a transparent intercepting panel still owns gaze in front of a hotspot", () => {
  const f = fixture();
  try {
    f.panel.position.x = 0;
    (f.panel.material as MeshBasicMaterial).transparent = true;
    (f.panel.material as MeshBasicMaterial).opacity = 0;
    const route = resolveGazeTarget(f.hits(), { modalOpen: false, panelsOpen: true });
    assert.equal(route.channel, "spatial");
    if (route.channel === "spatial") assert.equal(route.action?.id, "control");
  } finally {
    f.dispose();
  }
});

test("gaze click exemption is cleared when the hotspot handler throws", () => {
  const event = new Event("click");
  assert.throws(() => dispatchGazeHotspotClick([], event, () => {
    assert.equal(isGazeHotspotClick(event), true);
    throw new Error("host handler failed");
  }), /host handler failed/);
  assert.equal(isGazeHotspotClick(event), false);
});
