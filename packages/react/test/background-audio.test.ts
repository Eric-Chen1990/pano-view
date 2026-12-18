import assert from "node:assert/strict";
import { test } from "node:test";
import { createSingleSoundPlayback } from "../src/audio/single-sound-playback";

test("single-sound playback collapses duplicate play requests while starting", () => {
  let plays = 0;
  let soundId: number | null = null;
  const active = new Set<number>();
  const playback = createSingleSoundPlayback({
    play: (id) => {
      plays += 1;
      const next = id ?? 1000 + plays;
      soundId = next;
      active.add(next);
      return next;
    },
    pause: (id) => {
      if (id != null) {
        active.delete(id);
      }
    },
    isPlaying: (id) => (id == null ? active.size > 0 : active.has(id)),
  });

  assert.equal(playback.play(), 1001);
  assert.equal(playback.play(), 1001);
  assert.equal(plays, 1);
  playback.notePlay(1001);
  assert.equal(playback.play(), 1001);
  assert.equal(plays, 1);
});

test("single-sound playback resumes the same id after pause", () => {
  let plays = 0;
  const paused = new Set<number>();
  const active = new Set<number>();
  const playback = createSingleSoundPlayback({
    play: (id) => {
      plays += 1;
      const next = id ?? 42;
      paused.delete(next);
      active.add(next);
      return next;
    },
    pause: (id) => {
      if (id != null) {
        active.delete(id);
        paused.add(id);
      }
    },
    isPlaying: (id) => (id == null ? active.size > 0 : active.has(id)),
  });

  assert.equal(playback.play(), 42);
  playback.notePlay(42);
  playback.pause();
  assert.deepEqual([...paused], [42]);
  assert.equal(playback.play(), 42);
  assert.equal(plays, 2);
  assert.deepEqual([...active], [42]);
});

test("single-sound playback cancels a late start after pause during resume", () => {
  const paused: number[] = [];
  let plays = 0;
  const playback = createSingleSoundPlayback({
    play: (id) => {
      plays += 1;
      return id ?? 7;
    },
    pause: (id) => {
      if (id != null) {
        paused.push(id);
      }
    },
    isPlaying: () => false,
  });

  assert.equal(playback.play(), 7);
  assert.equal(plays, 1);
  // A second play while AudioContext resume is outstanding must not start another sound.
  assert.equal(playback.play(), 7);
  assert.equal(plays, 1);
  playback.pause();
  playback.notePlay(7);
  assert.deepEqual(paused, [7, 7]);
  assert.equal(playback.wantsPlaying(), false);
});

test("unlock retry can reuse a failed sound id without bare play()", () => {
  const playArgs: Array<number | null> = [];
  const playback = createSingleSoundPlayback({
    play: (id) => {
      playArgs.push(id);
      return id ?? 9;
    },
    pause: () => {},
    isPlaying: () => false,
  });

  assert.equal(playback.play(), 9);
  playback.notePlayError(9);
  assert.equal(playback.play(), 9);
  assert.deepEqual(playArgs, [null, 9]);
});
