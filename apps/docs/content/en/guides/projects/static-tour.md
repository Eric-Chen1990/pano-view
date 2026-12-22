# Static multi-scene projects

The converter writes a complete `manifest.json` for archiving/reconstruction and a compact `viewer.json` for rendering. Without a database, author one `project.json` referencing each scene's `viewer.json`, plus its views, hotspots, scene links, and an optional floor-plan map.

```tsx
import { loadPanoProject, PanoViewer, ProjectScenes } from "@ericchen1990/pano-view";

const project = await loadPanoProject("/tour/project.json");
// Render in your React app after metadata loading completes:
<PanoViewer style={{ height: 600 }}>
  <ProjectScenes project={project} transition="dissolve" />
</PanoViewer>;
```

Preserve the output directory structure when uploading to static hosting. Use `baseUrl` for custom domains/cloud prefixes, or synchronous URL mapping for renamed files. Server-side data consumers import from `@ericchen1990/pano-view/data`. Run `pnpm dev` and visit `/project` for the static two-scene example, or `/map` for the floor-plan overlay.

See [Static projects and JSON data](./packages/react/README.md#static-projects-and-json-data) for configuration and React loading/error/cancellation, and [FAQ and troubleshooting](./packages/react/README.md#faq-and-troubleshooting) for CORS, 404, authentication, blank canvases and playback restrictions.
