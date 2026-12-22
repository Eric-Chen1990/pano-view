# Local browser editor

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
