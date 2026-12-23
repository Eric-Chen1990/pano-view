# VideoHotspot

Pass `corners` to `VideoHotspot` or `ImageHotspot` to pin the source top-left, top-right, bottom-right, and bottom-left to four panorama yaw/pitch positions in degrees. The anchors must form a clockwise convex quadrilateral. The texture follows those positions as the view pans and zooms. In this mode, `position`, dimensions, placement, and `rotation` describe the rectangle used when `corners` is omitted. Use `rotateHotspotCorners(corners, degrees)` to rotate all four anchors clockwise around the center. With `draggable`, apply the `corners` supplied by `onCornersChange` to move the entire hotspot. `getHotspotCorners(id)` on the viewer handle reads the displayed corners of a mounted rectangular image or video hotspot.

`VideoHotspot` uses an `HTMLVideoElement` and `VideoTexture`. Its `playing`
prop is likewise controlled: initialize it to `false` for manual playback, then toggle it from your click handler or application state. On source change or unmount, the element is paused and its texture is
released. `playsInline` defaults to `true` and uses the same inline-playback
attributes as `PanoVideo`. The element is mounted inside the viewer, hidden,
so mobile browsers keep it in the page. `muted` defaults to `false`, `loop` to
`false`, `preload` to `"metadata"` (also `"none"` | `"auto"`), and `volume` to
`1` (0–1). Omitted size defaults to `16×9`. Cross-origin media may set
`crossOrigin` (`""` | `"anonymous"` | `"use-credentials"`).
`showPlaybackIcon` defaults to `true` and draws a centered play icon while the
video is paused. Playing video hides the icon. Pass `showPlaybackIcon={false}`
to keep the frame unobstructed. Project video hotspots accept the same field.

```tsx
import { VideoHotspot } from "@ericchen1990/pano-view";

<VideoHotspot
  id="clip"
  ariaLabel="Play room video"
  position={{ yaw: 48, pitch: 6 }}
  width={18}
  height={10.125}
  mode="surface"
  src="/hotspots/room.webm"
  poster="/hotspots/room-poster.webp"
  playing={isClipPlaying}
  volume={0.8}
  onClick={() => setClipPlaying((playing) => !playing)}
  onEnded={() => setClipPlaying(false)}
  onPlaybackStateChange={(state) => console.log(state)}
  onPlaybackError={(error) => console.error(error)}
/>;
```

Loading or entering VR does not start playback. Readiness events and seeking preserve controller-set mute and volume; changing the corresponding props or source applies the new settings. Pass `muted` explicitly when you want silent playback. Browsers can reject unmuted or otherwise non-gesture playback. In that case
`onPlaybackStateChange` receives `"blocked"` and `onPlaybackError` receives
the browser error; retain control of `playing` in the host and offer an
explicit user action.

Video reports media and poster failures through `onError`, including
`source: "poster" | "video"`. Like `SequenceHotspot`, it does not change
`playing` by itself. This keeps source changes, unmounts, and React StrictMode
lifecycles deterministic.

## Chroma key

Set `chromaKey={{ color: "#00B140", threshold: 0.12, smoothing: 0.08 }}` on an image or video hotspot to make the selected background color transparent. The same `chromaKey` object is available on image and video definitions in project schema v1. The color is a six-digit sRGB HEX value. Threshold and smoothing range from 0 to 1 and default to 0.12 and 0.08. Threshold controls the range made transparent. Smoothing controls the width of the transition, with 0 giving a hard edge.

The effect runs in WebGL and WebGPU on rectangular and four-corner hotspots, including video posters. Image and poster hit testing follows the visible pixels. Playing video uses rectangular hit testing. The optional `ChromaKeyColorSampler` in `@ericchen1990/pano-view/ui` accepts `src`, `kind`, optional `crossOrigin`, and `onPick(color)`. Remote media must allow cross-origin texture access and pixel sampling. Try the controls in the [Playground](https://pano-view-playground.vercel.app/chroma-key).
