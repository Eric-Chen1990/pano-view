# Optional panorama blur editor

Import `PanoBlurEditor` from `@ericchen1990/pano-view/blur-editor` and load `@ericchen1990/pano-view/blur-editor/styles.css`. For sessions with editing permission, pass `blurRegionEditor={PanoBlurEditor}` to `PanoEditor`. In scene settings, open **Blur regions** to draw shapes or paint with a brush. Set the strength and brush diameter there. Open a painted region's context menu to delete it. Undo restores the region after confirmed deletion.

Regions persist in `scenes[].blurRegions` through `onSave`, the project JSON, and a project package. Playback blurs the chosen areas in real time. Project packages include the original assets. The [Playground blur demo](https://pano-view-playground.vercel.app/blur) shows both editor integrations.
