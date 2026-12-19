import { applyEquirectStereo, stereoEyeFromRender } from "../projection/stereo-texture";
import { useRegisterCoverage } from "../projection/host";
import { sphereTileGeometry } from "../sphere-tile/layout";
import { fitImageTexture, getMaxTextureSize, getTextureAnisotropy } from "../renderer-capabilities";
import type { EquirectCoverage } from "../../../../shared/equirect-coverage";
import type { StereoFrame } from "../../../../shared/stereo-frame";
import type { WebGLRenderer } from "three";
import { probeMediaHasAudio, subscribeMediaAudio } from "../controls/media-audio";
import { useFrame, useThree } from "@react-three/fiber";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BackSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  type Mesh,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  VideoTexture,
} from "three";
import type { VideoPlaybackState } from "../hotspot/video-hotspot";
import { usePanoMediaActivationIntent } from "../media-activation";
import { isAutoplayPolicyError } from "../media-activation-event";
import { MediaLifecycleContext } from "../media-lifecycle";
import { useStandaloneSceneLoad } from "../scene-load-progress";
import { PanoBasicMaterial } from "../pano-filter/pano-basic-material";
import { WebVRRuntimeContext } from "../webvr/host";
import { DEFAULT_PANORAMA_RADIUS } from "../panorama-radius";
import { isMobileVRDevice } from "../webvr/detect";
import {
  contiguousVideoBuffer,
  fileQualityLadder,
  FILE_QUALITY_UPGRADE_BUFFER,
  FILE_QUALITY_UPGRADE_COOLDOWN,
  getFileQualityDirection,
  isFileVariant,
  isFileQualitySizeAllowed,
  supportsHigherFileQuality,
} from "./file-quality";
import { applyInlineVideoPlayback, mountTextureVideo } from "./inline-playback";
import { useVideoFrameRender } from "./frame-render";
import { createVideoFrameHealth } from "./frame-health";
import { devicePerformance } from "../performance/device";
import { prepareVideoQualitySwitch } from "./video-quality-switch";
import { isHlsSource, loadVideoSources, resetVideoSource } from "./video-source";
import {
  canRecoverWithVideoVariant,
  exceedsVideoTextureLimit,
  VideoTextureSizeError,
} from "./video-playback-protection";
import {
  DEFAULT_PANO_VIDEO_CAPTION_APPEARANCE,
  PanoVideoCaptions,
  resolvePanoVideoCaptionAppearance,
} from "./pano-video-captions";
import {
  clampVolume,
  cueText,
  DEFAULT_PANO_VIDEO_PLAYBACK_RATES,
  defaultPanoVideoTrackId,
  filterSupportedPlaybackRates,
  panoVideoTrackId,
  probeVolumeAdjustable,
  resolvePanoVideoVariantId,
  resolvePanoVideoVariants,
} from "./format";
import { PanoVideoHostContext, notifyPanoVideoHost } from "./host";
import type {
  PanoVideoCaptionAppearance,
  PanoVideoController,
  PanoVideoControlsOptions,
  PanoVideoErrorEvent,
  PanoVideoHlsSelection,
  PanoVideoQualitySwitch,
  PanoVideoPlaybackSnapshot,
  PanoVideoTrack,
  PanoVideoVariant,
  PanoVideoVROptions,
} from "./types";

const EMPTY_TRACKS: readonly PanoVideoTrack[] = [];

export type PanoVideoProps = {
  /** Video file or HLS playlist when `variants` is omitted. */
  src?: string;
  poster?: string;
  variants?: readonly PanoVideoVariant[];
  defaultVariantId?: string;
  /** Start in automatic quality for aligned file variants with declared dimensions. */
  autoQuality?: boolean;
  /** Variant to try once when the active source cannot be decoded or rendered. */
  fallbackVariantId?: string;
  tracks?: readonly PanoVideoTrack[];
  /**
   * Caption overlay. `true` / omit uses the default appearance; `false`
   * hides captions and the control-bar language menu; an object merges
   * with the defaults.
   */
  captions?: boolean | PanoVideoCaptionAppearance;
  /**
   * Playback chrome. `true` / omit mounts the default bar; `false` skips
   * it; an object configures the default bar's appearance and visible buttons.
   * Render `PanoVideoControls` as a PanoViewer child to replace the default.
   */
  controls?: boolean | PanoVideoControlsOptions;
  /** Override playback bar and caption visibility independently in VR. */
  vr?: PanoVideoVROptions;
  /** Click or tap the panorama to toggle playback in screen mode. Defaults to true. */
  clickToTogglePlayback?: boolean;
  /** Show a centered play button while the visible video is stopped. Defaults to true. */
  showCenterPlayButton?: boolean;
  /** Horizontal video offset in degrees. */
  yawOffset?: number;
  /** Cropped equirectangular placement for pre-unwrapped 180° or partial video. */
  coverage?: EquirectCoverage;
  /** Side-by-side or top-bottom packed eyes. Both eyes share this decoder. */
  stereo?: StereoFrame;
  /** Eye shown outside VR. Defaults to left. */
  stereoPreview?: "left" | "right";
  loop?: boolean;
  muted?: boolean;
  volume?: number;
  autoPlay?: boolean;
  /**
   * Keep playback in the page. Defaults to true, including the WebKit and
   * X5 attributes for iPhone Safari, WeChat, QQ, and UC.
   */
  playsInline?: boolean;
  preload?: "none" | "metadata" | "auto";
  crossOrigin?: "" | "anonymous" | "use-credentials";
  playbackRates?: readonly number[];
  /** Keeps the source mounted for preloading without drawing it. */
  visible?: boolean;
  /**
   * The visible scene owns `getVideo()` and audio. Hidden incoming scenes
   * prepare a poster without starting playback.
   */
  playbackOwner?: boolean;
  /** Distinguishes the same media when it appears in more than one scene. */
  recoverySceneId?: string;
  onLoad?: () => void;
  onError?: (event: PanoVideoErrorEvent) => void;
  onPlaybackStateChange?: (state: VideoPlaybackState) => void;
  onEnded?: () => void;
  onVariantChange?: (id: string) => void;
  onTrackChange?: (id: string | null) => void;
};

type PendingQualitySwitch = {
  video: HTMLVideoElement;
  target: PanoVideoQualitySwitch["target"];
  state: PanoVideoQualitySwitch["state"];
  transition: ReturnType<typeof prepareVideoQualitySwitch>;
  source?: ReturnType<typeof loadVideoSources>;
  automatic?: "up" | "down";
  enableAuto?: boolean;
};

type PlaybackResume = { time: number; playing: boolean; rate: number };

type Store = {
  snapshot: PanoVideoPlaybackSnapshot;
  listeners: Set<() => void>;
};

const EMPTY_RATES: readonly number[] = DEFAULT_PANO_VIDEO_PLAYBACK_RATES;

function createEmptySnapshot(): PanoVideoPlaybackSnapshot {
  return {
    ready: false,
    playing: false,
    blocked: false,
    ended: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    volumeAdjustable: true,
    muted: true,
    playbackRate: 1,
    variantId: "default",
    variants: [],
    trackId: null,
    tracks: [],
    captionText: "",
    captionAppearance: DEFAULT_PANO_VIDEO_CAPTION_APPEARANCE,
    captionsEnabled: true,
    playbackRates: EMPTY_RATES,
    playbackState: "paused",
  };
}

function playbackStateFromVideo(
  video: HTMLVideoElement,
  blocked: boolean,
): VideoPlaybackState {
  if (blocked) {
    return "blocked";
  }
  if (video.ended) {
    return "ended";
  }
  if (!video.paused) {
    return "playing";
  }
  return "paused";
}

function collectCaptionText(track: TextTrack | null): string {
  if (!track?.activeCues || track.activeCues.length === 0) {
    return "";
  }
  const parts: string[] = [];
  for (let index = 0; index < track.activeCues.length; index += 1) {
    const cue = track.activeCues[index];
    if (!cue) {
      continue;
    }
    const text = cueText(cue);
    if (text) {
      parts.push(text);
    }
  }
  return parts.join("\n");
}

function findTextTrack(video: HTMLVideoElement, trackId: string | null): TextTrack | null {
  if (!trackId) return null;
  return [...video.querySelectorAll<HTMLTrackElement>("track")].find(
    (element) => element.dataset.panoVideoTrack === trackId,
  )?.track ?? null;
}

function applyTextTrackModes(video: HTMLVideoElement, selected: TextTrack | null): void {
  for (let index = 0; index < video.textTracks.length; index += 1) {
    const track = video.textTracks[index];
    const mode = track === selected ? "hidden" : "disabled";
    if (track && track.mode !== mode) track.mode = mode;
  }
}

function applyEquirectangularLayout(texture: Texture, anisotropy: number): void {
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.repeat.x = -1;
  texture.offset.x = 1;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
}

function usePosterTexture(
  poster: string | undefined,
  onError: PanoVideoProps["onError"],
) {
  const gl = useThree((state) => state.gl);
  const [loaded, setLoaded] = useState<{ poster: string; gl: typeof gl; texture: Texture }>();
  const [failed, setFailed] = useState<{ poster: string; gl: typeof gl; error: unknown }>();
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let active = true;
    setLoaded(undefined);
    setFailed(undefined);
    if (!poster) {
      return () => {
        active = false;
      };
    }

    const loader = new TextureLoader();
    loader.load(
      poster,
      (loadedTexture) => {
        if (!active) {
          loadedTexture.dispose();
          return;
        }
        fitImageTexture(gl, loadedTexture);
        applyEquirectangularLayout(
          loadedTexture,
          getTextureAnisotropy(gl),
        );
        loadedTexture.wrapT = RepeatWrapping;
        loadedTexture.magFilter = LinearFilter;
        loadedTexture.minFilter = LinearMipmapLinearFilter;
        loadedTexture.generateMipmaps = true;
        setLoaded({ poster, gl, texture: loadedTexture });
      },
      undefined,
      (error) => {
        if (active) {
          setFailed({ poster, gl, error });
          onErrorRef.current?.({ source: "poster", error });
        }
      },
    );

    return () => {
      active = false;
    };
  }, [gl, poster]);

  useEffect(
    () => () => {
      loaded?.texture.dispose();
    },
    [loaded],
  );

  return {
    texture: loaded?.poster === poster && loaded?.gl === gl ? loaded.texture : null,
    failure: failed?.poster === poster && failed?.gl === gl ? failed : undefined,
  };
}

function replaceTextTracks(video: HTMLVideoElement, tracks: readonly PanoVideoTrack[]): void {
  video.querySelectorAll("track").forEach((node) => node.remove());
  for (const track of tracks) {
    const element = document.createElement("track");
    element.dataset.panoVideoTrack = panoVideoTrackId(track);
    element.kind = track.kind ?? "subtitles";
    element.src = track.src;
    element.srclang = track.srcLang;
    element.label = track.label;
    if (track.default) {
      element.default = true;
    }
    video.appendChild(element);
  }
}

/**
 * Equirectangular 360 video mapped onto the panorama sphere. Mount inside
 * PanoViewer. Default playback chrome and captions portal to the viewer overlay.
 */
export function PanoVideo({
  src,
  poster,
  variants: variantsProp,
  defaultVariantId,
  autoQuality = false,
  fallbackVariantId,
  tracks: tracksProp,
  captions = true,
  controls = true,
  vr,
  clickToTogglePlayback = true,
  showCenterPlayButton = true,
  yawOffset = 0,
  coverage,
  stereo,
  stereoPreview = "left",
  loop = false,
  muted = true,
  volume = 1,
  autoPlay = false,
  playsInline = true,
  preload = "metadata",
  crossOrigin,
  playbackRates = DEFAULT_PANO_VIDEO_PLAYBACK_RATES,
  visible = true,
  playbackOwner = true,
  recoverySceneId,
  onLoad,
  onError,
  onPlaybackStateChange,
  onEnded,
  onVariantChange,
  onTrackChange,
}: PanoVideoProps) {
  usePanoMediaActivationIntent(autoPlay);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const maxTextureSize = getMaxTextureSize(gl);
  const host = useContext(PanoVideoHostContext);
  const mediaLifecycle = useContext(MediaLifecycleContext);
  const vrMode = useContext(WebVRRuntimeContext)?.mode;
  const variants = useMemo(
    () => resolvePanoVideoVariants({ poster, src, variants: variantsProp }),
    [poster, src, variantsProp],
  );
  const videoGeometry = useMemo(() => {
    if (!coverage) return null;
    return sphereTileGeometry({
      level: 0,
      col: 0,
      row: 0,
      imageWidth: coverage.width,
      imageHeight: coverage.height,
      tileSize: Math.max(coverage.width, coverage.height),
      width: coverage.width,
      height: coverage.height,
    }, yawOffset, DEFAULT_PANORAMA_RADIUS, coverage);
  }, [coverage, yawOffset]);
  useEffect(() => () => { videoGeometry?.dispose(); }, [videoGeometry]);
  useRegisterCoverage(coverage, visible);
  const mobile = isMobileVRDevice();
  const fileLadder = useMemo(() => autoQuality ? fileQualityLadder(variants) : [], [autoQuality, variants]);
  const [higherFiles, setHigherFiles] = useState<ReadonlySet<PanoVideoVariant>>(() => new Set());
  useEffect(() => {
    if (!mobile || !fileLadder.length) return;
    const device = devicePerformance();
    if (device.slowNetwork || (!device.strong && vrMode !== "webxr")) return;
    let active = true;
    const probe = document.createElement("video");
    const candidates = fileLadder.filter(({ width, height, variant }) => variant.decoding &&
      isFileQualitySizeAllowed(width, height, false, maxTextureSize) &&
      !isFileQualitySizeAllowed(width, height, true, maxTextureSize));
    if (!candidates.length) return;
    void Promise.all(candidates.map(async ({ variant }) =>
      await supportsHigherFileQuality(variant, probe, navigator.mediaCapabilities) ? variant : null,
    )).then((results) => {
      if (active) setHigherFiles(new Set(results.filter((variant) => variant !== null)));
    });
    return () => { active = false; };
  }, [fileLadder, maxTextureSize, mobile, vrMode]);
  const eligibleFiles = useMemo(() => fileLadder.filter(({ variant, width, height }) =>
    isFileQualitySizeAllowed(width, height, mobile && !higherFiles.has(variant), maxTextureSize)),
  [fileLadder, higherFiles, maxTextureSize, mobile]);
  const eligibleFilesRef = useRef(eligibleFiles);
  eligibleFilesRef.current = eligibleFiles;
  const hasAutoFileQuality = fileLadder.length > 1;
  const autoAvailable = hasAutoFileQuality && eligibleFiles.length > 0;
  const fallbackVariant = useRef<PanoVideoVariant | undefined>(undefined);
  fallbackVariant.current = variants.find(({ id, sources }) =>
    id === fallbackVariantId && sources.some(({ src }) => src.trim().length > 0));
  const tracks = tracksProp ?? EMPTY_TRACKS;
  const mediaSourceKey = useMemo(() =>
    JSON.stringify(variants.map(({ id, sources, poster }) => ({ id, sources, poster }))),
  [variants]);
  const sourceKey = useMemo(() => JSON.stringify({
    ...(recoverySceneId ? { recoverySceneId } : {}),
    mediaSourceKey,
    tracks: tracks.map(({ id, src, srcLang, kind }) => [id, src, srcLang, kind]),
    crossOrigin,
  }), [crossOrigin, mediaSourceKey, recoverySceneId, tracks]);
  const [xrRecovery] = useState(() =>
    visible && host?.xrRecovery?.sourceKey === sourceKey ? host.xrRecovery : null,
  );
  const screenCaptionsEnabled = captions !== false;
  const vrCaptionsEnabled = vr?.captions ?? screenCaptionsEnabled;
  const vrControls = vr?.controls;
  const captionsEnabled = vrMode ? vrCaptionsEnabled : screenCaptionsEnabled;
  const captionsAvailable = screenCaptionsEnabled || vrCaptionsEnabled;
  const captionAppearance = useMemo(
    () =>
      resolvePanoVideoCaptionAppearance(
        typeof captions === "object" ? captions : undefined,
      ),
    [captions],
  );
  const [selection, setSelection] = useState(() => ({
    id: xrRecovery?.variantId || (hasAutoFileQuality
      ? eligibleFiles[0]?.variant.id
      : resolvePanoVideoVariantId(variants, defaultVariantId)),
    revision: 0,
  }));
  const autoFileQuality = useRef(xrRecovery?.autoQuality ?? hasAutoFileQuality);
  const upgradeAfter = useRef(-Infinity);
  const downgradeAfter = useRef(-Infinity);
  const [trackId, setTrackId] = useState<string | null>(() =>
    captionsAvailable ? (xrRecovery ? xrRecovery.trackId : defaultPanoVideoTrackId(tracks)) : null,
  );
  // Presentation changes preserve the selected track for the other mode.
  const trackConfig = useRef({ captionsAvailable, tracks });
  const cueTrackId = useRef<string | null>(null);
  const recoveredAudio = useRef(xrRecovery && { muted, volume, recovery: xrRecovery });
  const [ready, setReady] = useState(false);
  const [frameKey, setFrameKey] = useState<string>();
  const [mediaFailure, setMediaFailure] = useState<{ key: string; error: unknown }>();
  const autoPlayRef = useRef(autoPlay);
  autoPlayRef.current = autoPlay;
  const blockedRef = useRef(false);
  const captionAppearanceOverrideRef = useRef<Partial<PanoVideoCaptionAppearance>>(
    {},
  );
  const mediaCapabilitiesRef = useRef({
    volumeAdjustable: true,
    playbackRates: [...DEFAULT_PANO_VIDEO_PLAYBACK_RATES] as readonly number[],
  });
  const storeRef = useRef<Store | null>(null);
  if (!storeRef.current) {
    storeRef.current = {
      snapshot: {
        ...createEmptySnapshot(),
        captionAppearance,
      },
      listeners: new Set(),
    };
  }
  const actionsRef = useRef({
    play: async () => {},
    pause: () => {},
    seek: (_time: number) => {},
    setVolume: (_volume: number) => {},
    setMuted: (_muted: boolean) => {},
    setPlaybackRate: (_rate: number) => {},
    setVariantId: (_id: string) => {},
    setAutoQuality: () => {},
    setHlsLevel: (_level: PanoVideoHlsSelection) => {},
    setTrackId: (_id: string | null) => {},
    setCaptionAppearance: (
      _appearance: Partial<PanoVideoCaptionAppearance>,
    ) => {},
  });
  const onLoadRef = useRef(onLoad);
  const onErrorRef = useRef(onError);
  const onPlaybackStateChangeRef = useRef(onPlaybackStateChange);
  const onEndedRef = useRef(onEnded);
  const onVariantChangeRef = useRef(onVariantChange);
  const onTrackChangeRef = useRef(onTrackChange);
  onLoadRef.current = onLoad;
  onErrorRef.current = onError;
  onPlaybackStateChangeRef.current = onPlaybackStateChange;
  onEndedRef.current = onEnded;
  onVariantChangeRef.current = onVariantChange;
  onTrackChangeRef.current = onTrackChange;

  const [video, setVideo] = useState(() =>
    typeof document === "undefined" ? null : document.createElement("video"),
  );
  const videoRef = useRef(video);
  const sourceRef = useRef<ReturnType<typeof loadVideoSources> | null>(null);
  const initialSourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const retiredSources = useRef(new Map<HTMLVideoElement, ReturnType<typeof loadVideoSources>>());
  const pendingSwitch = useRef<PendingQualitySwitch | null>(null);
  const switchedVariantId = useRef<string | null>(null);
  const selectionRevision = useRef<number | undefined>(undefined);
  const startFileSwitchRef = useRef<(variant: PanoVideoVariant, automatic?: "up" | "down", enforceAutoLimits?: boolean) => void>(() => {});
  const resume = useRef<PlaybackResume | null>(xrRecovery);
  const playAfterLoad = useRef(false);
  const playbackRevision = useRef(0);
  const playingVideo = useRef<HTMLVideoElement | null>(null);
  const sourceFailure = useRef<((error: unknown) => void) | null>(null);
  const failedSource = useRef(false);
  const fallbackAttempted = useRef(false);
  const meshRef = useRef<Mesh>(null);
  const [textureRevision, setTextureRevision] = useState(0);
  const [videoTexture, setVideoTexture] = useState<VideoTexture | null>(null);
  useLayoutEffect(() => {
    if (!video || !ready) {
      setVideoTexture(null);
      return;
    }
    const texture = new VideoTexture(video);
    applyEquirectangularLayout(texture, getTextureAnisotropy(gl));
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
    setVideoTexture(texture);
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      texture.dispose();
    };
    const unregister = mediaLifecycle?.register({ dispose });
    return () => {
      unregister?.();
      dispose();
    };
  }, [gl, mediaLifecycle, ready, video, textureRevision]);
  useEffect(() => {
    const canvas = gl.domElement;
    const refresh = () => setTextureRevision((current) => current + 1);
    canvas.addEventListener("webglcontextrestored", refresh);
    return () => canvas.removeEventListener("webglcontextrestored", refresh);
  }, [gl]);

  useVideoFrameRender(video, videoTexture, visible, mediaLifecycle);
  const vrFrames = useRef({ total: 0, slow: 0 });
  useLayoutEffect(() => {
    if (!video) return;
    mountTextureVideo(video, gl.domElement);
    return () => video.remove();
  }, [gl, video]);

  useLayoutEffect(() => () => {
    if (!video) return;
    retiredSources.current.get(video)?.dispose();
    retiredSources.current.delete(video);
    resetVideoSource(video);
    video.querySelectorAll("track").forEach((node) => node.remove());
  }, [video]);

  const resolvedVariantId = selection.id === undefined && hasAutoFileQuality
    ? eligibleFiles[0]?.variant.id ?? ""
    : resolvePanoVideoVariantId(variants, selection.id);
  const activeVariant = variants.find((variant) => variant.id === resolvedVariantId);
  const videoInteractionsEnabled = visible && (hasAutoFileQuality ||
    activeVariant?.sources.some(({ src }) => src.trim().length > 0) === true);
  const mediaKey = activeVariant ? JSON.stringify([
    activeVariant.id,
    selection.revision,
    activeVariant.sources,
    tracks.map(({ id, src, srcLang, kind, label }) => [id, src, srcLang, kind, label]),
    crossOrigin,
    variants.length > 1
      ? variants.map(({ id, sources }) => ({ id, sources }))
      : null,
  ]) : "";
  const posterUrl = variants.find((variant) => variant.id === switchedVariantId.current)?.poster ??
    activeVariant?.poster ?? (hasAutoFileQuality ? fileLadder[0]?.variant.poster : undefined) ?? poster;
  const { texture: posterTexture, failure: posterFailure } = usePosterTexture(posterUrl, onError);
  const posterStandby = useRef(false);
  useEffect(() => {
    if (playbackOwner) {
      posterStandby.current = false;
      return;
    }
    if (posterStandby.current) return;
    if (posterUrl && !posterTexture && !posterFailure) return;
    posterStandby.current = true;
    if (posterFailure && !posterTexture) {
      onErrorRef.current?.({ source: "poster", error: posterFailure.error });
      return;
    }
    onLoadRef.current?.();
  }, [playbackOwner, posterFailure, posterTexture, posterUrl]);
  const loadKey = useMemo(() => ({ sourceKey: mediaSourceKey, crossOrigin, gl }), [mediaSourceKey, crossOrigin, gl]);
  const canLoadVideo = activeVariant?.sources.some(({ src }) => src.trim().length > 0) === true;
  const load = useStandaloneSceneLoad(
    loadKey,
    visible && variants.length > 0,
    !posterUrl && ((!activeVariant && hasAutoFileQuality) || (preload === "none" && !autoPlay)),
  );
  const loadRef = useRef(load);
  loadRef.current = load;

  const emitSnapshot = useCallback(
    (patch?: Partial<PanoVideoPlaybackSnapshot>) => {
      const store = storeRef.current;
      const video = videoRef.current;
      if (!store) {
        return;
      }
      const playbackState = video
        ? playbackStateFromVideo(video, blockedRef.current)
        : "paused";
      const nextCaptionAppearance = {
        ...captionAppearance,
        ...captionAppearanceOverrideRef.current,
      };
      const mediaAudio = video ? probeMediaHasAudio(video) : undefined;
      const pending = pendingSwitch.current;
      const next: PanoVideoPlaybackSnapshot = {
        ...store.snapshot,
        ready: ready && !failedSource.current,
        playing: playbackState === "playing",
        blocked: blockedRef.current,
        ended: playbackState === "ended",
        currentTime: video?.currentTime ?? 0,
        duration: video && Number.isFinite(video.duration) ? video.duration : 0,
        hasAudio: mediaAudio === true ? true : sourceRef.current?.audio ?? mediaAudio,
        volume: video ? clampVolume(video.volume) : clampVolume(volume),
        volumeAdjustable: mediaCapabilitiesRef.current.volumeAdjustable,
        muted: video?.muted ?? muted,
        playbackRate: video?.playbackRate ?? 1,
        variantId: switchedVariantId.current ?? resolvedVariantId,
        variants,
        hlsQuality: video ? sourceRef.current?.quality(video) : undefined,
        autoQuality: autoAvailable ? autoFileQuality.current : undefined,
        qualitySwitch: pending ? { target: pending.target, state: pending.state } : undefined,
        trackId,
        tracks,
        captionsEnabled,
        captionAppearance: nextCaptionAppearance,
        playbackRates: mediaCapabilitiesRef.current.playbackRates,
        playbackState,
        ...patch,
        captionText: captionsEnabled && cueTrackId.current === trackId
          ? (patch?.captionText ?? store.snapshot.captionText)
          : "",
      };
      store.snapshot = next;
      store.listeners.forEach((listener) => {
        listener();
      });
    },
    [
      captionsEnabled,
      autoAvailable,
      muted,
      ready,
      resolvedVariantId,
      trackId,
      tracks,
      variants,
      volume,
      captionAppearance,
    ],
  );

  const emitSnapshotRef = useRef(emitSnapshot);
  emitSnapshotRef.current = emitSnapshot;

  const cancelSwitch = useCallback(() => {
    const pending = pendingSwitch.current;
    if (!pending) return;
    pendingSwitch.current = null;
    pending.transition.cancel();
    pending.source?.dispose();
    resetVideoSource(pending.video);
    pending.video.remove();
    emitSnapshotRef.current();
  }, []);

  useFrame((_, delta, frame) => {
    if (vrMode && visible && mobile && higherFiles.size > 0 && delta > 0 && delta < 0.25) {
      vrFrames.current.total++;
      if (delta > 1.5 / (frame?.session.frameRate || 60)) vrFrames.current.slow++;
    }
    const mesh = meshRef.current;
    const current = videoRef.current;
    if (!mesh) return;
    // A new HLS frame can reach Three.js before the browser dispatches resize.
    const oversized = ready && current && exceedsVideoTextureLimit(current, maxTextureSize);
    mesh.visible = visible && !(ready && failedSource.current) && !oversized;
    if (oversized && !failedSource.current) {
      sourceFailure.current?.(new VideoTextureSizeError(current, maxTextureSize));
    }
  }, -1);

  const controller = useMemo<PanoVideoController>(
    () => ({
      subscribe: (onStoreChange) => {
        const store = storeRef.current;
        if (!store) {
          return () => {};
        }
        store.listeners.add(onStoreChange);
        return () => {
          store.listeners.delete(onStoreChange);
        };
      },
      getSnapshot: () =>
        storeRef.current?.snapshot ?? createEmptySnapshot(),
      play: () => actionsRef.current.play(),
      pause: () => actionsRef.current.pause(),
      togglePlay: () => {
        const snapshot = storeRef.current?.snapshot;
        if (snapshot?.playing) {
          actionsRef.current.pause();
          return;
        }
        void actionsRef.current.play();
      },
      seek: (time) => {
        actionsRef.current.seek(time);
      },
      setVolume: (nextVolume) => {
        actionsRef.current.setVolume(nextVolume);
      },
      setMuted: (nextMuted) => {
        actionsRef.current.setMuted(nextMuted);
      },
      toggleMuted: () => {
        const snapshot = storeRef.current?.snapshot;
        actionsRef.current.setMuted(!(snapshot?.muted ?? true));
      },
      setPlaybackRate: (rate) => {
        actionsRef.current.setPlaybackRate(rate);
      },
      setVariantId: (id) => {
        actionsRef.current.setVariantId(id);
      },
      setAutoQuality: () => actionsRef.current.setAutoQuality(),
      setHlsLevel: (level) => actionsRef.current.setHlsLevel(level),
      setTrackId: (id) => {
        actionsRef.current.setTrackId(id);
      },
      setCaptionAppearance: (appearancePatch) => {
        actionsRef.current.setCaptionAppearance(appearancePatch);
      },
    }),
    [],
  );

  useLayoutEffect(() => {
    if (host && xrRecovery && host.xrRecovery === xrRecovery) host.xrRecovery = null;
  }, [host, xrRecovery]);

  useLayoutEffect(() => {
    if (!host || variants.length === 0) {
      return;
    }
    host.controls = controls;
    host.captions = screenCaptionsEnabled;
    host.vrControls = vrControls;
    host.vrCaptions = vrCaptionsEnabled;
    host.clickToTogglePlayback = playbackOwner && videoInteractionsEnabled && Boolean(resolvedVariantId) && clickToTogglePlayback;
    host.showCenterPlayButton = playbackOwner && videoInteractionsEnabled && Boolean(resolvedVariantId) && showCenterPlayButton;
    if (!playbackOwner) {
      if (host.controller === controller) {
        host.controller = null;
        host.media = null;
        host.visibleSourceKey = null;
        host.clickToTogglePlayback = false;
        host.showCenterPlayButton = false;
        notifyPanoVideoHost(host);
      }
      return;
    }
    host.controller = controller;
    host.media = video;
    host.visibleSourceKey = videoInteractionsEnabled ? sourceKey : null;
    if (videoInteractionsEnabled && host.xrRecovery?.sourceKey !== sourceKey) {
      host.xrRecovery = null;
    }
    notifyPanoVideoHost(host);
    return () => {
      if (host.controller !== controller) return;
      host.controller = null;
      host.media = null;
      host.visibleSourceKey = null;
      host.clickToTogglePlayback = false;
      host.showCenterPlayButton = false;
      notifyPanoVideoHost(host);
    };
  }, [
    clickToTogglePlayback, controller, controls, host, playbackOwner, screenCaptionsEnabled,
    resolvedVariantId, showCenterPlayButton, sourceKey, variants.length, video, videoInteractionsEnabled, vrCaptionsEnabled, vrControls,
  ]);

  useLayoutEffect(() => {
    if (!video) return;
    mediaCapabilitiesRef.current = {
      volumeAdjustable: probeVolumeAdjustable(video),
      playbackRates: filterSupportedPlaybackRates(video, playbackRates),
    };
    emitSnapshotRef.current();
  }, [playbackRates, video]);

  useEffect(() => {
    emitSnapshot();
  }, [emitSnapshot]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || mediaLifecycle?.hasExited()) return;
    if (!playbackOwner) {
      video.pause();
      video.muted = true;
      playAfterLoad.current = false;
      cancelSwitch();
      sourceRef.current?.dispose();
      sourceRef.current = null;
      resetVideoSource(video);
      return;
    }
    const retainedVariant = selectionRevision.current === selection.revision
      ? variants.find(({ id }) => id === switchedVariantId.current)
      : undefined;
    const requestedVariant = retainedVariant ?? activeVariant;
    selectionRevision.current = selection.revision;
    switchedVariantId.current = retainedVariant?.id ?? null;
    blockedRef.current = false;
    failedSource.current = false;
    setReady(false);
    setFrameKey(undefined);
    setMediaFailure(undefined);
    if (!requestedVariant || !mediaKey) {
      resetVideoSource(video);
      return;
    }

    const saved = resume.current;
    resume.current = null;
    playAfterLoad.current = !mediaLifecycle?.isHidden() && (saved?.playing ?? autoPlayRef.current);
    let loaded = false;
    let restoredPosition = false;
    let restoredRate = false;
    initialSourceVideoRef.current = video;
    video.crossOrigin = crossOrigin ?? (requestedVariant.sources.some(isHlsSource) ? "anonymous" : null);
    replaceTextTracks(video, tracks);
    emitSnapshotRef.current({ ready: false, captionText: "" });
    const capturePlayback = (current: HTMLVideoElement): PlaybackResume => ({
      time: restoredPosition || loaded ? current.currentTime : saved?.time ?? current.currentTime,
      playing: (loaded && !failedSource.current ? !current.paused : playAfterLoad.current) && !current.ended,
      rate: restoredRate || loaded ? current.playbackRate : saved?.rate ?? current.playbackRate,
    });
    const fail = (error: unknown) => {
      if (sourceFailure.current !== fail || failedSource.current) return;
      const current = videoRef.current!;
      const selected = switchedVariantId.current ?? requestedVariant.id;
      const fallback = autoAvailable && autoFileQuality.current
        ? eligibleFiles.find(({ variant }) => variant.id === fallbackVariant.current?.id)?.variant
        : fallbackVariant.current;
      const shouldRecover = canRecoverWithVideoVariant(error) &&
        !fallbackAttempted.current && fallback && fallback.id !== selected;
      failedSource.current = true;
      resume.current = capturePlayback(current);
      playbackRevision.current++;
      playingVideo.current = null;
      cancelSwitch();
      sourceRef.current?.dispose();
      sourceRef.current = null;
      resetVideoSource(current);
      setReady(false);
      emitSnapshotRef.current({ ready: false, captionText: "" });
      if (shouldRecover) {
        fallbackAttempted.current = true;
        setSelection(({ revision }) => ({ id: fallback.id, revision: revision + 1 }));
        onVariantChangeRef.current?.(fallback.id);
      } else {
        setMediaFailure({ key: mediaKey, error });
        onErrorRef.current?.({ source: "video", error });
      }
    };
    sourceFailure.current = fail;
    const validateFrame = () => {
      if (failedSource.current || videoRef.current !== video) return false;
      if (exceedsVideoTextureLimit(video, maxTextureSize)) {
        fail(new VideoTextureSizeError(video, maxTextureSize));
        return false;
      }
      if (autoAvailable && autoFileQuality.current && isFileVariant(requestedVariant) &&
          !isFileQualitySizeAllowed(video.videoWidth, video.videoHeight,
            mobile && !higherFiles.has(requestedVariant), maxTextureSize)) {
        fail(new Error("The video exceeds the automatic quality limit."));
        return false;
      }
      return true;
    };
    const handleLoadedMetadata = () => {
      if (!validateFrame()) return;
      if (saved && saved.time > 0 && Number.isFinite(video.duration)) {
        video.currentTime = Math.min(saved.time, video.duration);
        restoredPosition = true;
      }
      if (saved) {
        try {
          video.playbackRate = saved.rate;
          restoredRate = true;
        } catch {
          // Some browsers reject rates outside a narrow range.
        }
      }
    };
    const handleLoadedData = () => {
      if (loaded || video.readyState < video.HAVE_CURRENT_DATA || !video.videoWidth || !validateFrame()) return;
      loaded = true;
      // Browsers can stop delivering callbacks registered on the previous
      // source. Bind a fresh VideoTexture to the first frame of this source.
      setTextureRevision((revision) => revision + 1);
      setReady(true);
      setFrameKey(mediaKey);
      onLoadRef.current?.();
      if (playAfterLoad.current && video.paused) void actionsRef.current.play();
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("loadeddata", handleLoadedData);
    video.addEventListener("canplay", handleLoadedData);
    const source = loadVideoSources(video, requestedVariant.sources, {
      crossOrigin,
      maxTextureSize,
      startImmediately: video.preload !== "none" || playAfterLoad.current || Boolean(saved && saved.time > 0),
      hasLoaded: () => loaded,
      onError: (error) => {
        if (videoRef.current === video) queueMicrotask(() => {
          if (videoRef.current === video) fail(error);
        });
      },
      onChange: () => emitSnapshotRef.current(),
    });
    sourceRef.current = source;
    emitSnapshotRef.current();

    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      playbackRevision.current++;
      const current = videoRef.current!;
      playAfterLoad.current = false;
      playingVideo.current = null;
      cancelSwitch();
      sourceFailure.current = null;
      sourceRef.current?.dispose();
      sourceRef.current = null;
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("loadeddata", handleLoadedData);
      video.removeEventListener("canplay", handleLoadedData);
      source.dispose();
      if (!failedSource.current) resetVideoSource(current);
      current.querySelectorAll("track").forEach((track) => track.remove());
    };
    const unregister = mediaLifecycle?.register({
      suspend: () => {
        const current = videoRef.current!;
        // iOS can pause inline video before dispatching visibilitychange.
        const wasPlaying = playingVideo.current === current && !current.ended;
        const revision = ++playbackRevision.current;
        playAfterLoad.current = false;
        playingVideo.current = null;
        current.pause();
        cancelSwitch();
        if (wasPlaying) return () => {
          if (playbackRevision.current === revision && videoRef.current === current && !current.ended) {
            void actionsRef.current.play();
          }
        };
      },
      dispose: () => {
        dispose();
        const current = videoRef.current;
        current?.remove();
        for (const [retired, source] of retiredSources.current) {
          source.dispose();
          resetVideoSource(retired);
          retired.remove();
        }
        retiredSources.current.clear();
      },
    });
    return () => {
      unregister?.();
      if (!disposed) resume.current ??= capturePlayback(videoRef.current!);
      dispose();
    };
  }, [mediaKey, cancelSwitch, maxTextureSize, mediaLifecycle, playbackOwner]);

  useLayoutEffect(() => {
    if (!video) return;
    const startSwitch = (
      current: HTMLVideoElement,
      input: { url: string } | { variant: PanoVideoVariant; automatic?: "up" | "down"; enableAuto?: boolean },
      target: PanoVideoQualitySwitch["target"],
    ) => {
      if (!playbackOwner || mediaLifecycle?.hasExited() || mediaLifecycle?.isHidden()) return;
      const file = "variant" in input ? input : undefined;
      const automatic = file?.automatic;
      const pending = pendingSwitch.current;
      if (pending && pending.automatic === automatic && pending.enableAuto === file?.enableAuto &&
          JSON.stringify(pending.target) === JSON.stringify(target)) {
        pending.transition.confirm();
        return;
      }
      cancelSwitch();
      const next = current.ownerDocument.createElement("video");
      applyInlineVideoPlayback(next, current.playsInline);
      next.preload = "auto";
      next.crossOrigin = current.crossOrigin;
      next.muted = true;
      next.loop = current.loop;
      replaceTextTracks(next, tracks);
      applyTextTrackModes(next, findTextTrack(next, trackId));
      mountTextureVideo(next, gl.domElement);
      let adopted = false;
      let candidateSource: ReturnType<typeof loadVideoSources> | undefined;
      const fail = (error: unknown) => {
        cancelSwitch();
        if (automatic === "up") upgradeAfter.current = performance.now() + FILE_QUALITY_UPGRADE_COOLDOWN;
        if (automatic === "down") downgradeAfter.current = performance.now() + 10_000;
        if (!automatic) onErrorRef.current?.({ source: "video", error });
      };
      const transition = prepareVideoQualitySwitch(current, next, {
        file: file && {
          requireAlignedDuration: Boolean(automatic || file.enableAuto),
          minimumBuffer: automatic === "up" ? FILE_QUALITY_UPGRADE_BUFFER : undefined,
        },
        validateFrame: () => {
          if (exceedsVideoTextureLimit(next, maxTextureSize)) return new VideoTextureSizeError(next, maxTextureSize);
          if ((automatic || file?.enableAuto) &&
              !isFileQualitySizeAllowed(next.videoWidth, next.videoHeight,
                mobile && (!file || !higherFiles.has(file.variant)), maxTextureSize)) {
            return new Error("The requested video exceeds the automatic quality limit.");
          }
        },
        commit: () => {
          pendingSwitch.current = null;
          if (candidateSource) {
            if (sourceRef.current) retiredSources.current.set(current, sourceRef.current);
            sourceRef.current = candidateSource;
            adopted = true;
          }
          if (file?.enableAuto) autoFileQuality.current = true;
          if (automatic === "down") upgradeAfter.current = performance.now() + FILE_QUALITY_UPGRADE_COOLDOWN;
          next.preload = current.preload;
          videoRef.current = next;
          current.pause();
          setVideo(next);
          if ("level" in target) {
            sourceRef.current?.selectLevel(target.level);
          } else {
            switchedVariantId.current = target.variantId;
            sourceRef.current?.selectLevel("auto");
          }
          const activeTrackId = storeRef.current?.snapshot.trackId ?? null;
          emitSnapshotRef.current({ captionText: collectCaptionText(findTextTrack(next, activeTrackId)) });
          if ("variantId" in target) onVariantChangeRef.current?.(target.variantId);
          if (file) onLoadRef.current?.();
          invalidate();
        },
        awaitingGesture: () => {
          if (automatic) {
            fail(new DOMException("Automatic quality switch requires playback permission.", "NotAllowedError"));
            return;
          }
          if (!pendingSwitch.current) return;
          pendingSwitch.current.state = "awaiting-gesture";
          emitSnapshotRef.current();
        },
        fail,
      });
      const request: PendingQualitySwitch = {
        video: next, target, transition, state: "buffering", automatic, enableAuto: file?.enableAuto,
      };
      pendingSwitch.current = request;
      if ("url" in input) {
        next.src = input.url;
        next.load();
      } else {
        candidateSource = loadVideoSources(next, input.variant.sources, {
          crossOrigin,
          maxTextureSize,
          startImmediately: true,
          hasLoaded: () => adopted,
          onError: (error) => queueMicrotask(() => {
            if (adopted && videoRef.current === next) sourceFailure.current?.(error);
            else if (pendingSwitch.current === request) transition.fail(error);
          }),
          onChange: () => {},
        });
        request.source = candidateSource;
      }
      // A playback request also primes browsers that only preload metadata.
      transition.start();
      emitSnapshotRef.current();
    };
    startFileSwitchRef.current = (variant, automatic, enableAuto) => {
      startSwitch(videoRef.current!, { variant, automatic, enableAuto }, { variantId: variant.id });
    };
    actionsRef.current = {
      play: async () => {
        if (!playbackOwner || mediaLifecycle?.hasExited() || mediaLifecycle?.isHidden() ||
            (!resolvedVariantId && !switchedVariantId.current)) return;
        loadRef.current.current?.loading();
        const video = videoRef.current!;
        if (failedSource.current) {
          if (resume.current) resume.current.playing = true;
          fallbackAttempted.current = false;
          const id = switchedVariantId.current ?? resolvedVariantId;
          setSelection(({ revision }) => ({ id, revision: revision + 1 }));
          return;
        }
        playAfterLoad.current = true;
        const revision = playbackRevision.current;
        sourceRef.current?.start();
        blockedRef.current = false;
        try {
          await video.play();
        } catch (error) {
          if (revision !== playbackRevision.current || videoRef.current !== video || failedSource.current ||
              (error instanceof DOMException && error.name === "AbortError")) return;
          if (isAutoplayPolicyError(error)) {
            blockedRef.current = true;
            onPlaybackStateChangeRef.current?.("blocked");
          }
          onErrorRef.current?.({ source: "video", error });
          emitSnapshot();
        }
      },
      pause: () => {
        playbackRevision.current++;
        playAfterLoad.current = false;
        playingVideo.current = null;
        videoRef.current?.pause();
      },
      seek: (time) => {
        const video = videoRef.current!;
        if (!Number.isFinite(time)) {
          return;
        }
        const duration = Number.isFinite(video.duration) ? video.duration : time;
        video.currentTime = Math.max(0, Math.min(time, duration));
        emitSnapshot();
      },
      setVolume: (nextVolume) => {
        const video = videoRef.current!;
        if (!Number.isFinite(nextVolume) || !mediaCapabilitiesRef.current.volumeAdjustable) {
          return;
        }
        video.volume = clampVolume(nextVolume);
        if (video.volume > 0) {
          video.muted = false;
        }
        emitSnapshot();
      },
      setMuted: (nextMuted) => {
        const video = videoRef.current!;
        video.muted = nextMuted;
        emitSnapshot();
      },
      setPlaybackRate: (rate) => {
        const video = videoRef.current!;
        if (!Number.isFinite(rate) || rate <= 0) {
          return;
        }
        const previous = video.playbackRate;
        try {
          video.playbackRate = rate;
        } catch {
          emitSnapshot();
          return;
        }
        if (Math.abs(video.playbackRate - rate) > 0.001) {
          try {
            video.playbackRate = previous;
          } catch {
            // Keep whatever the element accepted.
          }
          emitSnapshot();
          return;
        }
        emitSnapshot();
      },
      setVariantId: (id) => {
        const requested = variants.find((variant) => variant.id === id);
        if (!requested) return;
        const current = videoRef.current!;
        const selected = switchedVariantId.current ?? resolvedVariantId;
        autoFileQuality.current = false;
        if (selected === id && !failedSource.current) {
          cancelSwitch();
          emitSnapshot();
          return;
        }
        fallbackAttempted.current = false;
        const first = requested.sources[0];
        if (sourceRef.current?.native && current.readyState > 0 && first && isHlsSource(first)) {
          startSwitch(current, { url: first.src }, { variantId: id });
          return;
        }
        if (ready && !failedSource.current && current.readyState >= current.HAVE_METADATA && isFileVariant(requested)) {
          startFileSwitchRef.current(requested);
          return;
        }
        cancelSwitch();
        setSelection(({ revision }) => ({ id, revision: revision + 1 }));
        onVariantChangeRef.current?.(id);
      },
      setAutoQuality: () => {
        if (!autoAvailable) return;
        const selected = switchedVariantId.current ?? resolvedVariantId;
        if (eligibleFiles.some(({ variant }) => variant.id === selected)) {
          if (!autoFileQuality.current) {
            cancelSwitch();
            autoFileQuality.current = true;
            upgradeAfter.current = -Infinity;
            emitSnapshot();
          }
          return;
        }
        const lowest = eligibleFiles[0]!.variant;
        if (ready && !failedSource.current) {
          startFileSwitchRef.current(lowest, undefined, true);
        } else {
          cancelSwitch();
          autoFileQuality.current = true;
          upgradeAfter.current = -Infinity;
          setSelection(({ revision }) => ({ id: lowest.id, revision: revision + 1 }));
          onVariantChangeRef.current?.(lowest.id);
        }
      },
      setHlsLevel: (level) => {
        const source = sourceRef.current;
        if (!source) return;
        if (!source.native) {
          source.selectLevel(level);
          return;
        }
        const current = videoRef.current!;
        const url = source.nativeTarget(level);
        if (!url || !current.readyState) return;
        if (source.quality(current)?.selectedLevel === level) {
          cancelSwitch();
          return;
        }
        startSwitch(current, { url }, { level });
      },
      setTrackId: (id) => {
        setTrackId((current) => {
          if (current === id) {
            return current;
          }
          onTrackChangeRef.current?.(id);
          return id;
        });
      },
      setCaptionAppearance: (appearancePatch) => {
        captionAppearanceOverrideRef.current = {
          ...captionAppearanceOverrideRef.current,
          ...appearancePatch,
        };
        emitSnapshot();
      },
    };
  }, [autoAvailable, cancelSwitch, crossOrigin, eligibleFiles, emitSnapshot, gl, higherFiles, invalidate, maxTextureSize,
    mediaLifecycle, mobile, playbackOwner, ready, resolvedVariantId, trackId, tracks, variants, video]);

  useEffect(() => {
    if (!ready || !video || !visible ||
        (!autoAvailable && (!sourceRef.current?.quality(video) || sourceRef.current.native))) return;
    const doc = video.ownerDocument;
    let stableSince = Infinity;
    let waitingSince = Infinity;
    let hlsLevel = -1;
    let hlsAdjustAfter = -Infinity;
    const frameHealth = createVideoFrameHealth();
    const renderHealth = createVideoFrameHealth();
    const reset = () => {
      stableSince = Infinity;
      waitingSince = Infinity;
      frameHealth.reset();
      renderHealth.reset();
      if (pendingSwitch.current?.automatic) cancelSwitch();
    };
    const noteWaiting = () => {
      if (video.seeking || video.paused) return;
      stableSince = Infinity;
      frameHealth.reset();
      if (waitingSince === Infinity) waitingSince = performance.now();
    };
    const notePlaying = () => { waitingSince = Infinity; };
    const sample = () => {
      if (videoRef.current !== video || failedSource.current) return;
      const source = sourceRef.current;
      const automaticHls = source?.automaticHlsLevel ?? -1;
      const automaticFile = autoAvailable && autoFileQuality.current && Number.isFinite(video.duration);
      if ((!automaticFile && automaticHls < 0) || video.paused || video.ended || video.seeking || doc.hidden) {
        reset();
        return;
      }
      const now = performance.now();
      if (automaticHls !== hlsLevel) {
        hlsLevel = automaticHls;
        frameHealth.reset();
      }
      const ahead = contiguousVideoBuffer(video, video.currentTime);
      if (video.readyState < video.HAVE_FUTURE_DATA || ahead <= 0.1) {
        noteWaiting();
      } else {
        if (stableSince === Infinity) stableSince = now;
        waitingSince = Infinity;
      }
      if (pendingSwitch.current?.automatic === "up" && ahead < FILE_QUALITY_UPGRADE_BUFFER) {
        cancelSwitch();
        upgradeAfter.current = now + FILE_QUALITY_UPGRADE_COOLDOWN;
      }
      if (pendingSwitch.current) {
        frameHealth.reset();
        return;
      }
      if (waitingSince === Infinity && video.readyState >= video.HAVE_FUTURE_DATA) {
        frameHealth.sample(now, video.getVideoPlaybackQuality?.());
        renderHealth.sample(now, {
          totalVideoFrames: vrFrames.current.total, droppedVideoFrames: vrFrames.current.slow,
        });
      }
      if (automaticHls >= 0) {
        if (now < hlsAdjustAfter) return;
        if (frameHealth.degraded && source?.adjustAutomaticHlsQuality("down")) {
          frameHealth.reset();
          hlsAdjustAfter = now + FILE_QUALITY_UPGRADE_COOLDOWN;
        } else if (frameHealth.stable && source?.adjustAutomaticHlsQuality("up")) {
          hlsAdjustAfter = now + FILE_QUALITY_UPGRADE_COOLDOWN;
        }
        return;
      }
      const direction = frameHealth.degraded ? "down" : getFileQualityDirection({
        now, stableSince, waitingSince, upgradeAfter: upgradeAfter.current, ahead,
        remaining: video.duration - video.currentTime,
      });
      const ladder = eligibleFilesRef.current;
      const activeIndex = ladder.findIndex(({ variant }) =>
        variant.id === (switchedVariantId.current ?? resolvedVariantId));
      if (activeIndex < 0 || !direction || (direction === "down" && now < downgradeAfter.current)) return;
      const target = ladder[activeIndex + (direction === "up" ? 1 : -1)]?.variant;
      if (!target || (direction === "up" && (frameHealth.struggling ||
          (higherFiles.has(target) && (!frameHealth.stable || (vrMode && !renderHealth.stable)))))) return;
      startFileSwitchRef.current(target, direction);
    };
    const timer = window.setInterval(sample, 1_000);
    video.addEventListener("waiting", noteWaiting);
    video.addEventListener("playing", notePlaying);
    video.addEventListener("seeking", reset);
    video.addEventListener("pause", reset);
    doc.addEventListener("visibilitychange", reset);
    const dispose = () => {
      window.clearInterval(timer);
      video.removeEventListener("waiting", noteWaiting);
      video.removeEventListener("playing", notePlaying);
      video.removeEventListener("seeking", reset);
      video.removeEventListener("pause", reset);
      doc.removeEventListener("visibilitychange", reset);
      if (videoRef.current === video && pendingSwitch.current?.automatic) cancelSwitch();
    };
    const unregister = mediaLifecycle?.register({ dispose });
    return () => {
      unregister?.();
      dispose();
    };
  }, [autoAvailable, cancelSwitch, higherFiles, mediaLifecycle, ready, resolvedVariantId, video, visible, vrMode]);

  useLayoutEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const recovered = recoveredAudio.current;
    if (recovered && (recovered.muted !== muted || recovered.volume !== volume)) {
      recoveredAudio.current = null;
    }
    const audio = recoveredAudio.current?.recovery;
    video.loop = loop;
    video.muted = audio?.muted ?? muted;
    if (mediaCapabilitiesRef.current.volumeAdjustable) video.volume = clampVolume(audio?.volume ?? volume);
    applyInlineVideoPlayback(video, playsInline);
  }, [loop, muted, playsInline, volume]);

  useLayoutEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.preload = preload === "none" && xrRecovery && xrRecovery.time > 0 && !ready ? "metadata" : preload;
  }, [preload, ready, xrRecovery]);

  useEffect(() => {
    if (!video) return;
    let active = true;
    const handleTimeUpdate = () => {
      if (active) {
        emitSnapshot();
      }
    };
    const handlePlay = () => {
      if (videoRef.current !== video) return;
      if (!playbackOwner || mediaLifecycle?.isHidden() || mediaLifecycle?.hasExited()) {
        video.pause();
        return;
      }
      blockedRef.current = false;
      onPlaybackStateChangeRef.current?.("playing");
      emitSnapshot();
    };
    const handlePause = () => {
      if (videoRef.current !== video) return;
      onPlaybackStateChangeRef.current?.(
        video.ended ? "ended" : "paused",
      );
      emitSnapshot();
    };
    const handleEnded = () => {
      if (videoRef.current !== video) return;
      playingVideo.current = null;
      onPlaybackStateChangeRef.current?.("ended");
      onEndedRef.current?.();
      emitSnapshot();
    };
    const handleVolume = () => {
      emitSnapshot();
    };
    const handlePlaying = () => {
      if (videoRef.current === video && !video.paused && !mediaLifecycle?.isHidden()) {
        playingVideo.current = video;
      }
    };
    handlePlaying();
    const unsubscribeAudio = subscribeMediaAudio(video, handleTimeUpdate);
    let width = video.videoWidth;
    let height = video.videoHeight;
    const handleResize = () => {
      if (videoRef.current !== video || failedSource.current || !video.videoWidth || !video.videoHeight) return;
      if (exceedsVideoTextureLimit(video, maxTextureSize)) {
        sourceFailure.current?.(new VideoTextureSizeError(video, maxTextureSize));
        return;
      }
      if (width && height && (width !== video.videoWidth || height !== video.videoHeight)) {
        setTextureRevision((revision) => revision + 1);
      }
      width = video.videoWidth;
      height = video.videoHeight;
      emitSnapshot();
    };
    const handleSwitchedSourceError = () => {
      if (videoRef.current === video && video !== initialSourceVideoRef.current && sourceRef.current?.native) {
        sourceFailure.current?.(video.error ?? new Error("Unable to play the switched HLS source."));
      }
    };
    video.addEventListener("loadeddata", handleResize);
    video.addEventListener("resize", handleResize);
    video.addEventListener("error", handleSwitchedSourceError);
    video.addEventListener("durationchange", handleTimeUpdate);
    video.addEventListener("progress", handleTimeUpdate);
    video.addEventListener("play", handlePlay);
    video.addEventListener("playing", handlePlaying);
    video.addEventListener("pause", handlePause);
    video.addEventListener("ended", handleEnded);
    video.addEventListener("volumechange", handleVolume);
    video.addEventListener("ratechange", handleVolume);
    return () => {
      active = false;
      unsubscribeAudio();
      video.removeEventListener("loadeddata", handleResize);
      video.removeEventListener("resize", handleResize);
      video.removeEventListener("error", handleSwitchedSourceError);
      video.removeEventListener("durationchange", handleTimeUpdate);
      video.removeEventListener("progress", handleTimeUpdate);
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("ended", handleEnded);
      video.removeEventListener("volumechange", handleVolume);
      video.removeEventListener("ratechange", handleVolume);
    };
  }, [emitSnapshot, maxTextureSize, mediaLifecycle, playbackOwner, video]);

  useEffect(() => {
    if (!video) return;
    const candidate = pendingSwitch.current?.video;
    if (candidate) applyTextTrackModes(candidate, findTextTrack(candidate, trackId));
    let selected: TextTrack | null = null;
    const handleCueChange = () => {
      if (videoRef.current !== video) return;
      cueTrackId.current = trackId;
      emitSnapshot({ captionText: collectCaptionText(selected) });
    };
    const applyModes = () => {
      const next = findTextTrack(video, trackId);
      if (next !== selected) {
        selected?.removeEventListener("cuechange", handleCueChange);
        selected = next;
        selected?.addEventListener("cuechange", handleCueChange);
      }
      applyTextTrackModes(video, selected);
      handleCueChange();
    };

    applyModes();
    video.textTracks.addEventListener("addtrack", applyModes);
    video.textTracks.addEventListener("change", applyModes);
    video.addEventListener("load", applyModes, true);
    video.addEventListener("seeked", handleCueChange);
    return () => {
      selected?.removeEventListener("cuechange", handleCueChange);
      video.textTracks.removeEventListener("addtrack", applyModes);
      video.textTracks.removeEventListener("change", applyModes);
      video.removeEventListener("load", applyModes, true);
      video.removeEventListener("seeked", handleCueChange);
    };
  }, [emitSnapshot, video, trackId, tracks]);

  useEffect(() => {
    if (trackConfig.current.captionsAvailable === captionsAvailable && trackConfig.current.tracks === tracks) return;
    trackConfig.current = { captionsAvailable, tracks };
    if (!captionsAvailable) {
      setTrackId(null);
      return;
    }
    setTrackId(defaultPanoVideoTrackId(tracks));
  }, [captionsAvailable, tracks]);

  const activeTexture = ready ? videoTexture : posterTexture;
  useEffect(() => {
    if (posterUrl || (canLoadVideo && (preload !== "none" || autoPlay))) load.current?.loading();
  }, [autoPlay, canLoadVideo, load, posterUrl, preload]);

  useEffect(() => {
    if (posterTexture || (videoTexture && frameKey === mediaKey)) {
      load.current?.ready();
      return;
    }
    const failure = mediaFailure?.key === mediaKey ? mediaFailure : undefined;
    if (((!canLoadVideo && !hasAutoFileQuality) || failure) && (!posterUrl || posterFailure)) {
      load.current?.fail(failure?.error ?? posterFailure?.error ?? new Error("Panorama video source is missing"));
    }
  }, [canLoadVideo, frameKey, hasAutoFileQuality, load, mediaFailure, mediaKey, posterFailure, posterTexture, posterUrl, videoTexture]);

  if (variants.length === 0) {
    return null;
  }

  return (
    <>
      {activeTexture ? (
        <mesh
          ref={meshRef}
          rotation={coverage ? undefined : [0, MathUtils.degToRad(90 + yawOffset), 0]}
          geometry={coverage ? videoGeometry ?? undefined : undefined}
          visible={visible}
          onBeforeRender={(renderer, _scene, camera) => {
            if (activeTexture) applyEquirectStereo(
              activeTexture,
              stereo,
              stereoEyeFromRender(renderer as WebGLRenderer, camera, stereoPreview === "right" ? 1 : 0),
            );
          }}
        >
          {coverage ? null : <sphereGeometry args={[DEFAULT_PANORAMA_RADIUS, 128, 64]} />}
          <PanoBasicMaterial
            map={activeTexture}
            side={BackSide}
            toneMapped={false}
          />
        </mesh>
      ) : null}
      {captionsEnabled ? <PanoVideoCaptions appearance={typeof captions === "object" ? captions : undefined} /> : null}
    </>
  );
}
