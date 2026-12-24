# API and customization

| Prop | Purpose |
| --- | --- |
| `value`, `defaultValue`, `onChange` | Existing `PanoProjectDefinition` authoring document. |
| `baseUrl` | HTTP(S) project resource directory, defaulting to the host page directory. |
| `requestInit`, `resolveAssetUrl` | Existing viewer JSON-request options and synchronous resource URL mapping. Runtime mapped URLs are never written into the document. |
| `resolvePopupAssetUrl` | Same popup-media URL mapping as the viewer loader. |
| `onImportPanorama` | Host-owned `File` → `PanoProjectSceneDefinition["source"]` conversion. |
| `onPickAsset` | Host picker for image, video, audio or document paths; cancel with `undefined`. Common `field` values on hotspots: `src`, `poster`, `icon`, `playingIcon`, `graphic.src`, `tooltip.image`, `cursor`; for the floor plan also `map.image` / `map.icon`. `kind` is `image` \| `video` \| `audio` \| `document`. |
| `onPickPopupAsset` | Popup block asset picker; request includes `kind`, `popupId`, `blockId`, `field: "src" \| "poster"`, and optional `currentUrl`. |
| `onSave` | Async persistence of a validated project. Failed saves leave changes pending. |
| `customActions` | Inject configurable custom-action definitions (`id`, `label`, `fields`, …). |
| `onPreviewCustomAction` | Host dispatcher when testing a custom action inside the editor. |
| `locale` | `"en"` (default) or `"zh-CN"`. |
| `draftKey` | IndexedDB recovery for [uncontrolled local sessions](/@lang/guides/editor/local-editor). |
| `geoMapSources` | Runtime [basemap sources](/@lang/guides/editor/online-map). |
| `blurRegionEditor` | Optional [blur editor](/@lang/guides/editor/blur) supplied by the host. |
| `renderer` | Defaults to `auto`; use `webgl` to force WebGL. |
| `className`, `style` | Host layout and dimensions. |

Override `--pne-bg`, `--pne-panel`, `--pne-text`, `--pne-muted`, `--pne-border`, `--pne-accent`, and `--pne-brand` on the component to theme it. The fullscreen action expands the entire editor so its dialogs remain inside the fullscreen element.

Select scenes to set the initial yaw, pitch, or field of view for the checked fields, or to duplicate those scenes in one undo step. Copies receive new scene and hotspot IDs. Links inside the copied group follow the copies; links outside the group, shared popups, and media paths stay unchanged. Copies do not add map points or change the initial scene or tour order.

Select hotspots in the current scene to show or hide them, enable or disable interaction, or copy them to one or more scenes. Copying keeps geometry, style, actions, and media references under new IDs. The dialog lists hotspots that would link to the destination itself or to a missing scene or popup; those pairs are skipped. Each confirmed batch is one undo step, and an unchanged document does not add history.

On a floor plan or online map with at least two points, choose Suggest scene links. The suggestion uses the points already in the project. Floor-plan distance is a percentage of the image diagonal after correcting for the image's width and height. Geographic distance is measured in meters inside one coordinate system. Set the neighbor limit and maximum distance, then keep or clear each direction. Existing arrows, portals, and legacy scene actions are left in place. A missing heading or virtual north is listed for calibration instead of being guessed. Confirming creates editable arrow hotspots with a scene click; running it again does not add duplicates. The standalone site can follow those hotspots even when it hides the online basemap.

The left sidebar nests each hotspot list under its scene, with per-hotspot edit and delete actions. Right-click a scene, hotspot, map point, or shared popup, or press Shift+F10, to edit or delete that item. Right-click a hotspot on the canvas to edit it, add or clear its timing, or delete it. A blank canvas click does not delete the previous selection. Drag a scene header handle to reorder scenes, or press Space/Enter to pick it up, use arrow keys, then Space/Enter to drop (Escape cancels). The delete button sits beside each scene title. Both scene and hotspot deletion, including the Delete shortcut, require a confirmation dialog; cancelling leaves the document unchanged. Use Add hotspot to choose a type, then place or draw it in the panorama; media types first ask for a resource. Select hotspots from the left list or canvas. Edit mode selects/drags without playing media or following links. Virtual north, horizon correction, and view limits stay collapsed until opened; the summary still shows whether they are configured. Batch selection starts from one Batch menu. On a wide layout, the scene library and properties can each be collapsed and reopened without changing the project; widths are remembered until refresh. The timeline collapses to one **Show timeline** control. **Focus mode** hides the library, properties, timeline, category rail, and narrow dock together, then **Restore layout** brings that arrangement back. It does not enter visitor preview or browser fullscreen, and it is not saved in the project. At 950px and below, the bottom dock and sheets remain. The timeline hides secondary actions from its own width. The narrow dock stays on one row, and the remaining library entries open from More. On a wide layout, dragging either sidebar keeps a minimum canvas width. Preview hides the editor and keeps Back to editing and Fullscreen over the shared player. Esc leaves Preview after dialogs and browser fullscreen. Returning restores the scene, view, selection, and focus. Preview uses the viewer's normal actions. Property fields and advanced hotspot JSON preserve supported fields that were not edited. One drag or focused text-edit gesture is one undo step. Keyboard shortcuts are scoped to the editor: Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z, Delete, Enter to finish geometry, Escape to cancel and Backspace to remove a draft vertex. Delete on a focused timeline clip, keyframe, or time bar removes only that timeline item. Text inputs retain their native editing shortcuts.

Run `pnpm --filter @ericchen1990/pano-editor test`, `typecheck`, `build`, and (after building the viewer and editor) `pack:check`. No publication happens during these checks.

## Portable project packages

In a browser or local project session, drag one image, video, or audio file onto the panorama while editing a scene. Release it where you want the hotspot. The editor picks the type and selects the new hotspot. Images and videos keep their original aspect ratio and align with the screen. Their longer edge starts at about one third of the panorama canvas’s shorter edge. The four corner handles and rotation handle are available immediately, and you can undo the drop in one step.

Use **Browse assets** to choose or drop a file for a specific field, such as a hotspot video poster or popup audio. You can also enter a resource path or select a file from the project directory. Local media stays in the current session. Export a project package to keep it with the project. Media playback depends on browser codec support.

Select an image or video hotspot and choose **Enable corner placement** in **Position and size**. Drag individual corners, drag the media to move it, or drag the round rotation handle to rotate it. The inspector also accepts exact coordinates and a clockwise rotation amount. **Restore rectangle** restores the original placement. Each drag, rotation, or mode change can be undone. Project JSON and ZIP exports keep the four anchors.

To add a portal, choose **Add hotspot → portal**, select another scene, then click the panorama to place it. Drag the portal to move it, use the edge handles to resize it, or drag the round handle to rotate it. **Portal settings** also lets you enter precise dimensions and rotation, change the destination, and customize the frame. Use a PNG or WebP with a transparent opening for a custom frame image. **Test portal entry** follows the portal, and **Edit** returns to the original scene and selection.

Select **Custom arrival view** to set where the visitor looks after entering this doorway. Drag the sliders or enter exact horizontal angle, vertical angle, and field of view values. The inspector updates the destination using its low-resolution preview image. **Test portal entry** turns toward the door from the current panorama view, then plays the portal transition to the configured arrival view.

**Export project package** downloads `panorama-project.zip` containing `project.json`, per-scene `panoramas/<number>/viewer.json`, all preview/tile levels, and referenced hotspot media, tooltip images, cursor images, the floor-plan image, and spot icons under `assets/`. Both local and online resources are copied and references rewritten relative to the package. Unzip it before using Open directory; serve the extracted directory over HTTP with your existing viewer. The package does not include a player page. **Export JSON** remains configuration-only.

**Export static site** downloads `panorama-site.zip`, which adds `index.html` and a built-in player on top of the same project resources. Unzip and upload every file to any HTTP(S) static host at the site root or a subdirectory, then open the site URL—no install, code, or CDN required. Opening `index.html` as a local `file://` page is not supported. Project data is public with the site. When the project uses an online map or custom actions, export lists the impact first: the data remains in the package. Supply `map-sources.json` next to `project.json` to enable online maps. The standalone player reports unavailable host custom actions. Floor plans and other hotspot features still work. Editor basemap keys and host application code are not written into the site package.

Export uses up to four concurrent resource transfers, supports cancellation, and stops without downloading a ZIP if a resource is missing, unreadable or blocked by CORS. It does not substitute the editor's missing-tile placeholder. Packages are limited to 60,000 files and 1 GB. Embedded HTML/CSS/SVG that reference other resources or execute scripts cannot be proven self-contained and stop package export; use a document with inline resources and no runtime dependencies. Resource paths in an error identify the package entry; signed URL query parameters are not included.

Hover cursor offers common cursor styles and local PNG selection (up to 32 × 32 pixels), preview and default reset. Imported cursor files are held in the local session and included in project packages. Existing CSS cursor configurations remain readable, including URL offsets and fallbacks. A host asset picker still owns persistent resources for host-managed sessions.

A project package can store an empty authoring project, including its asset library. Select the unpacked root to continue editing. The static site requires a playable scene and excludes the asset library and unreferenced popup media.

The Asset library accepts local images, video, and audio and HTTP(S) asset URLs. Organize entries by folder, inspect their references, or replace a referenced entry with an existing asset of the same type. The project package includes unused library entries. Import local files in a local editor session, or use persistent URLs when a React host manages its own files.

## map-sources.json

For online maps in an exported website, create `map-sources.json` in the deployment directory. Its value is a JSON array of [map sources](/@lang/guides/viewer/online-map). Provide browser-facing provider settings for that website. Editor session credentials are excluded from ZIPs. If map services are unavailable, visitors can still use the floor plan and scene menu.
