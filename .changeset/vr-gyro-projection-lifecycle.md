---
"@ericchen1990/pano-view": patch
---

Fix fallback VR eye projection, gyroscope touch offsets, and VR session cleanup. Each eye keeps its calibrated field of view and lens-center direction, sensor recalibration no longer applies a touch offset twice, and leaving VR drops in-flight permission, wake-lock, and presentation work.
