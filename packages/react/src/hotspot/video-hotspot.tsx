import type { HotspotChromaKey } from "../../../../shared/chroma-key";
import { getTextureAnisotropy, fitImageTexture } from "../renderer-capabilities";
import { mediaControllers } from "../controls/media";
import { usePanoMediaController } from "../controls/media";
import type { PanoMediaController } from "../controls/actions";
import { useThree } from "@react-three/fiber";
import { useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  VideoTexture,
} from "three";
import { HotspotMediaPlane } from "./hotspot-media-plane";
import { usePanoMediaActivationIntent } from "../media-activation";
import { isAutoplayPolicyError } from "../media-activation-event";
import { MediaLifecycleContext } from "../media-lifecycle";
import { applyVideoRecovery } from "../media-recovery";
import { MediaRecoveryContext } from "../media-recovery-context";
import { useVideoFrameRender } from "../video/frame-render";
import {
  applyInlineVideoPlayback,
  mountTextureVideo,
} from "../video/inline-playback";
import type { HotspotCommonProps, HotspotCornerProps } from "./types";

export type VideoPlaybackState = "playing" | "paused" | "ended" | "blocked";

export type VideoHotspotErrorEvent = {
  id: string;
  source: "poster" | "video";
  error: unknown;
};

export type VideoHotspotProps = HotspotCommonProps & HotspotCornerProps & {
  ref?: Ref<PanoMediaController>;
  src: string;
  chromaKey?: HotspotChromaKey;
  playing: boolean;
  poster?: string;
  loop?: boolean;
  /** Defaults to false so manually started playback includes audio. */
  muted?: boolean;
  volume?: number;
  /**
   * Keep playback in the page. Defaults to true, including the WebKit and
   * X5 attributes for iPhone Safari, WeChat, QQ, and UC.
   */
  playsInline?: boolean;
  preload?: "none" | "metadata" | "auto";
  crossOrigin?: "" | "anonymous" | "use-credentials";
  /**
   * Show a centered play icon while the video is paused. Defaults to true.
   * Playing video hides the icon. Pass false to keep the frame unobstructed.
   */
  showPlaybackIcon?: boolean;
  onPlaybackStateChange?: (state: VideoPlaybackState) => void;
  onPlaybackError?: (error: unknown) => void;
  onEnded?: () => void;
  onError?: (event: VideoHotspotErrorEvent) => void;
};

type VideoResource = {
  isActive: () => boolean;
  video: HTMLVideoElement;
  texture: VideoTexture;
  ready: boolean;
};

function clampVolume(volume: number | undefined): number {
  if (!Number.isFinite(volume)) {
    return 1;
  }
  return Math.max(0, Math.min(volume!, 1));
}

function createPlaybackIconTexture(width: number, height: number): CanvasTexture {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 16;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 9;
  const canvasHeight = 512;
  const canvasWidth = Math.max(1, Math.round(canvasHeight * (safeWidth / safeHeight)));
  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const context = canvas.getContext("2d");
  if (context) {
    const centerX = canvasWidth / 2;
    const centerY = canvasHeight / 2;
    const radius = Math.min(canvasWidth, canvasHeight) * 0.14;
    context.fillStyle = "rgba(8, 25, 29, 0.72)";
    context.beginPath();
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.moveTo(centerX - radius * 0.38, centerY - radius * 0.52);
    context.lineTo(centerX + radius * 0.58, centerY);
    context.lineTo(centerX - radius * 0.38, centerY + radius * 0.52);
    context.closePath();
    context.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function usePlaybackIconTexture(
  enabled: boolean,
  width: number,
  height: number,
) {
  const [texture, setTexture] = useState<CanvasTexture | null>(null);

  useEffect(() => {
    if (!enabled) {
      setTexture(null);
      return;
    }
    const nextTexture = createPlaybackIconTexture(width, height);
    setTexture(nextTexture);
    return () => {
      nextTexture.dispose();
    };
  }, [enabled, height, width]);

  return texture;
}

function usePosterTexture(
  id: string,
  poster: string | undefined,
  onError: VideoHotspotProps["onError"],
) {
  const gl = useThree((state) => state.gl);
  const [texture, setTexture] = useState<Texture | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let active = true;
    setTexture(null);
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
        loadedTexture.colorSpace = SRGBColorSpace;
        loadedTexture.wrapS = ClampToEdgeWrapping;
        loadedTexture.wrapT = ClampToEdgeWrapping;
        loadedTexture.magFilter = LinearFilter;
        loadedTexture.minFilter = LinearMipmapLinearFilter;
        loadedTexture.generateMipmaps = true;
        loadedTexture.anisotropy = getTextureAnisotropy(gl);
        loadedTexture.needsUpdate = true;
        setTexture(loadedTexture);
      },
      undefined,
      (error) => {
        if (active) {
          onErrorRef.current?.({ id, source: "poster", error });
        }
      },
    );

    return () => {
      active = false;
    };
  }, [gl, id, poster]);

  useEffect(
    () => () => {
      texture?.dispose();
    },
    [texture],
  );

  return texture;
}

function useVideoResource({
  crossOrigin,
  id,
  onEnded,
  onError,
  onPlaybackStateChange,
  playsInline,
  poster,
  preload,
  src,
}: Pick<
  VideoHotspotProps,
  | "crossOrigin"
  | "id"
  | "onEnded"
  | "onError"
  | "onPlaybackStateChange"
  | "playsInline"
  | "poster"
  | "preload"
  | "src"
>) {
  const gl = useThree((state) => state.gl);
  const mediaRecovery = useContext(MediaRecoveryContext);
  const lifecycle = useContext(MediaLifecycleContext);
  const [resource, setResource] = useState<VideoResource | null>(null);
  const preloadRef = useRef(preload);
  preloadRef.current = preload;
  const onEndedRef = useRef(onEnded);
  const onErrorRef = useRef(onError);
  const onPlaybackStateChangeRef = useRef(onPlaybackStateChange);
  onEndedRef.current = onEnded;
  onErrorRef.current = onError;
  onPlaybackStateChangeRef.current = onPlaybackStateChange;

  useEffect(() => {
    if (!src || lifecycle?.hasExited()) {
      setResource(null);
      return;
    }

    let active = true;
    const video = gl.domElement.ownerDocument.createElement("video");
    if (crossOrigin !== undefined) {
      video.crossOrigin = crossOrigin;
    }
    applyInlineVideoPlayback(video, playsInline ?? true);
    video.poster = poster ?? "";
    const texture = new VideoTexture(video);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;

    const notifyState = (state: VideoPlaybackState) => {
      if (active) {
        onPlaybackStateChangeRef.current?.(state);
      }
    };
    const markReady = () => {
      if (!active) {
        return;
      }
      setResource((current) =>
        current?.video === video && !current.ready ? { ...current, ready: true } : current,
      );
    };
    const reportError = () => {
      if (active) {
        onErrorRef.current?.({
          id,
          source: "video",
          error: video.error ?? new Error(`Unable to load video source: ${src}`),
        });
      }
    };

    const handleEnded = () => {
      notifyState("ended");
      onEndedRef.current?.();
    };
    const handlePause = () => notifyState("paused");
    const handlePlay = () => {
      if (lifecycle?.isHidden()) {
        video.pause();
        return;
      }
      notifyState("playing");
    };
    video.addEventListener("canplay", markReady);
    video.addEventListener("ended", handleEnded);
    video.addEventListener("error", reportError);
    video.addEventListener("pause", handlePause);
    video.addEventListener("play", handlePlay);
    mountTextureVideo(video, gl.domElement);
    const recovery = mediaRecovery?.peek(`video-hotspot:${id}`) ?? null;
    if (recovery) applyVideoRecovery(video, recovery);
    const clearRecovery = window.setTimeout(() => mediaRecovery?.clear(`video-hotspot:${id}`), 0);
    const refreshTexture = () => {
      texture.needsUpdate = true;
    };
    gl.domElement.addEventListener("webglcontextrestored", refreshTexture);
    const unregister = mediaRecovery?.register({
      capture: () => ({
        key: `video-hotspot:${id}`,
        time: video.currentTime,
        playing: !video.paused && !video.ended,
        muted: video.muted,
        volume: video.volume,
        rate: video.playbackRate || 1,
      }),
      refresh: refreshTexture,
    });
    setResource({ video, texture, ready: false, isActive: () => active });
    video.preload = preloadRef.current ?? "metadata";
    video.src = src;
    video.load();

    const dispose = () => {
      if (!active) return;
      active = false;
      window.clearTimeout(clearRecovery);
      gl.domElement.removeEventListener("webglcontextrestored", refreshTexture);
      unregister?.();
      video.removeEventListener("canplay", markReady);
      video.removeEventListener("ended", handleEnded);
      video.removeEventListener("error", reportError);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("play", handlePlay);
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
      texture.dispose();
    };
    const unregisterLifecycle = lifecycle?.register({ dispose });
    return () => {
      unregisterLifecycle?.();
      dispose();
    };
  }, [crossOrigin, gl, id, lifecycle, mediaRecovery, playsInline, poster, src]);

  const video = resource?.video;
  useLayoutEffect(() => {
    if (!video) {
      return;
    }
    mountTextureVideo(video, gl.domElement);
    return () => {
      video.remove();
    };
  }, [gl, video]);

  return resource;
}

export function VideoHotspot({
  ref,
  id,
  src,
  playing,
  poster,
  loop = false,
  muted = false,
  volume = 1,
  playsInline = true,
  preload = "metadata",
  crossOrigin,
  showPlaybackIcon = true,
  width = 16,
  height = 9,
  opacity,
  chromaKey,
  onPlaybackStateChange,
  onPlaybackError,
  onEnded,
  onError,
  ...anchorProps
}: VideoHotspotProps) {
  usePanoMediaActivationIntent(playing);
  const resource = useVideoResource({
    crossOrigin,
    id,
    onEnded,
    onError,
    onPlaybackStateChange,
    playsInline,
    poster,
    preload,
    src,
  });
  const video = resource?.video;
  const isActive = resource?.isActive;
  const lifecycle = useContext(MediaLifecycleContext);
  const playbackRevision = useRef(0);
  const playingVideo = useRef<HTMLVideoElement | null>(null);
  const onPlaybackErrorRef = useRef(onPlaybackError);
  const onPlaybackStateChangeRef = useRef(onPlaybackStateChange);
  onPlaybackErrorRef.current = onPlaybackError;
  onPlaybackStateChangeRef.current = onPlaybackStateChange;
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  mediaRef.current = video ?? null;
  const controller = usePanoMediaController(mediaRef);
  const exposedController = useMemo<PanoMediaController>(() => ({
    ...controller,
    play: async () => {
      if (!video || !isActive?.() || lifecycle?.isHidden() || lifecycle?.hasExited()) return;
      const revision = playbackRevision.current;
      try {
        await video.play();
      } catch (error) {
        if (revision !== playbackRevision.current || !isActive() ||
            (error instanceof DOMException && error.name === "AbortError")) return;
        if (isAutoplayPolicyError(error)) onPlaybackStateChangeRef.current?.("blocked");
        onPlaybackErrorRef.current?.(error);
        throw error;
      }
    },
    pause: () => {
      playbackRevision.current++;
      playingVideo.current = null;
      if (isActive?.()) video?.pause();
    },
  }), [controller, isActive, lifecycle, video]);
  useImperativeHandle(ref, () => exposedController, [exposedController]);
  useEffect(() => {
    if (video) mediaControllers.set(video, exposedController);
    return () => {
      if (video && mediaControllers.get(video) === exposedController) mediaControllers.delete(video);
    };
  }, [exposedController, video]);
  const posterTexture = usePosterTexture(id, poster, onError);
  const playbackIconTexture = usePlaybackIconTexture(showPlaybackIcon, width, height);
  const [mediaPlaying, setMediaPlaying] = useState(false);

  useEffect(() => {
    if (!video) {
      setMediaPlaying(false);
      return;
    }
    const syncPlaying = () => setMediaPlaying(!video.paused && !video.ended);
    syncPlaying();
    video.addEventListener("play", syncPlaying);
    video.addEventListener("pause", syncPlaying);
    video.addEventListener("ended", syncPlaying);
    return () => {
      video.removeEventListener("play", syncPlaying);
      video.removeEventListener("pause", syncPlaying);
      video.removeEventListener("ended", syncPlaying);
    };
  }, [video]);

  useLayoutEffect(() => {
    if (!video) {
      return;
    }
    video.loop = loop;
    applyInlineVideoPlayback(video, playsInline);
    video.preload = preload;
  }, [loop, playsInline, preload, video]);

  // Readiness changes must not overwrite the user's media controller settings.
  useLayoutEffect(() => {
    if (video) video.muted = muted;
  }, [muted, video]);

  useLayoutEffect(() => {
    if (video) video.volume = clampVolume(volume);
  }, [video, volume]);

  useEffect(() => {
    if (!video || !lifecycle) return;
    const trackPlaying = () => {
      if (!video.paused && !lifecycle.isHidden()) playingVideo.current = video;
    };
    const clearPlaying = () => {
      if (playingVideo.current === video) playingVideo.current = null;
    };
    trackPlaying();
    video.addEventListener("playing", trackPlaying);
    video.addEventListener("ended", clearPlaying);
    const unregister = lifecycle.register({
      suspend: () => {
        // Safari can dispatch pause before telling the document it is hidden.
        const wasPlaying = playingVideo.current === video && !video.ended;
        exposedController.pause();
        const revision = playbackRevision.current;
        if (wasPlaying) return () => {
          if (revision === playbackRevision.current && !video.ended) void exposedController.play().catch(() => {});
        };
      },
    });
    return () => {
      unregister?.();
      clearPlaying();
      video.removeEventListener("playing", trackPlaying);
      video.removeEventListener("ended", clearPlaying);
    };
  }, [exposedController, lifecycle, video]);

  useEffect(() => {
    if (playing) void exposedController.play().catch(() => {});
    else exposedController.pause();
  }, [exposedController, playing]);

  useVideoFrameRender(video ?? null, resource?.ready ? resource.texture : null, anchorProps.visible !== false, lifecycle);

  const activeTexture = resource?.ready ? resource.texture : posterTexture;
  const showIcon = showPlaybackIcon && !mediaPlaying && playbackIconTexture !== null;
  const {
    onClick: _onClick,
    onHoverChange: _onHoverChange,
    onDragStart: _onDragStart,
    onPositionChange: _onPositionChange,
    onDragEnd: _onDragEnd,
    onCornersChange: _onCornersChange,
    ariaLabel: _ariaLabel,
    tooltip: _tooltip,
    selected: _selected,
    draggable: _draggable,
    cursor: _cursor,
    ...overlayAnchorProps
  } = anchorProps;

  return (
    <>
      <HotspotMediaPlane {...anchorProps} id={id} height={height} width={width} map={activeTexture} opacity={opacity} chromaKey={chromaKey} />
      {showIcon ? (
        <HotspotMediaPlane
          {...overlayAnchorProps}
          id={`${id}-playback-icon`}
          height={height}
          width={width}
          map={playbackIconTexture}
          interactive={false}
          pointerEvents="none"
          renderOrder={(anchorProps.renderOrder ?? 0) + 2}
        />
      ) : null}
    </>
  );
}
