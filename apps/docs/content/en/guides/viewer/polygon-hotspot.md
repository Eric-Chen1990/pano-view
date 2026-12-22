# PolygonHotspot

`PolygonHotspot` renders a local spherical area from three or more controlled
yaw/pitch vertices. Concave polygons and the `-180°/180°` seam are supported.
The component reports, rather than renders, self-intersecting polygons, shapes
that contain a pole, and shapes that cannot fit within one hemisphere.

```tsx
import { PolygonHotspot } from "@ericchen1990/pano-view";

<PolygonHotspot
  id="exhibit-zone"
  ariaLabel="Open exhibit zone"
  vertices={[
    { yaw: 16, pitch: 8 },
    { yaw: 31, pitch: 7 },
    { yaw: 27, pitch: 19 },
    { yaw: 19, pitch: 16 },
  ]}
  fill="#df6b42"
  fillOpacity={0.32}
  stroke="#f5fbfc"
  strokeWidth={2}
  strokeOpacity={0.8}
  strokeDashSize={8}
  strokeGapSize={4}
  draggable
  onVerticesChange={({ vertices }) => setZoneVertices(vertices)}
  onInvalid={(issues) => console.error(issues)}
/>
```

`strokeWidth` is a screen-space CSS pixel value, so it remains visually
consistent across FOV changes. `strokeDashSize` and `strokeGapSize` use the
same CSS-pixel units; omit them or set `strokeDashSize` to `0` for a solid
stroke. Dragging moves all vertices together while keeping yaw normalized and
pitch clamped. Individual vertex editing is provided by the authoring
workflow, not the runtime hotspot component.

Defaults: `fill` `#df6b42`, `fillOpacity` `0.34`, `stroke` `#f5fbfc`,
`strokeWidth` `2`, `strokeOpacity` `1`, `renderOrder` `10`. `onDragStart` /
`onDragEnd` / `onVerticesChange` carry vertex events (`vertices`,
`startVertices`, `position`, `startPosition`), not point-hotspot drag events.
`onInvalid` codes are `too_few_vertices`, `self_intersection`,
`contains_pole`, and `outside_hemisphere`.

Set `fillOpacity={0}` for a closed outline-only polygon. The fill and outline
share the same spherical edge sampling so the outline follows the fill boundary.
