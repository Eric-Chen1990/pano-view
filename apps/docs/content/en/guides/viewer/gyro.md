# Gyro

`Gyro` is an opt-in device-orientation control and is disabled by default.
Render it inside `PanoViewer` and control its `enabled` prop. In the default
`mode="gravity"`, device tilt determines pitch, and yaw starts at the
currently displayed direction. Set `mode="relative"` to use the opening device
pose and view as the baseline. In either mode, `absolute` requests compass
heading, and `north` identifies the panorama yaw for North. Compass mode
requires a compatible absolute orientation signal.

```tsx
import { useRef, useState } from "react";
import {
  Gyro,
  PanoViewer,
  Sphere,
  type GyroHandle,
} from "@ericchen1990/pano-view";

export function GyroExample() {
  const gyroRef = useRef<GyroHandle>(null);
  const [enabled, setEnabled] = useState(false);

  const toggle = async () => {
    if (enabled) {
      setEnabled(false);
      return;
    }
    // iOS requires this call to run directly inside a user gesture.
    setEnabled((await gyroRef.current?.requestPermission()) ?? false);
  };

  return (
    <>
      <button onClick={() => void toggle()}>
        {enabled ? "Disable gyro" : "Enable gyro"}
      </button>
      <PanoViewer style={{ height: 560 }}>
        <Gyro
          ref={gyroRef}
          enabled={enabled}
          camroll
          friction={0}
          softstart={0.5}
          touchMode="full"
          onDenied={() => setEnabled(false)}
        />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

`camroll` (default `true`) levels the camera from device roll. `friction`
accepts `0` to `0.99`; higher values smooth more strongly but add latency.
`softstart` is the activation blend duration in seconds (default `0.5`).
`desktopSupport` defaults to `false` because desktop browsers can expose the
API without a physical sensor.

`touchMode` controls how touch drag combines with device movement:

- `off` ignores touch yaw/pitch while leaving pinch FOV available.
- `horizontaloffset` adds only a horizontal offset.
- `full` adds horizontal and vertical offsets; the vertical offset returns
  toward the physical orientation as the device moves.
- `disablegyro` disables the active gyro session on the next touch.

On disable, `exitMode="level"` returns pitch to the horizon and levels roll
while preserving yaw and zoom. Use `"keep"` to also retain pitch or
`"restore"` to return to the view captured when the sensor first activated.
All three remove camera roll. `softstop` controls the transition in seconds
and defaults to `0.5`. A value of `0` or the system reduced-motion setting
applies the result immediately. VR pauses ordinary gyro control and uses its
own entry and exit behavior.

The `GyroHandle` exposes `resetSensor(yaw?, pitch?)`, `isAvailable()`,
`isEnabled()`, and `requestPermission()`. Gyro activity pauses `AutoRotate`
and counts as viewer interaction for idle tracking. Sensor APIs generally
require HTTPS. A cross-origin iframe must be permitted by the host page, for
example with `allow="gyroscope; accelerometer"` and a compatible
`Permissions-Policy` header.

## Props

- `enabled` — default `false`. On iOS, call `requestPermission()` inside a user gesture before setting `true`.
- `camroll` — default `true`.
- `mode` — `"gravity"` by default. Use `"relative"` for opening-pose calibration.
- `absolute` — default `false`. Set to `true` for compass yaw.
- `north` — panorama yaw that represents North, in degrees, default `0`.
- `friction` — `0`–`0.99`, default `0`.
- `touchMode` — default `"full"`; see values above.
- `softstart` — blend seconds when enabling, default `0.5`.
- `exitMode` — `"level"` (default), `"keep"`, or `"restore"`.
- `softstop` — return duration in seconds, default `0.5`.
- `desktopSupport` — default `false`.
- `onAvailable` / `onUnavailable` — when sensor capability detection changes.
- `onEnable` / `onDisable` — when a session actually starts / stops.
- `onDenied` — when permission is denied (examples often set `enabled` back to `false`).

These are props on `Gyro` itself. `PanoEvents` `onGyro*` callbacks subscribe to the same event bus for viewer-level listeners.
