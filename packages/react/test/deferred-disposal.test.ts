import assert from "node:assert/strict";
import { test } from "node:test";
import { retainResource } from "../src/deferred-disposal";

const flushDisposals = () => new Promise<void>((resolve) => queueMicrotask(resolve));

test("Strict Mode cleanup replay keeps the mounted resource alive until unmount", async () => {
  const resource = {};
  let disposals = 0;
  const dispose = () => { disposals++; };

  const cleanup = retainResource(resource, dispose);
  cleanup();
  const unmount = retainResource(resource, dispose);
  await flushDisposals();
  assert.equal(disposals, 0);

  unmount();
  assert.equal(disposals, 0);
  await flushDisposals();
  assert.equal(disposals, 1);
});

test("replacing a line after its vertices change disposes only the retired resource", async () => {
  const disposed: object[] = [];
  const recordDisposal = (resource: object) => disposed.push(resource);
  const original = { vertices: [0, 1, 2] };
  const replacement = { vertices: [0, 1, 3] };

  retainResource(original, recordDisposal)();
  const unmount = retainResource(replacement, recordDisposal);
  await flushDisposals();
  assert.deepEqual(disposed, [original]);

  unmount();
  await flushDisposals();
  assert.deepEqual(disposed, [original, replacement]);
});

test("cleanup after synchronous replay disposes the resource only once", async () => {
  const resource = {};
  let disposals = 0;
  const dispose = () => { disposals++; };

  retainResource(resource, dispose)();
  retainResource(resource, dispose)();
  await flushDisposals();
  assert.equal(disposals, 1);
});
