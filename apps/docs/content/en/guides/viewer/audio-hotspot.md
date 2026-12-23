# AudioHotspot

`AudioHotspot` plays a directional sound at a spherical position. Stereo
panning follows the camera look direction. In stereo mode the default
`range={360}` keeps the volume steady as you turn. Use a smaller `range`
such as `90` to fade to silence at that look-away angle.

Playback uses Web Audio via Howler.js (bundled; hosts do not install
`howler`). The file must decode before playback starts; MP3 is a suitable
format. `src` may be a string or an array of fallback URLs. The component uses Web Audio rather than HTML5
streaming to retain stereo panning.

For extensionless sources such as `blob:` URLs, pass `format="mp3"` (or an array of container hints in source order). The optional `format` field is also supported by audio definitions in `project.json`.

`playing` is controlled like `VideoHotspot`. `loop` defaults to `false`,
`muted` to `false`, `volume` to `1`, and `pauseWhenHidden` to `true`. It
resumes on return only if it was playing when the tab was hidden and `playing`
is still true. A first user
gesture unlocks audio; if autoplay is blocked, the hotspot reports
`"blocked"` and retries `play()` after the next pointer or key event while
`playing` remains true.

The default marker switches between a built-in **stopped** icon (speaker)
and a **playing** icon (speaker plus sound waves). Pass `icon`
for a custom stopped image and `playingIcon` for a custom playing image.
If only `icon` is set, it is used for both states. `marker={false}` hides
the visual for an invisible positional source. For a
non-spatial tour or per-scene soundtrack, use [`BackgroundAudio`](#backgroundaudio).

```tsx
import { AudioHotspot } from "@ericchen1990/pano-view";

<AudioHotspot
  id="fountain"
  ariaLabel="Fountain"
  position={{ yaw: -30, pitch: -8 }}
  src="/hotspots/fountain.mp3"
  playing={isFountainPlaying}
  loop
  volume={0.8}
  range={90}
  onClick={() => setFountainPlaying((playing) => !playing)}
  onEnded={() => setFountainPlaying(false)}
  onPlaybackStateChange={(state) => console.log(state)}
  onPlaybackError={(error) => console.error(error)}
/>;
```

Like the other media hotspots, `AudioHotspot` does not change `playing` by
itself. Omitted marker size defaults to `8×8`. `crossOrigin` is also accepted;
load failures go to `onError({ id, error })`, distinct from `onPlaybackError`.

## Directional 3D Sound

Set `spatialAudio` on an `AudioHotspot` to place the sound in 3D using HRTF.
Use headphones to listen for changes in direction as you look around. In
WebXR, a headset with positional tracking also changes the sound's direction
and loudness as you move. The panorama image stays centered.

Each source uses its hotspot's yaw and pitch. Set `soundDistance={3}` to place
it three meters from the panorama center (the default). This is separate
from the visual marker's `distance`. With the default `range={360}`, the
source stays audible as you turn away and fades smoothly to 12 dB below its
front-facing level directly behind you. Set `range` to an angle of 180° or
less to fade to silence at that angle. Mono clips work well for individual
sound sources.
Give each hotspot its own `playing` state so visitors can start or pause that
source independently.

The optional fields also work in an audio hotspot in `project.json`
(`"spatialAudio": true, "soundDistance": 3`) and in the tour editor.
Omitting `spatialAudio` keeps the original stereo behaviour. Playback falls
back to stereo panning if HRTF is unavailable, or ordinary audio if Web Audio
is unavailable. Try the [Directional 3D Sound example](https://pano-view-playground.vercel.app/directional-3d-sound).
