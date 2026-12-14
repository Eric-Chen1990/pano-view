import { usePlaygroundLanguage } from "../../i18n/language";
import { useState } from "react";
import { SPACE_WALK_MP4, SPACE_WALK_POSTER } from "../../constants";
import {
  ImageHotspot,
  PanoMediaControls,
  PanoSpatialControls,
  VideoHotspot,
  hotspotSurfaceDistance,
  type HotspotMode,
  type PanoMediaController,
  type VideoPlaybackState,
} from "@ericchen1990/pano-view";

export const SCENE_MOVIE_YAW = 145;
export const SCENE_MOVIE_PITCH = 0;
export const SCENE_MOVIE_WIDTH = 28;
export const SCENE_MOVIE_HEIGHT = 16;
/** Degrees from the video's bottom edge to the center of the control bar. */
export const SCENE_MOVIE_CONTROL_GAP = 4;
export const SCENE_MOVIE_FLOATING_DISTANCE = 10;
export const SCENE_MOVIE_POSITION = {
  yaw: SCENE_MOVIE_YAW,
  pitch: SCENE_MOVIE_PITCH,
} as const;

export function sceneMovieControlAnchor(mode?: HotspotMode) {
  return {
    position: {
      yaw: SCENE_MOVIE_YAW,
      pitch: SCENE_MOVIE_PITCH - SCENE_MOVIE_HEIGHT / 2 - SCENE_MOVIE_CONTROL_GAP,
    },
    width: SCENE_MOVIE_WIDTH,
    distance:
      mode === "surface"
        ? hotspotSurfaceDistance(SCENE_MOVIE_WIDTH, SCENE_MOVIE_HEIGHT)
        : SCENE_MOVIE_FLOATING_DISTANCE,
  };
}

export function sceneMovieActionLabel(
  playing: boolean,
  playback: VideoPlaybackState,
) {
  if (playing) return "Pause scene video";
  if (playback === "ended") return "Replay scene video";
  return "Play scene video";
}

export function SceneMovie({
  mode,
  onController,
  showPlayback = false,
}: {
  mode?: HotspotMode;
  onController: (controller: PanoMediaController | null) => void;
  showPlayback?: boolean;
}) {
  const { t } = usePlaygroundLanguage();
  const [playing, setPlaying] = useState(false);
  const [playback, setPlayback] = useState<VideoPlaybackState>("paused");
  const [started, setStarted] = useState(false);
  return (
    <>
      <VideoHotspot
        ref={onController}
        id="scene-movie"
        position={SCENE_MOVIE_POSITION}
        width={SCENE_MOVIE_WIDTH}
        height={SCENE_MOVIE_HEIGHT}
        mode={mode}
        src={SPACE_WALK_MP4}
        poster={showPlayback ? SPACE_WALK_POSTER : undefined}
        preload={showPlayback ? "none" : undefined}
        playing={playing}
        renderOrder={0}
        onPlaybackStateChange={(state) => {
          setPlayback(state);
          setPlaying(state === "playing");
          if (state === "playing") setStarted(true);
        }}
        onClick={() => setPlaying((value) => !value)}
        ariaLabel={t(showPlayback ? sceneMovieActionLabel(playing, playback) : "Play or pause scene video")}
        tooltip={showPlayback && playback === "blocked" ? t("Playback was blocked. Click to try again.") : undefined}
      />
      {showPlayback && !started ? (
        <ImageHotspot
          id="scene-movie-poster"
          src={SPACE_WALK_POSTER}
          position={SCENE_MOVIE_POSITION}
          width={SCENE_MOVIE_WIDTH}
          height={SCENE_MOVIE_HEIGHT}
          mode={mode}
          interactive={false}
          renderOrder={1}
        />
      ) : null}
    </>
  );
}

export function SceneMovieControls({
  controller,
  mode,
}: {
  controller: PanoMediaController | null;
  mode?: HotspotMode;
}) {
  const anchor = sceneMovieControlAnchor(mode);
  return (
    <PanoSpatialControls
      position={anchor.position}
      width={anchor.width}
      distance={anchor.distance}
    >
      <PanoMediaControls controller={controller} />
    </PanoSpatialControls>
  );
}
