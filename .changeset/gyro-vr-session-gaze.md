---
"@ericchen1990/pano-view": patch
---

Keep WebXR sessions across a WebGL canvas handoff, reset ordinary gyroscope tracking after a screen rotation, and stop gaze from switching input modes or selecting hidden hotspots. Fallback VR also drops a cancelled fullscreen request, and a lost headset pose pauses gaze while tile selection keeps the last valid eyes.
