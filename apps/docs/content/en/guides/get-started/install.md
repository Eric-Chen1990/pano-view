# Installation

Install [@ericchen1990/pano-view](./packages/react/README.md) in the host
application. Peer-dependency installation depends on your package manager
and settings. Ensure that all required peers are installed using the ranges in
the [package README](./packages/react/README.md#peer-dependencies). Converter installation is in
the [converter README](./packages/converter/README.md#install).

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

Import the shipped stylesheet once when you use built-in HTML overlays such as
video controls, captions, tooltips, the context menu, or WebVR UI. The WebGL
panorama itself renders without it.

```ts
import "@ericchen1990/pano-view/styles.css";
```

Supported React, Three.js, React Three Fiber, Drei, and XR ranges, Next.js
use, and the complete API are in the [package README](./packages/react/README.md).
