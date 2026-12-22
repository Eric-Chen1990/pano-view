# PanoEvents

`PanoEvents` is the React counterpart to krpano's global `<events>` element.
Render one or more instances inside `PanoViewer` to subscribe to viewer-level
lifecycle and interaction callbacks. Multiple instances coexist (like named
krpano events); each tracks its own `idleTime`. For composition inside a custom
child, use `usePanoEvents` instead.

## usePanoEvents

```tsx
import {
  AutoRotate,
  PanoEvents,
  PanoViewer,
  Sphere,
} from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <PanoEvents
    idleTime={3000}
    onIdle={() => console.log("idle")}
    onIdleEnd={() => console.log("active again")}
    onViewSettled={(view) => console.log("settled", view)}
    onViewInteractionStart={({ source }) => console.log("drag", source)}
    onClick={({ position }) => console.log("pano click", position)}
    onEnterFullscreen={() => console.log("fullscreen")}
    onAutoRotateOneRound={() => console.log("full turn")}
  />
  <AutoRotate enabled />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>;
```

Supported callbacks (krpano names in parentheses where applicable):

- View: `onViewChange` (`onviewchange`), `onViewSettled` — both receive `{ yaw, pitch, fov }`. `viewchange` fires while the view moves; `viewsettled` fires when inertia/tween first stops or a commanded animation ends.
- `onViewInteractionStart` / `onViewInteractionEnd` — `{ source }` with `source` `"mouse" | "touch" | "keyboard"`.
- Pointer on the panorama shell (not hotspots): `onClick`, `onDoubleClick`, `onPointerDown`, `onPointerUp`, `onPointerMove`, `onContextMenu` — `PanoramaPointerEvent` with `position`, `nativeEvent`, `button`, `buttons`, `clientX`, `clientY`, and optional `pointerId`.
- `onWheel` — mouse wheel only; touch pinch does not synthesize a wheel event. Payload `{ delta, nativeEvent }`; `delta` matches the sign of `WheelEvent.deltaY`.
- Idle: `onIdle` / `onIdleEnd` with per-instance `idleTime` (ms, default `2000`)
- Fullscreen: `onEnterFullscreen` / `onExitFullscreen` (no payload)
- `onResize` — `{ width, height }` from a content-box `ResizeObserver`
- Auto-rotate: `onAutoRotateStart` / `onAutoRotateStop` / `onAutoRotateOneRound` (no payload)
- Gyro: `onGyroAvailable` / `onGyroUnavailable` / `onGyroEnable` / `onGyroDisable` / `onGyroDenied` (no payload)
- VR: `onVRAvailable` / `onVRUnavailable` / `onVREnter` / `onVRExit` / `onVRDenied` / `onVRUnknownDevice`. Enter/exit carry mode `"webxr" | "mobilevr" | "fake"`; `onVRDenied` may include an optional `error`.

`PanoViewer`'s existing `onViewChange` / `onPanoramaClick` / `onPanoramaDoubleClick` /
`onPanoramaPointerMove` props remain supported and share the same event bus.
`usePanoEvents` accepts the same props as `<PanoEvents>` and returns nothing.

Resource callbacks belong to each source: `Sphere` provides `onLoad`,
`onError`, and `onPreviewError`; `Tile` / `SphereTile` provide `onLoadProgress`,
`onTileError`, and `onPreviewError`. Sources report initial render readiness
through `onReady`. Use `Scenes` callbacks `onSceneReady`, `onTransitionEnd`,
and `onTransitionError` for scene state. This package does not mirror krpano
XML-loading or frame-render events one-to-one; use the `onVR*` callbacks above
for VR lifecycle.
