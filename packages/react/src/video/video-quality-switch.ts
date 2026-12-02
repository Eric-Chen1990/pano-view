import { probeMediaHasAudio } from "../controls/media-audio";
import { isAutoplayPolicyError } from "../media-activation-event";

const MAX_DRIFT = 0.1;
const SWITCH_TIMEOUT = 10_000;
const MIN_BUFFER = 0.25;
const SEEK_DRIFT = 0.4;
const SEEK_LEAD = 0.08;

function bufferedAt(video: HTMLVideoElement, time: number, ahead: number): boolean {
  for (let index = 0; index < video.buffered.length; index++) {
    if (video.buffered.start(index) <= time && video.buffered.end(index) >= Math.min(video.duration, time + ahead)) return true;
  }
  return false;
}

export function prepareVideoQualitySwitch(
  current: HTMLVideoElement,
  next: HTMLVideoElement,
  callbacks: {
    commit: () => void;
    awaitingGesture: () => void;
    fail: (error: unknown) => void;
    validateFrame?: () => Error | undefined;
    file?: { requireAlignedDuration: boolean; minimumBuffer?: number };
  },
) {
  const { file } = callbacks;
  const mediaName = file ? "video" : "HLS";
  let running = true;
  let waitingForGesture = false;
  let playingCandidate = false;
  let committing = false;
  let animationFrame = 0;
  let lastSeek = -Infinity;
  let restoreAudio: (() => void) | undefined;
  let audioTimeout: ReturnType<typeof setTimeout> | undefined;
  const timeout = setTimeout(() => fail(new Error(`The requested ${mediaName} quality could not be prepared in time.`)), SWITCH_TIMEOUT);

  const stop = () => {
    if (!running) return;
    running = false;
    clearTimeout(timeout);
    clearTimeout(audioTimeout);
    cancelAnimationFrame(animationFrame);
    next.removeEventListener("error", handleMediaError);
    restoreAudio?.();
  };

  function fail(error: unknown) {
    if (!running) return;
    stop();
    callbacks.fail(error);
  }

  function onError(error?: unknown) {
    fail(error ?? next.error ?? new Error(`Unable to load the requested ${mediaName} quality.`));
  }

  const isPlaying = () => !current.paused && !current.ended;
  const targetTime = () => file && Number.isFinite(next.duration)
    ? Math.min(current.currentTime, Math.max(0, next.duration - 0.001))
    : current.currentTime;

  const aligned = () => {
    const playing = isPlaying();
    const time = targetTime();
    return !current.seeking && (file || !current.ended) && !next.seeking && next.videoWidth > 0 &&
      next.readyState >= (playing ? next.HAVE_FUTURE_DATA : next.HAVE_CURRENT_DATA) &&
      (!playing || bufferedAt(next, time, file?.minimumBuffer ?? MIN_BUFFER)) &&
      (!playing || !file?.minimumBuffer || next.duration - time >= file.minimumBuffer) &&
      Math.abs(next.currentTime - time) <= MAX_DRIFT &&
      ((file && !file.requireAlignedDuration) || probeMediaHasAudio(current) !== true || probeMediaHasAudio(next) !== false);
  };

  const commit = () => {
    const playing = isPlaying();
    const muted = current.muted;
    next.loop = current.loop;
    next.volume = current.volume;
    next.playbackRate = current.playbackRate;
    next.muted = muted;
    if (playing && !muted && probeMediaHasAudio(next) !== false) {
      // Briefly mute the old element while testing audible playback on the
      // prepared element. Restore its audio if WebKit rejects the handoff.
      current.muted = true;
      restoreAudio = () => { current.muted = muted; };
    }
    committing = true;

    const finish = () => {
      if (!running) return;
      const frameError = callbacks.validateFrame?.();
      if (frameError) {
        fail(frameError);
        return;
      }
      restoreAudio = undefined;
      stop();
      callbacks.commit();
    };
    const retry = (error?: unknown) => {
      if (!running || !committing) return;
      clearTimeout(audioTimeout);
      restoreAudio?.();
      restoreAudio = undefined;
      committing = false;
      next.muted = true;
      if (isAutoplayPolicyError(error)) {
        waitingForGesture = true;
        callbacks.awaitingGesture();
        if (next.paused) prime(true);
      } else if (error) {
        fail(error);
      }
    };

    if (!playing) {
      next.pause();
      finish();
      return;
    }
    audioTimeout = setTimeout(() => retry(new Error(`The target ${mediaName} quality did not start playing.`)), 400);
    void next.play().then(() => {
      if (!running || !committing) return;
      if (!isPlaying() || !aligned()) {
        retry();
        return;
      }
      finish();
    }, retry);
  };

  const prime = (keepGesturePrompt = false) => {
    if (!keepGesturePrompt) waitingForGesture = false;
    playingCandidate = true;
    void next.play().catch((error: unknown) => {
      if (!running) return;
      if (!isAutoplayPolicyError(error)) {
        fail(error);
        return;
      }
      waitingForGesture = true;
      callbacks.awaitingGesture();
    }).finally(() => { playingCandidate = false; });
  };

  const sync = (now: number) => {
    if (!running) return;
    animationFrame = requestAnimationFrame(sync);
    const frameError = callbacks.validateFrame?.();
    if (frameError) {
      fail(frameError);
      return;
    }
    if (committing || (!file && playingCandidate) || current.seeking || next.readyState < next.HAVE_METADATA) return;
    if (file?.requireAlignedDuration && (!Number.isFinite(current.duration) || !Number.isFinite(next.duration) ||
        Math.abs(next.duration - current.duration) > 1)) {
      fail(new Error("Automatic video quality requires aligned on-demand files."));
      return;
    }
    const playing = isPlaying();
    const advancing = playing && (!file || current.readyState >= current.HAVE_FUTURE_DATA);
    const position = targetTime();
    const drift = position - next.currentTime;
    if (!waitingForGesture && aligned() && (!playing || !next.paused)) {
      commit();
      return;
    }
    if (!playingCandidate && next.paused && !waitingForGesture && (playing || next.seeking)) {
      // Some native decoders leave a paused seek pending until playback starts.
      prime();
    }
    if ((!file && playingCandidate) || (waitingForGesture && next.paused)) return;
    if (next.seeking && now - lastSeek < 1_500) return;
    if (!file && !next.seeking && next.readyState < next.HAVE_CURRENT_DATA) return;
    if (!file && (!Number.isFinite(current.duration) || !Number.isFinite(next.duration) ||
        Math.abs(next.duration - current.duration) > 1 || current.ended)) {
      fail(new Error("HLS quality switching requires aligned on-demand playlists."));
      return;
    }
    const seekDrift = advancing && !next.paused ? SEEK_DRIFT : MAX_DRIFT;
    if ((next.seeking || Math.abs(drift) > seekDrift) && now - lastSeek > 300) {
      const desired = position + (advancing ? SEEK_LEAD : 0);
      const time = Number.isFinite(next.duration) ? Math.min(next.duration, desired) : desired;
      if (lastSeek === -Infinity || !playing || bufferedAt(next, time, MIN_BUFFER) || now - lastSeek > 1_000) {
        lastSeek = now;
        try {
          next.currentTime = time;
        } catch (error) {
          fail(error);
        }
        return;
      }
    }
    // Once the clocks are close, close the gap without another decoder flush.
    const rate = current.playbackRate * (
      advancing && Math.abs(drift) > MAX_DRIFT / 2 ? (drift > 0 ? 1.15 : 0.85) : 1
    );
    if (next.playbackRate !== rate) {
      try {
        next.playbackRate = rate;
      } catch {
        // Some native engines limit playback rates before the handoff.
      }
    }
  };

  const handleMediaError = () => onError();
  if (!file) next.addEventListener("error", handleMediaError);
  animationFrame = requestAnimationFrame(sync);
  return {
    start: () => prime(),
    cancel: stop,
    fail: onError,
    confirm() {
      if (!running || !waitingForGesture || committing) return;
      if (aligned()) commit();
      else if (next.paused) {
        // The click must reach play() synchronously when WebKit requires it.
        prime();
      }
    },
  };
}
