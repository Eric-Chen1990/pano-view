---
"@ericchen1990/pano-view": major
---

Default device orientation to gravity-based pitch and start heading at the current panorama view. Set `mode="relative"` on `Gyro` to keep the previous opening-pose calibration. Compass heading remains available through `absolute` and `north`. Gyro disable now levels the view by default. Set `exitMode="keep"` and `softstop={0}` to keep the previous exit behavior. MobileVR now follows gravity-based pitch so looking straight ahead after mounting the phone shows the horizon.
