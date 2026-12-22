# Build a two-scene tour in the editor

Open the [editor demo](https://pano-view-playground.vercel.app/editor). In a desktop browser, download the sample project ZIP, extract it, and open the extracted project root. Keep the project file and its `panoramas/` subfolders together.

## Connect entrance to hall

1. In the scene list, select Entrance. Add a graphic hotspot and position it in the viewport.
2. In the hotspot properties, set its click action to switch scenes. Select Hall as the destination.
3. Open preview and click the hotspot. Confirm that the preview opens Hall.

The editor saves the action as [`events.click`](/@lang/config/project#eventsclick). The value refers to the scene ID `hall`.

## Export the result

Export JSON to keep your existing resource folder structure. Place the exported file in the selected root. The demo ZIP uses `panoramas/entrance/viewer.json` from that root, while the [React tour guide](/@lang/guides/viewer/tour) uses its own layout with `entrance/viewer.json`. Both are paths relative to their own `project.json`.

Use site ZIP export to package the static player and the resources it can include. The editor can open v1 projects and saves v2, so use a reader that supports v2. Read [local project handling](/@lang/guides/editor/local-editor) for remote assets and draft behavior.
