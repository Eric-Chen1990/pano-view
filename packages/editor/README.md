# @ericchen1990/pano-editor

An embeddable React tour editor for scenes, all nine pano-view hotspot types, initial views, scene links, and an optional floor-plan map. It reads v1 and v2 projects and saves `project.json` with `schemaVersion: 2`. Existing `viewer.json` files and tiles remain usable. Use a v2-capable viewer with a newly saved project.

[简体中文](./README.zh-CN.md)

[Build and edit a two-scene virtual tour](https://www.pano-view.com/guides/react-360-virtual-tour) · [AI quickstart](https://www.pano-view.com/ai-docs/editor.md)

## Local browser editor

Run the workspace with `pnpm dev` and open `/editor` to edit a ready-made two-scene tour. In Entrance, select the image or video hotspot to adjust its corners or rotate it. Download and unzip the prepared sample ZIP to try opening or dropping a directory without running the converter first.

For your own panoramas, prepare them with `pano-convert` locally first, then select a project root:

```text
tour/
  project.json              # optional on first import; export back here
  panoramas/lobby/
    viewer.json
    tiles/...
    previews/...
  media/marker.svg
```

If the root has a `project.json`, the editor opens it. Otherwise choose the `viewer.json` files to create scenes. Select the whole project directory, including tiles and hotspot media. For portable references, keep resources within this root. Missing resources show their paths; they never fall back to requests against the editor's server.

Add scene and Replace source distinguish Local folder from Online URL. The online input requires a complete HTTP(S) address returning viewer.json directly. Use public URLs without login for the demo, with previews and every tile level available online as well. Cross-origin servers must permit CORS; an HTTPS editor should use HTTPS resources. Leave the asset directory URL empty to resolve relative paths from viewer.json. JSON export does not download or bundle online assets.

The local option accepts a dropped or selected directory containing `viewer.json`, previews and tiles, alongside the existing URL entry. Adding imports every scene in the directory and preserves current edits; replacing requires exactly one `viewer.json`. Added directories use separate `imports/<id>/<directory-name>/` paths to avoid filename collisions. JSON export does not package assets: when hosting the result, place added directories at the exported source paths.

The browser reads selected local files and previews them with temporary object URLs. The local session does not upload files or write source files or server-side drafts. JSON-only export is also available: put that JSON in the selected root and keep the existing resource structure, since JSON-only export does not copy assets.

Pass `draftKey` to keep an IndexedDB draft for an uncontrolled editor. Controlled documents and host-managed sessions (`onSave`, `onImportPanorama`, or an asset picker) do not use it. The key separates workspaces; it is not a folder name. A draft stores the project, the active scene, directory fingerprints, and referenced loose media. It does not store tile trees, remote panoramas, temporary URLs, basemap keys, or undo history. After a refresh, choose Restore, Not now, or Delete. Restoring previews loose media immediately and asks you to relink each panorama folder; the folder must contain the same `viewer.json` files, and the editor does not replace the draft with the file on disk. A full quota or storage failure keeps the last complete draft and asks you to export. Export and save still use the strict project checks.

The hosted editor is intended for desktop browsers with directory selection. It does not convert original panorama images in the browser. It supports local `tile` and `sphereTile` configurations produced by the converter.

Local iframe previews disable scripts and forms. The exported JSON retains the authored sandbox settings for the final viewer; host-managed editor sessions retain the normal iframe behavior.

## Embed in React

Install the editor and compatible `@ericchen1990/pano-view` peer dependencies. Import both stylesheets once. The editor ships scoped CSS and needs no Tailwind setup in the host.

```tsx
import { PanoEditor } from "@ericchen1990/pano-editor";
import type { PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-editor/styles.css";

export function Authoring({ project }: { project: PanoProjectDefinition }) {
  return (
    <PanoEditor
      defaultValue={project}
      baseUrl="https://cdn.example.com/tour/"
      style={{ height: 780 }}
      onSave={async (updated) => {
        const response = await fetch("/api/my-project", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updated),
        });
        if (!response.ok) throw new Error("Could not save project");
      }}
    />
  );
}
```

Use `value` and `onChange` for a controlled document, or `defaultValue` for an internally owned document. Do not supply both. `onChange` returns authoring snapshots, including an empty `scenes` list after removing the last scene. Save/export validate the document and require at least one scene. Camera browsing, selection, media playback and unfinished geometry are not saved in the document.

Changing the host's project should remount the editor with a React `key` for that project. External controlled document replacements reset history. Acknowledging an `onChange` snapshot preserves history. Editor instances have separate state, local file maps and cancellation.

## Connect your converter service

The converter is a Node.js library/CLI, not an HTTP server. Your backend wraps `convertImage`, stores the output, and exposes either `viewer.json` or a `viewerConfig` with its resource root. The editor owns no backend, storage, authentication or job polling.

```tsx
<PanoEditor
  baseUrl="https://cdn.example.com/tour/"
  onImportPanorama={async (file, { signal, onProgress }) => {
    const body = new FormData();
    body.append("image", file);
    onProgress({ stage: "convert" }); // indeterminate until the host reports progress
    const response = await fetch("/api/my-panorama-import", {
      method: "POST", body, signal,
    });
    if (!response.ok) throw new Error("Conversion failed");
    const result: { viewerUrl: string } = await response.json();
    return { viewerUrl: result.viewerUrl };
    // Or return { viewerConfig: result.viewerConfig, baseUrl: result.publicRoot }.
  }}
  onPickAsset={async ({ kind, sceneId, hotspotId, field, currentUrl }) => {
    return myAssetLibrary.pick({ kind, sceneId, hotspotId, field, currentUrl });
    // Return a persistent resource URL; return undefined to cancel.
  }}
/>
```

The sample endpoints and asset library belong to the host. Return from `onImportPanorama` only when the resulting JSON and assets are available. The host can implement direct uploads, synchronous conversion, job polling or streaming progress inside this callback. `onProgress({stage: "upload" | "convert", progress?: number})` takes an optional 0–1 fraction. Cancellation aborts the signal and discards late results; cleanup of already-created remote jobs/assets remains the host's responsibility.

Only a supplied `onImportPanorama` enables original-image import. The public local editor supplies no upload or save callbacks. Selecting a local directory in an embedded editor also enters a local-only session: host import/save controls are hidden, and local files are not passed to host resource pickers.

## API and customization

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
| `className`, `style` | Host layout and dimensions. |

Override `--pne-bg`, `--pne-panel`, `--pne-text`, `--pne-muted`, `--pne-border`, `--pne-accent`, and `--pne-brand` on the component to theme it. The fullscreen action expands the entire editor so its dialogs remain inside the fullscreen element.

Select scenes to set the initial yaw, pitch, or field of view for the checked fields, or to duplicate those scenes in one undo step. Copies receive new scene and hotspot IDs. Links inside the copied group follow the copies; links outside the group, shared popups, and media paths stay unchanged. Copies do not add map points or change the initial scene or tour order.

Select hotspots in the current scene to show or hide them, enable or disable interaction, or copy them to one or more scenes. Copying keeps geometry, style, actions, and media references under new IDs. The dialog lists hotspots that would link to the destination itself or to a missing scene or popup; those pairs are skipped. Each confirmed batch is one undo step, and an unchanged document does not add history.

On a floor plan or online map with at least two points, choose Suggest scene links. The suggestion uses the points already in the project. Floor-plan distance is a percentage of the image diagonal after correcting for the image's width and height. Geographic distance is measured in meters inside one coordinate system. Set the neighbor limit and maximum distance, then keep or clear each direction. Existing arrows, portals, and legacy scene actions are left in place. A missing heading or virtual north is listed for calibration instead of being guessed. Confirming creates editable arrow hotspots with a scene click; running it again does not add duplicates. The standalone site can follow those hotspots even when it hides the online basemap.

The left sidebar nests each hotspot list under its scene, with per-hotspot edit and delete actions. Right-click a scene, hotspot, map point, or shared popup, or press Shift+F10, to edit or delete that item. Right-click a hotspot on the canvas to edit it, add or clear its timing, or delete it. A blank canvas click does not delete the previous selection. Drag a scene header handle to reorder scenes, or press Space/Enter to pick it up, use arrow keys, then Space/Enter to drop (Escape cancels). The delete button sits beside each scene title. Both scene and hotspot deletion, including the Delete shortcut, require a confirmation dialog; cancelling leaves the document unchanged. Use Add hotspot to choose a type, then place or draw it in the panorama; media types first ask for a resource. Select hotspots from the left list or canvas. Edit mode selects/drags without playing media or following links. Virtual north, horizon correction, and view limits stay collapsed until opened; the summary still shows whether they are configured. Batch selection starts from one Batch menu. On a wide layout, the scene library and properties can each be collapsed and reopened without changing the project; widths are remembered until refresh. The timeline collapses to one **Show timeline** control. **Focus mode** hides the library, properties, timeline, category rail, and narrow dock together, then **Restore layout** brings that arrangement back. It does not enter visitor preview or browser fullscreen, and it is not saved in the project. At 950px and below, the bottom dock and sheets remain. The timeline hides secondary actions from its own width. The narrow dock stays on one row, and the remaining library entries open from More. On a wide layout, dragging either sidebar keeps a minimum canvas width. Preview hides the editor and keeps Back to editing and Fullscreen over the shared player. Esc leaves Preview after dialogs and browser fullscreen. Returning restores the scene, view, selection, and focus. Preview uses the viewer's normal actions. Property fields and advanced hotspot JSON preserve supported fields that were not edited. One drag or focused text-edit gesture is one undo step. Keyboard shortcuts are scoped to the editor: Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z, Delete, Enter to finish geometry, Escape to cancel and Backspace to remove a draft vertex. Delete on a focused timeline clip, keyframe, or time bar removes only that timeline item. Text inputs retain their native editing shortcuts.

Run `pnpm --filter @ericchen1990/pano-editor test`, `typecheck`, `build`, and (after building the viewer and editor) `pack:check`. No publication happens during these checks.

### Portable project packages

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

For online maps in an exported website, create `map-sources.json` in the deployment directory. Its value is a JSON array of [map sources](../react/docs/geo-map.md#basemaps). Provide browser-facing provider settings for that website. Editor session credentials are excluded from ZIPs. If map services are unavailable, visitors can still use the floor plan and scene menu.


## Click actions and shared content

The inspector's **Click action** section supports scene navigation, current-scene view adjustment and shared popups. Capture the current view to set yaw/pitch/FOV; animation duration defaults to 700 ms. Without an explicit action, media hotspots use play/pause and other hotspots have no action.

Use **Test this hotspot** to enter the real preview and execute its click once after the source scene is ready. Returning to Edit restores the original scene, camera and hotspot selection without changing the document. Hidden hotspots or hotspots with pointer interaction disabled must be enabled before testing. Edit mode deliberately keeps hotspots selectable/draggable and pauses media; Preview applies visitor settings.

Switch the left sidebar to **Popup content** to create, duplicate and edit shared content. Each popup has a title and ordered text/image/video/audio blocks; add, move or remove blocks and browse media resources. Empty titles and media paths may remain in authoring drafts, but must be completed before saving/exporting. Text is plain text, without HTML execution.

Hotspots reference `popups` through `{ type: "popup", popupId }`. Changing shared content updates every reference. Duplicating a hotspot preserves the shared reference; duplicating a popup makes independent content with new IDs. Deleting a popup also removes every hotspot action that references it across all scenes and interaction events. Undo restores the popup and its actions together. Removing a scene does not remove content. All library content, including unused entries, is retained in JSON and included in project packages; shared files are deduplicated.

Known defaults display their effective values directly. Reset appears only for overrides. Cursor inheritance remains explicit; unspecified browser settings say so. Camera distance is enabled only in floating mode, and reference FOV only for fixed screen size. Opening a project does not write default values or add undo steps.

### Player appearance

**Player appearance** contains 12 panels for theme, brand, toolbar, scene menu, navigation, maps, guided tour, viewing features, audio, opening screen, loading and transitions, and hints. General appearance values are inherited by tablet and phone unless explicitly overridden. Selected settings are used by the editor preview, exported site, and the React `PanoPlayer`. The primary Preview button starts in the current scene at the current view. Its menu also offers Preview from start, which begins a new visitor session.

Under **Viewing features → Picture adjustments**, authors can preview and save
project-wide exposure, saturation, contrast, clarity, sharpening, and blur. **Original
preview** temporarily shows the source. **Reset adjustments** clears the saved
values. The exported player applies `player.adjustments` from `project.json` to
every scene.

**Style library** stores named styles for compatible content. A project default supplies inherited values for its type. Named device values and object overrides are resolved per property. Applying a style can preserve chosen local properties. Removing it can replace the reference or preserve the current appearance across devices.

**Project settings** includes the project title and initial scene. A scene's Playback overrides can replace project viewing, audio and transition defaults.

### Guided tour

The timeline below the canvas edits `tour.steps`, the current scene's `timeline`, and each hotspot `timeRange`. Drag a scene from the library, or use **Insert current scene**. Reorder clips by dragging or with Space/Enter, arrow keys, and Space/Enter again (Escape cancels). Drag a clip's right edge to change its stay; later clips close up without gaps. Removing a clip does not delete the scene. Repeated steps inherit scene camera and hotspot times. In the clip inspector, override the camera, selected hotspot ranges, duration or transition for a single appearance of the scene. Drag the playhead or press Space to rehearse the whole tour: the canvas changes scenes, follows camera keyframes, and shows or hides hotspots. Rehearsal does not run hotspot actions, record visits, or create an undo entry. One completed drag or one focused numeric edit is one undo step. Record a keyframe from the current view, drag its time without overlapping another frame, or edit the values in Properties. A hotspot without times stays available and is not listed as a track. The hotspot header shows how many hotspots already have times. **Add timing** searches the untimed hotspots, and a selected untimed hotspot can take the current scene's local time. If the playhead is in another scene, the new range starts at 0. Dragging moves or trims a range from the pointer-down position, snaps to the playhead, clip edges, keyframes, and other hotspot ends, and ignores snapping while Alt is held. A selected range can set its start or end to the playhead, preview just that interval, and choose independent enter and exit effects. Fade, or scale with fade on point hotspots, stays inside the range. If both transitions are longer than the range, playback shortens them and keeps the authored durations. A range includes its start and excludes its end. Clearing a range keeps the hotspot. The inspector labels whether the edit writes the scene default or only this step. Right-click a clip, keyframe, or time bar for the matching remove or clear action. Times past a step are kept and reported, not clipped. A static scene without a tour follows its last camera or hotspot time, and the ruler can extend past that length so a later keyframe can be recorded. The scene duration can be typed or restored to automatic; a manual value is stored as `timeline.duration` and cannot be shorter than existing content. New or reset static steps inherit that duration, or the default stay when none is set, and still cover longer content. Existing steps keep their own stay. Each camera segment can use linear, ease-in, ease-out, ease-in-out, or hold. Deleting a scene removes its steps. Deleting the last step removes the tour. Deleting the last keyframe keeps a manual scene duration, and restoring automatic length with no keyframes removes `timeline`. Duplicating a scene does not add a step. A static step needs a positive duration. This editor delivery covers tile and equirectangular-tile scenes. Video steps follow the media clock. When a video has no stay and its duration is not known yet, the timeline marks it pending and does not invent a total; the editor does not trim source video.

`PanoEditorProps` adds `resolvePopupAssetUrl` (same callback as the viewer loader) and `onPickPopupAsset(request)`. The latter receives `{ kind: "image" | "video" | "audio", popupId, blockId, field: "src" | "poster", currentUrl? }` and returns a durable resource path or `undefined`. The existing `onPickAsset` scene/hotspot contract is unchanged. Local sessions use directory resources instead of host pickers. Editor CSS imports the optional viewer UI styles for its preview dialog.

Store content structure in project.json and media as files. A host backend can persist the same document in a database. See the [viewer popup integration](../react/README.md#hotspot-actions-and-shared-popup-content) to display exported content with `ProjectScenes.onPopupRequest` and `ProjectPopupDialog`, or a custom overlay.

### Scene view limits

Use **Scene settings → Virtual north** to enter the yaw of true north or mark the current direction. The online map shares this calibration across the scene's points. Clearing it restores each point's saved heading, if any.

In **Horizon correction**, turn on the horizon guide and adjust pitch and roll until the panorama aligns with it. Turn through the scene to check several directions. Image-relative hotspots move with the panorama. Both settings support undo and are saved in `project.json` and ZIP exports.

Scene settings separate **Initial view** from **View limits**. Enable Yaw, Pitch or FOV individually, then enter minimum and maximum angles. Defaults on enabling are −180 / 180, −90 / 90 and 30 / 100 respectively. Limits apply immediately in editing and preview and support undo/redo. Invalid values are reported beside the field and do not update the project. Yaw min > max crosses ±180°; equal bounds lock an axis. Limits constrain the camera center, not the entire visible frame. They are saved as each scene's optional `viewLimits` in `project.json`; the source path is hidden in the settings panel, while Replace source remains available.

ZIP export uses package-relative references for scene documents, previews, tiles, hotspot resources, cursor/tooltip images, popup media, the floor-plan image, and spot icons. Unzip and serve the complete directory at any HTTP subdirectory. Prose URLs remain unchanged. JSON-only export keeps online URLs and does not bundle their resources.

### Hotspot interaction events and custom actions

`events` maps `click`, `pointerenter`, and `pointerleave` to one action each. Every event supports `scene`, `view`, `popup`, and `{ type: "custom", actionId, params? }`. `params` is a JSON object; functions, credentials, API implementations and form definitions belong to the host. Parameter strings are not resolved or packaged as assets.

```json
{"events":{"click":{"type":"scene","sceneId":"hall"},"pointerenter":{"type":"custom","actionId":"product.preview","params":{"visible":true}},"pointerleave":{"type":"custom","actionId":"product.preview","params":{"visible":false}}}}
```

Legacy `action` remains a click fallback; `events.click` wins. Editing or clearing click removes the legacy fallback. Loading a project does not migrate it. New event configurations require an updated viewer. The editor saves `schemaVersion: 2` and still opens v1 projects. Media without a click action still toggles playback; hover has no default action.

An event can also be one condition: `{ type: "branch", when, then, else? }`. `when` is `{ type: "sceneVisited", sceneId }` or `{ type: "tourPlaying" }`. `then` is required and `else` may be omitted. Neither side can contain another condition, and a portal click stays a direct scene change. Host callbacks run first. After they allow the event, the viewer reads the current visit set and tour status and runs only the chosen action. A miss without `else` does nothing, and it does not toggle media. Deleting the condition's scene or the required action clears that event. Deleting only the optional action removes that side and leaves the condition in place. `ProjectHotspotAction` now includes `branch`, so a switch over the action type has to handle it. Opening a project does not add a branch the author did not set. The standalone site still does not run host custom actions, including one stored on either side of a branch.

`ProjectScenes.onHotspotEvent(event)` receives `trigger`, `sceneId`, `hotspot`, `interaction` and `preventDefault()`. On clicks it runs before the existing `onHotspotClick`; either callback can cancel the action. `onCustomAction(event)` additionally receives `action` and may return a Promise. Dispatch by the stable `action.actionId`, validate business parameters and throw for unknown actions. Missing handlers, synchronous exceptions and rejected Promises reach `onHotspotError` with `trigger`. Requests, authentication, cancellation, duplicate prevention and response ordering are host responsibilities; events dispatch independently without automatic retries.

Hover runs once per logical hotspot boundary, skips touch and keyboard focus, and respects visibility and pointer interaction settings. Scene changes, hiding and unmounting clear hover state without executing leave actions. Existing tooltip behavior is independent. Custom renderers must forward `context.onHoverChange(hovered, interaction)` as well as `context.onClick`; `context.renderDefault()` wires both automatically.

`PanoEditor.customActions` supplies `{ id, label, description?, fields }` definitions. Fields use `{ name, label, type, required?, min?, max?, options?, defaultValue? }`, with types `string`, `textarea`, `number`, `boolean`, `select` (string options). Defaults apply only when selecting a new action; extra existing parameters survive edits. Invalid registered parameters block event tests, saving and both exports. Unregistered actions retain read-only parameters and can be saved/exported.

```tsx
const customActions = [{
  id: "product.preview", label: "Preview product",
  fields: [{ name: "visible", label: "Visible", type: "boolean" as const, defaultValue: true }],
}];
<PanoEditor defaultValue={project} customActions={customActions}
  onPreviewCustomAction={async ({ action, trigger, sceneId }) => {
    // Host-owned preview dispatcher: mock methods or explicitly chosen real methods.
    await previewActions.execute(action.actionId, action.params ?? {}, { trigger, sceneId });
  }} />;
```

The Interaction events panel configures and tests each trigger separately. Edit mode never executes business actions. Preview uses the separate `onPreviewCustomAction`; without it, testing reports that a preview handler is missing and saving remains available. Scene and popup references cover all events and show their trigger. Exported projects retain configuration; the player host still needs `ProjectScenes.onCustomAction`.

## Chroma key for media hotspots

Select an image or video hotspot and enable **Chroma key** under **Content**. Use the color picker, enter a HEX value, or select **Sample from source** to pick a pixel from the original image or a paused video frame. Adjust the threshold and edge smoothing while watching the panorama. The settings are saved with the hotspot in `project.json`.

## Floor plan

Switch the left sidebar to **Map** to add one floor plan for the project. Choose a floor image, select the scene for the next click, then click the map to place a spot. Drag a spot to move it. Selecting a spot also shows that spot's scene. The sector is drawn on the active scene's first matching spot; drag that sector to set its heading. A new spot's heading is the negation of the current yaw, so the sector points image-up while the camera stays at that yaw.

Edit mode on the Map tab shows a large authoring panel instead of the saved visitor placement. Preview and the other sidebar tabs use that saved presentation, and clicking a spot switches scenes. Delete a spot from the list, from the inspector, or with Delete or Backspace while the Map tab is open and a spot is selected. Spot deletion does not ask for confirmation. Undo restores placement, moves, heading changes, inspector edits, and deletion. Removing a scene also removes spots that point at that scene. Removing the floor plan deletes the whole `map`.

The inspector stores presentation, interaction, and the shared sector on `project.map`:

- **Presentation** is a panel or a dialog button. `anchor.align` is one of eight positions, with inset and, for corners, a collapse axis. Width and height set the size.
- **Map interaction** is fixed (fit only; gestures and zoom buttons stay off) or zoom and pan. Zoom mode can set the maximum scale and show zoom buttons.
- Panels can show expand and collapse. The panel slides off-screen and leaves an edge tab. Icon size is in CSS pixels.
- The sector can be hidden. When shown, set its angle, radius, whether it follows the viewer FOV, a solid color or a radial/linear gradient, overall opacity, and border color, width, and opacity. Sector opacity scales the whole fill; gradient stops only describe the fade shape. The color control keeps gradient stops on that color.

An empty floor-image path can remain while authoring. Save and both exports require a nonempty image, and every spot must reference an existing scene. Coordinates are normalized: X and Y run from 0 at the top-left to 1 at the bottom-right. Heading is clockwise degrees from image-up at yaw 0.

In a host-managed session, `onPickAsset` supplies the floor image and spot icons. The request uses `kind: "image"`, an empty `sceneId`, and `field: "map.image"` or `"map.icon"`. A spot icon also sets `hotspotId` to the selected spot id. Return a durable path, or `undefined` to cancel. A local session reads the file through the directory picker and stores it at `assets/map/<id>/`; those files are not sent to the host picker. Runtime URL mapping is not written back into the document.

Project packages copy the floor image and spot icons and rewrite them to package-relative paths. JSON-only export keeps the paths as authored. Playback of the saved `map` is described in the [viewer floor-plan section](../react/README.md#floor-plan-maps): mount `PanoMapOverlay` inside `PanoOverlay` and switch scenes from `onSelectScene`.

Hotspot placement and tooltip sizing follow the viewer rules: floating point hotspots default to fixed screen size, surface hotspots always scale with FOV, and polygon/polyline geometry only supports surface attachment. Tooltips default to floating and inherit the hotspot scale behavior; `tooltipMode` and `tooltipScaleMode` provide independent overrides. Surface tooltips always scale with FOV. Existing omitted settings use these defaults without rewriting project data.


## Online map

Pass `geoMapSources` with the same [basemap configuration](../react/docs/geo-map.md) as your player. In the editor **Basemap** tab, switch the editing map among OpenStreetMap, Google, AMap, and Baidu, including road or satellite where the provider supports it. Browser keys typed there stay in the editor session and are not written to `project.json`; published playback still uses the host `geoMapSources`. Host-supplied keys, when present, prefill that session. In **Map → Online map**, choose a scene and place a point, drag it to move, or enter its coordinates. To fill in a position on another basemap, select the point in the sidebar and choose **Set point on this basemap**. Drag its radar to calibrate its view direction. Under **Layout**, set optional `minZoom`, `maxZoom`, and `initialZoom` (Web Mercator 0–24). Leave a zoom field blank to omit it; the player intersects project limits with each basemap’s tile range. JSON and ZIP preserve all explicitly placed positions. ZIP also includes custom marker icons.
