# SequenceHotspot

`SequenceHotspot` animates a sprite sheet: one image containing equally sized
frames in a vertical or horizontal strip. This matches the common krpano
animated-hotspot format. Give `width` and `height` the aspect ratio of a single
frame, rather than the full strip. `playing` is controlled by the host; `fps`
defaults to `12`, `loop` to `true`, and `frameDirection` to `"vertical"`.
Omitted size defaults to `12×8`.

```tsx
import { SequenceHotspot } from "@ericchen1990/pano-view";

<SequenceHotspot
  id="pulse"
  ariaLabel="Play marker sequence"
  position={{ yaw: -42, pitch: -7 }}
  width={8}
  height={8}
  src="/hotspots/pulse-strip.png"
  frameCount={20}
  frameDirection="vertical"
  fps={12}
  loop
  playing={isPulsePlaying}
  onEnded={() => setPulsePlaying(false)}
  onError={({ error }) => console.error(error)}
/>;
```

Sequence loading uses `onLoadProgress` (`{ id, total, loaded, failed }`) and
`onError` (`{ id, src, error }`). Also available: `onFrameChange`
(`{ id, index, src }`) and `onPlaybackStateChange`
(`"playing" | "paused" | "ended"`, no `"blocked"`). The component does not
change `playing` by itself: update that prop in response to your UI, click
handler, `onEnded`, or playback error.
