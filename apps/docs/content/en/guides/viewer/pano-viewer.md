# PanoViewer

## Translating built-in controls

Wrap the viewer with `PanoUiTranslationProvider` from `@ericchen1990/pano-view` to translate built-in control labels. Pass a `translate(message)` function that accepts the default English text and returns the localized label. Return the original message for entries without a translation. Keep placeholders such as `{viewer}` in the translated text. For control components that accept custom labels or a `translate` prop, pass those values directly.


## Rendering backend

`PanoViewer` defaults to `renderer="auto"`. It uses native WebGPU when available
and switches to WebGL if initialization fails or the GPU device is lost. Native
WebGPU supports filters (including clarity), `PanoCompare`, all `Scenes` transition
presets, and the mobile and desktop simulated stereo modes.

Immersive VR uses WebGPU when the browser exposes `XRGPUBinding` and can start a
session with the `webgpu` feature. Otherwise it uses WebGL. If the browser
rejects the `webgpu` feature as unsupported or native binding fails, the viewer
switches to WebGL and reports through `onDenied` that Enter VR can be tried again. The renderer stays on WebGL for
that viewer mount. A switch recreates the canvas. The viewer keeps the current scene, view, and the playback position of the panorama video, background audio, and audio or video hotspots. If the browser blocks automatic playback, the existing play control remains available. An in-place WebGL context restore keeps the current scene from jumping back to its initial view. A lost WebGPU device stays on WebGL for the rest of that mount.

In an immersive WebGPU session, `Scenes` switches as soon as the destination
scene can draw and reports `preset: "none"`. Three.js r185 disables XR MSAA and
multiview and does not apply the XR framebuffer oversampling setting to its
native WebGPU projection layer. Immersive WebGL sessions keep the configured
`Scenes` transition presets and capture per-eye snapshots. For custom GLSL or
integrations that call WebGL-specific APIs, set `renderer="webgl"`. The WebGPU
path disables frame-wide tone mapping to preserve panorama colors.

```tsx
const viewer = usePanoViewer();

<PanoViewer ref={viewer.ref} renderer="auto" style={{ height: 480 }}>
  <Sphere src="/panorama.webp" previewUrl="/preview.webp" />
</PanoViewer>;

// Read from an event handler or a readiness callback.
const backend = viewer.getRendererBackend(); // "webgpu", "webgl", or null
```

`getRendererBackend()` is also available on `PanoViewerHandle`. It returns the
active renderer's backend and returns `null` while no canvas renderer is ready.

`PanoViewer` owns the canvas, perspective camera, and controls. Give its container an explicit size and place one panorama source inside it.

Angles in the public API are measured in degrees. Positive yaw looks right and positive pitch looks up.

```tsx
import "@ericchen1990/pano-view/styles.css";
import {
  PanoViewer,
  Sphere,
  AutoRotate,
  usePanoViewer,
} from "@ericchen1990/pano-view";

export function ControlledExample() {
  const viewer = usePanoViewer();

  return (
    <>
      <button onClick={() => viewer.setView({ yaw: 90, fov: 55 })}>
        Look right
      </button>
      <button onClick={() => void viewer.lookTo({ yaw: -45, pitch: 8 })}>
        Animate left
      </button>
      <PanoViewer
        ref={viewer.ref}
        controls={{
          inertia: true,
          rotateDamping: 14,
          zoomDamping: 16,
        }}
        initialView={{ yaw: 0, pitch: 0, fov: 75 }}
        minFov={30}
        maxFov={100}
        onViewChange={(view) => console.log(view)}
        style={{ height: 560 }}
      >
        <AutoRotate enabled speed={18} acceleration={18} startDelay={1_000} />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

The handle exposes view, fullscreen, scene, VR, video, and background-audio controls so custom UIs can drive the viewer from a single ref:

**View** — `getView`, `setView`, `reset`, `lookTo`, `moveTo`, `zoomTo`, `lookToHotspot`.

`setView` and `reset` remain immediate. The navigation methods return a Promise
with `{ status: "completed" | "cancelled" | "not-found" }`; each new navigation
or user interaction cancels the previous one. When `duration` is omitted, the
runtime picks a duration from angular distance and FOV so narrow zooms do not
rush past; pass an explicit `duration` (including `0`) to override. The default
profile starts from rest, cruises at `speed`, then decelerates to a stop. The
ramps themselves ease in and out, and the path takes the shortest yaw. `speed` defaults to `0.8` viewport heights per second. `acceleration` defaults to `1.2` and `deceleration`
to `0.8` (viewport heights per second squared); `0` skips that ramp. Pass
`easing: "linear"` or `"easeInOutCubic"` to bypass the profile. `lookTo` and
`lookToHotspot` preserve the current FOV unless `fov` is provided. Per-call
`speed` is peak viewport heights per second; `flyOut` temporarily widens FOV
mid-path on long
narrow turns, capped at about 1.3x edge stretch over the wider endpoint and a
120° horizontal FOV so the view does not distort. With `prefers-reduced-motion: reduce`, omitted durations jump.

```tsx
const result = await viewer.lookToHotspot("visitor-guide", { fov: 55, speed: 1.2 });

if (result.status === "not-found") {
  // The hotspot is not mounted in this PanoViewer.
}

await viewer.moveTo({ yaw: 170, pitch: 0 }, { shortestPath: false, flyOut: true });
await viewer.zoomTo(48, { duration: 400, easing: "linear" });
```

Every mounted hotspot type can be targeted, including polygons and polylines,
which use their spherical center. Hotspot ids must be unique within a viewer.

**Fullscreen** — `enterFullscreen`, `exitFullscreen`, `toggleFullscreen`, `isFullscreen`.

**Scenes** (requires `<Scenes />`) — `setScene(id)`, `nextScene`, `previousScene`, `getActiveSceneId`, `getSceneIds`, `isSceneTransitioning`. `Scenes` accepts `defaultActiveSceneId` (uncontrolled) or `activeSceneId` (controlled). In controlled mode imperative calls invoke `onActiveSceneIdChange`.

**WebVR** (requires `<WebVR />`) — `enterVR`, `exitVR`, `toggleVR`, `isVRAvailable`, `isVREnabled`, `getVRMode`, `getVRState`, `subscribeVR`, `requestVRPermission`. Use `subscribeVR` with `useSyncExternalStore` for reactive Enter / Exit buttons; the built-in chrome no longer renders an Enter VR control.

**Video** (requires `<PanoVideo />`) — `getVideo` returns the `PanoVideoController`, `subscribeVideo` subscribes to video controller and playback-state changes, plus convenience aliases `playVideo`, `pauseVideo`, `toggleVideo`, `seekVideo`, `setVideoVolume`, `setVideoMuted`, `toggleVideoMuted`.

**Background Audio** (requires `<BackgroundAudio />`) — `getBackgroundAudio` returns the `BackgroundAudioController`, `subscribeBackgroundAudio` subscribes to background-audio controller and playback-state changes, plus convenience aliases `playBackgroundAudio`, `pauseBackgroundAudio`, `toggleBackgroundAudio`, `setBackgroundAudioVolume`, `setBackgroundAudioMuted`, `toggleBackgroundAudioMuted`. `BackgroundAudio` accepts `playing` (controlled) or `defaultPlaying` (uncontrolled).

## Props

- `initialView` — when omitted, yaw `0`, pitch `0`, fov `75`. Partial objects fill the rest from those defaults.
- `littlePlanetIntro` — optional first-scene camera animation, disabled by default. See [Little Planet Intro](#little-planet-intro).
- `navigation` — defaults for imperative `lookTo` / `moveTo` / `zoomTo` / `lookToHotspot` when a call omits `duration`: `speed` (peak viewport heights per second, default `0.8`), `acceleration` / `deceleration` (viewport heights per second squared, default `1.2` / `0.8`), `minDuration` / `maxDuration` (default `300` / `5000` ms), `easing`, and `flyOut` (default `false`). Per-call options override these.
- `minFov` / `maxFov` — default `30` / `100`. Used as FOV bounds when `viewLimits.fov` is not set.
- `viewLimits` — camera-center yaw / pitch / fov ranges; scene-level limits override matching axes. See [Camera-center limits](#camera-center-limits).
- `resizeFov` — which field of view stays stable when the container aspect ratio changes. Defaults to `"vertical"`, which keeps the vertical FOV. `"horizontal"` keeps the left-right span. `"long-edge"` keeps the longer container side, which suits orientation changes. `initialView.fov`, `getView()`, navigation, events, and FOV limits still use vertical degrees. This applies only to ordinary perspective projection; VR, architectural projection, and fisheye keep the existing vertical FOV.
- `dpr` — Canvas pixel ratio. When omitted, a regular panorama uses the display density and drawing buffer area to choose an idle target up to 3. Slow frames during sustained camera motion can trigger a trial reduction of 0.25. The viewer keeps it only if frame pacing improves and restores the target when motion settles. An explicit number or range disables performance adaptation. VR uses the configured ratio. Drawing buffer resolution and the texture budget both affect tile detail.  For drawing buffers at least as large as 4K, a sustained pointer drag can try finer steps below 1 when the ordinary motion floor is reached. Automatic rotation preserves the idle target.
- `frameloop` — `"always"` (default) or `"demand"`. See [Choosing a frame loop](#choosing-a-frame-loop).
- `controls` — `false` disables all user input. An object configures shared options and `mouse` / `touch` / `keyboard` channels; see [Mouse, touch, and keyboard controls](#mouse-touch-and-keyboard-controls). Shared defaults: `enabled` `true`, `inertia` `true`, `invert` `false`, `bouncingLimits` `false`, `frictionStop` `0.01`, `rotateSpeed` `0.35`, `zoomSpeed` `0.08`, `rotateDamping` / `zoomDamping` `14` / `16`. Omit `fovSpeed` for no extra cap: mouse wheel clamps each requested FOV step to `±fovSpeed`; keyboard zoom compares degrees-per-second × frame time against `fovSpeed`.
- `cursors` — `true` / omit uses grab / grabbing / pointer / move; `false` leaves the canvas cursor unchanged; an object overrides those four states.
- `contextMenu` — `true` / omit mounts Reset view + Fullscreen; `false` skips the default menu; an object can change appearance or `items` / `prepend` / `append`. See [PanoContextMenu](#panocontextmenu).
- `mediaActivation` — enabled by default when a mounted child intends to play; `false` disables automatic activation.
- `renderOverlay` — optional callback-style DOM UI outside the Three.js tree and inside fullscreen; the callback receives `portalContainer`, `size`, `visibleRect`, and `isFullscreen`. Prefer `<PanoOverlay>` as a child.
- `onViewChange` — `{ yaw, pitch, fov }` in degrees.
- `onPanoramaClick` / `onPanoramaDoubleClick` / `onPanoramaPointerMove` — panorama pointer events with `position` (yaw / pitch), `nativeEvent`, `button`, `buttons`, `clientX`, `clientY`, and optional `pointerId`.
- `onPanoramaDrop` — reports `{ position, nativeEvent }` for a drop on the panorama canvas. Call `preventDefault()` in `onDragOver` for the drag types you accept. The native event exposes `dataTransfer`.
- Other standard `div` props (`className`, `style`, `id`, …) are accepted; conflicting `onChange` and `contextMenu` are omitted from the type.

## Choosing a frame loop

Choose based on what the canvas needs to draw while the visitor is idle. `frameloop` is a `PanoViewer` prop, so the same setting applies across the scenes it displays.

| Playground option | When to choose it |
| --- | --- |
| **Always render** (`frameloop="always"`, default) | Choose it when the canvas is expected to keep changing without user input, such as a 360° video on a loop, continuous auto-rotation, or a custom Three.js animation. The viewer keeps rendering every display frame, including during idle periods. Keep the default for mixed-content tours if you are unsure how every animation requests frames. |
| **On demand** (`frameloop="demand"`) | Choose it for mostly still content, such as a photo panorama or a tiled tour with static hotspots. The viewer can stop drawing after the motion settles and resume for built-in controls, camera moves, or scene transitions. Long idle periods are where this mode can reduce rendering work and power use. |

In demand mode, visible panorama video requests a draw when the browser presents a new video frame. Browsers without video frame callbacks keep drawing during playback. Continuous effects such as `AutoRotate` and `PanoWeather` can still request frames independently. An imperative camera, material, or object change in custom React Three Fiber code needs to request a frame with `invalidate()` when the canvas is idle, and keep requesting frames while an animation runs. A `useFrame` callback alone waits for a frame that is already scheduled. If a custom animation freezes until you drag, keep `"always"` or update the animation to request frames.

The viewer uses `"always"` while WebVR / XR, Spatial UI, or Compare is active, even if you pass `"demand"`.

## Little Planet Intro

Pass `littlePlanetIntro` to enable the default animation or pass a
`PanoLittlePlanetIntroOptions` object to set individual values.

```tsx
<PanoViewer littlePlanetIntro={{ duration: 2200, yawRotation: -120, planetScale: 1.25 }}>
  <Sphere src="/panorama.webp" previewUrl="/preview.webp" />
</PanoViewer>
```

| Option | Default | Meaning |
| --- | --- | --- |
| `holdDuration` | `500` | Time to hold the opening view, in milliseconds |
| `duration` | `3000` | Transition time in milliseconds. Use `0` to cut to perspective after the hold |
| `easing` | `"easeOutQuad"` | Also accepts `"easeInOutCubic"` and `"linear"` |
| `yawRotation` | `180` | Signed travel in degrees, from −360 to 360. Positive values turn in the direction of increasing yaw |
| `startPitch` | `-90` | Opening pitch in degrees, from −90 (down) to 90 (up) |
| `planetScale` | `1` | Opening size multiplier, from 0.5 to 2 |

The intro plays once per viewer mount. It begins when a complete image, 360°
preview, or a complete base layer is drawable and ends at the scene's configured
perspective view. It works with `Sphere`, `Tile`, and `SphereTile`, directly or in
`Scenes` and `ProjectScenes`, on WebGPU and WebGL. With `PanoCompare`, both sides
animate together once the first pair is ready. The intro waits briefly for the
full images or complete base tile layers and can start from the available
previews if detail is slow to load. The viewer ignores camera input during the
intro and restores camera control when the animation ends. Camera navigation
methods return `cancelled` during the intro, and `setView` and `reset` leave the
view alone while it plays. Reduced-motion preferences, video, and VR use the
regular view. Remount the viewer to replay.

## Mobile media activation

By default, when a child has an initial playback intent (`PanoVideo autoPlay`, an active `BackgroundAudio`, `VideoHotspot`, or `AudioHotspot`), the viewer silently unlocks audible playback on the first user gesture when the browser requires one, or immediately when autoplay policy already allows it. Muted video can still preview inline. The same gesture resumes Web Audio and gives the host the final choice of which media becomes audible, so video, music, and positional sound never all start by assumption. Pass `mediaActivation={false}` to retain the 2.x no-automatic-activation behavior.

```tsx
<PanoViewer
  mediaActivation={{
    onActivate: (media) => {
      // Do not await: start audible media in this gesture's synchronous stack.
      void media.playVideo({ unmute: true });
    },
  }}
  style={{ height: "min(560px, 68dvh)" }}
>
  <PanoVideo autoPlay src="/tour.mp4" />
</PanoViewer>
```

The `media` argument provides `resumeAudio()`, `playVideo({ unmute })`, and `playBackgroundAudio()`. Controlled background audio remains host-owned: update its `playing` state from this callback. `viewer.activateMedia()` lets a custom control reuse the same path.

Methods that depend on an unmounted child component (e.g. `enterVR` without `<WebVR />`) perform no action and return `false`, `undefined`, `null`, or a corresponding Promise, depending on the method.

## Fullscreen

```tsx
import { PanoViewer, Sphere, usePanoViewer } from "@ericchen1990/pano-view";

function FullscreenExample() {
  const viewer = usePanoViewer();

  return (
    <>
      <button onClick={() => void viewer.enterFullscreen()}>Enter fullscreen</button>
      <button onClick={() => void viewer.exitFullscreen()}>Exit fullscreen</button>
      <button onClick={() => console.log(viewer.isFullscreen())}>Is fullscreen?</button>
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

On iPhone browsers without element fullscreen, `enterFullscreen()` covers the visual viewport and allows a landscape swipe to collapse the browser bars. MobileVR also uses this fallback on mobile browsers if native fullscreen is unavailable or denied. On a top-level iPhone page, the VR fallback temporarily sets `viewport-fit=cover` so the panorama can extend to both screen edges. In a top-level page, swipe up when prompted. If the browser keeps its bars visible, select **Continue viewing** to use the panorama gestures. The browser controls its own bars, and embedded viewers cannot scroll their host page. Host pages can set the following viewport for edge-to-edge layout outside VR:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

## Screenshots

Call `captureScreenshot(options?)` on a `PanoViewerHandle` or the object returned by
`usePanoViewer()`. It captures the current perspective view and returns a
`Promise<Blob>`. The host can preview the image, download it under a custom
filename, or pass the blob to another workflow.

| Option | Default | Behavior |
| --- | --- | --- |
| `mode` | `"panorama"` | Captures the panorama, including filters and scene effects. `"hotspots"` adds visible hotspot bodies, titles and tooltips. `"viewer"` also includes UI inside the viewer, such as controls, maps and open dialogs hosted in `PanoOverlay`. |
| `format` | `"png"` | `"png"` preserves transparency. `"jpeg"` composites transparency on black. The blob MIME type is `image/png` or `image/jpeg`. |
| `outputWidth` | Drawing buffer width | Positive integer in physical pixels. The image fits within this width, the source dimensions, 4096 pixels on either side and 8,294,400 total pixels. The aspect ratio is preserved and the source is never upscaled. |
| `quality` | `95` | JPEG quality from `1` to `100` as an integer. PNG ignores it. |
| `feedback` | `{ sound: true, focus: "none" }` | Plays the shutter sound when browser audio is available. Set `sound: false` for silent capture. `"reticle"` shows fixed viewfinder corners and a center crosshair that turn green when focus locks. `"lens"` gently softens the panorama once before returning to sharp focus, keeping the controls clear. `"both"` combines the two effects. Set `feedback: false` to disable sound and animation. Animations finish before the frame is captured and respect reduced-motion preferences. |

```ts
await viewer.captureScreenshot(); // Panorama PNG, with the default shutter sound
await viewer.captureScreenshot({ mode: "hotspots", feedback: false });
await viewer.captureScreenshot({
  mode: "viewer",
  format: "jpeg",
  outputWidth: 1280,
  quality: 85,
  feedback: { sound: true, focus: "lens" },
});
```

For a custom capture button, observe `getSceneLoadProgress()` through
`subscribeSceneLoadProgress()` and enable capture after the first drawable
image is ready. A direct click lets the browser authorize the shutter sound.
The screenshot still completes if browser audio is unavailable. This example
keeps the object URL available for the preview and the download link until
the blob is replaced or the component unmounts.

The package includes a trimmed Olympus E-1 shutter recording by A Clock in
the Kingdom, adapted from the CC0 edit by themightyglider. [Original recording](https://archive.org/details/CameraShutterSound) · [CC0 edit](https://opengameart.org/content/camera)

```jsx
import { useEffect, useState, useSyncExternalStore } from "react";
import { PanoViewer, Sphere, usePanoViewer } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function ScreenshotExample() {
  const viewer = usePanoViewer();
  const progress = useSyncExternalStore(
    viewer.subscribeSceneLoadProgress,
    viewer.getSceneLoadProgress,
    viewer.getSceneLoadProgress,
  );
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    if (image) URL.revokeObjectURL(image.url);
  }, [image]);

  async function capture() {
    setBusy(true);
    setError("");
    try {
      const blob = await viewer.captureScreenshot({ feedback: { focus: "reticle" } });
      setImage({
        url: URL.createObjectURL(blob),
        filename: blob.type === "image/jpeg" ? "main-hall.jpg" : "main-hall.png",
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Screenshot failed.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" onClick={capture} disabled={busy || progress.status !== "ready"}>
      Take screenshot
    </button>
    {error && <p role="alert">{error}</p>}
    <PanoViewer ref={viewer.ref} style={{ height: 480 }}>
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
    {image && <>
      <img src={image.url} alt="Screenshot preview" style={{ maxWidth: "100%" }} />
      <a href={image.url} download={image.filename}>Download image</a>
      <button type="button" onClick={() => setImage(null)}>Close preview</button>
    </>}
  </>;
}
```

Screenshots work in regular and fullscreen viewer layouts. In fullscreen, put
capture and preview controls inside the viewer with `PanoOverlay` so they
can be used there. Interface capture uses the viewer's DOM subtree. Embedded
cross-origin documents keep their place in the image with a blank interior.
Other remote resources such as images or fonts must allow the browser to
read them for inclusion.

Capture supports one request per viewer. Wait for the first frame or for a
scene change to complete before retrying an `InvalidStateError`. VR returns
`NotSupportedError`. An interrupted capture can reject with `AbortError` or
`TimeoutError`. Try the **Panorama screenshot** Playground route at `/screenshot`.

## Imperative scene switching

Use `usePanoViewer()` to shorten parent-side commands to `viewer.setScene("roof")`. Keep using controlled `activeSceneId` when the host UI needs to render the current scene id reactively. For uncontrolled mode, `defaultActiveSceneId` still lets imperative calls update the internal state directly.

```tsx
import { useState } from "react";
import {
  PanoViewer,
  Scenes,
  usePanoViewer,
  type Scene,
} from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  { id: "lobby", type: "sphere", src: "/lobby.webp", previewUrl: "/lobby-preview.webp" },
  { id: "roof",  type: "sphere", src: "/roof.webp",  previewUrl: "/roof-preview.webp" },
];

function SceneExample() {
  const viewer = usePanoViewer();
  const [activeSceneId, setActiveSceneId] = useState("lobby");

  return (
    <>
      <button onClick={() => setActiveSceneId("roof")}>Go to roof</button>
      <button onClick={() => viewer.nextScene()}>Next</button>
      <button onClick={() => viewer.previousScene()}>Previous</button>
      <button onClick={() => viewer.setScene("roof")}>Jump via hook</button>
      <p>Current: {activeSceneId}</p>
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <Scenes
          activeSceneId={activeSceneId}
          onActiveSceneIdChange={setActiveSceneId}
          scenes={scenes}
          transition="dissolve"
        />
      </PanoViewer>
    </>
  );
}
```

## WebVR

`enterVR` and `requestVRPermission` must be called from a user gesture.
Drive entry from host UI with `getVRState` / `subscribeVR`; session chrome only
shows Exit VR and MobileVR Setup (which fade after a few idle seconds).

```tsx
import { useSyncExternalStore } from "react";
import { PanoViewer, Sphere, WebVR, usePanoViewer } from "@ericchen1990/pano-view";

function VRExample() {
  const viewer = usePanoViewer();
  const vr = useSyncExternalStore(
    viewer.subscribeVR,
    viewer.getVRState,
    viewer.getVRState,
  );

  return (
    <>
      <button
        disabled={!vr.available}
        onClick={() => void (vr.enabled ? viewer.exitVR() : viewer.enterVR())}
      >
        {vr.enabled ? "Exit VR" : "Enter VR"}
      </button>
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <WebVR />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

## Custom video controls

Set `controls={false}` on `PanoVideo` and drive playback from `usePanoViewer()`. Use `subscribeVideo` with `useSyncExternalStore` for reactive snapshots.

```tsx
import { useSyncExternalStore } from "react";
import {
  PanoViewer,
  PanoVideo,
  usePanoViewer,
} from "@ericchen1990/pano-view";

function VideoExample() {
  const viewer = usePanoViewer();

  const snapshot = useSyncExternalStore(
    viewer.subscribeVideo,
    () => viewer.getVideo()?.getSnapshot() ?? null,
    () => null,
  );

  return (
    <>
      <button onClick={() => void viewer.toggleVideo()}>
        {snapshot?.playing ? "Pause" : "Play"}
      </button>
      <button onClick={() => viewer.toggleVideoMuted()}>
        {snapshot?.muted ? "Unmute" : "Mute"}
      </button>
      {snapshot && (
        <input
          type="range"
          min={0}
          max={snapshot.duration}
          value={snapshot.currentTime}
          onChange={(e) => viewer.seekVideo(Number(e.target.value))}
        />
      )}
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <PanoVideo controls={false} src="/tour.mp4" />
      </PanoViewer>
    </>
  );
}
```

## Custom background audio controls

`BackgroundAudio` supports uncontrolled mode — omit `playing` and use `defaultPlaying` instead. Drive it from `usePanoViewer()`.

```tsx
import { useSyncExternalStore } from "react";
import {
  PanoViewer,
  Sphere,
  BackgroundAudio,
  usePanoViewer,
} from "@ericchen1990/pano-view";

function BGMExample() {
  const viewer = usePanoViewer();

  const snapshot = useSyncExternalStore(
    viewer.subscribeBackgroundAudio,
    () => viewer.getBackgroundAudio()?.getSnapshot() ?? null,
    () => null,
  );

  return (
    <>
      <button onClick={() => viewer.toggleBackgroundAudio()}>
        {snapshot?.playing ? "Pause BGM" : "Play BGM"}
      </button>
      <button onClick={() => viewer.toggleBackgroundAudioMuted()}>
        {snapshot?.muted ? "Unmute" : "Mute"}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={snapshot?.volume ?? 1}
        onChange={(e) => viewer.setBackgroundAudioVolume(Number(e.target.value))}
      />
      <PanoViewer ref={viewer.ref} style={{ height: 560 }}>
        <BackgroundAudio defaultPlaying src="/bgm.mp3" />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

## All-in-one example

```tsx
import {
  PanoViewer,
  Scenes,
  WebVR,
  PanoVideo,
  BackgroundAudio,
  usePanoViewer,
} from "@ericchen1990/pano-view";

function TourPlayer() {
  const viewer = usePanoViewer();

  return (
    <>
      <nav>
        <button onClick={() => viewer.previousScene()}>← Prev</button>
        <button onClick={() => viewer.nextScene()}>Next →</button>
        <button onClick={() => void viewer.toggleFullscreen()}>Fullscreen</button>
        <button onClick={() => void viewer.enterVR()}>Enter VR</button>
        <button onClick={() => viewer.toggleBackgroundAudio()}>BGM</button>
      </nav>
      <PanoViewer ref={viewer.ref} style={{ height: "100vh" }}>
        <WebVR />
        <BackgroundAudio defaultPlaying src="/bgm.mp3" />
        <Scenes defaultActiveSceneId="lobby" scenes={scenes} transition="dissolve" />
      </PanoViewer>
    </>
  );
}
```

The two deprecated auto-rotation handle methods (`startAutoRotate`, `stopAutoRotate`) remain for compatibility. Mouse, touch, and keyboard input are enabled by default — you do not need to render control components for ordinary viewing. Render `MouseControls`, `TouchControls`, or `KeyboardControls` only to override properties (the child replaces that channel's default instance). Tune shared behaviour through `controls` (`inertia`, `invert`, `bouncingLimits`, `fovSpeed`, `frictionStop`, `rotateDamping`, `zoomDamping`, and top-level `rotateSpeed` / `zoomSpeed`). Disable a channel with `controls.mouse` / `touch` / `keyboard` set to `false`, or pass an options object (including `enabled`) to override defaults without mounting a child. Auto-rotation is off until you render `AutoRotate`. A default context menu (Reset view / Enter fullscreen) is also mounted — see [`PanoContextMenu`](#panocontextmenu).

Mouse, pen, and single-touch drags anchor the grabbed panorama point. The view follows with about 10ms of smoothing during steady motion and aligns with the pointer on release. A fast flick coasts in the last direction of movement. A slow drag or a pause before release leaves little or no coast. The viewer adjusts angular speed for the current projection so a given flick travels a similar screen distance at different zoom levels. View limits and the poles can restrict tracking. The default `rotateSpeed` of `0.35` gives 1:1 tracking. Other values scale pointer displacement, `0` disables rotation, and `invert` reverses direction. Pressing the mouse button again during rotation coasting slows the view to a stop over up to 96 ms. The viewer ignores jitter within 1.5 CSS pixels of the press. Dragging in the same direction blends into the remaining motion as the pointer catches up. Changing direction takes control immediately. Short, quick mouse strokes retain a brief coast. A touch or pen press holds the view immediately.

Wheel and pinch zoom keep the view centered and work in terms of relative magnification. Discrete wheel steps have a short tail, while continuous wheel input and pinches follow more closely. Starting a wheel zoom stops rotation coasting. Reversing zoom replaces the pending zoom in the old direction. An explicit `zoomDamping` sets the following speed for all zoom inputs.

Other rotation input and zoom update a target view that the camera follows smoothly. `rotateDamping` and `zoomDamping` control that following speed in seconds^-1 (defaults: `14` and `16` respectively); smaller positive values make the camera approach the target more gradually, while `0` disables smoothing for that axis. Both values must be non-negative finite numbers. Imperative `setView()` and `reset()` remain immediate.

For both panoramic images and `PanoVideo`, set these options on `PanoViewer` through `controls`. `inertiaStrength` and `inertiaDamping` tune rotation after a drag. `zoomInertiaStrength` and `zoomInertiaDamping` tune FOV coasting after wheel or pinch input. Both strength multipliers range from `0` to `3` and default to `1`. Use `0` to disable coasting for that gesture. Both damping options range from `1` to `32` seconds⁻¹. Rotation defaults to `8`, wheel zoom to `6`, and pinch zoom to `12`. Higher values stop coasting sooner. Finite values are clamped to the range and non-finite values use the defaults. `inertia: false` turns off both kinds of coasting. `zoomDamping` separately controls how fast the camera follows the resulting FOV target.

The canvas cursor defaults to `grab`, becomes `grabbing` while dragging with the mouse, `pointer` over an interactive hotspot, and `move` while dragging a hotspot. Override those values with `cursors` (`default`, `dragging`, `hotspot`, `hotspotDragging`), or pass `cursors={false}` to leave the canvas cursor unchanged. A hotspot may set `cursor` to replace the hover cursor for that hotspot only.

```tsx
<PanoViewer
  cursors={{ default: "grab", dragging: "grabbing", hotspot: "pointer" }}
  style={{ height: 560 }}
>
  <ImageHotspot
    id="door"
    cursor="zoom-in"
    position={{ yaw: 24, pitch: -6 }}
    src="/hotspots/door.webp"
  />
</PanoViewer>
```
