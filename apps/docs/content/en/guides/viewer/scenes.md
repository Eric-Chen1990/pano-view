# Scenes

`Scenes` switches between single-image equirectangular, cube-tile, and
equirectangular-tile scenes in controlled or uncontrolled mode. Transitions blend
a GPU framebuffer snapshot with the incoming scene. A scene may also be a 360° video.
The incoming video prepares its poster and does not take the shared video controller
or play audio until the transition can draw it. `project.json` can point `source` at `viewer.json`, or set
`type` to `sphere` or `video` directly. An optional `timeline` holds `yaw`, `pitch`,
and `fov` keyframes in seconds. Each keyframe may set `easing` for the segment that starts there: `linear`, `easeIn`, `easeOut`, `easeInOut`, or `hold`. Missing easing stays linear, and `hold` keeps the current view until the next keyframe time. `timeline.duration` can set the scene length; an empty `keyframes` array is valid only when that duration is positive. Older players reject a duration-only timeline. A hotspot `timeRange` of `[start, end)` shows it only
inside that interval. Optional `enter` and `exit` can fade, or scale and fade, inside that same interval. Missing transitions keep the previous instant show and hide. `tour.steps` is the explicit scene order. Static steps need a
`duration`; a video step plays to the end unless `duration` ends it early. Dragging or
zooming pauses the tour and the current video. Changing scenes manually leaves the
tour. In VR the tour keeps moving the timeline but does not rewrite the headset pose.
The editor does not package sphere or video sources; host those files yourself.
See the Playground `/guided-tour` example.

An optional project `skin` selects `classic-dark` or `simple-light`. Overrides are limited to `accent` (`#RGB` or `#RRGGBB`), `radius` (0–32), `menuEdge` (`top`, `bottom`, `left`, or `right`), and `menuExpanded`. `resolvePlayerChrome` maps that onto scene-menu props and CSS variables for the tour controls and dialogs. Omitting `skin` keeps the built-in appearance. The React host still decides which controls to render. Opening an older project does not add `skin`.

The incoming scene stays hidden while it loads its preview; tiled scenes also
load the lowest-resolution tiles around the view. Once the scene can be drawn, the current framebuffer becomes a temporary GPU
texture and the outgoing source textures are released. The incoming scene then switches to
full detail immediately: tiles that are already sharp replace the preview during the blend,
and tiles that are still loading keep the coarser parent tile or the preview. The incoming scene starts loading detail tiles after the outgoing scene is
released. Tile selection includes the current view and a small surrounding margin.

```tsx
import {
  Scenes,
  PanoViewer,
  type Scene,
} from "@ericchen1990/pano-view";

const scenes: Scene[] = [
  { id: "lobby", type: "sphere", src: "/panoramas/lobby.webp", previewUrl: "preview.webp" },
  {
    id: "terrace",
    type: "tile",
    baseUrl: "/panoramas/terrace",
    multires: "512,1000,2000",
    urlTemplate: "tiles/%s/l%l/%v/l%l_%s_%v_%h.webp",
    previewUrl: "previews/cube-vertical.webp",
  },
];

<PanoViewer style={{ height: 560 }}>
  <Scenes
    scenes={scenes}
    activeSceneId={activeSceneId}
    transition="ellipticZoomOpen"
    renderHotspots={(scene) => <SceneHotspots sceneId={scene.id} />}
    onTransitionError={({ sceneId }) => console.warn("Could not load", sceneId)}
  />
</PanoViewer>;
```

Available krpano-style presets are `none`, `crossfade`, `zoom`, `blackout`,
`whiteFlash`, `slideRightToLeft`, `slideTopToBottom`, `slideDiagonal`,
`circleOpen`, `verticalOpen`, `horizontalOpen`, and `ellipticZoomOpen`.
Grid presets are `pixelate`, `gridWipe`, `gridWipeUp`, `gridWipeRight`,
`gridWipeDiagonal`, `gridWipeCenter`, `gridWipeChecker`, and `hexDissolve`.
Cinematic presets are `dissolve`, `shatter`, `particles`, `glitch`, `swirl`,
`clockWipe`, `ripple`, `zoomBlur`, and `filmBurn`. All of them still blend a
GPU framebuffer snapshot over the incoming panorama; they do not mix two full
360 textures. Pass `{ preset: "crossfade", duration: 0.6 }` to override a
preset duration.

`transitionWaitForDetailMs` defaults to `0`. The blend starts as soon as the incoming
scene can paint, and detail keeps loading during that blend. A positive value such as
`200` starts only after the outgoing snapshot is stored and the incoming scene is in
`full`. The blend starts early when the current view is already sharp, and otherwise
waits at most that many milliseconds. This wait is timed separately from the blend
duration. During the wait the outgoing snapshot stays fully visible while the incoming
scene draws and uploads underneath. For a normal `Sphere`, sharp means the full image
can be drawn. For cube and sphere tiles, sharp means every in-view tile at the level
chosen from viewport size, device pixel ratio, field of view, and the existing memory
budget can be drawn. Tiles outside the view are not required. Negative and non-finite
values are treated as `0`. `transition="none"` uses the same condition and then cuts
over directly. A new target, an interrupt, unmount, or a lost WebGL context cancels a
pending wait so a stale readiness report cannot affect the next scene.

`onReady` means a source can be drawn for the first time. `onSceneReady` fires
for the first paintable scene and when an incoming scene takes over after the outgoing
snapshot. It does not mean the current view's full detail has finished loading.

While a detail wait or transition runs, panorama drag/zoom input is locked and
`renderHotspots` is hidden. New `activeSceneId` values supersede a target that
is still being prepared. `maxTextureMemoryMb` and `maxConcurrentTileLoads`
apply to the whole `Scenes` viewer rather than to each tile scene.

## Guided tour keyframes

Save this v2 project next to the two converted scene folders. Pass it to the [PanoPlayer loader](/@lang/guides/viewer/static-projects) and start the guided tour. The first scene holds for six seconds. Its first keyframe eases toward the second, and its hotspot fades in and out inside seconds 1–4. In the editor, set these values in the [tour timeline](/@lang/guides/editor/hotspot-actions#guided-tour). Use Viewer 6.8+ and Editor 5.1+ for the timing options shown.

```json
{
  "schemaVersion": 2,
  "scenes": [
    {
      "id": "entrance",
      "source": {
        "viewerUrl": "./entrance/viewer.json"
      },
      "timeline": {
        "duration": 6,
        "keyframes": [
          {
            "time": 0,
            "yaw": 0,
            "pitch": 0,
            "easing": "easeInOut"
          },
          {
            "time": 4,
            "yaw": 45,
            "pitch": 0
          }
        ]
      },
      "hotspots": [
        {
          "id": "info",
          "type": "text",
          "position": {
            "yaw": 30,
            "pitch": 0
          },
          "text": "Entrance",
          "timeRange": {
            "start": 1,
            "end": 4,
            "enter": {
              "effect": "fade",
              "duration": 0.3
            },
            "exit": {
              "effect": "fade",
              "duration": 0.3
            }
          }
        }
      ]
    },
    {
      "id": "hall",
      "source": {
        "viewerUrl": "./hall/viewer.json"
      }
    }
  ],
  "tour": {
    "steps": [
      {
        "sceneId": "entrance",
        "duration": 6
      },
      {
        "sceneId": "hall",
        "duration": 5
      }
    ]
  }
}
```

## Props

- `scenes` — required. Supports `type: "sphere" | "tile" | "sphereTile"`.
- `activeSceneId` — controlled current scene.
- `defaultActiveSceneId` — uncontrolled initial scene. When both are omitted, uses `scenes[0].id`.
- `onActiveSceneIdChange` — fired by imperative switches in controlled mode.
- `transition` — defaults to `"crossfade"` for `1` second. Also accepts `{ preset, duration }`. Preset default seconds: `none` 0; `crossfade` / `whiteFlash` / most slides and opens / `pixelate` / `dissolve` / `clockWipe` / `zoomBlur` 1; `verticalOpen` 0.7; `glitch` 0.8; `hexDissolve` 1.1; the six `gridWipe*` / `shatter` / `swirl` / `ripple` 1.2; `filmBurn` 1.3; `particles` 1.4; `zoom` / `blackout` 2.
- `transitionWaitForDetailMs` — default `0`.
- `renderHotspots` — rendered only after a transition finishes; hidden while blending.
- `onSceneReady` — first paintable scene, or incoming scene after snapshot takeover; not full detail.
- `onTransitionEnd` — `{ previousSceneId, sceneId, preset }`.
- `onTransitionError` — `{ sceneId, error }`.
- `maxTextureMemoryMb` — shared tile texture budget in MiB. The automatic budget is 128 MiB on standard devices.
- `maxConcurrentTileLoads` — shared tile concurrency. The automatic limit starts at 4 on standard devices.
- `snapshotMaxPixels` — max physical-pixel area of the outgoing GPU snapshot, default `3686400` (~2560×1440). In immersive WebGL, both eye snapshots share this budget.

Scene `viewLimits` are covered in the FAQ; `yawOffset` matches the source component. Per-scene cube cache fields are ignored under the shared cache — see [Tile](#tile).

## Scene calibration

Set `northYaw` on a scene to its viewer yaw when looking due north. An online map in the same viewer uses this angle to compute its radar bearing. Set `levelCorrection: { pitch: 2.5, roll: -4 }` to rotate the panorama for leveling, in degrees. Both fields are optional in `project.json` and in React scene definitions.

With `Scenes.renderHotspots` and `ProjectScenes`, hotspot anchors use the image's original coordinates. Camera views, view limits and panorama pointer events use leveled viewer coordinates. Import `toLeveledPanoPosition` or `toSourcePanoPosition` from the main package or `/data` to convert between them. Standalone `Sphere`, `SphereTile` and `Tile` also accept `levelCorrection`.
