---
"@ericchen1990/pano-view": minor
"@ericchen1990/pano-editor": major
---

Add the complete `PanoPlayer` entry point, responsive player settings, content styles, structured popups, multiple floor plans and per-step tour overrides.

The editor now saves `project.json` as v2, including through controlled host callbacks. It still opens v1 projects and uses existing v1 `viewer.json` files. Upgrade project readers and validators in the host before adopting the new editor.
