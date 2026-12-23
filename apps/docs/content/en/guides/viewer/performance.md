# Performance monitor

Place `PanoPerformanceMonitor` inside `PanoOverlay` and import the package styles. The expanded readout ignores pointer events, so it does not block the panorama. The collapse control, and the compact block itself, accept clicks. The panel stays hidden during immersive VR with the rest of the DOM overlay.

```tsx
import {
  PanoOverlay,
  PanoPerformanceMonitor,
  PanoViewer,
  Tile,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<PanoViewer style={{ height: 480 }}>
  <Tile {...tile} />
  <PanoOverlay>
    <PanoPerformanceMonitor anchor={{ align: "top-left" }} />
  </PanoOverlay>
</PanoViewer>;
```

The monitor shows FPS, average and max frame time, a recent frame-time graph, approximate CPU time for the Fiber frame, draw calls, triangles, geometries, textures, the active backend (`webgpu` or `webgl`), frameloop mode, device pixel ratio, and the drawing-buffer size. The graph draws one bar per recent frame: taller means a faster frame, and the hairline is a 16.7ms / 60fps budget. The scale runs from 8ms to 34ms so jitter around 60fps stays visible. Green, amber, and red mark frames within 20ms, 34ms, and slower.

Sampling starts only while at least one monitor is mounted, so other pages pay no per-frame cost. Snapshots publish every `updateIntervalMs` milliseconds (default `500`). Set `showGraph={false}` to hide the graph. Collapse keeps a compact block with FPS, average frame time, and the graph; click that block or its toggle to expand again. `collapsible` defaults to true and `defaultExpanded` defaults to true. Pass `expanded` and `onExpandedChange` to control it. Set `collapsible={false}` for a static readout. Use the same eight-way `anchor` as `PanoSceneMenu`.

Notes:

- `cpuTimeMs` is JavaScript time from the start of the Fiber frame to after the draw. It is not GPU time.
- In `frameloop="demand"`, each FPS sample counts frames rendered in the preceding second. The monitor can hold its last reading while the canvas is idle. Drag the view to resume rendering and collect new samples. Gaps longer than 1 second are excluded from average and max frame time. See [Choosing a frame loop](#choosing-a-frame-loop).
- While a monitor is active on WebGL, the viewer temporarily sets `renderer.info.autoReset = false` and resets once per Fiber frame so multi-pass draws (Little Planet, portals, compare) accumulate into one frame total. WebGPU already resets once per animation frame. The previous `autoReset` value is restored when the last monitor unmounts.
- Confirm the live backend with `viewer.getRendererBackend()`; the panel label follows the same value.

To compare the first visible frame with the sharp frame, create a `createPanoQualityTrace()` and pass it to `PanoViewer` as `qualityTrace`. After `begin`, the visible `Sphere`, `Tile`, or `SphereTile` records the first drawable commit and the commit where the current view's target level is complete. Timing starts at `begin` or `request` and is a renderer commit time, not a screen-presentation time. Prefetch, hidden scenes, and transition snapshots are excluded. A single image is sharp when the original is drawn; tiles are sharp when the expected level's visible tiles are drawn. A memory budget that stays on a lower level is recorded as unmet instead of as a faster sharp frame. `finish` reports interaction FPS, frame-time P95, and the share of frames over 50 ms, excluding background time and idle gaps longer than one second. Texture values estimate an RGBA8 mip chain. Process memory is `unmeasurable` when `performance.memory` is unavailable. `clearPanoTextureCache()` clears the Three.js image cache. The Playground performance page can repeat startup, drag and zoom, settle, and scene-switch runs, then export the median and range.

On a constrained device (at most 4 GB of memory, or at most four logical cores) the automatic memory budget narrows tile prefetch and limits in-flight decode pixels and the newly committed texture bytes in one frame. Explicit memory, concurrency, and `dpr` settings stay as given.

[Open the Playground performance example](https://pano-view-playground.vercel.app/performance).
