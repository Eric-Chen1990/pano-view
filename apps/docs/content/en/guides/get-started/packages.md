# Packages

The [embeddable tour editor](./packages/editor/README.md) provides local-directory scene, hotspot, and floor-plan authoring with JSON export. Run `pnpm dev` and open `/editor`; files remain on your computer. Hosts can connect their own saving, asset library and converter service through callbacks.

| Package | What it does |
| --- | --- |
| [@ericchen1990/pano-editor](./packages/editor/README.md) | Embeddable scene, hotspot, and floor-plan editing, local directory previews, JSON export, and host-owned conversion and saving callbacks. |
| [@ericchen1990/pano-view](./packages/react/README.md) | Composable React components for equirectangular images, 360 video, and krpano-style multiresolution cube tiles. |
| [@ericchen1990/pano-converter](./packages/converter/README.md) | Node.js library and `pano-convert` CLI. It builds tile pyramids, previews, and the `viewerConfig` the React package renders. It does not depend on React, cloud storage, or a database. |

The sections below use the viewer. Generate a new tile pyramid with the converter, then pass its `viewerConfig` to `Tile`, `SphereTile`, or `Scenes`.
