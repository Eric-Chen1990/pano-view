# @ericchen1990/pano-editor

## 6.1.0

### Minor Changes

- Add optional `sharpen` (`0` to `1`) and `blur` (`0` to `1`) panorama adjustments. Sharpen enhances fine edges. Blur applies screen-space Gaussian blur; strong values use a smaller target. When blur is on, sharpening and clarity sample the blurred image. Hotspots and controls stay sharp. Existing projects stay unchanged until an author sets the new fields. Save the same values as `player.adjustments` in `project.json`.

  The editor adds project-wide Picture adjustments with original-image preview and reset. The exported player applies `player.adjustments` to every scene.

## 6.0.0

### Patch Changes

- Updated dependencies [3327ebf]
- Updated dependencies
  - @ericchen1990/pano-view@7.0.0

## 5.1.0

### Minor Changes

- Add optional camera keyframe `easing` (`linear`, `easeIn`, `easeOut`, `easeInOut`, or `hold`) and `timeline.duration` for an authored scene length. Missing easing stays linear. An empty `keyframes` array is valid only when that duration is positive. Older players reject a duration-only timeline. The editor can set each segment easing and type or restore the scene duration.
- Add optional hotspot `timeRange.enter` and `timeRange.exit` transitions. Fade, or scale with fade on point hotspots, stays inside the authored interval. Missing transitions keep the previous instant show and hide. The editor can set independent enter and exit effects on a selected range.

### Patch Changes

- Improve tour timeline playhead, snapping, and hotspot visibility while editing, and keep the editor layout, panel widths, and timeline usable on narrower viewports.

## 5.0.0

### Major Changes

- f91c866: Add the complete `PanoPlayer` entry point, responsive player settings, content styles, structured popups, multiple floor plans and per-step tour overrides.

  The editor now saves `project.json` as v2, including through controlled host callbacks. It still opens v1 projects and uses existing v1 `viewer.json` files. Upgrade project readers and validators in the host before adopting the new editor.

  The editor also reconnects missing asset paths, replaces individual references, accepts a host asset picker, detaches shared styles while keeping the current appearance, and adds tour step duplication, reset, and timeline controls. Preview can switch floor plans, device layout styles, and the default geo-map basemap.

## 4.4.0

### Minor Changes

- Move player appearance into its own library category, add focus mode, collapse the timeline, and accept an optional `renderer` of `auto` or `webgl`.
- c1f13f2: Add local draft recovery, batch scene and hotspot editing, and suggested scene links from floor plans or map points.
- Add an interactive tour timeline, rehearsal preview, and layout controls for editing steps, camera keyframes, and hotspot time ranges.
- Add guided tours, 360° video scenes, camera timelines, and timed hotspots. `project.json` can set `type` to `sphere` or `video`, optional `timeline` keyframes, hotspot `timeRange`, and `tour.steps`. `PanoTourControls` plays the tour. Existing projects stay on schemaVersion 1. The editor packages tile scenes; sphere and video sources stay host-owned.
- Add optional hotspot `onContextMenu`. The editor adds context menus, Shift+F10, keyboard timeline editing, and hotspot timing search.
- e08c04d: Add an optional player skin, one-level hotspot conditions, and editable guided-tour steps and camera timing. Existing projects stay on schemaVersion 1 and do not gain the new fields until an author sets them. `ProjectHotspotAction` now includes a `branch` variant, so exhaustive switches over that union need to handle it. A project that uses the new configuration needs this viewer.

## 4.3.0

### Minor Changes

- c59f1aa: Add **Export static site** so editors can download a self-contained HTTP(S) site ZIP with a built-in panorama player.
- d1b9aba: Place cropped equirectangular images from GPano or explicit coverage, and add architectural, fisheye, and packed-stereo viewing without changing full-sphere projects.

## 4.2.0

### Minor Changes

- 37b5d83: Add optional image hotspot animation presets (`breathe`, `swing`, `pulse`, `shake`) with author controls for period and intensity. Persist `anchor` and image `animation` in project JSON, keep the image point fixed through mobile sizing and motion, and expose editor plus Playground controls.

## 4.1.0

### Minor Changes

- Use a compact bottom dock and collapsible library and inspector sheets when the editor is narrower than 950px. Toolbar groups and touch targets are sized for narrow viewports.
- Enlarge small floating hotspots on touch devices and narrow viewers. The built-in default targets a 44px short side and scales by at most 2×, without shrinking hotspots that are already large enough. Surface, portal, corner, polygon, polyline, and VR hotspots stay unchanged.

  Set `hotspotSizing` on `PanoViewer` or the project, or `sizing` on a hotspot. Omit a level to inherit the next one. `false` restores the uncompensated size. The tour editor can set the project default and override individual hotspots.

### Patch Changes

- Leave panel widths to the narrow layout below 950px, and show scene load progress while a scene is opening.
- Ignore browser pinch-zoom and touch callouts on the viewer surface. A touch counts as a tap only within the movement and hold limits, so a long press or a second finger no longer toggles playback or places a hotspot.

## 4.0.0

### Patch Changes

- Updated dependencies [3e87e5e]
  - @ericchen1990/pano-view@6.0.0

## 3.10.0

### Minor Changes

- 0f43652: Drop one local image, video, or audio file onto the panorama to create a media hotspot in the editor. Images and videos retain their original aspect ratio and open with corner and rotation handles. The viewer exposes an optional `onPanoramaDrop` callback with the canvas drop position and native event.

## 3.9.0

### Minor Changes

- Add panorama blur regions and an optional blur editor.

  `scenes[].blurRegions` stores rectangle, ellipse, and brush masks with `low`, `medium`, or `high` strength. `ProjectScenes` renders them automatically. Standalone `Sphere`, `SphereTile`, and `Tile` accept the same `PanoBlurRegion[]`. Preview images and tiles stay original; the blur is drawn at display time.

  Import `PanoBlurEditor` from `@ericchen1990/pano-view/blur-editor` and `@ericchen1990/pano-view/blur-editor/styles.css`. Mount it inside `PanoOverlay`. The host owns edit access and persistence. `PanoEditor` accepts `blurRegionEditor={PanoBlurEditor}` and saves regions through the existing project workflow.

## 3.8.2

### Patch Changes

- Update the Chinese description of the callout look-at angle so it matches the FOV-scaled radius.

## 3.8.1

### Patch Changes

- Describe the callout look-at angle as the radius at the reference field of view. The effective angle scales with the current FOV so the on-screen hit area stays similar when zooming.

## 3.8.0

### Minor Changes

- 069a4ff: Add separate callout title and body font sizes, an optional callout font family, and optional `fontFamily` on viewer chrome.

  `appearance.titleFontSize` defaults to 15. `appearance.fontSize` remains the body size and still defaults to 13. Optional `appearance.fontFamily` styles both. Desktop overlays inherit the host page when it is unset; the WebXR raster path uses `system-ui, sans-serif`. Card padding now defaults to 12, and the accent bar keeps a gap from the card content. Fonts must already be available on the device or loaded by the host page.

  Optional `fontFamily` also styles planar viewer status and scene-picker text, video control labels, scene-load progress, the scene menu, the context menu, the geo map, and WebVR chrome and scene titles.

  The tour editor can set a callout's title size, body size, and font family.

## 3.7.0

### Minor Changes

- 913f098: Add `CalloutHotspot` (`type: "callout"`): an animated leader-line card triggered by hover, click, look-at, or always-on, with configurable line direction, color, and length, and text/image content on desktop DOM and VR mesh paths.

## 3.6.0

### Minor Changes

- Let a portal doorway set its own arrival view, and author that doorway in the tour editor.

  A portal hotspot accepts optional `arrivalView` with `yaw`, `pitch`, and `fov`. It sets both the centered preview and the view after entry, in React and in project JSON. Without it, entry still uses the destination scene's `initialView`. `Scenes` accepts `previewOnly` to render configured previews without loading full images or tiles.

  In the tour editor, add a portal hotspot, resize and rotate its frame, choose the destination, and set a custom arrival view. Test portal entry plays the transition into that view.

## 3.5.0

### Minor Changes

- Let the tour editor switch the editing basemap among OpenStreetMap, Google, AMap, and Baidu, including road or satellite where the provider supports it.

  Browser keys typed in the Basemap tab stay in the editor session and are not written to `project.json`. Published playback still uses the host `geoMapSources`. Host-supplied keys prefill that session when present.

- dd8de87: Support map overlay sizes as CSS pixels or viewer percentages (`"40%"`), and redesign the tour editor library, inspector, and toolbar interactions.

  `presentation.width` / `height` now accept `number | \`${number}%\``. Existing numeric JSON remains valid. TypeScript callers that assumed a bare `number` need a narrow or resolve step. The editor lists use row actions, adds a resizable icon-rail layout, and exposes map size controls for both floor plans and online maps.

- dd8de87: Let online maps define inclusive zoom limits and an initial zoom in `project.json` and the tour editor.

  `geoMap` accepts optional `minZoom`, `maxZoom`, and `initialZoom` (Web Mercator 0–24). XYZ basemaps also accept `minZoom` beside the existing `maxZoom`. The player clamps gestures, fit, and locate to the intersection of project and basemap limits; with `initialZoom`, the first open keeps that zoom instead of auto-fitting spots.

- Calibrate a scene's virtual north and horizon, and keep hotspot anchors in the original image coordinates.

  Set optional `northYaw` to the viewer yaw when looking due north. An online map in the same viewer uses it for the radar bearing. Set optional `levelCorrection` with `pitch` and `roll`, in degrees, to level the panorama. `Scenes`, `ProjectScenes`, `Sphere`, `SphereTile`, and `Tile` apply that rotation. Camera views, view limits, and panorama pointer events stay in leveled viewer coordinates. Convert between image and viewer coordinates with `toLeveledPanoPosition` and `toSourcePanoPosition`. The tour editor saves both fields in `project.json` and ZIP exports, with undo support and a horizon guide.

- Translate built-in viewer controls, and switch the tour editor between English and Simplified Chinese.

  Wrap a viewer with `PanoUiTranslationProvider` and pass `translate(message)`. The function receives the default English text and should return it unchanged when there is no translation. Keep placeholders such as `{viewer}`. `PanoEditor` accepts `locale`: `"en"` (default) or `"zh-CN"`.

## 3.4.0

### Minor Changes

- 5e39cea: Add online scene maps for Google Maps, AMap, Baidu Maps, and XYZ tiles, with customizable markers, view-direction radar, configurable control layout, and Tour Editor authoring.

## 3.3.0

### Minor Changes

- 5e0c7b3: Add opt-in Directional 3D Sound to audio hotspots, with HRTF positioning, WebXR head translation, and per-source distance. Expose the settings in project JSON and the tour editor.

  Full-sphere 3D sound fades smoothly as the listener turns away, with a 12 dB reduction directly behind them.

- e2fbcd5: Add WebGL and WebGPU chroma keying for image and video hotspots, with project JSON support and live editing from a color picker or the original media.

## 3.2.0

### Minor Changes

- Add portal hotspots to the editor. Place a doorway, choose its target scene, shape, frame, and enter-on-zoom behavior, and keep the doorway when its destination scene is deleted so it can be rebound or undone.

## 3.1.1

### Patch Changes

- Keep the editor viewer mounted across scene changes and clear a viewer error when the scene changes. In preview, leave the project's initial view to `ProjectScenes`. Place and edit hotspots only after the active scene is ready.

## 3.1.0

### Minor Changes

- Let a local editor session attach one image, video, or audio file to a hotspot or popup field. Chosen files stay in the session and are included when the project package is exported.
- c0d8a0f: Add four-corner placement for image and video hotspots. Anchor each texture corner to a panorama position, reshape and rotate the hotspot in the editor, and preserve the final corners in project JSON and ZIP files.

## 3.0.0

### Minor Changes

- Default `VideoHotspot` `muted` to `false`. Callers that need silent playback must pass `muted`. New editor video hotspots use the same default; hotspots that already store `muted` are unchanged.

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @ericchen1990/pano-view@5.0.0

## 2.0.2

### Patch Changes

- Publish through GitHub Actions using npm Trusted Publishing (OIDC) with provenance. No runtime or public API changes.

## 2.0.1

### Patch Changes

- Republish 2.0.0 after npm staged that version without making it publicly available.

## 2.0.0

### Minor Changes

- 28e58f7: Share one eight-way overlay anchor for the scene menu and floor-plan map. Map presentation is `panel` or `dialog`, and a panel slides off-screen instead of shrinking to a button.

### Patch Changes

- Updated dependencies [28e58f7]
- Updated dependencies
  - @ericchen1990/pano-view@4.0.0

## 1.2.0

### Minor Changes

- 9f0222a: Add configurable pan/scroll inertia and edge bounce for floor maps and `PanoSceneMenu`, with editor toggles for map drag motion.

## 1.1.0

### Minor Changes

- d530fc7: Add project floor-plan maps with scene spots, yaw-linked sectors, docked or dialog presentation, and editor authoring.

  Map editor: keep zoom controls readable over light imagery, drag the sector itself for heading, and author solid or gradient fills plus sector border color/width/opacity.

  Sector opacity scales the whole fill in gradient mode; stop opacities only define the relative fade.

  Configurable `maxScale`, stricter fixed vs zoom interaction, and map-spot delete from the library list plus Delete/Backspace.

  Dock map chrome to the full viewer instead of the screen-visible intersection so parent scroll does not move or shrink it.

### Patch Changes

- Updated dependencies [d530fc7]
  - @ericchen1990/pano-view@3.8.0

## 1.0.1

### Patch Changes

- Rename the editor title from Panorama editor to Tour editor.
- Updated dependencies
  - @ericchen1990/pano-view@3.6.4

## 1.0.0

### Minor Changes

- 9c30a8f: Support click, pointer enter and pointer leave actions, host-owned custom actions with JSON parameters, unified cancellable events, and schema-driven editor forms with isolated preview callbacks. Preserve legacy click configuration and include all triggers in reference validation and exports.
- 426fba5: Add an embeddable panorama editor and a browser-only local-directory editor in the playground. Author scenes and all nine hotspot types, undo edits, preview tours and export portable project.json without uploading or persisting local files. Hosts can supply their own asset picker, saving and cancellable image conversion callbacks. Expose the viewer's shared hotspot resource resolver for editor rendering, and support optional audio format hints for blob and other extensionless audio URLs.

  Start the playground editor with a ready-made sample tour and downloadable sample files. Add or replace scene sources by dropping or selecting converted panorama directories, keeping their resources local and isolating filenames across imports.

  Distinguish online scene URLs from local folders in the import UI, explain resource and browser requirements, and reject local paths in online URL inputs.

  Nest hotspot lists under their scenes, replace the type toolbar with an Add hotspot picker, and expose per-hotspot edit and delete actions with undo support.

  Replace the scene actions section with drag handles for reordering and inline scene deletion. Confirm both scene and hotspot deletion, with named targets, keyboard support and undo. Preserve the mounted viewer when only scene order changes.

### Patch Changes

- Updated dependencies [9c30a8f]
- Updated dependencies [426fba5]
- Updated dependencies [91a4598]
- Updated dependencies [b9b2bfc]
  - @ericchen1990/pano-view@3.6.0
