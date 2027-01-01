# @ericchen1990/pano-converter

## 0.6.0

### Minor Changes

- c1995cd: Require Node.js 22 or later. Type declarations and the published CLI now match that runtime floor.

## 0.5.0

### Minor Changes

- 09cac75: Add optional sharpen and clarity strengths for conversion. Both default to off and, when enabled, are baked into tiles, previews, and thumbnails.

## 0.4.0

### Minor Changes

- d1b9aba: Read GPano crops into partial equirectangular tiles and unfold calibrated fisheye or back-to-back dual-fisheye input.

## 0.3.2

### Patch Changes

- Document that panoramas within the 1% aspect tolerance are cover-cropped to an exact 2:1 frame, and that cubemap faces keep FFmpeg `v360` default bilinear interpolation.

## 0.3.1

### Patch Changes

- Publish through GitHub Actions using npm Trusted Publishing (OIDC) with provenance. No runtime or public API changes.

## 0.3.0

### Minor Changes

- 5ca1447: Emit a portable viewer.json alongside panorama conversion output. Add browser-safe data loaders and ProjectScenes for static multi-scene tours, hotspot rendering and scene navigation, with cloud URL mapping and bilingual integration FAQs.

  Improve text hotspot rasterization as the viewport and field of view change. Clarify bilingual rendering, resource-loading, playback, and integration documentation, and correct migration examples.

## 0.2.1

### Patch Changes

- Project cubemap faces sequentially to bound FFmpeg interpolation-map memory without reducing tile resolution. Generate panorama previews from a reduced copy while retaining full-resolution source and tile data, and report FFmpeg termination signals.

## 0.2.0

### Minor Changes

- a8338eb: Add a standalone Node.js and CLI converter for cubemap, equirectangular and planar image pyramids, custom levels and paths, standard Deep Zoom, local reconstruction, asynchronous asset callbacks, and compact pano-view configuration.
