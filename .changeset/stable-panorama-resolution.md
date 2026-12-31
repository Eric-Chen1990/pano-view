---
"@ericchen1990/pano-view": patch
---

Keep static panoramas sharp after motion stops. Automatic resolution can use up to 3× pixel density within a drawing buffer budget, and temporary reductions during motion must improve frame pacing. Explicit DPR settings and VR presentation retain their existing behavior. Quality reports now track resolution and tile detail changes after the first visible frame.

Prefer sharp content on the first display of a regular image panorama, with a short preview fallback and unchanged loading callbacks. Under sustained pointer motion, a large drawing buffer can temporarily use a DPR below 1 when the reduction improves frame pacing. Automatic rotation retains the idle target.
