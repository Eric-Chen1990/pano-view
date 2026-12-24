# PanoSun

Place `PanoSun` beside a `Sphere`, `Tile`, `SphereTile`, `PanoVideo`, or `Scenes` inside `PanoViewer`. The disc, glow, and rays stay fixed to a panorama direction on WebGPU and WebGL. The lens flare follows the camera in the standard view and fades as the sun leaves the frame. Stereo modes show the three sky layers.

```tsx
import { PanoSun, PanoViewer, Sphere } from "@ericchen1990/pano-view";

// Add a sun to the sky.
export function SunExample() {
  return (
    <PanoViewer style={{ height: 480 }}>
      <Sphere src="/outdoors.webp" previewUrl="/outdoors-preview.webp" />
      <PanoSun position={{ yaw: 140, pitch: 55 }} angularSize={0.55}
        glowAngularSize={22} raysAngularSize={14} />
    </PanoViewer>
  );
}

```

To enhance the sun already visible in the panorama, replace the previous `PanoSun` element with this one.

```tsx
<PanoSun position={{ yaw: -81, pitch: 63 }} disc={0}
  glowAngularSize={26} glow={0.3} />
```

| Prop | Default | Meaning |
| --- | --- | --- |
| `position` | Required | Panorama `{ yaw, pitch }` in degrees, using hotspot coordinates |
| `angularSize` | `1.2` | Disc diameter in degrees, from `0.2` to `6` |
| `glowAngularSize` | `angularSize × 18`, capped at `42` | Glow diameter in degrees, from `1` to `60` |
| `raysAngularSize` | `angularSize × 13`, capped at `34` | Ray span in degrees, from `1` to `50` |
| `disc`, `glow`, `rays`, `flare` | `1`, `0.55`, `0.18`, `0.22` | Individual layer strengths, from `0` to `1` |
| `enabled`, `intensity` | `true`, `1` | Master switch and strength from `0` to `1` |
| `color` | `"#fff4de"` | Hex tint for the glow, rays, and flare |
| `lightStyle` | `"classic"` | Original glow and rays, `"soft"` for a diffused halo, or `"starburst"` for six sharp rays |
| `flareStyle` | Original round flare | `"modern"` for subdued reflections, `"vintage"` for warm haze and an arc, `"cinema"` for cool clipped reflections with chromatic edges, or `"anamorphic"` for a blue streak and oval ghosts |
| `flareScale` | `1` | Flare size multiplier, from `0.5` to `2` |

Set the light and flare styles independently. Use `PANO_SUN_LIGHT_STYLES` and `PANO_SUN_FLARE_STYLES` to populate a picker. Each explicitly selected flare style uses an RGB approximation of wavelength-dependent reflections and chromatic aberration, with color varying across individual ghosts. Pass `color` for a single tint across the flare. Omitting `flareStyle` or passing an unrecognized style uses the original round flare with a single tint. Set `flare={0}` to hide it.

In the [sunlight Playground](https://www.pano-view.com/sun), **Edit sun** opens a single panel and preserves the current view. Drag the center marker to move the sun, or enable **Click panorama to place sun** for click-to-place and a disc outline. Use **Show original** to compare the effect with the photo. Select **Done** to apply the changes and copy the generated props. For a tour, update the sun props in `Scenes.onSceneReady`. Use `enabled` or `intensity` to control visibility when the photographed sky contains occluders. Shadows and reflections come from the source panorama.
