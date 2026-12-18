import { Howl, Howler } from "howler";
import { isMediaActivationEvent } from "../media-activation-event";
import { createSingleSoundPlayback } from "./single-sound-playback";

Howler.autoUnlock = true;

export type AudioSourceList = string | readonly string[];

export type UnlockingHowlCallbacks = {
  isActive: () => boolean;
  shouldRetryPlay: () => boolean;
  onEnded?: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onLoadError?: (error: unknown) => void;
  onPlayError?: (error: unknown) => void;
  onLoad?: (howl: Howl) => void;
};

export type CreateUnlockingHowlOptions = UnlockingHowlCallbacks & {
  src: readonly string[];
  format?: readonly string[];
  loop: boolean;
  crossOrigin?: "" | "anonymous" | "use-credentials";
  spatialAudio?: boolean;
};

export type UnlockingHowlHandle = {
  howl: Howl;
  /** Idempotent play that resumes the same sound id when possible. */
  play: () => number | null;
  pause: () => void;
  dispose: () => void;
};

/** Resume Howler's shared audio context from a direct user gesture. */
export function resumePanoAudio(): Promise<void> {
  if (!Howler.ctx || Howler.ctx.state === "running") {
    return Promise.resolve();
  }
  return Howler.ctx.resume();
}

/** True when Web Audio is already running, or no shared context exists yet. */
export function isPanoAudioUnlocked(): boolean {
  return !Howler.ctx || Howler.ctx.state === "running";
}

const panningModels = new WeakMap<AudioContext, "hrtf" | "stereo" | "none">();

export function getAudioPanningModel(context: AudioContext | undefined | null) {
  if (!context) return "none";
  const cached = panningModels.get(context);
  if (cached) return cached;
  let model: "hrtf" | "stereo" | "none" =
    typeof context.createStereoPanner === "function" ? "stereo" : "none";
  try {
    const panner = context.createPanner();
    model = "stereo";
    panner.panningModel = "HRTF";
    if (panner.panningModel === "HRTF") model = "hrtf";
  } catch {
    // Stereo panning may still be available when the HRTF model is rejected.
  }
  panningModels.set(context, model);
  return model;
}

export function sourceList(
  src: AudioSourceList | undefined | null,
): string[] {
  if (src == null) {
    return [];
  }
  if (typeof src === "string") {
    return src ? [src] : [];
  }
  return src.filter((item): item is string => Boolean(item));
}

export function sourcesKey(src: AudioSourceList | undefined | null): string {
  return sourceList(src).join("\0");
}

export function createUnlockingHowl({
  src,
  format,
  loop,
  crossOrigin,
  isActive,
  shouldRetryPlay,
  onEnded,
  onPlay,
  onPause,
  onLoadError,
  onPlayError,
  onLoad,
  spatialAudio,
}: CreateUnlockingHowlOptions): UnlockingHowlHandle {
  let disposed = false;
  let blockedNotified = false;
  const unlockListeners: Array<{
    type: "pointerdown" | "pointerup" | "keydown";
    listener: (event: Event) => void;
  }> = [];

  const removeUnlockListeners = () => {
    for (const { type, listener } of unlockListeners) {
      window.removeEventListener(type, listener, true);
    }
    unlockListeners.length = 0;
  };

  // Assigned immediately after Howl construction; event callbacks close over it.
  let playback!: ReturnType<typeof createSingleSoundPlayback>;

  const instance = new Howl({
    src: [...src],
    format: format ? [...format] : undefined,
    html5: false,
    preload: true,
    loop,
    ...(spatialAudio
      ? { panningModel: "HRTF", distanceModel: "inverse", refDistance: 1 }
      : {}),
    xhr:
      crossOrigin === "use-credentials"
        ? { withCredentials: true }
        : undefined,
    onend: () => {
      if (disposed || !isActive() || instance.loop()) {
        return;
      }
      onEnded?.();
    },
    onplay: (soundId) => {
      if (disposed) {
        return;
      }
      if (typeof soundId === "number") {
        playback.notePlay(soundId);
      }
      if (!playback.wantsPlaying()) {
        return;
      }
      if (isActive()) {
        blockedNotified = false;
        removeUnlockListeners();
        onPlay?.();
      }
    },
    onload: () => {
      if (!disposed && isActive()) onLoad?.(instance);
    },
    onpause: () => {
      if (!disposed && isActive()) {
        onPause?.();
      }
    },
    onloaderror: (_soundId, error) => {
      if (!disposed && isActive()) {
        onLoadError?.(error);
      }
    },
    onplayerror: (soundId, error) => {
      if (disposed || !isActive() || !playback.wantsPlaying()) {
        return;
      }
      playback.notePlayError(typeof soundId === "number" ? soundId : undefined);
      if (!blockedNotified) {
        blockedNotified = true;
        onPlayError?.(error);
      }
      const retry = (event: Event) => {
        if (!isMediaActivationEvent(event)) {
          return;
        }
        removeUnlockListeners();
        if (!disposed && isActive() && shouldRetryPlay()) {
          void resumePanoAudio().catch(() => {});
          playback.play();
        }
      };
      removeUnlockListeners();
      unlockListeners.push({ type: "pointerdown", listener: retry });
      unlockListeners.push({ type: "pointerup", listener: retry });
      unlockListeners.push({ type: "keydown", listener: retry });
      window.addEventListener("pointerdown", retry, { capture: true });
      window.addEventListener("pointerup", retry, { capture: true });
      window.addEventListener("keydown", retry, { capture: true });
    },
  });

  playback = createSingleSoundPlayback({
    play: (soundId) =>
      soundId != null ? instance.play(soundId) : instance.play(),
    pause: (soundId) => {
      if (soundId != null) {
        instance.pause(soundId);
      } else {
        instance.pause();
      }
    },
    isPlaying: (soundId) =>
      soundId != null ? instance.playing(soundId) : instance.playing(),
  });

  return {
    howl: instance,
    play: () => {
      if (disposed || !isActive()) {
        return null;
      }
      return playback.play();
    },
    pause: () => {
      if (disposed) {
        return;
      }
      playback.pause();
      blockedNotified = false;
      removeUnlockListeners();
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      playback.pause();
      removeUnlockListeners();
      instance.unload();
    },
  };
}
