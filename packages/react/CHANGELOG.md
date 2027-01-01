# @ericchen1990/pano-view

## 7.1.1

### Patch Changes

- Keep WebGPU panorama materials sampling with valid mip derivatives when clarity or picture adjustments take different paths on neighboring pixels.

## 7.1.0

### Minor Changes

- Add optional `sharpen` (`0` to `1`) and `blur` (`0` to `1`) panorama adjustments. Sharpen enhances fine edges. Blur applies screen-space Gaussian blur; strong values use a smaller target. When blur is on, sharpening and clarity sample the blurred image. Hotspots and controls stay sharp. Existing projects stay unchanged until an author sets the new fields. Save the same values as `player.adjustments` in `project.json`.

  The editor adds project-wide Picture adjustments with original-image preview and reset. The exported player applies `player.adjustments` to every scene.

## 7.0.0

### Major Changes

- 3327ebf: Update to Three.js r188 and build against React Three Fiber 9.8.2. Consumers of the React viewer should update their Three.js peer dependency to r188.

### Patch Changes

- Coalesce rapid viewport and resize updates, refresh tile detail immediately after large viewport or orientation changes, and skip redundant adaptive resolution updates when only the drawing size changes.

## 6.9.0

### Minor Changes

- Add optional `resizeFov` (`"vertical"`, `"horizontal"`, or `"long-edge"`) so a viewer can keep a chosen field of view when the container aspect ratio changes. The default `"vertical"` keeps the previous vertical FOV. Camera state, navigation, events, and FOV limits still use vertical degrees. The option applies to ordinary perspective projection; VR, architectural projection, and fisheye keep the existing vertical FOV.

### Patch Changes

- ef1594b: Keep static panoramas sharp after motion stops. Automatic resolution can use up to 3× pixel density within a drawing buffer budget, and temporary reductions during motion must improve frame pacing. Explicit DPR settings and VR presentation retain their existing behavior. Quality reports now track resolution and tile detail changes after the first visible frame.

  Prefer sharp content on the first display of a regular image panorama, with a short preview fallback and unchanged loading callbacks. Under sustained pointer motion, a large drawing buffer can temporarily use a DPR below 1 when the reduction improves frame pacing. Automatic rotation retains the idle target.

## 6.8.0

### Minor Changes

- Add optional camera keyframe `easing` (`linear`, `easeIn`, `easeOut`, `easeInOut`, or `hold`) and `timeline.duration` for an authored scene length. Missing easing stays linear. An empty `keyframes` array is valid only when that duration is positive. Older players reject a duration-only timeline. The editor can set each segment easing and type or restore the scene duration.
- Add optional hotspot `timeRange.enter` and `timeRange.exit` transitions. Fade, or scale with fade on point hotspots, stays inside the authored interval. Missing transitions keep the previous instant show and hide. The editor can set independent enter and exit effects on a selected range.

## 6.7.2

### Patch Changes

- Keep cropped sphere textures left-to-right so partial panoramas no longer appear mirrored.

## 6.7.1

### Patch Changes

- Keep sphere-tile stereo textures left-to-right so packed stereo tiles no longer appear mirrored.

## 6.7.0

### Minor Changes

- f91c866: Add the complete `PanoPlayer` entry point, responsive player settings, content styles, structured popups, multiple floor plans and per-step tour overrides.

  The editor now saves `project.json` as v2, including through controlled host callbacks. It still opens v1 projects and uses existing v1 `viewer.json` files. Upgrade project readers and validators in the host before adopting the new editor.

  The editor also reconnects missing asset paths, replaces individual references, accepts a host asset picker, detaches shared styles while keeping the current appearance, and adds tour step duplication, reset, and timeline controls. Preview can switch floor plans, device layout styles, and the default geo-map basemap.

### Patch Changes

- 1713bb8: Crop cubemap scene-menu thumbnails to the front face so `PanoPlayer` no longer shows the vertical preview atlas as two stacked images.
- be83ff2: Show lazy `PanoPlayer` scene thumbnails as soon as a neighbor prefetch finishes, and keep guided-tour camera motion aligned with live video time across scene dissolves.

## 6.6.0

### Minor Changes

- Add guided tours, 360° video scenes, camera timelines, and timed hotspots. `project.json` can set `type` to `sphere` or `video`, optional `timeline` keyframes, hotspot `timeRange`, and `tour.steps`. `PanoTourControls` plays the tour. Existing projects stay on schemaVersion 1. The editor packages tile scenes; sphere and video sources stay host-owned.
- Add optional hotspot `onContextMenu`. The editor adds context menus, Shift+F10, keyboard timeline editing, and hotspot timing search.
- e08c04d: Add an optional player skin, one-level hotspot conditions, and editable guided-tour steps and camera timing. Existing projects stay on schemaVersion 1 and do not gain the new fields until an author sets them. `ProjectHotspotAction` now includes a `branch` variant, so exhaustive switches over that union need to handle it. A project that uses the new configuration needs this viewer.

### Patch Changes

- Keep guided tour playback in demand rendering, and seek or resume the step clock without skipping or stalling the current step.
- Pause panorama video, video hotspots, background audio, and built-in popup media when the viewer or page is hidden, then resume only tracks that were playing and still belong to the viewer.

## 6.5.0

### Minor Changes

- 16dd485: Add multi-floor maps, catalog search, and fewest-hop scene routes, and keep large lazy tours bounded when scene loads fail, cancel, or return.
- ac537b1: Add optional `loadPanoProject({ mode: "lazy" })` for on-demand scene descriptions, neighbor prefetch, and isolated scene error recovery in `ProjectScenes`.
- d1b9aba: Place cropped equirectangular images from GPano or explicit coverage, and add architectural, fisheye, and packed-stereo viewing without changing full-sphere projects.
- Add `createPanoQualityTrace()` for first-visible and sharp-frame timing. When `dpr` is omitted, slow frames lower the pixel ratio and constrained devices use a narrower automatic tile memory budget.

### Patch Changes

- Keep a cancelled lazy scene load from applying a stale result, and keep partial, fisheye, and packed-stereo views aligned when the camera or eye changes.

## 6.4.0

### Minor Changes

- Export `NATURAL_PANO_LOOK` (`clarity: 0.08`, other adjustments `0`) for a slight midtone clarity boost that does not shift color. It stays opt-in. Any non-zero `clarity` adds one luminance buffer draw.

### Patch Changes

- Hold sphere tile level across small field-of-view changes, and hide a coarser patch once every finer tile that covers it has loaded. Keep WebGPU offscreen targets in linear color space so accessibility matrices match WebGL. Use a denser sphere mesh on stronger devices, high-quality smoothing when fitting images to the GPU size limit, and untonemapped polygon hotspot fills.

## 6.3.0

### Minor Changes

- Add optional `hitArea` on image hotspots. `"content"` uses the padded opaque bounding box so pointer hits include transparent gaps inside that box. `"alpha"` stays the default and keeps hits on opaque texels only.

## 6.2.0

### Minor Changes

- 9121abb: Keep image hotspot anchors fixed during mobile size compensation and pulse-style animation. Point hotspots accept `anchor` (top-left origin) and `animationScale` (applied after sizing).
- 37b5d83: Add optional image hotspot animation presets (`breathe`, `swing`, `pulse`, `shake`) with author controls for period and intensity. Persist `anchor` and image `animation` in project JSON, keep the image point fixed through mobile sizing and motion, and expose editor plus Playground controls.

## 6.1.0

### Minor Changes

- Enlarge small floating hotspots on touch devices and narrow viewers. The built-in default targets a 44px short side and scales by at most 2×, without shrinking hotspots that are already large enough. Surface, portal, corner, polygon, polyline, and VR hotspots stay unchanged.

  Set `hotspotSizing` on `PanoViewer` or the project, or `sizing` on a hotspot. Omit a level to inherit the next one. `false` restores the uncompensated size. The tour editor can set the project default and override individual hotspots.

### Patch Changes

- Keep background audio from starting twice while a resume or unlock is still pending, and reuse the current sound when visibility changes.
- 0b2349b: Fix black or frozen panoramas when hotspots are present. Hotspot and overlay projection now follows the camera update while preserving automatic scene rendering on WebGL and WebGPU.
- Ignore browser pinch-zoom and touch callouts on the viewer surface. A touch counts as a tap only within the movement and hold limits, so a long press or a second finger no longer toggles playback or places a hotspot.
- d7a1103: Fix a black WebGPU canvas after resizing the viewer, rotating the device, or entering and exiting fullscreen.
- fbeb152: Keep WebGPU hotspot outlines and grids rendering when React Strict Mode replays effects. Release line resources after they are replaced or unmounted.
- 1152708: Keep hotspot titles, dialogs, and other viewer overlays inside the viewer's stacking context so they no longer paint above host page UI.

## 6.0.0

### Major Changes

- 3e87e5e: Default device orientation to gravity-based pitch and start heading at the current panorama view. Set `mode="relative"` on `Gyro` to keep the previous opening-pose calibration. Compass heading remains available through `absolute` and `north`. Gyro disable now levels the view by default. Set `exitMode="keep"` and `softstop={0}` to keep the previous exit behavior. MobileVR now follows gravity-based pitch so looking straight ahead after mounting the phone shows the horizon.

## 5.42.1

### Patch Changes

- Keep WebVR panel button fills readable while focus is a separate ring, hold the gaze reticle full briefly after a one-shot activation, and draw the current scene's selection and focus rings together.

## 5.42.0

### Minor Changes

- e306eaa: Show a centered play icon on paused `VideoHotspot` frames by default, and hide it with `showPlaybackIcon={false}`. Project video hotspots accept the same field.

### Patch Changes

- fe5f338: Keep WebXR sessions across a WebGL canvas handoff, reset ordinary gyroscope tracking after a screen rotation, and stop gaze from switching input modes or selecting hidden hotspots. Fallback VR also drops a cancelled fullscreen request, and a lost headset pose pauses gaze while tile selection keeps the last valid eyes.
- a38c7f0: Show a consistent rotate-and-exit prompt when a phone is upright in VR. Resume side-by-side stereo when the landscape viewport settles, without forcing the browser to lock its orientation.
- e7287c7: Fix MobileVR camera tilt and incorrect gyroscope steering when entering VR or rotating the screen on mobile devices.
- de4c063: Fix fallback VR eye projection, gyroscope touch offsets, and VR session cleanup. Each eye keeps its calibrated field of view and lens-center direction, sensor recalibration no longer applies a touch offset twice, and leaving VR drops in-flight permission, wake-lock, and presentation work.

## 5.41.0

### Minor Changes

- Smooth mouse regrabs during rotation coasting, and keep partial tiles behind a preview until a layer is complete.

  Pressing the mouse button again during rotation coasting slows the view to a stop over up to 96 ms. Movement within 1.5 CSS pixels of the press is treated as jitter. Dragging in the same direction blends into the remaining motion until the pointer catches up, and changing direction takes control immediately. A short, quick mouse stroke still keeps a brief coast. Touch and pen presses still hold the view immediately.

  Tiled panoramas give the preview image first use of the connection. After that wait, tiles may download, but partial tiles stay hidden until a preview is showing or a complete tile layer can cover the view.

## 5.40.0

### Minor Changes

- Refine pointer drag coasting and wheel or pinch zoom.

  Mouse, pen, and single-touch drags follow the grabbed panorama point, with about 10ms of smoothing during steady motion and alignment on release. A fast flick coasts in the last direction of movement. A slow drag or a pause before release leaves little or no coast. Angular speed follows the current projection, so a given flick travels a similar screen distance at different zoom levels. Pressing the mouse button again during rotation coasting briefly slows the view to a stop, and moving the mouse takes over from the displayed view. A touch or pen press holds the view immediately.

  Wheel and pinch zoom stay centered and use relative magnification. Discrete wheel steps keep a short tail, while continuous wheel input and pinches follow more closely. Starting a wheel zoom stops rotation coasting, and reversing zoom replaces the pending zoom. An explicit `zoomDamping` sets the following speed for every zoom input.

## 5.39.0

### Minor Changes

- Adapt tile loading and 360° video automatic quality to the device.

  When `maxTextureMemoryMb` and the tile concurrency props are omitted, the viewer sizes the cache for the device. Standard devices keep 128 MiB and the previous starting concurrency: 8 for a standalone `Tile`, and 4 for `SphereTile` and `Scenes`. Constrained devices use a smaller budget and fewer downloads. Strong devices with a large texture limit can use a larger budget, and planar viewers can use a larger backing canvas without changing the automatic zoom range. Concurrency then steps with sustained frame pressure and network speed. Panning frees download slots for newly visible tiles, and the viewer also requests tiles toward the zoom destination. Comparison panes share decoded tiles and download slots. Stereo and WebXR views rank tiles by the visible frustums.

  `PanoVideo` `autoQuality` still starts at the lowest eligible file and keeps `2048 × 1080` as the standard phone and tablet limit. It also steps down after buffering stalls or sustained dropped frames. A higher file can opt in with `decoding: { bitrate, framerate }` and a codec-qualified source type. Capable mobile and WebXR devices try it only after the browser reports smooth, power-efficient decoding and playback stays stable. In `frameloop="demand"`, visible panorama video requests a draw when the browser presents a new video frame. Browsers without video frame callbacks keep drawing during playback.

### Patch Changes

- Keep in-flight tile requests shareable until they settle when a scene cleans up its texture cache.

## 5.38.0

### Minor Changes

- Enter a portal by scrolling or pinching over a doorway when `enterOnZoom` is set. A single nearby doorway can be selected and stays selected for that gesture; zooming back out cancels while the destination loads. Touch devices load live detail for one visible doorway at a time and reuse static previews until the view changes.

## 5.37.0

### Minor Changes

- 7302bb3: Add eight creative panorama filter presets, adjustable style parameters, a draggable original comparison, and reusable filter controls for images and 360° video.

## 5.36.0

### Minor Changes

- On a top-level iPhone page, the MobileVR landscape fallback temporarily sets `viewport-fit=cover` so the panorama reaches both screen edges, and hides the rest of the page while that cover is active. The previous viewport is restored when the VR cover ends.

## 5.35.0

### Minor Changes

- On iPhones without element fullscreen, keep the landscape swipe prompt and add Continue viewing when the browser bars stay visible. MobileVR uses the same fallback when native fullscreen is unavailable. One-finger MobileVR dragging defaults to on for phones and adjusts yaw and pitch while the gyro keeps tracking.

## 5.34.0

### Minor Changes

- 6ad224c: Allow hosts to share panorama annotations as serializable scene snapshots, render them read-only, and control the annotation toolbar from their own UI.

## 5.33.0

### Minor Changes

- 0f43652: Drop one local image, video, or audio file onto the panorama to create a media hotspot in the editor. Images and videos retain their original aspect ratio and open with corner and rotation handles. The viewer exposes an optional `onPanoramaDrop` callback with the canvas drop position and native event.

## 5.32.0

### Minor Changes

- Add text marks to classroom annotations, and automatic quality for file-based 360 video.

  `PanoAnnotations` adds a text tool beside arrows, rectangles, circles, and freehand strokes. Choose Text, then click or tap the panorama to edit. Enter saves, Shift+Enter inserts a line, and Escape cancels. Selected text can change size, color, and transparency, move by drag or arrow keys, and change width from the right edge or Shift+Left / Shift+Right. Drawing tools share the color for new marks. In Browse, text follows its scene position at a fixed screen size.

  `PanoVideo` accepts `autoQuality` for aligned MP4 or WebM variants that set `width` and `height`. Auto starts at the lowest eligible variant and caps phones and tablets at `2048 × 1080`. Choosing a resolution locks it; `controller.setAutoQuality?.()` returns to Auto. Playback snapshots expose `autoQuality` when automatic file quality is available. Caption appearance accepts `maxWidth`.

### Patch Changes

- Keep handheld Android phones and tablets on MobileVR. Phone Chrome reports immersive-vr support only to offer discontinued Google VR Services, so those devices use the stereoscopic orientation view. Standalone headsets still enter an immersive-vr WebXR session.

## 5.31.0

### Minor Changes

- Customize classroom annotations and tune drag and zoom inertia.

  `PanoAnnotations` accepts `anchor`, `appearance`, `defaultCollapsed`, and `defaultStroke`. The toolbar can sit on any overlay edge, use a light or dark theme, start collapsed, and open with a chosen brush. Right-click a mark to confirm deletion. Changing a mark's width redraws its geometry. `PanoAnnotationsProps` is exported.

  `controls` on `PanoViewer` accepts `inertiaStrength`, `inertiaDamping`, `zoomInertiaStrength`, and `zoomInertiaDamping` for rotation and field-of-view coasting. Strength ranges from `0` to `3` and defaults to `1`; `0` disables that gesture's coasting. Damping ranges from `1` to `32` per second. Rotation defaults to `8`, wheel zoom to `6`, and pinch zoom to `12`.

  `PlanarTileViewer` accepts `minScale` and reports its automatic upper limit through `onAutoMaxScaleChange`. `PlanarTileViewer` and `PlanarTileCompare` accept `zoomDamping` and a `PlanarDragMotion` `dragMotion`, with separate pan and zoom inertia. Pan damping defaults to `12` per second. Zoom strength inherits the pan strength; wheel zoom damping defaults to `6`, and pinch zoom damping inherits the pan damping.

## 5.30.0

### Minor Changes

- Add panorama blur regions and an optional blur editor.

  `scenes[].blurRegions` stores rectangle, ellipse, and brush masks with `low`, `medium`, or `high` strength. `ProjectScenes` renders them automatically. Standalone `Sphere`, `SphereTile`, and `Tile` accept the same `PanoBlurRegion[]`. Preview images and tiles stay original; the blur is drawn at display time.

  Import `PanoBlurEditor` from `@ericchen1990/pano-view/blur-editor` and `@ericchen1990/pano-view/blur-editor/styles.css`. Mount it inside `PanoOverlay`. The host owns edit access and persistence. `PanoEditor` accepts `blurRegionEditor={PanoBlurEditor}` and saves regions through the existing project workflow.

## 5.29.0

### Minor Changes

- Add `PanoAnnotations` for session-local classroom markup. Mount it inside `PanoOverlay` and import the package stylesheet. The toolbar draws arrows, rectangles, circles, and freehand strokes, and a selected mark can change color, width, or transparency. Browse mode returns camera control while marks stay attached to the panorama. Marks and undo history are kept per scene until the component unmounts.

## 5.28.0

### Minor Changes

- Play the little-planet intro on `PanoCompare`. Both sides animate together once the first pair is ready, waiting briefly for full images or complete base tile layers and starting from previews when detail is slow. Camera input is ignored until the animation ends: navigation methods return `cancelled`, and `setView` and `reset` leave the view unchanged.
- Change `controls` mouse, keyboard, and touch at runtime. Turning touch off lets gestures scroll the surrounding page, and keyboard events stay on the viewer while camera input is locked.

## 5.27.0

### Minor Changes

- 5970c2b: Add independent light and lens flare styles to `PanoSun`, with colored flare palettes, adjustable flare size, and the existing effect as the default.

## 5.26.0

### Minor Changes

- Drag an open spatial dialog with a tracked WebXR controller by aiming at the header and holding the trigger. `PanoDialog` and `ProjectPopupDialog` include the handle. Composed or third-party dialogs can mark a header with `data-pano-dialog-drag-handle`.
- 76c25e9: Add WebVRMenu with text rows and action buttons. Custom menus and immersive video controls share scene anchoring, gaze and keyboard interactions, and controller grip toggling.
- Let `PanoVideo` control the immersive playback bar and captions separately with `vr`. VR inherits the screen-mode settings unless `vr.controls` or `vr.captions` overrides them. Grip or look-down opens the bar, captions float with the view, and entering WebXR keeps the current playback position, quality, and caption track.

### Patch Changes

- e70600f: Scale callout look-at enter angles with the current FOV so the on-screen hit area stays stable when zooming.

## 5.25.0

### Minor Changes

- 5ed3ad7: Improve AutoRotate startup: signed speed ramps for acceleration, deceleration, and reverse; yaw speed scales with FOV for consistent screen motion; and each start (including after interaction) eases FOV back to the initial view in parallel with the speed ramp, with an optional `fov` override or `false` to disable restore.
- 77da11d: AutoRotate waits `resumeDelay` (default 3000ms) after user interaction or completed lookTo/moveTo/zoomTo before starting or resuming. Pass `resumeDelay={0}` for the previous immediate resume, or `false` to stop after user interaction until `enabled` is toggled again (navigation still resumes after the default delay). Completed navigations keep their FOV; user-driven resumes still restore FOV. Inside Scenes, FOV restore targets the current scene's initialView.fov. Legacy `controls.autoRotate` follows the same rules.
- b8108ea: Make imperative view navigation FOV-aware when `duration` is omitted: duration scales with angular distance and field of view. The default profile accelerates from rest, cruises at 0.8 viewport heights per second, then decelerates to a stop (`acceleration` 1.2, `deceleration` 0.8). Per-call `speed` / `flyOut` and a viewer `navigation` defaults prop override this, and `prefers-reduced-motion` jumps immediately.

## 5.24.0

### Minor Changes

- f033f23: Keep wheel gestures over panorama viewers, planar tile viewers, comparisons, and the scene menu from scrolling the page. Nested scrollable controls still move when they have room, including at zoom limits.

## 5.23.0

### Minor Changes

- 5eb4bb2: Export offline JSON Schemas and the `pano-validate` command for authoring and validating static panorama projects and converter viewer documents.

## 5.22.0

### Minor Changes

- d160365: Add optional `showDividerHandle` for wipe comparison dividers. The centered handle is decorative; the whole divider remains the drag target. Defaults to hidden.

## 5.21.0

### Minor Changes

- aebf005: Add `PanoPerformanceMonitor` for FPS, frame time, and renderer stats inside `PanoOverlay`.

## 5.20.0

### Minor Changes

- 069a4ff: Add separate callout title and body font sizes, an optional callout font family, and optional `fontFamily` on viewer chrome.

  `appearance.titleFontSize` defaults to 15. `appearance.fontSize` remains the body size and still defaults to 13. Optional `appearance.fontFamily` styles both. Desktop overlays inherit the host page when it is unset; the WebXR raster path uses `system-ui, sans-serif`. Card padding now defaults to 12, and the accent bar keeps a gap from the card content. Fonts must already be available on the device or loaded by the host page.

  Optional `fontFamily` also styles planar viewer status and scene-picker text, video control labels, scene-load progress, the scene menu, the context menu, the geo map, and WebVR chrome and scene titles.

  The tour editor can set a callout's title size, body size, and font family.

## 5.19.1

### Patch Changes

- 76fcaba: Align callout accent bars with the leader stroke on the desktop overlay and the VR mesh, including vertical leaders that previously sat beside the line.

## 5.19.0

### Minor Changes

- 913f098: Add `CalloutHotspot` (`type: "callout"`): an animated leader-line card triggered by hover, click, look-at, or always-on, with configurable line direction, color, and length, and text/image content on desktop DOM and VR mesh paths.

## 5.18.0

### Minor Changes

- 1fe2d26: Add configurable buttons to the 360 video playback bar, including a VR headset icon when WebVR is available.
- 7c51776: Add `PanoGrid`, a debug reference grid for panorama space.

  Mount it alone inside `PanoViewer` when no panorama image is present, or beside `Sphere` / `Tile` to check alignment. Choose `projection="sphere"` for latitude/longitude lines or `projection="cube"` for a six-face grid, and adjust `divisions`, `color`, and `opacity`.

### Patch Changes

- fd816a4: Wake demand-rendered panoramas when video starts playing or finishes seeking. Keep WebXR sessions active when a device rejects the preferred refresh rate, and share the scene transition snapshot budget across both eyes in immersive WebGL.

## 5.17.0

### Minor Changes

- 3f4f345: Add optional `frameloop="demand"` on `PanoViewer` for idle power savings, and stop `PanoMap` from re-rendering on every yaw change.
- Let a portal doorway set its own arrival view, and author that doorway in the tour editor.

  A portal hotspot accepts optional `arrivalView` with `yaw`, `pitch`, and `fov`. It sets both the centered preview and the view after entry, in React and in project JSON. Without it, entry still uses the destination scene's `initialView`. `Scenes` accepts `previewOnly` to render configured previews without loading full images or tiles.

  In the tour editor, add a portal hotspot, resize and rotate its frame, choose the destination, and set a custom arrival view. Test portal entry plays the transition into that view.

### Patch Changes

- d97d42c: Fix WebGL scene transitions in simulated stereo and immersive WebXR by capturing and compositing per-eye snapshots.
- 16c27e5: Fix a crash when entering VR with a scene menu on WebGPU by using renderer-specific texture limits and anisotropy.

## 5.16.0

### Minor Changes

- dd8de87: Support map overlay sizes as CSS pixels or viewer percentages (`"40%"`), and redesign the tour editor library, inspector, and toolbar interactions.

  `presentation.width` / `height` now accept `number | \`${number}%\``. Existing numeric JSON remains valid. TypeScript callers that assumed a bare `number` need a narrow or resolve step. The editor lists use row actions, adds a resizable icon-rail layout, and exposes map size controls for both floor plans and online maps.

- dd8de87: Let online maps define inclusive zoom limits and an initial zoom in `project.json` and the tour editor.

  `geoMap` accepts optional `minZoom`, `maxZoom`, and `initialZoom` (Web Mercator 0–24). XYZ basemaps also accept `minZoom` beside the existing `maxZoom`. The player clamps gestures, fit, and locate to the intersection of project and basemap limits; with `initialZoom`, the first open keeps that zoom instead of auto-fitting spots.

- Calibrate a scene's virtual north and horizon, and keep hotspot anchors in the original image coordinates.

  Set optional `northYaw` to the viewer yaw when looking due north. An online map in the same viewer uses it for the radar bearing. Set optional `levelCorrection` with `pitch` and `roll`, in degrees, to level the panorama. `Scenes`, `ProjectScenes`, `Sphere`, `SphereTile`, and `Tile` apply that rotation. Camera views, view limits, and panorama pointer events stay in leveled viewer coordinates. Convert between image and viewer coordinates with `toLeveledPanoPosition` and `toSourcePanoPosition`. The tour editor saves both fields in `project.json` and ZIP exports, with undo support and a horizon guide.

- Translate built-in viewer controls, and switch the tour editor between English and Simplified Chinese.

  Wrap a viewer with `PanoUiTranslationProvider` and pass `translate(message)`. The function receives the default English text and should return it unchanged when there is no translation. Keep placeholders such as `{viewer}`. `PanoEditor` accepts `locale`: `"en"` (default) or `"zh-CN"`.

## 5.15.0

### Minor Changes

- 0e08e62: Add an imperative screenshot API that captures the current panorama view with optional hotspots and viewer overlays. Export PNG or JPEG with a configurable output width and JPEG quality. Camera feedback includes a bundled shutter recording and optional focus animations.

## 5.14.0

### Minor Changes

- 5e39cea: Add online scene maps for Google Maps, AMap, Baidu Maps, and XYZ tiles, with customizable markers, view-direction radar, configurable control layout, and Tour Editor authoring.

## 5.13.0

### Minor Changes

- 5e0c7b3: Add opt-in Directional 3D Sound to audio hotspots, with HRTF positioning, WebXR head translation, and per-source distance. Expose the settings in project JSON and the tour editor.

  Full-sphere 3D sound fades smoothly as the listener turns away, with a 12 dB reduction directly behind them.

- e2fbcd5: Add WebGL and WebGPU chroma keying for image and video hotspots, with project JSON support and live editing from a color picker or the original media.

## 5.12.0

### Minor Changes

- Add an optional `littlePlanetIntro` on `PanoViewer`. The first scene opens as a little planet and eases into its configured perspective view on WebGPU and WebGL. Pointer or keyboard input can end the intro early. Reduced motion, video, comparison, and VR use the regular view.
- bcdef24: Add an opt-in minimap to `PlanarTileViewer`. Its draggable rectangle shows the visible area and pans the image at the current zoom.
- Add `PanoSceneLoadProgress` for scene loading inside `PanoOverlay`. Choose `bar`, `ring`, `spinner`, `dots`, `wave`, or `pulse`, and show a percentage when a fixed set of required tiles can be counted. `getSceneLoadProgress` and `subscribeSceneLoadProgress` report the same progress without mounting the indicator.

## 5.11.0

### Minor Changes

- Add `PortalHotspot` for a doorway into another panorama. The opening follows the surface, previews the destination while panning, and can be a rectangle, circle, or ellipse with a solid or image frame. Enter by clicking, or by aiming and zooming when `enterOnZoom` is set. In a project, store the doorway as `type: "portal"` and point `events.click` at another scene.

  Keep the tiled sphere's base layer, then spend the remaining texture budget on the sharpest visible level instead of filling it with intermediate layers. Refresh tile detail when the camera projection changes.

## 5.10.0

### Minor Changes

- Add `PanoWeather` for rain and snow around the viewer on WebGPU and WebGL. Choose rain presets `drizzle`, `steady`, and `downpour`, or snow presets `powder`, `crystal`, `fluffy`, `star`, `fern`, and `needles`. Control density with `intensity`, drift with `wind`, snowflake size with `sizeRange`, and an optional fade plane with `groundY`.

  Add `PanoSun` for placing a sun in a panorama or enhancing a photographed sun. Size the disc, glow, and rays independently, and add an optional lens flare that follows the camera in the standard view.

  Show a panorama preview before the full image or tiles, and keep that preview until the detailed texture is ready. During a scene change, wait for the incoming tiled sphere's base level to cover the view before replacing the previous panorama. Cancel a scene preload that targets the panorama already on screen.

## 5.9.0

### Minor Changes

- Place VR hotspot tooltips on the hotspot edge from the midpoint between the eyes, using the pre-VR viewer height for fixed sizes and gaps. Floating hotspots face that midpoint, stay at least 2 world units away, and match their monoscopic screen fraction from the actual eye projections. Export `hotspotSurfaceDistance` for the world distance from the panorama origin to a `mode="surface"` hotspot plane.

## 5.8.1

### Patch Changes

- Keep spatial hotspot tooltips a stable size and offset in simulated stereo and immersive VR when the head turns or the monoscopic field of view changes. Ignore mouse-wheel zoom while WebVR is presenting, and multisample the offscreen stereo eye buffers on WebGL and WebGPU when antialiasing is enabled.

## 5.8.0

### Minor Changes

- Add a native WebGPU renderer with automatic WebGL fallback. `PanoViewer` defaults to `renderer="auto"` and exposes `getRendererBackend()`. WebGPU covers filters including clarity, comparisons, scene transitions, simulated stereo, and immersive VR when the browser supports `XRGPUBinding`.
- c0d8a0f: Add four-corner placement for image and video hotspots. Anchor each texture corner to a panorama position, reshape and rotate the hotspot in the editor, and preserve the final corners in project JSON and ZIP files.

## 5.7.0

### Minor Changes

- 544860f: Add `PanoCompare` for synchronized panorama pairs with a draggable wipe or two complete views in horizontal and vertical layouts. Customize the divider color and width, and set the shared zoom range with the viewer's field-of-view limits.
- 15c709e: Add `PlanarTileCompare` for synchronized tiled flat images. Compare image pairs with a draggable wipe or equal panes, customize the divider, and set zoom limits. Switch between pairs while keeping the current images visible during loading.
- 14d3d5f: Add PlanarTileViewer for panning and zooming a single flat image with multiresolution tiles generated by pano-converter.

  Add momentum and elastic edges to drag and pinch gestures, with smooth wheel and button zoom.

  Expose maximum and opening zoom, drag motion preferences, and zoom control visibility.

## 5.6.0

### Minor Changes

- a4b67ec: Protect PanoVideo from frames that exceed the renderer's texture size limit and add an optional fallback variant for playback capability errors.

### Patch Changes

- Show the selected panorama video quality immediately in the control bar and menus. Name wide equirectangular renditions from their encoded width, label other renditions by height, and keep automatic mode updated from the decoded frame.

## 5.5.0

### Minor Changes

- 7f7fff9: Support HLS in PanoVideo with automatic and manual quality selection, playback resolution reporting, and buffered quality handoffs on the native HLS path. Handle in-band, alternate, and absent audio tracks.
- Toggle `PanoVideo` playback from a panorama click or tap, and show a centered play button while paused. Both are on by default in screen mode, including fullscreen, and stay independent of the control bar.
- 838f6bd: Add real-time exposure, saturation, contrast, and local clarity adjustments to `PanoFilter` for panoramic images, tiles, and video.

## 5.4.2

### Patch Changes

- Keep a scene menu thumbnail's selection border as one rounded frame after a pointer press. Pointer focus no longer stacks a square outline on that border.

## 5.4.1

### Patch Changes

- Select a scene menu thumbnail on release unless the strip actually scrolls. A short press switches to the pressed scene, and a drag past the movement threshold only scrolls.

## 5.4.0

### Minor Changes

- Expose getIframeSupport on viewer handles and usePanoViewer to distinguish native iframe rendering from limited same-origin spatial snapshots and unsupported cross-origin spatial content.

## 5.3.4

### Patch Changes

- Always snapshot spatial dialogs with the compatible renderer. The experimental HTML-in-Canvas path can crash the browser process. Abort an in-flight capture when its panel closes or is replaced, so a finished obsolete task cannot unlock the next panel's capture.

## 5.3.3

### Patch Changes

- 081d595: Resolve spatial overlay roots at clone time (and again after the body snapshot) so markers that mount during the async HTML capture are hidden from the dialog bitmap and still receive a foreground layer. This prevents host model markers from briefly appearing behind the live model canvas in VR.

## 5.3.2

### Patch Changes

- d56abf4: Keep markers on the host model example above the model in VR. The example registers those DOM roots with `getOverlays()`, so the spatial panel composites them after the live canvas.

## 5.3.1

### Patch Changes

- ce4648c: Preserve a successfully captured spatial dialog when optional annotation layers fail, and retry the uninterrupted clone path when a yielding HTML capture is interrupted. One broken model marker can no longer blank the dialog or suppress the other annotations.

## 5.3.0

### Minor Changes

- ac97638: Add optional `getOverlays()` on `PanoSpatialControlAdapter` so a host can supply DOM model annotation roots. The spatial renderer captures those layers separately, composites them after the live canvas, and keeps source visibility and occlusion authoritative for both rendering and gaze. Titles and popovers inside an annotation root keep their overflow.

  Keep VR spatial panel HTML markers updating during continuous model rotation instead of waiting for DOM changes to stop. Yield between HTML cloning slices so panorama rendering and input can run, and only mark bound controls as gaze-active so hovering a plain host button does not invalidate the whole capture. Completed captures and errors still cannot update a closed or replaced panel.

## 5.2.0

### Minor Changes

- 956e5ca: Add view-relative vertical following to `WebVRSceneMenu`, with a new `followPitch` option enabled by default. Navigation smoothly follows head pitch, pauses during intentional aiming, and resumes after looking away. Prevent automatic recovery from locking at the reticle or triggering gaze actions, and keep complete controls inside both eye frustums, including when looking toward the floor.

  Open compact, flat and arc scene menus at the current heading and pitch, keep them anchored while browsing, and reanchor navigation when closing. Use `followPitch={false}` to retain horizontal-only following or `follow={false}` for fixed navigation.

### Patch Changes

- 7f39090: Clear shorthand and logical bottom corner radii on dialog snapshot clones when appending spatial controls, keeping both content-to-controls seam corners flat in the final raster. Match the automatic control footer background to its dialog.

## 5.1.0

### Minor Changes

- 6a5cb57: Add optional `hasAudio` on media and video playback snapshots. Library controls hide mute and volume only when an audio track is confirmed absent; unknown detection still shows them. Volume stays limited to 0–1, and source or track changes refresh the result.

### Patch Changes

- edba9bf: Fix VR tooltip spacing, unify spatial control groups, improve reticle contrast, and preserve open-dialog media playback on VR exit. Allow hosts to opt media out of automatic controls with data-pano-media-controls="none".

  Keep automatic model controls visible independently of gaze moving between the model, text, scroll arrows and footer buttons.

## 5.0.0

### Major Changes

- Default `VideoHotspot` `muted` to `false`. Callers that need silent playback must pass `muted`. New editor video hotspots use the same default; hotspots that already store `muted` are unchanged.

### Minor Changes

- Add `WebVRSceneMenu` for scene selection in WebXR, MobileVR, and desktop simulated VR, with compact, flat, and arc layouts, pagination, `focusColor`, and control placement that follows the open menu.

  Add `showVisited` and `visitedLabel` on `PanoSceneMenu` and `WebVRSceneMenu`. Add `WebVR` `interactionMode` (`auto`, `gaze`, or `pointer`) and expose the active input state.

  Add automatic per-video VR controls, poster and first-frame previews, clipping, resource cleanup, and playback-blocked feedback. Keep controller mute and volume across readiness changes, and keep dialog scrolling correct after resize.

## 4.1.0

### Minor Changes

- bf859eb: Add VR-only customizable icon controls for media, models and scrolling, spatial control surfaces, and a VideoHotspot media controller ref. Keep dialog scroll controls available alongside model operations.

## 4.0.1

### Patch Changes

- Publish through GitHub Actions using npm Trusted Publishing (OIDC) with provenance. No runtime or public API changes.

## 4.0.0

### Major Changes

- 28e58f7: Share one eight-way overlay anchor for the scene menu and floor-plan map. Map presentation is `panel` or `dialog`, and a panel slides off-screen instead of shrinking to a button.

### Minor Changes

- 346e214: Add a `toggle` prop on `PanoSceneMenu` and `PanoMapOverlay` so hosts can replace the edge-tab icon and restyle that button.

## 3.10.0

### Minor Changes

- 1cb8c99: Add `PanoOverlay` so screen-plane UI can sit beside scene children and stay visible in fullscreen.
- 57eae1b: Extend WebVR with Cardboard tray lens centering, MobileVR gyro options (`absolute`, `north`, `friction`, `touchSupport`), WebXR quality controls (`oversampling`, `foveation`, `frameRate`), and `resetSettings`.
- d6614ec: Add Cardboard DPDB auto screen-size lookup for MobileVR, fade session Exit/Setup chrome after idle, and expose reactive `getVRState` / `subscribeVR` so hosts own the Enter VR button (built-in Enter control removed).

### Patch Changes

- 7ba6105: Filter cube and equirectangular tiles with mipmaps, and choose a level that keeps the left and right edges of a wide view near one texel per pixel. Mipmaps still anti-alias the minified center.

## 3.9.0

### Minor Changes

- 9f0222a: Add configurable pan/scroll inertia and edge bounce for floor maps and `PanoSceneMenu`, with editor toggles for map drag motion.
- e5cc6af: Add runtime size, position, dialog, and zoom props on `PanoMapOverlay`, plus `initialScale` on `PanoMap`, with clearer floor-plan usage docs.
- aa67c00: Add `loop` to `PanoSceneMenu` for wrapping previous/next, draw the active selection ring above the thumbnail, and support `appearance.labelAlign` for scene title alignment.
- cfb0fe5: Add `PanoSceneMenu`, a scrollable thumbnail scene picker for `renderOverlay`, with placement, `align` (default center), inset, size, collapsible slide-off chrome with an inner-edge toggle, end arrows, and customizable appearance.

## 3.8.0

### Minor Changes

- d530fc7: Add project floor-plan maps with scene spots, yaw-linked sectors, docked or dialog presentation, and editor authoring.

  Map editor: keep zoom controls readable over light imagery, drag the sector itself for heading, and author solid or gradient fills plus sector border color/width/opacity.

  Sector opacity scales the whole fill in gradient mode; stop opacities only define the relative fade.

  Configurable `maxScale`, stricter fixed vs zoom interaction, and map-spot delete from the library list plus Delete/Backspace.

  Dock map chrome to the full viewer instead of the screen-visible intersection so parent scroll does not move or shrink it.

## 3.7.0

### Minor Changes

- 0448aab: Add an iPhone landscape fullscreen fallback that scrolls Safari’s URL and toolbar away when the Fullscreen API is unavailable, including swipe prompts, viewer/VR session wiring, and touch passthrough while bars are visible.

## 3.6.7

### Patch Changes

- Republish the gyro follow and stability fixes after npm staged 3.6.6 without making it publicly available.

## 3.6.6

### Patch Changes

- 3307312: Make gyro follow device orientation on the same frame, reclaim touch offsets at view limits, and keep heading stable near the zenith and across sensor discontinuities.

## 3.6.5

### Patch Changes

- Clear hotspot drag click suppression with an explicit capture option, so the next press is not swallowed when the event target ignores the boolean capture flag.

## 3.6.4

### Patch Changes

- Keep a dragged hotspot fixed to the grabbed point after the pointer leaves it, and do not treat the release as a click. Draw the selection border outside the hotspot. Delay panorama pointer capture so starting a hotspot drag is not cancelled.

## 3.6.3

### Patch Changes

- Keep panorama dragging continuous when the pointer crosses a pole, including while the camera is aimed at one.

## 3.6.2

### Patch Changes

- e3b2856: Finish each panorama drag on pointer release and base flick inertia on the latest pointer motion, so repeated drags no longer stall or coast from a lagged sample.

## 3.6.1

### Patch Changes

- Fix mouse, pen, and single-touch panorama dragging to keep the grabbed image point anchored across viewport sizes and zoom levels. Smooth fast drags with frame-aligned input and a short following filter, retain release inertia, and preserve pending input when rebasing after zoom or resize.

## 3.6.0

### Minor Changes

- 9c30a8f: Support click, pointer enter and pointer leave actions, host-owned custom actions with JSON parameters, unified cancellable events, and schema-driven editor forms with isolated preview callbacks. Preserve legacy click configuration and include all triggers in reference validation and exports.
- 426fba5: Add an embeddable panorama editor and a browser-only local-directory editor in the playground. Author scenes and all nine hotspot types, undo edits, preview tours and export portable project.json without uploading or persisting local files. Hosts can supply their own asset picker, saving and cancellable image conversion callbacks. Expose the viewer's shared hotspot resource resolver for editor rendering, and support optional audio format hints for blob and other extensionless audio URLs.

  Start the playground editor with a ready-made sample tour and downloadable sample files. Add or replace scene sources by dropping or selecting converted panorama directories, keeping their resources local and isolating filenames across imports.

  Distinguish online scene URLs from local folders in the import UI, explain resource and browser requirements, and reject local paths in online URL inputs.

  Nest hotspot lists under their scenes, replace the type toolbar with an Add hotspot picker, and expose per-hotspot edit and delete actions with undo support.

  Replace the scene actions section with drag handles for reordering and inline scene deletion. Confirm both scene and hotspot deletion, with named targets, keyboard support and undo. Preserve the mounted viewer when only scene order changes.

- b9b2bfc: Add viewer-local DOM overlays and modal interaction coordination, plus optional composable dialogs through the new ui entry and stylesheet. Keep overlay content mounted across element fullscreen changes.

### Patch Changes

- 91a4598: Discard stale drag velocity on release and stop inertia when touch or mouse input is cancelled or loses pointer capture. Keep fresh drag flicks and camera smoothing, while avoiding additional synthetic inertia on wheel and trackpad zoom.

## 3.5.0

### Minor Changes

- 5ca1447: Emit a portable viewer.json alongside panorama conversion output. Add browser-safe data loaders and ProjectScenes for static multi-scene tours, hotspot rendering and scene navigation, with cloud URL mapping and bilingual integration FAQs.

  Improve text hotspot rasterization as the viewport and field of view change. Clarify bilingual rendering, resource-loading, playback, and integration documentation, and correct migration examples.

## 3.4.2

### Patch Changes

- 591feed: Keep 360 and hotspot videos inline in WeChat, QQ, and UC, and stop picture-in-picture or remote playback from taking the texture source.

## 3.4.1

### Patch Changes

- Hide the browser focus ring on the WebGL canvas when KeyboardControls focuses it for keyboard navigation.

## 3.4.0

### Minor Changes

- 16e58fa: Load incoming panorama detail during scene transitions instead of waiting until the blend finishes. Add optional `transitionWaitForDetailMs` to hold the outgoing snapshot until the current view is sharp or the limit elapses.

## 3.3.0

### Minor Changes

- Add SphereTileScene support to Scenes so equirectangular multiresolution tiles can use dissolve and every existing scene transition alongside sphere and cube-tile scenes. Share tile texture memory and request concurrency across both tiled projections, and document the new scene type.

  Expose onSceneReady for first-scene readiness and incoming-camera setup after the outgoing snapshot has been captured.

## 3.2.3

### Patch Changes

- Update the panorama canvas throughout container resizing instead of waiting for the default measurement debounce after panel dragging stops.

## 3.2.2

### Patch Changes

- Keep fixed billboard hotspots the same screen size at the viewport edges, preserve translucent image borders, and defer label DOM root disposal until the scene commit completes, including Strict Mode and rapid scene/visibility changes.

## 3.2.1

### Patch Changes

- Accept the full React 19 line as peer dependencies. The previous upper bound stopped before 19.3 even though this package has no dependency on that cutoff.

## 3.2.0

### Minor Changes

- 04ddb9e: Add SphereTile for spherical krpano and raw Deep Zoom pyramids with explicit index bases with view-dependent loading, bounded caching, retries and source cleanup. Add display-space RGBA color matrices for panoramas and optional hotspot textures, plus tooltip font family, line height and letter spacing controls. Preserve existing cube Tile and Sphere APIs.

## 3.1.3

### Patch Changes

- dc8c043: Do not treat sticky user activation as autoplay permission. Optimistically activate when Web Audio is already running, but keep waiting for a real gesture only if this attempt requested video and autoplay policy still blocked it.

## 3.1.2

### Patch Changes

- bf0cf45: Unlock audible media on the HTML activation-triggering event (`pointerup` for touch/pen, `pointerdown` for mouse) and keep waiting if the first gesture is blocked.

## 3.1.1

### Patch Changes

- 7a5c55b: Replace the default visible "Tap to enable sound" entry layer with silent media activation on the first user gesture when the browser requires one. The `onActivate` callback and `viewer.activateMedia()` API are unchanged.

## 3.1.0

### Minor Changes

- Add `lookTo`, `moveTo`, `zoomTo`, and `lookToHotspot` to the PanoViewer handle for animated navigation. Existing `setView` and `reset` remain immediate.

## 3.0.0

### Major Changes

- 36b3b88: Add default media-activation entry UI for children that begin playback, with host-controlled audio activation controls, mobile safe-area chrome, and inline iPhone video safeguards. Set `mediaActivation={false}` to retain the 2.x entry behavior.

## 2.5.1

### Patch Changes

- Forward video and background-audio playback snapshots through `subscribeVideo` / `subscribeBackgroundAudio`, persist imperative background-audio volume across scene changes, and reset uncontrolled playing state when a track ends.

## 2.5.0

### Minor Changes

- 37d49ea: Add `usePanoViewer` to wrap `PanoViewerHandle` methods in a reusable parent-side hook.

## 2.4.0

### Minor Changes

- Add an imperative `PanoViewerHandle` API for fullscreen, scene switching, WebVR, video playback, and background audio control so host apps can build custom viewer UI from a single ref.

## 2.3.0

### Minor Changes

- e6bd44f: Add `AudioHotspot` for directional panorama sound sources. Playback uses bundled Howler.js (hosts do not install `howler`); look-away `range` fades volume and stereo pan follows the camera. Hosts with exhaustive switches over `HotspotDefinition` need to handle `audio`.
- 55776b8: Add `BackgroundAudio` for a non-spatial tour or per-scene soundtrack. `src` is the shared track; `sources` plus `sceneId` select per-scene audio, with crossfade on track changes. Render it beside `Scenes`, not inside `renderHotspots`.

## 2.2.2

### Patch Changes

- 43d04ab: Always suppress the browser native context menu on PanoViewer, including chrome and overlays. `contextMenu={false}` no longer restores the native menu.

## 2.2.1

### Patch Changes

- 7889f3d: Apply `box-sizing: border-box` to `.pano-context-menu-item` so `width: 100%` plus item padding does not overflow the menu in hosts without a global CSS reset.

## 2.2.0

### Minor Changes

- d9c2d02: Ship built-in HTML chrome styles as `@ericchen1990/pano-view/styles.css` instead of requiring Tailwind CSS v4 and an `@source` scan of this package. Host apps should import that stylesheet once; Tailwind is no longer part of the install contract.

## 2.1.0

### Minor Changes

- 0e415fc: Add required `previewUrl` to `Sphere` and `SphereScene` so a low-resolution 2:1 image displays while the full source loads. Relative paths resolve against the directory of `src`.
- 6d186ba: Make Tile `previewUrl` required and resolve it relative to `baseUrl`. Copy krpano `<preview url>`; a common atlas for this package is `previews/cube-vertical.webp`.

## 2.0.0

### Major Changes

- 6319343: Move the built-in HTML chrome to Tailwind CSS utility classes. Host apps must
  install Tailwind CSS v4 and add an `@source` entry that scans
  `@ericchen1990/pano-view`; otherwise video controls, captions, context menus,
  tooltips, and accessibility-only chrome render without their default styling.

### Minor Changes

- c7a0b9f: Add a WebXR-first WebVR component with MobileVR and simulated desktop fallbacks, built-in session chrome, headset calibration, and VR lifecycle events.
- 92508b4: Add an opt-in Gyro component for device-orientation panorama control, including relative and compass modes, touch offsets, sensor permission handling, and gyro lifecycle events.
- cd8e9be: Add cinematic scene-transition presets on top of the existing GPU snapshot overlay, including directional grid wipes, hex dissolve, clock wipe, ripple, zoom blur, film burn, shatter, particles, and glitch.
- d28ee13: Add hotspot `pointerEvents` (`"auto"` | `"none"`) so a hotspot can ignore mouse, touch, and pen hits while remaining visible.
- 6640f55: Add hotspot `tooltipAppearance` so tooltip bubbles can customize background, text color, border, corner radius, shadow, padding, and font size. Defaults match the existing built-in theme.
- 72b1a7a: Add a PanoFilter component that applies color and artistic looks to Sphere, Tile, and PanoVideo sources without tinting hotspots.
- 475d9b2: Add PanoVideo for equirectangular 360 playback on the panorama sphere, with overlay controls (including resolution switching) and configurable WebVTT captions.
- d043f79: Add `strokeDashSize` and `strokeGapSize` to polygon and polyline hotspots so outlines can use a custom dashed stroke in CSS pixels.
- 3cdba78: Change TextHotspot `fontSize` from a 0–1 texture-height fraction to canvas pixels (default 96). Existing values such as `0.18` must be updated to pixel sizes.
- bcd969c: Align video control popovers with the volume slider spacing and add caption menu settings for subtitle size and background opacity.

### Patch Changes

- a05cd19: Add WASD to the default KeyboardControls look bindings alongside the arrow keys.
- a0bab64: Focus the WebGL canvas on pointer down so KeyboardControls receive key events after clicking the viewer.
- b018d0e: Fix hotspot tooltip overlapping rotated graphics by anchoring tooltips to the hotspot's projected screen bounds.
- 8ab6f5c: Fix simulated WebVR pointer lock so mouse look actually engages after fullscreen, and keep fallback VR sessions awake across tab visibility changes.

## 1.0.0

### Major Changes

- 80d39ba: Rename public viewer components and related types:

  - `PanoView` → `PanoViewer`
  - `PanoramaScenes` → `Scenes`
  - `PanoViewProps` / `PanoViewHandle` / `PanoViewState` / `SetPanoViewOptions` → `PanoViewer*`
  - `PanoramaScene` / `PanoramaScenesProps` / `PanoramaTransition*` → `Scene` / `ScenesProps` / `SceneTransition*`

  No compatibility aliases are provided.

### Minor Changes

- 8f11ad0: Render MouseControls, TouchControls, or KeyboardControls as a PanoViewer child to override that channel's properties without first setting the channel to false. AutoRotate remains off until explicitly mounted.
- 107f1d8: Add hotspot tooltips with text and/or image content. The default trigger keeps the bubble visible; hover and click-to-pin are optional. Placement (`top` / `bottom` / `left` / `right`) and pixel offset from the hotspot edge are configurable.
- 546bf3d: Add a canvas cursor for panorama drag and hotspot hover, with viewer-level `cursors` overrides and a per-hotspot `cursor` prop.
- 0ec0f59: Add `TextHotspot` and `IframeHotspot` point types, including serializable `HotspotDefinition` variants. `@react-three/drei` is a new peer dependency used to project iframe content. Hosts with exhaustive switches over `HotspotDefinition` need to handle `text` and `iframe`.

### Patch Changes

- 33e3c7b: Stop point-hotspot planes from occluding other hotspots through empty texels. Transparent pixels no longer write depth or capture pointer hits, so graphic/image/text/sequence shapes no longer clip polygons behind their rectangular bounds.

## 0.2.0

### Minor Changes

- 1c80665: Add a composable KeyboardControls component with customizable key bindings for look, FOV, and scene switching.
- 5239062: Add default MouseControls and TouchControls, fold view runtime out of PanoramaControls, and expand shared control options (invert, bouncingLimits, fovSpeed, frictionStop) with per-channel overrides.
- 9755b73: Add a default panorama context menu with reusable presets (`resetView`, `fullscreen`, `separator`), `prepend`/`append` helpers, custom items (icons/images/separators), and appearance including opacity.
- 5f9766b: Add PanoEvents and usePanoEvents for viewer-level panorama events (view, interaction, idle, fullscreen, resize, auto-rotate), backed by a shared event bus.

## 0.1.6

### Patch Changes

- Support 90-degree pole positions and configurable hotspot transforms

## 0.1.5

### Patch Changes

- Document the configurable preview atlas face order and its default layout.

## 0.1.3

### Patch Changes

- Align workspace package naming with the published `@ericchen1990/pano-view` package.
