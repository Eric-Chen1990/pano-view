# BackgroundAudio

`BackgroundAudio` plays background music or ambience for the viewer. It is not
a hotspot: there is no spherical position, no marker, and volume does not
follow the camera. Render it as a child of `PanoViewer`, **alongside** `Scenes`,
`Sphere`, or `Tile`. Do not put it in `Scenes`' `renderHotspots` — hotspots
unmount during scene transitions and would stop the audio.

When `playing` is provided, the host controls playback. Otherwise the component
uses internal state initialized by `defaultPlaying` (default `false`). `loop`
defaults to `true`. If the browser blocks autoplay, `onPlaybackStateChange`
receives `"blocked"`. The component retries `play()` after the next click or
keypress while playback is still requested.

Pick one of the two patterns.

**One track for every scene** — pass `src` only; omit `sources`. Scene changes
do not restart the audio.

```tsx
import { BackgroundAudio, PanoViewer, Scenes } from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <BackgroundAudio src="/bgm/tour.mp3" playing={isBgmPlaying} />
  <Scenes scenes={scenes} activeSceneId={activeSceneId} />
</PanoViewer>;
```

**A different track per scene** — pass `sources` (keys are `Scene.id`) and the
current `sceneId`. Omitting `sceneId` throws. When the file changes, playback
crossfades over `fadeMs` (default 400 ms; `0` is a hard cut). Only the current
track and one outgoing track can overlap. When two scenes point at the same
file, playback continues without restarting.

```tsx
<PanoViewer style={{ height: 560 }}>
  <BackgroundAudio
    sources={{
      lobby: "/bgm/lobby.mp3",
      terrace: "/bgm/terrace.mp3",
    }}
    sceneId={activeSceneId}
    playing={isBgmPlaying}
  />
  <Scenes scenes={scenes} activeSceneId={activeSceneId} />
</PanoViewer>;
```

Optional: also pass `src` as the default for scenes missing from `sources`. To
silence a scene, set that id to `""` (this overrides `src`; it does not fall
back to the default track).

```tsx
<BackgroundAudio
  src="/bgm/default.mp3"
  sources={{ lobby: "/bgm/courtyard.mp3", terrace: "" }}
  sceneId={activeSceneId}
  playing={isBgmPlaying}
/>;
```

In that example, `lobby` plays the courtyard clip, `terrace` is silent, and
every other scene plays `default.mp3`.

For a sound attached to a point in the panorama that pans with the view, use
`AudioHotspot`, not `BackgroundAudio`.

## Props

- `src` / `sources` — `src` is the shared track, or the fallback when a scene is missing from `sources`. Either value may be a string or a string array (Howler multi-format fallback). `sources` keys are `Scene.id` values.
- `sceneId` — required when `sources` is set; omitting it throws.
- `playing` / `defaultPlaying` — controlled playback, or uncontrolled initial value (default `false`).
- `loop` — default `true`.
- `muted` — default `false`.
- `volume` — default `1`, range 0–1.
- `pauseWhenHidden` — default `true`. Pauses while the page is hidden and resumes the current track if it was playing and playback is still enabled.
- `fadeMs` — crossfade milliseconds when the resolved track changes, default `400`; `0` is a hard cut.
- `crossOrigin` — `""` | `"anonymous"` | `"use-credentials"`; omit to leave unset.
- `onPlaybackStateChange` — `"playing" | "paused" | "ended" | "blocked"`.
- `onPlaybackError` — `play()` and other playback failures.
- `onEnded` — when the track finishes; uncontrolled mode also sets internal playing to `false`.
- `onError` — resource load failure, `{ error }` (distinct from `onPlaybackError`).
