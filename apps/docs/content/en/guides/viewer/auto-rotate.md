# AutoRotate

Auto-rotation is off by default. Render `AutoRotate` inside `PanoViewer` to enable it and keep rotation configuration separate from user-input controls. `speed` is degrees per second at the reference FOV (the restore target, or the viewer's initial FOV when restore is off); use a negative value to rotate left. Actual yaw speed scales with the current FOV so screen-space motion stays consistent across zoom levels. `acceleration` is degrees per second squared and moves the signed speed toward the target for acceleration, deceleration, and direction changes (default: `18`, so the default speed takes one second to reach). Set it to `0` for an immediate fixed speed. `startDelay` is milliseconds from when `enabled` becomes true (default `2`).

`resumeDelay` is idle milliseconds after a user interaction or a completed `lookTo` / `moveTo` / `zoomTo` before rotation starts or resumes (default `3000`). Pass `0` for the previous immediate-resume behaviour, or `false` to stop after user interaction until `enabled` is toggled again — completed navigations still wait the default delay, then resume. Drag, touch, keyboard, wheel or pinch zoom, gyro disable, public `setView`, and `reset` count as user interactions. Enabling rotation during an in-flight navigation does not cancel that navigation; rotation waits for it to finish, then applies `resumeDelay`. After navigation, rotation resumes without FOV restore so the navigated FOV is kept; after user interaction, FOV eases back to the restore target in parallel with the speed ramp. Inside `Scenes`, that target is the current scene's `initialView.fov` (falling back to the viewer initial FOV). Pass `fov={60}` (or another number) to choose a different restore target, or `fov={false}` to keep the current zoom. Wheel or pinch zoom during that restore aborts it for the current run. Interaction locks, little-planet intro, and XR pause rotation and resume immediately when they end. Pause and resume emit `autorotatestop` / `autorotatestart`. When the component is mounted and `enabled` is omitted, it is treated as `true`; omitting the component entirely means no auto-rotation.

```tsx
<PanoViewer style={{ height: 560 }}>
  <AutoRotate enabled speed={12} acceleration={6} startDelay={2_000} resumeDelay={3_000} />
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```
