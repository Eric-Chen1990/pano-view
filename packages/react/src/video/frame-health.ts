const WINDOW_MS = 3_000;
const MIN_FRAMES = 30;

type Counts = Pick<VideoPlaybackQuality, "totalVideoFrames" | "droppedVideoFrames">;

export function createVideoFrameHealth() {
  let start: { now: number; counts: Counts } | undefined;
  let badWindows = 0;
  let cleanWindows = 0;
  function reset() {
    start = undefined;
    badWindows = cleanWindows = 0;
  }
  return {
    reset,
    get struggling() { return badWindows > 0; },
    get degraded() { return badWindows >= 2; },
    get stable() { return cleanWindows >= 2; },
    sample(now: number, counts: Counts | undefined) {
      if (!counts || !Number.isFinite(counts.totalVideoFrames) || !Number.isFinite(counts.droppedVideoFrames)) {
        reset();
        return;
      }
      if (!start) {
        start = { now, counts };
        return;
      }
      const frames = counts.totalVideoFrames - start.counts.totalVideoFrames;
      const dropped = counts.droppedVideoFrames - start.counts.droppedVideoFrames;
      if (frames < 0 || dropped < 0 || dropped > frames || now - start.now > WINDOW_MS * 2) {
        reset();
        start = { now, counts };
        return;
      }
      if (now - start.now < WINDOW_MS) return;
      start = { now, counts };
      badWindows = frames >= MIN_FRAMES && dropped / frames > 0.1 ? badWindows + 1 : 0;
      cleanWindows = frames >= MIN_FRAMES && dropped / frames <= 0.02 ? cleanWindows + 1 : 0;
    },
  };
}
