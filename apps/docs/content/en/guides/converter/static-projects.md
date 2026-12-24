# viewer.json and static projects

Panorama conversion in both CLI and Node.js writes two JSON files:

| File | Contents and purpose |
| --- | --- |
| `manifest.json` | Complete archive/reconstruction metadata, including source dimensions, tile layout, and preview references |
| `viewer.json` | `viewerDocument(viewerConfig)`, rendering fields only |

Asset references are relative, without local directories, cloud hosts or application IDs. Planar output keeps `viewerConfig: null` and does not create `viewer.json`.

```sh
pano-convert ./entrance.jpg --output ./public/tour/panoramas/entrance
pano-convert ./hall.jpg --output ./public/tour/panoramas/hall
```

Upload the directory while preserving its internal layout. Rendering needs tiles, preview and `viewer.json`; retain `manifest.json` and its referenced assets separately for reconstruction. `viewer.json` appears in `result.assets` as `descriptor`, with `application/json`, and is emitted through the awaited `onAsset` callback. When pose metadata is present, `calibration.json` is also emitted as a descriptor. The final archive `manifest.json` remains excluded from that callback.

```tsx
import { PanoViewer, Scenes, loadSceneFromJson } from "@ericchen1990/pano-view";

const scene = await loadSceneFromJson(
  "https://cdn.example.com/tour/panoramas/entrance/viewer.json",
  { id: "entrance" },
);
// Render after your application's loading flow completes:
<PanoViewer style={{ height: 600 }}><Scenes scenes={[scene]} /></PanoViewer>;
```

For multiple scenes and hotspots, author a separate `project.json` referencing each `viewer.json`, then use `loadPanoProject` and `ProjectScenes`. For cropped panoramas, keep the generated descriptor and reference it by URL. If you write the standalone descriptor yourself, pass the non-null configuration to `viewerDocument` to serialize it as `partialSphereTile`. Set `baseUrl` when the config API and assets are hosted separately, or use synchronous URL mapping for renamed files.

See the [viewer static project guide](../react/README.md#static-projects-and-json-data) for project JSON, React loading/cancellation and URL rules, and the [FAQ](../react/README.md#faq-and-troubleshooting) for CORS, 404, signatures and playback. Node.js server consumers can import pure data methods from `@ericchen1990/pano-view/data`. The converter also returns `viewerConfig`; frontend loaders do not consume the full `manifest.json`.
