# WebVRMenu

Mount `WebVRMenu` beside `WebVR` inside `PanoViewer`. The viewer positions and renders the menu in VR. Your application owns the actions and their state.

```tsx
import { WebVRMenu, WebVRMenuButton, WebVRMenuLabel } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

<WebVRMenu aria-label="Tour actions">
  <WebVRMenuLabel>Tour actions</WebVRMenuLabel>
  <WebVRMenuButton pressed={showMarkers} onClick={toggleMarkers}>
    Show markers
  </WebVRMenuButton>
  <WebVRMenuButton disabled={!canReset} onClick={resetProgress}>
    Reset progress
  </WebVRMenuButton>
</WebVRMenu>
```

- Press either WebXR controller grip to open or close the menu. Aim with the ray and use the trigger to select. In gaze mode, quickly look down to open the menu, look up to close it, and dwell on a button to select.
- A new opening places the menu below the current view and anchors it in the scene. Tab focus also reveals the menu and highlights the focused control.
- Use text labels and buttons directly or inside fragments or arrays. Labels occupy a whole row. Buttons wrap after three per row. Buttons accept `pressed`, `disabled` and an optional `aria-label`.
- Use one menu in this position per viewer. On a video page, pair your custom menu with `<PanoVideo vr={{ controls: false }} />` to keep ordinary playback controls and captions on their own settings. In WebXR, `interactionMode="gaze"` selects the gaze path for devices without a grip action.

Try the menu in the Playground at `/webvr`.
