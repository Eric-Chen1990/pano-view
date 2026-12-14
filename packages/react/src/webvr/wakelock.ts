import { useEffect } from "react";
import { applyInlineVideoPlayback } from "../video/inline-playback";
import { WEBVR_WAKELOCK_FALLBACK_VIDEO_BASE64 } from "./wakelock-fallback";

type NavigatorWithWakeLock = Navigator & {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinel>;
  };
};

type WakeLockSession = {
  acquiring: Promise<void> | null;
  acquiringGeneration: number | null;
  sentinel: WakeLockSentinel | null;
  video: HTMLVideoElement | null;
  videoSrc: string | null;
};

const session: WakeLockSession = {
  acquiring: null,
  acquiringGeneration: null,
  sentinel: null,
  video: null,
  videoSrc: null,
};

const fallbackVideoSrc = new WeakMap<HTMLVideoElement, string>();

let generation = 0;

function hasWakeLockApi(): boolean {
  return Boolean((navigator as NavigatorWithWakeLock).wakeLock?.request);
}

function decodeBase64(value: string): ArrayBuffer {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}

function createFallbackVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  video.autoplay = true;
  video.defaultMuted = true;
  video.loop = true;
  video.muted = true;
  video.tabIndex = -1;
  video.ariaHidden = "true";
  applyInlineVideoPlayback(video, true);
  video.style.cssText =
    "pointer-events:none;position:fixed;bottom:0;left:0;width:1px;height:1px;opacity:0;";
  const src = URL.createObjectURL(
    new Blob([decodeBase64(WEBVR_WAKELOCK_FALLBACK_VIDEO_BASE64)], {
      type: "video/mp4",
    }),
  );
  fallbackVideoSrc.set(video, src);
  session.videoSrc = src;
  video.src = src;
  return video;
}

function disposeFallbackVideo(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute("src");
  video.load();
  video.remove();
  const src = fallbackVideoSrc.get(video);
  if (src) {
    URL.revokeObjectURL(src);
    fallbackVideoSrc.delete(video);
  }
  if (session.video === video) {
    session.video = null;
  }
  if (session.videoSrc === src) {
    session.videoSrc = null;
  }
}

function stopFallbackVideo(owned?: HTMLVideoElement): void {
  const video = owned ?? session.video;
  if (!video) {
    return;
  }
  if (owned && session.video !== owned) {
    disposeFallbackVideo(owned);
    return;
  }
  disposeFallbackVideo(video);
}

async function requestNativeWakeLock(): Promise<WakeLockSentinel | null> {
  if (!hasWakeLockApi()) {
    return null;
  }
  try {
    return await (navigator as NavigatorWithWakeLock).wakeLock!.request("screen");
  } catch {
    return null;
  }
}

function holdSentinel(sentinel: WakeLockSentinel): void {
  session.sentinel = sentinel;
  sentinel.addEventListener(
    "release",
    () => {
      if (session.sentinel === sentinel) {
        session.sentinel = null;
      }
    },
    { once: true },
  );
  stopFallbackVideo();
}

/**
 * Keep the display awake during a fallback VR session. Prefers the Screen
 * Wake Lock API and falls back to a looping hidden video on older browsers.
 */
export async function acquireWebVRWakeLock(): Promise<void> {
  if (typeof navigator === "undefined" || typeof document === "undefined") {
    return;
  }
  if (document.visibilityState !== "visible") {
    return;
  }
  const requestGeneration = generation;
  if (session.sentinel && !session.sentinel.released) {
    return;
  }
  if (session.video && !session.video.paused) {
    return;
  }
  if (session.acquiring && session.acquiringGeneration === requestGeneration) {
    await session.acquiring;
    return;
  }

  const acquire = async () => {
    if (generation !== requestGeneration) return;
    const sentinel = await requestNativeWakeLock();
    if (sentinel) {
      if (generation !== requestGeneration) {
        await sentinel.release();
        return;
      }
      holdSentinel(sentinel);
      return;
    }
    // A cancelled session must not start the hidden looping video.
    if (generation !== requestGeneration) return;
    if (!session.video) {
      session.video = createFallbackVideo();
      document.body.appendChild(session.video);
    }
    const ownedVideo = session.video;
    try {
      await ownedVideo.play();
    } catch {
      // Autoplay / wake lock can be denied; a later user gesture may retry.
    }
    if (generation !== requestGeneration) {
      stopFallbackVideo(ownedVideo);
    }
  };

  session.acquiringGeneration = requestGeneration;
  const pending = acquire();
  session.acquiring = pending;
  try {
    await pending;
  } finally {
    if (session.acquiring === pending) {
      session.acquiring = null;
      session.acquiringGeneration = null;
    }
  }
}

export function releaseWebVRWakeLock(): void {
  generation += 1;
  const sentinel = session.sentinel;
  session.sentinel = null;
  if (sentinel) {
    void sentinel.release();
  }
  stopFallbackVideo();
}

export function useWebVRWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void acquireWebVRWakeLock();
      }
    };

    void acquireWebVRWakeLock();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      releaseWebVRWakeLock();
    };
  }, [enabled]);
}
