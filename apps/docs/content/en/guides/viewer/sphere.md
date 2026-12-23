# Sphere

`Sphere` expects a 2:1 equirectangular image. Use `yawOffset` when the source's forward direction needs horizontal adjustment.

`Sphere` loads the complete `src` image as one texture. High-resolution images
increase download, decoding, and GPU texture memory costs. Exceeding a device's
texture-size or memory limits can cause loading failures or WebGL context loss;
memory exhaustion can also crash the page. The current spherical renderer may
still show visible artifacts near the top and bottom poles.

Prefer cube tiles ([`Tile`](#tile)) for high-resolution panoramas, generated
with [@ericchen1990/pano-converter](../converter/README.md). The viewer loads
required tile levels by view, avoiding one oversized texture. For existing
equirectangular tiles, use [`SphereTile`](#spherical-multiresolution-tiles).

`previewUrl` is required and shows a low-resolution 2:1 image while `src` loads.
Provide a small preview to reduce download, decoding, and texture memory costs
for the initial display.
Relative paths resolve against the directory of `src`; root-absolute and
`http(s)`, `blob:`, and `data:` URLs are used as-is. For krpano sphere scenes, copy
[`<preview url>`](https://krpano.com/docu/xml/#preview) into `previewUrl`. That
preview must be equirectangular, not a cube strip.

```tsx
"use client";

import { PanoViewer, Sphere } from "@ericchen1990/pano-view";

export function SphereExample() {
  return (
    <PanoViewer style={{ width: "100%", height: 560 }}>
      <Sphere
        src="/panoramas/room.webp"
        previewUrl="preview.webp"
      />
    </PanoViewer>
  );
}
```

## Props

- `src` — required full 2:1 equirectangular image.
- `previewUrl` — required low-resolution 2:1 preview while `src` loads.
- `yawOffset` — horizontal rotation in degrees, default `0`. Set when the source forward direction differs from viewer yaw `0`.
- `visible` — default `true`. `false` keeps the source mounted for preload without drawing it.
- `onReady` — once when the first paintable texture (preview or `src`) is ready.
- `onLoad` — when the `src` texture finishes loading; argument is a Three.js `Texture`.
- `onError` — when `src` fails to load.
- `onPreviewError` — when the preview fails; `src` still continues loading.
