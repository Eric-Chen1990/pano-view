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

type FallbackVideo = {
  paused: boolean;
  removed: boolean;
  src: string;
  style: Record<string, string>;
  autoplay: boolean;
  defaultMuted: boolean;
  loop: boolean;
  muted: boolean;
  tabIndex: number;
  ariaHidden: string;
  controls: boolean;
  playsInline: boolean;
  disablePictureInPicture: boolean;
  disableRemotePlayback: boolean;
  setAttribute: () => void;
  removeAttribute: () => void;
  load: () => void;
  pause: () => void;
  remove: () => void;
  play: () => Promise<void>;
  finish?: () => void;
  abort?: (error: Error) => void;
};

function installFallbackVideo() {
  const videos: FallbackVideo[] = [];
  const previousDocument = globalThis.document;
  const previousNavigator = globalThis.navigator;
  const previousCreateObjectURL = URL.createObjectURL;
  const previousRevokeObjectURL = URL.revokeObjectURL;
  let nextSrc = 0;
  URL.createObjectURL = () => `blob:wake-${++nextSrc}`;
  URL.revokeObjectURL = () => {};
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      visibilityState: "visible",
      body: {
        appendChild() {},
      },
      createElement() {
        const video: FallbackVideo = {
          paused: true,
          removed: false,
          src: "",
          style: {},
          autoplay: false,
          defaultMuted: false,
          loop: false,
          muted: false,
          tabIndex: 0,
          ariaHidden: "",
          controls: true,
          playsInline: false,
          disablePictureInPicture: false,
          disableRemotePlayback: false,
          setAttribute() {},
          removeAttribute() {},
          load() {},
          pause() {
            video.paused = true;
          },
          remove() {
            video.removed = true;
          },
          play() {
            video.paused = false;
            return new Promise((resolve, reject) => {
              video.finish = resolve;
              video.abort = reject;
            });
          },
        };
        videos.push(video);
        return video;
      },
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {},
  });
  return {
    videos,
    restore() {
      releaseWebVRWakeLock();
      URL.createObjectURL = previousCreateObjectURL;
      URL.revokeObjectURL = previousRevokeObjectURL;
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

test("a late fallback play failure after re-entry does not stop the new video", async () => {
  const env = installFallbackVideo();
  try {
    const first = acquireWebVRWakeLock();
    while (env.videos.length < 1) await Promise.resolve();
    releaseWebVRWakeLock();
    const second = acquireWebVRWakeLock();
    while (env.videos.length < 2) await Promise.resolve();
    assert.equal(env.videos.length, 2);
    assert.equal(env.videos[0]?.removed, true);
    env.videos[0]?.abort?.(new Error("interrupted play"));
    await first;
    assert.equal(env.videos[1]?.removed, false);
    assert.equal(env.videos[1]?.paused, false);
    env.videos[1]?.finish?.();
    await second;
  } finally {
    env.restore();
  }
});

test("a late fallback play success after re-entry does not replace the new video", async () => {
  const env = installFallbackVideo();
  try {
    const first = acquireWebVRWakeLock();
    while (env.videos.length < 1) await Promise.resolve();
    releaseWebVRWakeLock();
    const second = acquireWebVRWakeLock();
    while (env.videos.length < 2) await Promise.resolve();
    env.videos[0]?.finish?.();
    await first;
    assert.equal(env.videos[1]?.removed, false);
    assert.equal(env.videos[1]?.paused, false);
    env.videos[1]?.finish?.();
    await second;
  } finally {
    env.restore();
  }
});
