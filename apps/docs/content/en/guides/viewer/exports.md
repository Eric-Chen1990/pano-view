# Exported components

## Viewer

- [`PanoViewer`](#panoviewer) — canvas shell, camera, default controls, and imperative view API
- [`Sphere`](#sphere) — single 2:1 equirectangular image
- [`SphereTile`](#spherical-multiresolution-tiles) — multiresolution equirectangular tiles
- [`PanoVideo`](#panovideo) — 2:1 equirectangular video on the panorama sphere
- [`Tile`](#tile) — krpano-style multires cube tiles
- [`Scenes`](#scenes) — multi-scene switching in controlled or uncontrolled mode
- [`BackgroundAudio`](#backgroundaudio) — one shared track, or a different track per scene
- [`PanoFilter`](#panofilter) — color and artistic filters on the panorama source

## Controls

- [`MouseControls`](#mousecontrols) — drag look and wheel zoom
- [`TouchControls`](#touchcontrols) — one-finger drag and pinch zoom
- [`KeyboardControls`](#keyboardcontrols) — arrow-key look, FOV, and scene cycling
- [`AutoRotate`](#autorotate) — automatic yaw rotation
- [`Gyro`](#gyro) — opt-in device-orientation control
- [`WebVR`](#webvr) — WebXR-first immersive VR with MobileVR fallback

## Events and chrome

- [`PanoEvents`](#panoevents) — viewer-level lifecycle and interaction callbacks
- [`PanoOverlay`](#dom-overlays-and-dialogs) — screen-plane DOM wrapper for fullscreen-safe UI
- [`PanoContextMenu`](#panocontextmenu) — right-click reset / fullscreen menu
- [`PanoSceneMenu`](#panoscenemenu) — scrollable thumbnail scene picker for `PanoOverlay`
- [`PanoSceneLoadProgress`](#scene-loading-progress) — loading indicator for `PanoOverlay`
- [`PanoPerformanceMonitor`](#performance-monitor) — FPS and renderer stats for `PanoOverlay`
- [`PanoVideoControls`](#panovideo) — playback chrome for `PanoVideo` (mounted by default)

## Floor plan

- [`PanoMap`](#floor-plan-maps) — floor image, scene spots, and the yaw-linked sector
- [`PanoMapOverlay`](#floor-plan-maps) — panel or dialog launcher for `PanoOverlay`

## Hotspots

- [`ImageHotspot`](#imagehotspot) — image texture at a spherical position
- [`GraphicHotspot`](#graphichotspot) — built-in shapes or SVG at a position
- [`SequenceHotspot`](#sequencehotspot) — sprite-sheet animation
- [`VideoHotspot`](#videohotspot) — HTML video texture
- [`AudioHotspot`](#audiohotspot) — directional sound at a spherical position
- [`TextHotspot`](#texthotspot) — rasterized plain text at a position
- [`IframeHotspot`](#iframehotspot) — embedded document overlay at a position
- [`CalloutHotspot`](#callouthotspot) — marker with an animated leader-line card
- [`PortalHotspot`](/@lang/guides/viewer/portal-hotspot) — doorway preview and scene entry
- [`PolygonHotspot`](#polygonhotspot) — closed spherical area
- [`PolylineHotspot`](#polylinehotspot) — open spherical path

## Hooks and helpers

- `usePanoViewer` — wrap the viewer ref in reusable parent-side commands
- `usePanoEvents` — subscribe to viewer events inside a custom child ([`PanoEvents`](#panoevents))
- Coordinate helpers — `normalizePanoPosition`, `normalizePanoYaw`, `clampPanoPitch`, `panoPositionToVector3`, `vector3ToPanoPosition` ([Panorama coordinate events](#panorama-coordinate-events))
- `cycleSceneId` — wrap previous/next scene ids ([`KeyboardControls`](#keyboardcontrols))
- Context menu helpers — `createPanoContextMenuPresets`, `composePanoContextMenuItems`, and related APIs ([`PanoContextMenu`](#panocontextmenu))
- Polygon / polyline validation — `validatePolygonVertices`, `validatePolylineVertices`, `unwrapPolygonVertices`
