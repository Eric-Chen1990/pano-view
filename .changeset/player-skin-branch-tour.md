---
"@ericchen1990/pano-view": minor
"@ericchen1990/pano-editor": minor
---

Add an optional player skin, one-level hotspot conditions, and editable guided-tour steps and camera timing. Existing projects stay on schemaVersion 1 and do not gain the new fields until an author sets them. `ProjectHotspotAction` now includes a `branch` variant, so exhaustive switches over that union need to handle it. A project that uses the new configuration needs this viewer.
