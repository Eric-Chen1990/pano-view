# Click actions and shared content

The inspector's **Click action** section supports scene navigation, current-scene view adjustment and shared popups. Capture the current view to set yaw/pitch/FOV; animation duration defaults to 700 ms. Without an explicit action, media hotspots use play/pause and other hotspots have no action.

Use **Test this hotspot** to enter the real preview and execute its click once after the source scene is ready. Returning to Edit restores the original scene, camera and hotspot selection without changing the document. Hidden hotspots or hotspots with pointer interaction disabled must be enabled before testing. Edit mode deliberately keeps hotspots selectable/draggable and pauses media; Preview applies visitor settings.

Switch the left sidebar to **Popup content** to create, duplicate and edit shared content. Each popup has a title and ordered text/image/video/audio blocks; add, move or remove blocks and browse media resources. Empty titles and media paths may remain in authoring drafts, but must be completed before saving/exporting. Text is plain text, without HTML execution.

Hotspots reference `popups` through `{ type: "popup", popupId }`. Changing shared content updates every reference. Duplicating a hotspot preserves the shared reference; duplicating a popup makes independent content with new IDs. Deleting a popup also removes every hotspot action that references it across all scenes and interaction events. Undo restores the popup and its actions together. Removing a scene does not remove content. All library content, including unused entries, is retained in JSON and included in project packages; shared files are deduplicated.

Known defaults display their effective values directly. Reset appears only for overrides. Cursor inheritance remains explicit; unspecified browser settings say so. Camera distance is enabled only in floating mode, and reference FOV only for fixed screen size. Opening a project does not write default values or add undo steps.

## Player appearance

**Player appearance** contains 12 panels for theme, brand, toolbar, scene menu, navigation, maps, guided tour, viewing features, audio, opening screen, loading and transitions, and hints. General appearance values are inherited by tablet and phone unless explicitly overridden. Selected settings are used by the editor preview, exported site, and the React `PanoPlayer`. The primary Preview button starts in the current scene at the current view. Its menu also offers Preview from start, which begins a new visitor session.

Under **Viewing features → Picture adjustments**, authors can preview and save
project-wide exposure, saturation, contrast, clarity, sharpening, and blur. **Original
preview** temporarily shows the source. **Reset adjustments** clears the saved
values. The exported player applies `player.adjustments` from `project.json` to
every scene.

**Style library** stores named styles for compatible content. A project default supplies inherited values for its type. Named device values and object overrides are resolved per property. Applying a style can preserve chosen local properties. Removing it can replace the reference or preserve the current appearance across devices.

**Project settings** includes the project title and initial scene. A scene's Playback overrides can replace project viewing, audio and transition defaults.

## Guided tour

The timeline below the canvas edits `tour.steps`, the current scene's `timeline`, and each hotspot `timeRange`. Drag a scene from the library, or use **Insert current scene**. Reorder clips by dragging or with Space/Enter, arrow keys, and Space/Enter again (Escape cancels). Drag a clip's right edge to change its stay; later clips close up without gaps. Removing a clip does not delete the scene. Repeated steps inherit scene camera and hotspot times. In the clip inspector, override the camera, selected hotspot ranges, duration or transition for a single appearance of the scene. Drag the playhead or press Space to rehearse the whole tour: the canvas changes scenes, follows camera keyframes, and shows or hides hotspots. Rehearsal does not run hotspot actions, record visits, or create an undo entry. One completed drag or one focused numeric edit is one undo step. Record a keyframe from the current view, drag its time without overlapping another frame, or edit the values in Properties. A hotspot without times stays available and is not listed as a track. The hotspot header shows how many hotspots already have times. **Add timing** searches the untimed hotspots, and a selected untimed hotspot can take the current scene's local time. If the playhead is in another scene, the new range starts at 0. Dragging moves or trims a range from the pointer-down position, snaps to the playhead, clip edges, keyframes, and other hotspot ends, and ignores snapping while Alt is held. A selected range can set its start or end to the playhead, preview just that interval, and choose independent enter and exit effects. Fade, or scale with fade on point hotspots, stays inside the range. If both transitions are longer than the range, playback shortens them and keeps the authored durations. A range includes its start and excludes its end. Clearing a range keeps the hotspot. The inspector labels whether the edit writes the scene default or only this step. Right-click a clip, keyframe, or time bar for the matching remove or clear action. Times past a step are kept and reported, not clipped. A static scene without a tour follows its last camera or hotspot time, and the ruler can extend past that length so a later keyframe can be recorded. The scene duration can be typed or restored to automatic; a manual value is stored as `timeline.duration` and cannot be shorter than existing content. New or reset static steps inherit that duration, or the default stay when none is set, and still cover longer content. Existing steps keep their own stay. Each camera segment can use linear, ease-in, ease-out, ease-in-out, or hold. Deleting a scene removes its steps. Deleting the last step removes the tour. Deleting the last keyframe keeps a manual scene duration, and restoring automatic length with no keyframes removes `timeline`. Duplicating a scene does not add a step. A static step needs a positive duration. This editor delivery covers tile and equirectangular-tile scenes. Video steps follow the media clock. When a video has no stay and its duration is not known yet, the timeline marks it pending and does not invent a total; the editor does not trim source video.

`PanoEditorProps` adds `resolvePopupAssetUrl` (same callback as the viewer loader) and `onPickPopupAsset(request)`. The latter receives `{ kind: "image" | "video" | "audio", popupId, blockId, field: "src" | "poster", currentUrl? }` and returns a durable resource path or `undefined`. The existing `onPickAsset` scene/hotspot contract is unchanged. Local sessions use directory resources instead of host pickers. Editor CSS imports the optional viewer UI styles for its preview dialog.

Store content structure in project.json and media as files. A host backend can persist the same document in a database. See the [viewer popup integration](../react/README.md#hotspot-actions-and-shared-popup-content) to display exported content with `ProjectScenes.onPopupRequest` and `ProjectPopupDialog`, or a custom overlay.

## Scene view limits

Use **Scene settings → Virtual north** to enter the yaw of true north or mark the current direction. The online map shares this calibration across the scene's points. Clearing it restores each point's saved heading, if any.

In **Horizon correction**, turn on the horizon guide and adjust pitch and roll until the panorama aligns with it. Turn through the scene to check several directions. Image-relative hotspots move with the panorama. Both settings support undo and are saved in `project.json` and ZIP exports.

Scene settings separate **Initial view** from **View limits**. Enable Yaw, Pitch or FOV individually, then enter minimum and maximum angles. Defaults on enabling are −180 / 180, −90 / 90 and 30 / 100 respectively. Limits apply immediately in editing and preview and support undo/redo. Invalid values are reported beside the field and do not update the project. Yaw min > max crosses ±180°; equal bounds lock an axis. Limits constrain the camera center, not the entire visible frame. They are saved as each scene's optional `viewLimits` in `project.json`; the source path is hidden in the settings panel, while Replace source remains available.

ZIP export uses package-relative references for scene documents, previews, tiles, hotspot resources, cursor/tooltip images, popup media, the floor-plan image, and spot icons. Unzip and serve the complete directory at any HTTP subdirectory. Prose URLs remain unchanged. JSON-only export keeps online URLs and does not bundle their resources.

## Hotspot interaction events and custom actions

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
