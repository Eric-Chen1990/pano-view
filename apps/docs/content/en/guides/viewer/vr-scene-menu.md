# WebVRSceneMenu

Mount beside `WebVR` and `Scenes` inside `PanoViewer`. This native spatial menu appears in WebXR, MobileVR and desktop simulated VR. Previous/next buttons surround a circular scene-menu button below the current view. Opening it reveals a curved thumbnail grid with pagination, gaze/pointer controls and accessible keyboard buttons. The active scene has a border and check mark; reopening locates its page.

```tsx
<WebVRSceneMenu
  items={[
    { id: "hall", thumbnailUrl: "/hall.webp", title: "Hall" },
    { id: "garden", thumbnailUrl: "/garden.webp", title: "Garden" },
  ]}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
  columns={4}
  rows={3}
  appearance={{ labelPlacement: "center", selectionColor: "#ffffff" }}
/>
```

Items reuse `PanoSceneMenuItem`. Titles default to centered image overlays, wrap to two lines and truncate with an ellipsis. Empty titles fall back to IDs; accessible names retain the full title. Thumbnail sources must permit cross-origin image access. Cards remain selectable when images fail.

| Prop | Default / range |
| --- | --- |
| `layout` | `"compact"` (default, original curved grid), `"flat"` (flat wall), or `"arc"` (independent flat cards around the viewer) |
| `displayMode` | `"paged"` (default) or `"all"`; all mode grows rows, ignores `rows`, and hides paging controls |
| `arcAngle` | 180°; clamped to 60–360°, used only by arc layout |
| `columns`, `rows` | compact/flat: 4 columns; arc: automatic (8 at 180°, 16 at 360°). Column ranges: compact 2–4, flat/arc 2–24. Paged rows: 3, range 1–3 |
| `loop` | `true`; wraps scene navigation, never pagination |
| `closeOnSelect` | `true`; use `false` for continuous browsing |
| `follow` | `true`; collapsed navigation follows the view smoothly and pauses for aiming; `false` keeps the original fixed heading/world pitch |
| `followPitch` | `true`; requires `follow`; `false` restores horizontal-only following |
| `navigationPitch` | −25 degrees; −40 to −15; view-relative offset when both follow options are enabled (reduced automatically to fit the actual eye frustums), otherwise fixed world pitch |
| `distance`, `scale` | 2 meters, 1; ranges 1.5–3, 0.75–1.25 |
| `fadeDurationMs` | 200; 0–600ms, respects reduced motion |
| `showTitles` | `true` |
| `showVisited`, `visitedLabel` | `false`, `"Visited"`; icon-only visit badge and its accessible description |

Dwell timing inherits `WebVR.cursorDwellMs`. `activeId` owns selection; `onSelect` requests navigation from the host, which retains scene loading/error handling. Dialogs and VR Setup temporarily hide the menu. Empty lists render nothing; a single scene disables previous/next navigation.

The bounded `appearance` interface includes `controlColor` (white), `controlBackground` (`transparent`), `controlOpacity` (0.75, range 0–1), `selectionColor` (white), `focusColor` (`#7dd3fc`), `selectionWidth` (4, range 0–8), `borderRadius` (8, range 0–48), `labelColor` (white), `labelBackground` (`transparent`), `fontSize` (28, range 16–48), `fontFamily` (`sans-serif`), and `labelPlacement` (`"center"` or `"bottom"`). Scene outlines meet the thumbnail edge from the outside. Selected, gaze and keyboard-focus borders share `selectionWidth`; zero hides them while retaining a separate keyboard-focus indicator. The optional visited check icon is independent of selection and remains visible at zero border width. The current scene uses `selectionColor`; gaze and keyboard focus use `focusColor`. A focused current scene keeps both rings, with focus drawn outside the selection border. Sizes use reference-canvas pixels and follow the overall scale. Exports include `WebVRSceneMenuProps`, `WebVRSceneMenuAppearance`, and `DEFAULT_WEBVR_SCENE_MENU_APPEARANCE`.

`showVisited` and `visitedLabel` follow the same session and scene-ready rules as `PanoSceneMenu` above. The badge remains visible when `showTitles={false}` or a thumbnail fails to load. Dialogs, VR Setup, pagination and VR re-entry preserve the shared viewer history.

The `/webvr` example teaches VR entry, exit, capability events and gaze activation. `/vr-scene-menu` includes behavior, layout and appearance controls, editable scene titles, a 25-scene pagination fixture, reset, and a regular scene menu for checking shared visit history across VR entry/exit. `/spatial-controls` teaches media, model and scrolling targets; `/immersive-tour` combines them. Settings live in page state only.

The floating navigation is a compact button group with equal-height icons, transparent backgrounds and subtle shadows for contrast against the panorama.

Vertical following is enabled by default. Navigation starts below the current view and eases toward the configured offset with a 0.2-second time constant, without following head roll. A head-driven approach toward the buttons holds their pitch so they do not escape a slow gaze movement; aiming near the buttons, pointer/ray hits and keyboard focus pause both axes. Looking away resumes recovery, and stopping outside the aiming region recenters the toolbar instead of leaving it at an old height. Automatic recovery does not acquire an aim lock as it passes the reticle; gaze activation is disabled during recovery to prevent accidental selection. The view-relative offset also works when looking toward the floor, without a fixed world-pitch clamp pushing the toolbar above the view. Set `followPitch={false}` for the previous horizontal-only behavior, or `follow={false}` for fixed navigation. Closing the grid reanchors navigation below the current view before fading it in.

Flat and arc layouts use bounded texture atlases. Compact/flat default to four columns; arc defaults to one column per 22.5° (8 for a semicircle, 16 for a full circle). Compact supports 2–4 columns; new layouts support 2–24. Paged rows default to 3, clamped to 1–3. All mode extends the wall without shrinking cards, so large lists require more looking around. All three layouts open at the current heading and pitch (limited to ±75°, without head roll), then follow translation but not head rotation. New layouts keep close/paging controls in a separate forward control strip. The `/vr-scene-menu` playground exposes layout, display mode, and arc angle; leave columns blank for automatic defaults.

VR scene titles default to a transparent background with a subtle dark text shadow. Menu textures use 2× raster resolution, mipmaps and anisotropic filtering while layout and hit areas remain unchanged.

## iframe rendering capabilities

`viewer.getIframeSupport()` (also on `usePanoViewer()`) returns a stable snapshot. Subscribe with `subscribeVR` when the presentation changes. Normal and element-fullscreen rendering report `{ sameOrigin: "native", crossOrigin: "native" }`. Current WebXR, MobileVR and simulated VR spatial panels report `{ sameOrigin: "limited", crossOrigin: "unsupported" }`. Limited means same-origin snapshots and basic interaction only; forms, keyboard input and dynamic content are not guaranteed. Native describes browser rendering, not permission to embed a particular URL (CSP, sandbox, redirects and response headers still apply). This method does not load or inspect URLs.
