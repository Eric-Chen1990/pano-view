export type SingleSoundPlaybackAdapters = {
  play: (soundId: number | null) => number | null | undefined;
  pause: (soundId: number | null) => void;
  isPlaying: (soundId: number | null) => boolean;
};

export type SingleSoundPlayback = {
  getSoundId: () => number | null;
  wantsPlaying: () => boolean;
  play: () => number | null;
  pause: () => void;
  notePlay: (soundId: number) => void;
  notePlayError: (soundId?: number) => void;
};

/**
 * Keeps a Howl group on one sound id and collapses duplicate play requests
 * while AudioContext resume or unlock is still outstanding.
 */
export function createSingleSoundPlayback({
  play,
  pause,
  isPlaying,
}: SingleSoundPlaybackAdapters): SingleSoundPlayback {
  let soundId: number | null = null;
  let wantsPlaying = false;
  let playPending = false;

  return {
    getSoundId: () => soundId,
    wantsPlaying: () => wantsPlaying,
    play: () => {
      wantsPlaying = true;
      if (soundId != null && isPlaying(soundId)) {
        playPending = false;
        return soundId;
      }
      if (playPending) {
        return soundId;
      }
      playPending = true;
      const next = play(soundId);
      if (typeof next === "number") {
        soundId = next;
      } else {
        playPending = false;
      }
      return soundId;
    },
    pause: () => {
      wantsPlaying = false;
      playPending = false;
      pause(soundId);
    },
    notePlay: (id) => {
      soundId = id;
      playPending = false;
      if (!wantsPlaying) {
        pause(soundId);
      }
    },
    notePlayError: (id) => {
      if (id !== undefined) soundId = id;
      playPending = false;
    },
  };
}
