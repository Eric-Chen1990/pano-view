# Install

## Package

<details name="pano-view-install" open>
<summary>npm</summary>

```bash
npm install @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>pnpm</summary>

```bash
pnpm add @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>yarn</summary>

```bash
yarn add @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>bun</summary>

```bash
bun add @ericchen1990/pano-view
```

</details>

## Peer dependencies

The **host application** must provide compatible versions of these packages.
Automatic peer-dependency installation depends on the package manager and its
settings. Install any missing peers explicitly using the ranges below.

| Package | Supported range |
| --- | --- |
| `react` | `^19.0.0` |
| `react-dom` | `^19.0.0` |
| `three` | `^0.185.1` |
| `@react-three/fiber` | `^9.7.0` |
| `@react-three/drei` | `^10.0.0` |
| `@react-three/xr` | `^6.6.0` |

Keep a **single copy** of React, Three.js, and the React Three Fiber packages
in the host app. Duplicate `three` trees are a common cause of blank canvases
and context errors (`R3F: Hooks can only be used within the Canvas component`).
If that happens, check `npm ls three`, `pnpm why three`, `yarn why three`, or
`bun pm ls` and dedupe.

## Stylesheet (HTML chrome)

Import the shipped stylesheet once in the host app. The WebGL panorama
(`PanoViewer`, `Sphere`, `Tile`, 3D hotspots) renders without it. Built-in
**HTML** overlays depend on its prefixed `pano-*` classes for layout.

Those overlays include video controls, captions, the default context menu,
hotspot tooltips, controls for assistive technology, WebVR session UI, and the
floor-plan map.

```ts
import "@ericchen1990/pano-view/styles.css";
```

Or from CSS:

```css
@import "@ericchen1990/pano-view/styles.css";
```

Skip this import only if you do not use those overlays, or if you restyle
them entirely through `className`, `style`, and appearance props. Without
the stylesheet, the overlays still mount, but they render unstyled.
