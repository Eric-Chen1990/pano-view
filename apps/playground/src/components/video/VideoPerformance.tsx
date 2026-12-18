import { isUnexpectedVideoStall } from "@ericchen1990/pano-view";
import { useFrame } from "@react-three/fiber";
import { useEffect, useState, type RefObject } from "react";
import { usePlaygroundLanguage } from "../../i18n/language";

const MOTION_FRAME_LIMIT = 240;

export type VideoMotionStats = {
  lastViewChange: number;
  frames: number[];
  nextFrame: number;
};

export function VideoMotionSampler({ stats }: { stats: VideoMotionStats }) {
  useFrame((_, delta) => {
    if (performance.now() - stats.lastViewChange > 200 || document.hidden) return;
    stats.frames[stats.nextFrame] = delta * 1_000;
    stats.nextFrame = (stats.nextFrame + 1) % MOTION_FRAME_LIMIT;
  });
  return null;
}

type Metrics = {
  firstFrame?: number;
  resolution?: string;
  stalls: number;
  stallMs: number;
  dropRate?: number;
  motionP95?: number;
  playhead?: number;
  switchMs?: number;
};

const EMPTY_METRICS: Metrics = { stalls: 0, stallMs: 0 };

export function VideoPerformanceMetrics({
  root,
  motion,
}: {
  root: RefObject<HTMLDivElement | null>;
  motion: VideoMotionStats;
}) {
  const { t } = usePlaygroundLanguage();
  const [metrics, setMetrics] = useState(EMPTY_METRICS);

  useEffect(() => {
    const container = root.current;
    if (!container) return;
    let active: HTMLVideoElement | null = null;
    let detach: (() => void) | undefined;
    let sample: (() => void) | undefined;
    const frameTiming = new WeakMap<HTMLVideoElement, { start: number; firstFrame?: number }>();
    let stalls = 0;
    let stallMs = 0;
    let switchStarted: number | undefined;
    let switchMs: number | undefined;
    const publish = (video: HTMLVideoElement | null, waitingSince: number | undefined, baseline: VideoPlaybackQuality | undefined) => {
      if (!video) {
        setMetrics(EMPTY_METRICS);
        return;
      }
      const frameCounts = video.getVideoPlaybackQuality?.();
      const total = (frameCounts?.totalVideoFrames ?? 0) - (baseline?.totalVideoFrames ?? 0);
      const dropped = (frameCounts?.droppedVideoFrames ?? 0) - (baseline?.droppedVideoFrames ?? 0);
      const frames = [...motion.frames].sort((a, b) => a - b);
      setMetrics({
        firstFrame: frameTiming.get(video)?.firstFrame,
        resolution: video.videoWidth ? `${video.videoWidth} × ${video.videoHeight}` : undefined,
        stalls,
        stallMs: stallMs + (waitingSince === undefined ? 0 : performance.now() - waitingSince),
        dropRate: total > 0 && dropped >= 0 ? dropped / total : undefined,
        motionP95: frames[Math.ceil(frames.length * 0.95) - 1],
        playhead: Number.isFinite(video.currentTime) ? video.currentTime : undefined,
        switchMs,
      });
    };
    const onMediaTiming = (event: Event) => {
      const video = event.target;
      if (!(video instanceof HTMLVideoElement) || !video.hasAttribute("data-pano-texture-video")) return;
      if (event.type === "loadstart") {
        frameTiming.set(video, { start: performance.now() });
      } else {
        const timing = frameTiming.get(video);
        if (timing && timing.firstFrame === undefined) timing.firstFrame = performance.now() - timing.start;
      }
    };
    container.addEventListener("loadstart", onMediaTiming, true);
    container.addEventListener("loadeddata", onMediaTiming, true);

    const bindVideo = () => {
      // The active video is mounted first. During a native HLS handoff the
      // candidate is appended and becomes active when the old video is removed.
      const video = container.querySelector<HTMLVideoElement>("video[data-pano-texture-video]");
      if (video === active) return;
      const previous = active;
      detach?.();
      active = video;
      if (!video) {
        detach = undefined;
        sample = undefined;
        stalls = 0;
        stallMs = 0;
        switchStarted = undefined;
        switchMs = undefined;
        motion.frames.length = 0;
        motion.nextFrame = 0;
        setMetrics(EMPTY_METRICS);
        return;
      }
      const continuing = previous !== null && frameTiming.get(previous)?.firstFrame !== undefined;
      if (!continuing) {
        stalls = 0;
        stallMs = 0;
        switchStarted = undefined;
        switchMs = undefined;
        motion.frames.length = 0;
        motion.nextFrame = 0;
      } else if (switchStarted === undefined) {
        switchStarted = performance.now();
      }

      let waitingSince: number | undefined;
      let waiting = false;
      let baseline: VideoPlaybackQuality | undefined = continuing ? undefined : video.getVideoPlaybackQuality?.();
      const reset = () => {
        if (continuing) return;
        waitingSince = undefined;
        waiting = false;
        stalls = 0;
        stallMs = 0;
        baseline = undefined;
        motion.frames.length = 0;
        motion.nextFrame = 0;
      };
      const onWaiting = () => {
        if (!isUnexpectedVideoStall({
          paused: video.paused,
          seeking: video.seeking,
          readyState: video.readyState,
          haveMetadata: HTMLMediaElement.HAVE_METADATA,
          startupComplete: frameTiming.get(video)?.firstFrame !== undefined,
          alreadyWaiting: waiting,
        })) return;
        waiting = true;
        stalls += 1;
        waitingSince = performance.now();
      };
      const endWaiting = () => {
        if (waitingSince !== undefined) stallMs += performance.now() - waitingSince;
        waitingSince = undefined;
        waiting = false;
      };
      const onTime = () => {
        if (switchStarted !== undefined && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          switchMs = performance.now() - switchStarted;
          switchStarted = undefined;
        }
      };
      const listeners = {
        loadstart: reset,
        waiting: onWaiting,
        playing: endWaiting,
        pause: endWaiting,
        seeking: endWaiting,
        seeked: endWaiting,
        timeupdate: onTime,
        loadeddata: onTime,
        ended: endWaiting,
        error: endWaiting,
      };
      for (const [event, listener] of Object.entries(listeners)) video.addEventListener(event, listener);
      detach = () => {
        for (const [event, listener] of Object.entries(listeners)) video.removeEventListener(event, listener);
      };
      sample = () => publish(video, waitingSince, baseline);
      sample();
    };

    const observer = new MutationObserver(bindVideo);
    observer.observe(container, { childList: true, subtree: true });
    bindVideo();
    const timer = window.setInterval(() => {
      if (!document.hidden) sample?.();
    }, 1_000);
  return () => {
      window.clearInterval(timer);
      observer.disconnect();
      container.removeEventListener("loadstart", onMediaTiming, true);
      container.removeEventListener("loadeddata", onMediaTiming, true);
      detach?.();
    };
  }, [motion, root]);

  const time = (ms?: number) => ms === undefined ? "—" : `${Math.round(ms)} ms`;
  const readings = [
    ["Decoded resolution", metrics.resolution ?? "—"],
    ["First decoded frame", time(metrics.firstFrame)],
    ["Buffer waits", `${metrics.stalls} / ${(metrics.stallMs / 1_000).toFixed(1)} s`],
    ["Video frames dropped", metrics.dropRate === undefined ? "—" : `${(metrics.dropRate * 100).toFixed(1)}%`],
    ["Playhead", metrics.playhead === undefined ? "—" : `${metrics.playhead.toFixed(1)} s`],
    ["Quality switch", time(metrics.switchMs)],
    ["Moving frame p95", time(metrics.motionP95)],
  ];
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line px-5 py-3 text-xs">
      {readings.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd className="font-mono font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
