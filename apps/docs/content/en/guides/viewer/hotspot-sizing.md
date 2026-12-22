# Hotspot mode and zoom behaviour

Point hotspots use `mode` to configure orientation and placement together:

- `mode="surface"` attaches the plane to the local panorama surface.
- `mode="billboard"` keeps the plane facing the camera and floats it in front
  of the shell. `distance` is the distance from the camera (world units, default `10`);
  decrease it to move the hotspot nearer.
  The built-in panorama shell is at roughly `1000` units; distance is
  automatically capped so the hotspot's corners cannot cross it.
- Floating hotspots default to `scaleMode="fixed"`; choose `"fov"` to scale with zoom. Surface hotspots always use `"fov"`, even when `"fixed"` was saved.
  `scaleMode="fixed"` compensates for FOV changes and keeps its screen size
  close to the size at `referenceFov` (default `75`).
- Floating point hotspots also apply cross-device size compensation by default:
  on touch devices and narrow viewers, a projected short side below
  `targetSizePx` (default `44` CSS pixels) is boosted up to `maxScale`
  (default `2`), without shrinking hotspots that are already large enough.
  Surface, portal, corner, polygon, polyline, and VR hotspots are unchanged.
  Configure with `PanoViewer` / project `hotspotSizing`, or per hotspot
  `sizing`. Omit inherits; `false` restores the uncompensated size; an object
  re-enables with overrides. Priority is hotspot → project → viewer → built-in.
- In VR, floating hotspots face the midpoint between the eyes and stay at least
  2 world units away. Fixed size uses the actual eye projections to match the
  fraction of the view's height at the monoscopic `referenceFov`.
- `rotation` rotates the hotspot around its own normal in degrees; positive
  values rotate clockwise and negative values rotate counterclockwise.
  `scale` applies an overall positive multiplier to its angular width and
  height and defaults to `1`.

```tsx
<PanoViewer hotspotSizing={{ targetSizePx: 48, maxScale: 1.8 }}>
  <ImageHotspot
    id="callout"
    ariaLabel="Open callout"
    position={{ yaw: 18, pitch: 5 }}
    width={10}
    height={6}
    mode="billboard"
    distance={14}
    rotation={-12}
    scale={1.25}
    scaleMode="fixed"
    sizing={false}
    src="/hotspots/callout.webp"
  />
</PanoViewer>
```

```json
{
  "schemaVersion": 1,
  "hotspotSizing": { "targetSizePx": 48, "maxScale": 1.8 },
  "scenes": [
    {
      "id": "lobby",
      "source": { "viewerUrl": "lobby/viewer.json" },
      "hotspots": [
        {
          "type": "image",
          "id": "info",
          "src": "hotspots/info.webp",
          "position": { "yaw": 18, "pitch": 5 },
          "sizing": false
        }
      ]
    }
  ]
}
```
