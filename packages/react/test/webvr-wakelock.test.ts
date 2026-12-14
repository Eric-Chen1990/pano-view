import assert from "node:assert/strict";
import { test } from "node:test";
import { acquireWebVRWakeLock, releaseWebVRWakeLock } from "../src/webvr/wakelock";

type Sentinel = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: () => void;
};

function sentinel(): Sentinel {
  const lock: Sentinel = {
    released: false,
    release: async () => {
      lock.released = true;
    },
    addEventListener: () => {},
  };
  return lock;
}

function installWakeLock() {
  const created: string[] = [];
  const requests: Array<{
    resolve: (value: Sentinel) => void;
    reject: (error: unknown) => void;
  }> = [];
  const previousDocument = globalThis.document;
  const previousNavigator = globalThis.navigator;
  const documentStub = {
    visibilityState: "visible" as DocumentVisibilityState,
    body: { appendChild() { created.push("video"); } },
    createElement() {
      created.push("element");
      return {};
    },
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: documentStub,
  });
  const navigatorStub = {
    wakeLock: {
      request: () => new Promise<Sentinel>((resolve, reject) => {
        requests.push({ resolve, reject });
      }),
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: navigatorStub,
  });
  return {
    created,
    requests,
    restore() {
      releaseWebVRWakeLock();
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: previousDocument,
      });
      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: previousNavigator,
      });
    },
  };
}

test("a wake lock granted after exit is released and does not start fallback video", async () => {
  const env = installWakeLock();
  try {
    const first = acquireWebVRWakeLock();
    releaseWebVRWakeLock();
    const second = acquireWebVRWakeLock();
    const late = sentinel();
    env.requests[0]?.resolve(late);
    await first;
    assert.equal(late.released, true);
    const held = sentinel();
    env.requests[1]?.resolve(held);
    await second;
    assert.equal(held.released, false);
    assert.deepEqual(env.created, []);
    releaseWebVRWakeLock();
    assert.equal(held.released, true);
  } finally {
    env.restore();
  }
});

test("a failed wake lock request after exit does not start fallback video", async () => {
  const env = installWakeLock();
  try {
    const pending = acquireWebVRWakeLock();
    releaseWebVRWakeLock();
    env.requests[0]?.reject(new Error("denied"));
    await pending;
    assert.deepEqual(env.created, []);
  } finally {
    env.restore();
  }
});
