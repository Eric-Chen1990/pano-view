/** Monotonic scene clock. Paused time is excluded from the reading. */
export function createStepClock(now: () => number = () => performance.now()) {
  let origin = now();
  let pausedAt: number | null = now();
  let skipped = 0;
  return {
    read(): number {
      return Math.max(0, ((pausedAt ?? now()) - origin - skipped) / 1000);
    },
    pause() {
      if (pausedAt === null) pausedAt = now();
    },
    resume() {
      if (pausedAt === null) return;
      skipped += now() - pausedAt;
      pausedAt = null;
    },
    seek(seconds: number) {
      const frozen = pausedAt !== null;
      skipped = 0;
      origin = (pausedAt ?? now()) - Math.max(0, seconds) * 1000;
      if (frozen) pausedAt = now();
    },
    get paused() {
      return pausedAt !== null;
    },
  };
}
