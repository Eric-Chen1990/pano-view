# Fullscreen overlays and dialogs

Prefer `PanoOverlay` for ordinary DOM UI outside the Three.js tree. The viewer supplies a stable local Portal container, measured size and fullscreen state. Existing Dialog components can use this container; optional `PanoDialog` components are available from `@ericchen1990/pano-view/ui`, with a separate `@ericchen1990/pano-view/ui/styles.css` stylesheet.

Open `/overlays` for focused default, composed and third-party Dialog examples. `/immersive-tour` combines rich content, scene navigation and VR; `/spatial-controls` teaches media, model and scroll controls separately. The separate [dialog and styling guide](./packages/react/docs/dialogs.md) includes complete examples, theme variables, component APIs, nested portals, focus and media cleanup. This supports element fullscreen; immersive WebXR and native video fullscreen require their own UI.
