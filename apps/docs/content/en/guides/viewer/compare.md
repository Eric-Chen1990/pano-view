# PanoCompare

Use `PanoCompare` as the panorama source inside `PanoViewer`. Each entry pairs two `sphere`, `tile`, or `sphereTile` source definitions. Give the pair a stable, unique `id`.

```tsx
<PanoViewer viewLimits={{ fov: { min: 35, max: 90 } }} style={{ height: 480 }}>
  <PanoCompare
    scenes={[{ id: "room", before: originalRoom, after: renovatedRoom }]}
    presentation="split-view"
    layout="left-right"
    dividerColor="#38bdf8"
    dividerWidth={4}
  />
</PanoViewer>
```

`presentation="wipe"` is the default. Both images use the full viewer projection, and the draggable divider reveals part of each image. `"split-view"` gives each image a complete, centered view in an equal pane. Both presentations support `"left-right"` (default) and `"top-bottom"`. Use `split` with `onSplitChange` to control the wipe from 0 to 1, or use `defaultSplit` to set its initial value (default 0.5). Switching to split view moves the two camera centers outward. Switching back brings them together. Layout changes crossfade. Both transitions respect the system’s reduced-motion preference.

Use `activeSceneId`, `defaultActiveSceneId`, and `onActiveSceneIdChange` as with `Scenes`. Pair IDs work with the viewer's scene navigation and `PanoSceneMenu`. A pair stays visible until both incoming sources can be displayed. Tiled sources use their previews for this handoff. `onSceneReady(id)` fires when the pair takes over. `onSceneError({ sceneId, side, error })` reports a load failure that prevents the switch. The current view carries forward, with any fields supplied by the new pair's `initialView` applied on arrival.

Set the shared zoom range with `viewLimits.fov` on the containing `PanoViewer`.
It sets the vertical field of view in degrees. Smaller angles zoom in further.
`dividerColor` and `dividerWidth` customize the line in both presentations.
They default to white and `2` CSS pixels. Non-positive or non-finite widths
use the default. Set `showDividerHandle` to show a centered drag hint on the
wipe divider. The handle is decorative; the whole divider remains the drag
target. Split view never shows the handle.

`renderHotspots(scene)` mounts one set of hotspots, projected into both panes in split view. Viewer overlays, dialogs, and hotspot actions are shared. An embedded iframe has a separate document in each pane. When the viewer enters WebVR, the active pair's `before` source fills the view. Exiting restores the comparison.

[Open the Playground comparison example](https://pano-view-playground.vercel.app/compare).
