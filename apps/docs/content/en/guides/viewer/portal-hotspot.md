# PortalHotspot

Place a doorway in `Scenes.renderHotspots` or add a `type: "portal"` hotspot
in a project. In a project, set `events.click` to
`{ type: "scene", sceneId: "hall" }`. The destination can be a sphere,
cubemap tile scene, or sphere tile scene.

```tsx
<PortalHotspot
  id="door"
  ariaLabel="Enter the hall"
  position={{ yaw: 20, pitch: 0 }}
  targetSceneId="hall"
  width={10}
  height={16}
/>
```

The doorway follows the panorama surface. Its preview responds to panning.
Zooming the current scene changes the size of the opening while the destination
keeps its field of view. On touch-first devices, one visible door receives
live detail at a time. Other prioritized doors reuse lower-resolution previews.
Static previews are reused until the view or content changes.
A portal arrives at the
destination scene’s `initialView`, with yaw `0`, pitch `0`, and FOV `75`
as defaults before applying view limits. Set `arrivalView={{ yaw: 35, pitch: -5, fov: 65 }}`
on an individual doorway to set both its centered preview and its arrival view.
The same optional field works in project JSON. The preview still responds to
panning around that view.
Portal clicks use a dedicated
animation in WebGL and WebGPU. Reduced motion, WebXR and stereo use a direct
cut once the target is ready. A custom React `onClick` replaces the built-in
activation. Project callbacks can cancel it with `preventDefault()`.
Set `enterOnZoom` to enter by scrolling over a doorway or spreading two fingers
around it. Zooming near a single door can also select it. When two doors are
equally plausible, the gesture just zooms the panorama. Once selected, the door
keeps priority through the gesture and can be entered by continuing to zoom
at the scene's minimum FOV. Reverse the zoom to cancel while the destination
loads. The editor also saves this option for Preview mode.

Set `shape` to `"rectangle"`, `"circle"`, or `"ellipse"`. A circle uses
`width` as its angular diameter. Set `frame={{ color: "#f5c984", thickness: 0.06 }}`
to style the solid frame. Thickness is measured as a fraction of the shorter
side from `0` to `0.25`. Set `frame.src` to a PNG or WebP with a transparent
opening to use custom artwork. The image fills the outer bounds, so match the
opening to the selected shape and frame thickness. These fields also round-trip
through project JSON and the editor.
