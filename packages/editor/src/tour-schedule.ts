import { sampleHotspotTiming, type PanoHotspotTimeRange } from "@ericchen1990/pano-view/data";

export type ScheduledClip = {
  index: number;
  sceneId: string;
  start: number;
  duration: number;
  video: boolean;
};

/** A step that cannot yet occupy a position on the global clock. */
export type UnscheduledClip = {
  index: number;
  sceneId: string;
  video: boolean;
  duration?: number;
  pending: boolean;
};

export type TourSchedule = {
  clips: ScheduledClip[];
  blocked: UnscheduledClip[];
  /** Sum of the timed prefix. This excludes every step after an unknown video ending. */
  knownDuration: number;
  complete: boolean;
};

export type TourLocation = {
  index: number;
  sceneId: string;
  /** Seconds from the start of the located step. */
  localTime: number;
  globalTime: number;
  video: boolean;
  pending: boolean;
};

export type RehearsalFrame = {
  enabled: boolean;
  sceneId?: string;
  stepIndex?: number;
  localTime: number;
  /** Keep applying the camera while scrubbing or playing. */
  applyView: boolean;
  playing: boolean;
  /** Bumped for a one-shot camera application after scrubbing stops. */
  generation: number;
  video: boolean;
  transition?: string;
};

export function emptyRehearsal(): RehearsalFrame {
  return { enabled: false, localTime: 0, applyView: false, playing: false, generation: 0, video: false };
}

export function roundTourTime(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Visible ruler length. Playback length stays separate so seeking can extend the track. */
export function sceneEditSpan(playbackEnd: number, contentEnd: number, playhead: number, reach = 0): number {
  const floor = playbackEnd <= 0 && contentEnd <= 0 ? 8 : 1;
  return Math.max(floor, playbackEnd, contentEnd, playhead, reach);
}

/** Convert a drag from its pointer-down origin so slow moves still accumulate. */
export function dragTourTime(origin: number, pixelDelta: number, pps: number): number {
  if (!Number.isFinite(origin) || !Number.isFinite(pixelDelta) || !(pps > 0)) return roundTourTime(origin);
  return roundTourTime(origin + pixelDelta / pps);
}

export function scheduleTour(
  steps: readonly { sceneId: string; duration?: number }[],
  video: (sceneId: string) => boolean,
  mediaDuration: (sceneId: string) => number | undefined,
): TourSchedule {
  const clips: ScheduledClip[] = [];
  const blocked: UnscheduledClip[] = [];
  let cursor = 0;
  let blockedAt = false;
  steps.forEach((step, index) => {
    const isVideo = video(step.sceneId);
    const media = isVideo ? mediaDuration(step.sceneId) : undefined;
    const duration = step.duration ?? (isVideo ? positive(media) : undefined);
    const pending = duration === undefined;
    if (blockedAt || pending) {
      blockedAt = true;
      blocked.push({
        index,
        sceneId: step.sceneId,
        video: isVideo,
        ...(pending || duration === undefined ? {} : { duration }),
        pending,
      });
      return;
    }
    clips.push({ index, sceneId: step.sceneId, start: cursor, duration, video: isVideo });
    cursor += duration;
  });
  return { clips, blocked, knownDuration: cursor, complete: blocked.length === 0 };
}

function positive(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * Map a global playhead to a step. The exact end of a step belongs to the next
 * step, and the exact end of the timed tour stays on the last timed step.
 */
export function locateTourTime(schedule: TourSchedule, time: number): TourLocation | undefined {
  if (!schedule.clips.length) {
    const blocked = schedule.blocked[0];
    if (!blocked) return undefined;
    return {
      index: blocked.index,
      sceneId: blocked.sceneId,
      localTime: 0,
      globalTime: 0,
      video: blocked.video,
      pending: true,
    };
  }
  const clamped = Math.min(Math.max(0, time), schedule.knownDuration);
  for (let position = 0; position < schedule.clips.length; position += 1) {
    const clip = schedule.clips[position]!;
    const end = clip.start + clip.duration;
    const last = position === schedule.clips.length - 1;
    if (!last && clamped >= end) continue;
    const localTime = last ? Math.min(clip.duration, clamped - clip.start) : clamped - clip.start;
    return {
      index: clip.index,
      sceneId: clip.sceneId,
      localTime,
      globalTime: clip.start + localTime,
      video: clip.video,
      pending: false,
    };
  }
  return undefined;
}

export function tourTimeAt(schedule: TourSchedule, index: number, localTime: number): number | undefined {
  const clip = schedule.clips.find((item) => item.index === index);
  if (!clip) return undefined;
  return clip.start + Math.min(clip.duration, Math.max(0, localTime));
}

export function snapTourTime(time: number, points: readonly number[], threshold: number): number {
  let best = time;
  let distance = threshold;
  for (const point of points) {
    const delta = Math.abs(point - time);
    if (delta <= distance) {
      distance = delta;
      best = point;
    }
  }
  return roundTourTime(Math.max(0, best));
}

/** Timeline rehearsal follows the authored range, including the selected hotspot. */
export function rehearsalHotspotVisible(
  range: PanoHotspotTimeRange | undefined,
  time: number,
  enabled: boolean,
): boolean {
  if (!enabled) return true;
  return sampleHotspotTiming(range, time).active;
}

export function parseTimelineClock(value: string): number | undefined {
  const trimmed = value.trim();
  const match = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (!match) return undefined;
  const minutes = match[1] ? Number(match[1]) : 0;
  const seconds = Number(match[2]);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || seconds >= 60 && match[1]) return undefined;
  return minutes * 60 + seconds;
}
