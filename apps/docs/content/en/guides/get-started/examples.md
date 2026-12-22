# Examples

Give `PanoViewer` an explicit size and render one panorama source inside it.
These snippets show the basic setup for each source. The package README has
the full props, hotspots, controls, and hooks.

## Equirectangular image

`Sphere` expects a 2:1 image. `previewUrl` is required and shows a low-resolution
2:1 image while `src` loads. Relative preview paths resolve against the
directory of `src`.

Prefer [cube tiles](#cube-tiles) for high-resolution panoramas to load by view
and reduce the cost of one oversized texture. `Sphere` loads the full image
and is constrained by device texture-size and memory limits. The current
spherical renderer may still show visible artifacts near the poles. Provide a
small `previewUrl` for a faster initial display. See
[Sphere](./packages/react/README.md#sphere).

~~~tsx
import "@ericchen1990/pano-view/styles.css";
import { PanoViewer, Sphere } from "@ericchen1990/pano-view";

export function Panorama() {
  return (
    <PanoViewer style={{ height: 560 }}>
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
  );
}
~~~

## Cube tiles

Copy `url`, `multires`, and the preview path from the krpano XML. The package
default tile path is not the same as krpano's on-disk naming.

~~~tsx
import { PanoViewer, Tile } from "@ericchen1990/pano-view";

export function TilePanorama() {
  return (
    <PanoViewer style={{ height: 560 }}>
      <Tile
        baseUrl="/panoramas/room"
        urlTemplate="tiles/%s/l%l/%v/l%l_%s_%v_%h.jpg"
        multires="512,1000,2000"
        previewUrl="preview.jpg"
      />
    </PanoViewer>
  );
}
~~~

Read the [krpano migration guide](./docs/krpano-migration.md) before replacing
`Sphere` with `Tile`. The [Tile reference](./packages/react/README.md#tile)
documents placeholders, preview face order, and custom resolvers.
[@ericchen1990/pano-converter](./packages/converter/README.md) can generate
this pyramid and return the same `urlTemplate`, `multires`, and `previewUrl`
fields on `viewerConfig`.

## 360 video

`PanoVideo` maps a 2:1 equirectangular video onto the same sphere. `muted`
defaults to `true` for better autoplay compatibility; browser policy still applies.

~~~tsx
import { PanoViewer, PanoVideo } from "@ericchen1990/pano-view";

export function TourVideo() {
  return (
    <PanoViewer style={{ height: 560 }}>
      <PanoVideo autoPlay muted src="/tour.mp4" />
    </PanoViewer>
  );
}
~~~

Variants, captions, and custom controls are in the [360 video
guide](./docs/react-360-video.md) and the [PanoVideo
reference](./packages/react/README.md#panovideo). Try it in the [playground](https://pano-view-playground.vercel.app/video?utm_source=github&utm_medium=readme&utm_campaign=repository&utm_content=video).

## Multiple scenes

`Scenes` switches single-image, cube-tile, and equirectangular-tile scenes
with GPU snapshot blending. Use controlled `activeSceneId` when the host UI
needs to read the current scene ID.

~~~tsx
import { useState } from "react";
import { PanoViewer, Scenes, type Scene } from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  { id: "lobby", type: "sphere", src: "/lobby.webp", previewUrl: "/lobby-preview.webp" },
  { id: "roof", type: "sphere", src: "/roof.webp", previewUrl: "/roof-preview.webp" },
];

export function Tour() {
  const [activeSceneId, setActiveSceneId] = useState("lobby");

  return (
    <PanoViewer style={{ height: 560 }}>
      <Scenes
        activeSceneId={activeSceneId}
        onActiveSceneIdChange={setActiveSceneId}
        scenes={scenes}
        transition="dissolve"
      />
    </PanoViewer>
  );
}
~~~

Scene props, transition presets, and hotspots are in the [Scenes
reference](./packages/react/README.md#scenes). The [scene transition
playground](https://pano-view-playground.vercel.app/scene-transitions?utm_source=github&utm_medium=readme&utm_campaign=repository&utm_content=scenes)
runs the same component.
