# PanoVideo

`PanoVideo` maps a 2:1 equirectangular video onto the same inward sphere as
`Sphere`. Pass one `src`, or `variants` with multiple files per quality so the
browser can pick mp4 / webm and the control bar can switch resolution. Changing
quality keeps the current time and play/pause state.

When the page is hidden, the viewer pauses panorama video, video hotspots, and
its built-in popup media. When the page is visible again, it tries to resume
only media that was playing before it hid and still belongs to the viewer.
Browser playback restrictions may require another interaction. A scene change
releases the previous scene's media when it leaves the viewer. Closing or
unmounting the viewer also releases its background tracks.

A default playback bar is mounted on the viewer overlay: play/pause, seek, time,
volume, speed, resolution, captions, VR, and fullscreen. The VR button appears
when the viewer mounts `WebVR` and a VR mode is available. Volume is a hover (or tap)
vertical slider when the browser allows `HTMLMediaElement.volume`; iOS Safari
only exposes mute. The speed menu lists rates the current element accepts. The
captions menu also includes a settings panel for subtitle font size and
background opacity. When the viewer is narrow, speed, quality, and captions
move into a More menu.
Pass `controls={false}` to hide the bar or an options object to configure its
appearance and buttons. All buttons are enabled by default where supported. Set
any of `play`, `volume`, `playbackRate`, `quality`, `captions`, `vr`, or
`fullscreen` to `false` under `controls.buttons` to hide it, including its entry
in More. For example, `controls={{ buttons: { vr: false, fullscreen: false } }}`
hides both presentation buttons.
Render `PanoVideoControls` as a `PanoViewer` child to replace the default instance.

With `WebVR` mounted, press a controller grip to open or close the immersive playback bar.
In gaze mode, quickly look down to open the bar and look up to close it. The bar holds
its pose in the scene while open. Use the trigger or gaze dwell to play, pause, replay,
seek, mute, toggle captions, or choose a caption track. Captions float below the center
of the view, follow head movement, and are controlled independently through `captions`.

By default, VR inherits the screen-mode playback bar and caption settings.
Override either feature with `vr={{ controls: false }}` or
`vr={{ captions: false }}`. Set a field to `true` to enable that feature in VR
even when it is disabled in screen mode. Both modes share the selected caption
track.

Captions use WebVTT `tracks`. The video element is mounted inside the viewer as a
transparent 1×1-pixel node; cue text is rendered in a screen-space overlay. `captions={false}` hides the overlay and the language
menu; an object merges with the default appearance (`color`, `background`,
`fontSize`, `fontFamily`, `textShadow`, `padding`, `borderRadius`, `maxWidth`,
`bottom`). Those values act as the initial caption appearance; viewers can still
adjust subtitle size and background from the default control-bar menu at
runtime.

```tsx
"use client";

import { PanoViewer, PanoVideo } from "@ericchen1990/pano-view";

export function VideoExample() {
  return (
    <PanoViewer style={{ width: "100%", height: 560 }}>
      <PanoVideo
        defaultVariantId="1024"
        variants={[
          {
            id: "1024",
            label: "1024p",
            poster: "/video/1024-poster.jpg",
            sources: [
              { src: "/video/1024.mp4", type: "video/mp4" },
              { src: "/video/1024.webm", type: "video/webm" },
            ],
          },
          {
            id: "1920",
            label: "1920p",
            poster: "/video/1920-poster.jpg",
            sources: [
              { src: "/video/1920.mp4", type: "video/mp4" },
              { src: "/video/1920.webm", type: "video/webm" },
            ],
          },
        ]}
        tracks={[
          { src: "/video/en.vtt", srcLang: "en", label: "English", default: true },
          { src: "/video/zh.vtt", srcLang: "zh", label: "中文" },
        ]}
        captions={{ fontSize: 16, color: "#fff" }}
        muted
      />
    </PanoViewer>
  );
}
```

`muted` defaults to `true` for better autoplay compatibility; playback
remains subject to browser policy. `playsInline` also defaults to true and writes `playsinline`,
`webkit-playsinline`, and the X5 `h5-page` attributes, to request playback
within the page on iPhone Safari and in WeChat, QQ, and UC. Actual behavior
depends on the browser and its version. Picture-in-picture and
remote playback stay disabled so the element can keep feeding the sphere
texture. The element is mounted inside the viewer at 1×1px. Unmuted playback
may require a user gesture; `onPlaybackStateChange` receives `"blocked"` when `play()` is
rejected. Remote videos and VTT files that are not same-origin should set
`crossOrigin` (usually `"anonymous"`). For mobile delivery, provide an H.264 +
AAC MP4 fallback, poster, CORS, and Range support.

## Props

- `src` — video file or HLS playlist; mutually exclusive with `variants`.
- `poster` — cover image. Variants may also set `variants[].poster`.
- `variants` / `defaultVariantId` — multi-quality list; missing `defaultVariantId` falls back to the first item. Switching keeps current time and play/pause.
- `autoQuality` — starts in Auto for aligned MP4 or WebM variants with `width` and `height`. Automatic quality starts with the lowest eligible variant and uses `2048 × 1080` as the standard phone and tablet limit. A higher variant can declare `decoding: { bitrate, framerate }` with a codec-qualified source type so capable mobile and WebXR devices can try it after decoder and playback checks. Select a resolution to lock it, or call `controller.setAutoQuality?.()` to return to Auto.
- `fallbackVariantId` — optionally try this variant once when the active source fails with a decoding, format support, or texture size error. Restores playback position and state where possible.
- `tracks` — WebVTT tracks. Each may include `src`, `srcLang`, `label`, `default`, `id` (defaults to `srcLang`), and `kind` (`"subtitles"` or `"captions"`, default `"subtitles"`).
- `captions` — `true` / omit shows the default overlay; `false` hides the overlay and language menu; an object merges with defaults. Defaults: `color` `#ffffff`, `background` `rgba(0, 0, 0, 0.55)`, `fontSize` `16`, `fontFamily` Inter / system-ui, `fontWeight` `500`, `textShadow` `0 1px 2px rgba(0, 0, 0, 0.8)`, `padding` `"6px 10px"`, `borderRadius` `6`, `maxWidth` `"min(90%, max(80%, 28em), 48em)"`, `bottom` `72`, `lineHeight` `1.35`. The on-screen overlay keeps authored WebVTT line breaks and wraps longer lines to the available width using the selected track's language.
- `controls` — `true` or omitted mounts the default bar. `false` hides it. A `PanoVideoControlsOptions` object accepts `buttons` and the appearance keys `background` (default `rgba(16, 16, 16, 0.88)`), `color` (`#f4f4f4`), `accent` (`#75cbd3`), `borderRadius` (`8`), `fontSize` (`12`), `fontFamily` (`Inter, ui-sans-serif, system-ui, sans-serif`), and `padding` (`"8px 10px"`).
- `clickToTogglePlayback` — Defaults to `true`. Click or tap the panorama to play or pause in screen mode, including fullscreen. Set `false` to disable this gesture. Call `nativeEvent.preventDefault()` in a panorama click callback to cancel the toggle for that click.
- `showCenterPlayButton` — Defaults to `true`. Shows a translucent play button at the center while playback is paused, blocked, or ended in screen mode. Set `false` to hide it. This button and `clickToTogglePlayback` are configured independently of `controls`.
- `yawOffset` — horizontal offset in degrees, default `0`.
- `loop` — default `false`.
- `muted` — default `true`.
- `volume` — default `1`, range 0–1.
- `autoPlay` — default `false`. When `true`, counts as media-activation intent.
- `playsInline` — default `true`.
- `preload` — `"none"` | `"metadata"` | `"auto"`, default `"metadata"`.
- `crossOrigin` — `""` | `"anonymous"` | `"use-credentials"`; native HLS defaults to anonymous.
- `playbackRates` — speed menu list, default `[0.5, 1, 1.25, 1.5, 2]`.
- `visible` — default `true`; `false` preloads without drawing.
- `onLoad` — when the video becomes playable.
- `onError` — `{ source: "poster" | "video" | "track", error }`.
- `onPlaybackStateChange` — `"playing" | "paused" | "ended" | "blocked"`.
- `onEnded` — when playback reaches the end without looping.
- `onVariantChange` / `onTrackChange` — current variant id, or current track id (`null` when none).

## HLS playback

Pass a multivariant HLS playlist to enable the quality menu and automatic bitrate selection.

```tsx
<PanoVideo src="/360/tour/master.m3u8" crossOrigin="anonymous" />
```

PanoVideo loads hls.js on demand where supported and uses native HLS otherwise. Both paths display the resolution reported by the video while in Auto. An HLS URL without a `.m3u8` extension can use `type: "application/vnd.apple.mpegurl"` in `variants[].sources`. Cross-origin playlists, segments, and keys need CORS headers. Native HLS uses anonymous CORS by default.

Both engines support audio inside the video segments, separate audio declared by `EXT-X-MEDIA:TYPE=AUDIO`, and silent video. Associate independent audio and video URLs in a multivariant playlist. For native manual selection of variants with separate audio or other master-level dependencies, supply independently playable single-variant master URLs via `variants`. Include the original multivariant playlist as an explicit Auto variant when offering both choices through `variants`.

For native manual switches, use aligned on-demand renditions. The current video keeps playing while the requested rendition buffers. A browser may require a second tap for audible playback, and an unready rendition can time out. Custom controls can read `getSnapshot().hlsQuality` and `qualitySwitch`, call `setHlsLevel?.(index)` to lock a discovered quality, or call `setHlsLevel?.("auto")` to resume adaptation. Use `setVariantId` for explicitly configured variants.
