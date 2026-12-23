# Panorama blur regions

Store display blur in `project.json` under `scenes[].blurRegions`. `ProjectScenes` renders saved regions automatically. For standalone sources, pass the same `PanoBlurRegion[]` to `Sphere`, `SphereTile`, or `Tile`. Coordinates and sizes use degrees in the source panorama. Regions can use `rectangle`, `ellipse`, or `brush` geometry and `low`, `medium`, or `high` strength.

Import `PanoBlurEditor` from `@ericchen1990/pano-view/blur-editor` and its `blur-editor/styles.css` separately. Mount it inside `PanoOverlay`, pass the scene ID, viewer ref, source calibration and the same region list you give the panorama, then update that list in `onChange`. The host owns edit access and persistence. In `PanoEditor`, pass `blurRegionEditor={PanoBlurEditor}` to expose the editing tools through the existing project workflow.

The [Playground blur demo](https://pano-view-playground.vercel.app/blur) shows both integrations. Preview images and tiles remain original assets. Project packages include those assets.
