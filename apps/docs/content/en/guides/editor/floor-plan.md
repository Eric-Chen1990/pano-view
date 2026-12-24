# Floor plan

Switch the left sidebar to **Map** to manage the project map and individual floors. Choose a floor image, select the scene for the next click, then click the map to place a spot. Drag a spot to move it. Selecting a spot also shows that spot's scene. The sector is drawn on the active scene's first matching spot; drag that sector to set its heading. A new spot's heading is the negation of the current yaw, so the sector points image-up while the camera stays at that yaw.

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

## Multiple floors

Add and name each floor in **Map**, then choose its floor plan and image. Assign a floor under **Scene settings → Floor plan** before placing scene spots. The player shows the scene’s floor map when available and falls back to the project map. Project ZIP and website ZIP exports include the floor images and marker icons. To reopen a project package, unpack it and select its root folder.
