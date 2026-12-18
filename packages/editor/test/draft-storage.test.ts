import assert from "node:assert/strict";
import { test } from "node:test";
import { LocalFiles } from "../src/local-files";
import {
  captureDraft,
  createDraftWriter,
  matchDraftDirectory,
  normalizeDraft,
  restoreDraftMedia,
  type DraftSnapshot,
  type DraftStore,
} from "../src/draft-storage";
import type { PanoProjectDefinition } from "@ericchen1990/pano-view/data";

function file(path: string, content: string, type = "application/json") {
  const value = new File([content], path.split("/").at(-1)!, { type });
  Object.defineProperty(value, "webkitRelativePath", { value: `tour/${path}` });
  return value;
}

function memoryStore(): DraftStore & { record?: DraftSnapshot; fail: boolean; writes: number } {
  const store = {
    record: undefined as DraftSnapshot | undefined,
    fail: false,
    writes: 0,
    async read() { return store.record; },
    async write(_key: string, snapshot: DraftSnapshot) {
      store.writes += 1;
      if (store.fail) throw new DOMException("quota", "QuotaExceededError");
      store.record = snapshot;
    },
    async delete() { store.record = undefined; },
  };
  return store;
}

test("drafts keep loose media, fingerprint directories, and reject a same-named folder with different viewer data", async () => {
  const viewer = JSON.stringify({ schemaVersion: 1, name: "original" });
  const root = new LocalFiles([
    file("a/viewer.json", viewer),
    file("a/tiles/1.png", "tile", "image/png"),
  ]);
  const media = LocalFiles.imported(new File(["photo"], "image #1.png", { type: "image/png" }), "assets/media/one/");
  const unused = LocalFiles.imported(new File(["other"], "unused.png", { type: "image/png" }), "assets/media/two/");
  const path = LocalFiles.reference([...media.files.keys()][0]!);
  const project: PanoProjectDefinition = {
    schemaVersion: 1,
    scenes: [{
      id: "room",
      source: { viewerUrl: "a/viewer.json" },
      hotspots: [{ id: "picture", type: "image", src: path, position: { yaw: 0, pitch: 0 } }],
    }],
  };
  const snapshot = await captureDraft({
    document: project,
    activeSceneId: "room",
    root,
    media: [media, unused],
    savedAt: 10,
  });
  assert.equal(snapshot.directories.length, 1);
  assert.equal(snapshot.directories[0]?.name, "tour");
  assert.deepEqual(snapshot.directories[0]?.viewerPaths, ["a/viewer.json"]);
  assert.equal(snapshot.media.length, 1);
  assert.equal(snapshot.media[0]?.name, "image #1.png");
  assert.equal(snapshot.activeSceneId, "room");
  const restored = restoreDraftMedia(snapshot);
  assert.equal(restored.length, 1);
  assert.equal(restored[0]?.containsPath(path), true);
  assert.equal(await restored[0]?.files.values().next().value?.text(), "photo");

  const mismatch = await matchDraftDirectory([
    file("a/viewer.json", JSON.stringify({ schemaVersion: 1, name: "changed" })),
    file("a/tiles/1.png", "tile", "image/png"),
  ], snapshot.directories);
  assert.equal(mismatch.status, "mismatch");
  const matched = await matchDraftDirectory([
    file("a/viewer.json", viewer),
    file("a/tiles/1.png", "different-tile", "image/png"),
  ], snapshot.directories);
  assert.equal(matched.status, "matched");
  if (matched.status === "matched") assert.equal(matched.directory.prefix, "");
  const ambiguous = await matchDraftDirectory([
    file("a/viewer.json", viewer),
  ], [snapshot.directories[0]!, { ...snapshot.directories[0]!, prefix: "imports/other/" }]);
  assert.equal(ambiguous.status, "ambiguous");
  assert.equal(normalizeDraft({ ...snapshot, version: 2 }), undefined);

  root.dispose();
  media.dispose();
  unused.dispose();
  restored[0]?.dispose();
});

test("a failed draft write keeps the previous snapshot and a newer write supersedes an older one", async () => {
  const store = memoryStore();
  const saved: number[] = [];
  const errors: string[] = [];
  const writer = createDraftWriter(store, "workspace", {
    onSaved: (savedAt) => saved.push(savedAt),
    onError: (error) => errors.push(error instanceof DOMException ? error.name : "error"),
  });
  const snapshot = (savedAt: number): DraftSnapshot => ({
    version: 1,
    document: { schemaVersion: 1, scenes: [] },
    savedAt,
    directories: [],
    media: [],
  });
  await Promise.all([writer.write(snapshot(1)), writer.write(snapshot(2))]);
  assert.equal(store.record?.savedAt, 2);
  assert.deepEqual(saved, [2]);
  assert.equal(store.writes, 1);

  store.fail = true;
  await writer.write(snapshot(3));
  assert.equal(store.record?.savedAt, 2);
  assert.deepEqual(errors, ["QuotaExceededError"]);
});
