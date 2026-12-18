export type MediaPlaybackRecovery = {
  key: string;
  time: number;
  playing: boolean;
  muted: boolean;
  volume: number;
  rate: number;
};

export type MediaRecoveryRegistration = {
  capture: () => MediaPlaybackRecovery | null;
  refresh?: () => void;
};

export type MediaRecoveryRegistry = {
  register: (registration: MediaRecoveryRegistration) => () => void;
  captureForReplacement: () => void;
  peek: (key: string) => MediaPlaybackRecovery | null;
  clear: (key: string) => void;
  refreshGpuResources: () => void;
};

export function createMediaRecoveryRegistry(): MediaRecoveryRegistry {
  const entries = new Set<MediaRecoveryRegistration>();
  const pending = new Map<string, MediaPlaybackRecovery>();
  return {
    register(registration) {
      entries.add(registration);
      return () => {
        entries.delete(registration);
      };
    },
    captureForReplacement() {
      pending.clear();
      for (const entry of entries) {
        const recovery = entry.capture();
        if (recovery) pending.set(recovery.key, recovery);
      }
    },
    peek(key) {
      return pending.get(key) ?? null;
    },
    clear(key) {
      pending.delete(key);
    },
    refreshGpuResources() {
      for (const entry of entries) entry.refresh?.();
    },
  };
}

/** Keep one scene on the camera the user was already looking through. */
export function shouldPreserveRecoveredView(
  recoverySceneId: string | null | undefined,
  sceneId: string,
): boolean {
  return recoverySceneId != null && recoverySceneId === sceneId;
}

export function applyVideoRecovery(
  video: Pick<HTMLMediaElement, "currentTime" | "muted" | "playbackRate" | "readyState" | "volume" | "addEventListener">,
  recovery: MediaPlaybackRecovery,
): void {
  video.muted = recovery.muted;
  if (Number.isFinite(recovery.volume)) video.volume = Math.min(1, Math.max(0, recovery.volume));
  if (Number.isFinite(recovery.rate) && recovery.rate > 0) {
    video.playbackRate = recovery.rate;
  }
  if (!Number.isFinite(recovery.time) || recovery.time < 0) return;
  const seek = () => {
    if (Math.abs(video.currentTime - recovery.time) > 0.5) {
      video.currentTime = recovery.time;
    }
  };
  if (video.readyState >= 1) seek();
  else video.addEventListener("loadedmetadata", seek, { once: true });
}

export function applyHowlRecovery(
  howl: { seek: (time: number) => unknown; rate: (rate: number) => unknown },
  recovery: MediaPlaybackRecovery,
): void {
  if (Number.isFinite(recovery.time) && recovery.time > 0.5) howl.seek(recovery.time);
  if (Number.isFinite(recovery.rate) && recovery.rate > 0) howl.rate(recovery.rate);
}
