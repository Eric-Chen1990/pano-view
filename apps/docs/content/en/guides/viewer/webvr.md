# WebVR

VR settings use independent v2 storage for simulated desktop and MobileVR; legacy v1 values are ignored. Reset affects the active fallback mode, or both outside VR. The neutral `none` preset uses 80° vertical FOV, 60 mm virtual eye spacing and centered optics regardless of physical screen size. Only MobileVR auto screen size queries DPDB (5-second timeout); ambiguous matches require manual calibration. Phone detection never selects a lens preset. Explicit props take precedence and their controls are read-only in Setup.


`WebVR` adds immersive viewing to the nearest `PanoViewer`. Supported standalone
headsets use an `immersive-vr` WebXR session. Handheld Android phones and tablets
use a stereoscopic split-screen view with device orientation, because phone Chrome's
WebXR session asks for Google VR Services, which is no longer available. Other
phones without WebXR use the same stereoscopic view, and desktop can provide a
mouse-driven simulated VR preview. Host apps provide Enter VR
through the viewer handle; the built-in chrome only shows Exit VR and MobileVR
setup controls while a session is active (they fade after idle interaction).

```tsx
import { useRef } from "react";
import {
  PanoViewer,
  Sphere,
  WebVR,
  type WebVRHandle,
} from "@ericchen1990/pano-view";

export function WebVRExample() {
  const webVRRef = useRef<WebVRHandle>(null);

  return (
    <PanoViewer style={{ height: 560 }}>
      <WebVR
        ref={webVRRef}
        chrome
        fakeSupport
        mobileVr
        onEnterVR={(mode) => console.log("Entered", mode)}
      />
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
  );
}
```

The handle exposes `enterVR()`, `exitVR()`, `toggleVR()`, `isAvailable()`,
`isEnabled()`, `getMode()`, `getState()`, `subscribe()`, `requestPermission()`,
and `resetSettings()`. Modes are `"webxr"`, `"mobilevr"`, and `"fake"`.
`profile` accepts `"none"`, `"cardboard-v1"`, `"cardboard-v2"`, `"gear-vr"`,
`"daydream"`, or a custom `{ fov, ipdMm, k1, k2, screenToLensMm?, trayDistanceMm? }`
lens profile. When the physical screen size is known, MobileVR places each eye's
optical axis with the inter-lens distance and optional tray-to-lens height
(`trayDistanceMm`; Cardboard V1 uses `35`). `0` or omitted keeps the vertical
center. When `screensize` is `"auto"`, MobileVR loads the Cardboard Device
Parameter Database (`databaseUrl`, default Google's public DPDB) to estimate
diagonal inches; pass `""` or `null` to skip the request. Unknown devices fire
`onUnknownDevice` and keep the lens-profile FOV (no tray offset until a size is
known). MobileVR setup values are versioned and stored in the current origin's
`localStorage`; `resetSettings()` clears that storage and restores prop or
built-in defaults (also available from the Setup panel Reset control). In VR, a
center reticle shows a crosshair; looking at an interactive hotspot draws a
clockwise ring that fills over `cursorDwellMs` (default 1500), then the hotspot
click handler runs. Set `cursorDwellMs={0}` to keep the reticle without
auto-click. Simulated desktop VR (`fake` mode) requests pointer lock by default
(`mousePointerLock`) so the cursor hides and mouse movement looks around. Right-click
to release the mouse without leaving VR; left-click the view to lock it again.
While unlocked, the reticle is hidden and gaze actions stop; relocking starts
a fresh dwell. Desktop crosshair and ring sizes are 60% of the headset size.
Browser Escape behavior is preserved. If locking is denied or unsupported,
VR stays available with a normal cursor; a later left-click can retry. Fallback sessions keep the
screen awake (`wakelock`) with the Screen Wake Lock API, or a looping hidden
video on browsers that lack it.

WebXR requires HTTPS and a user gesture. Mobile sensor access also requires
HTTPS and may require an explicit iOS permission prompt. Embedded viewers need
appropriate `xr-spatial-tracking`, `gyroscope`, and `accelerometer` permissions.
Iframe content and video controls use their spatial presentation where available.
Hotspots and their tooltips render as scene geometry in immersive VR and
respond to the configured gaze or controller input.

## Props

- `chrome` — default `true` mounts session Exit / Setup UI (no Enter VR button). An appearance object may set `background` (default `rgba(16, 24, 32, 0.78)`), `color` (`#ffffff`), `accent` (`#7dd3fc`), `borderRadius` (`6`), `fontSize` (`14`), optional `fontFamily`, and optional `setupTitle`. Session buttons fade after ~3s idle while locked. Simulated VR keeps them visible while the mouse is unlocked; hovering, keyboard focus, and an open Setup panel also keep them visible.
- `mobileVr` — default `true`.
- `desktopSupport` — default `false` (independent of the same-named `Gyro` prop).
- `fakeSupport` — default `true` for mouse-driven desktop simulation.
- `screensize` — `"auto"` (factory / omitted storage default) or inches; numbers are clamped to **3–20** with one decimal place.
- `databaseUrl` — Cardboard DPDB URL for `"auto"` screensize. Default `https://storage.googleapis.com/cardboard-dpdb/dpdb.json`. Pass `""` or `null` to disable the online lookup.
- `profile` — omitted values use stored settings; factory default is `"none"`. Also accepts `"none"`, `"cardboard-v2"`, `"gear-vr"`, `"daydream"`, or a custom `{ fov, ipdMm, k1, k2, screenToLensMm?, trayDistanceMm?, label?, id? }`. `trayDistanceMm` is millimetres from the headset tray bottom to the lens center; `0` / omitted keeps the vertical optical axis at screen center.
- `absolute` — default `false`. MobileVR pitch follows gravity, and yaw starts at the panorama direction shown when entering VR. Set `absolute` for compass yaw. WebXR tracks the headset pose directly.
- `north` — default `0`. Panorama yaw that represents North when `absolute` is enabled.
- `friction` — default `0` (range `0–0.99`). MobileVR gyro smoothing; keep `0` for normal viewing.
- `touchSupport` — defaults to `true` on mobile devices and `false` for desktop sensor simulation. A one-finger drag adjusts MobileVR yaw and pitch while the gyro continues to track the device. Set `false` to avoid accidental camera movement from headset tray touches.
- `oversampling` — default `1`, clamped to **0.5–2**. Scales the MobileVR distortion render target only (viewports unchanged). For WebGL WebXR, sets the framebuffer scale factor before the session starts (cannot change mid-session). Native WebGPU XR ignores this value because three.js r185 does not pass `scaleFactor` to its projection layer.
- `foveation` — optional WebXR fixed foveation in **0–1**. Omit to keep the device default; `0` is full resolution, `1` is maximum edge downsampling.
- `frameRate` — optional WebXR target rate: `"low" | "mid" | "high"` or a numeric Hz (closest supported rate). Defaults to `"high"`. If the device rejects the request, the session continues at its current rate.
- `cursor` — default `true`; `false` hides the center reticle.
- `cursorDwellMs` — default `1500`; `0` disables auto-click.
- `wakelock` / `mousePointerLock` — both default to `true`.
- `onAvailable` / `onUnavailable` — VR capability changes.
- `onEnterVR` / `onExitVR` — mode `"webxr" | "mobilevr" | "fake"`.
- `onDenied` — permission or session denial, optional `error`.
- `onUnknownDevice` — when `"auto"` screensize cannot be resolved from the DPDB (disabled URL, no match, or fetch failure).
