# Partial panoramas, GPano, and fisheye

Equirectangular input still defaults to a full 2:1 image. When JPEG or PNG metadata contains a GPano crop, the converter tiles only the stored pixels: it does not pad or cover-crop, and it defaults to equirectangular tiles. An explicit cubemap request fails with an actionable error. Full spheres keep the original `viewer.json`. Cropped images use `partialSphereTile`, and pose is written to a sibling `calibration.json` for the editor to apply when north, level, and the initial view are not already set.

`--lens fisheye` unfolds one calibrated fisheye into a partial equirectangular image. `--lens dual-fisheye` stitches a back-to-back pair into a full 2:1 image. A forward-facing stereo pair is not that stitch. Native VR180 mesh projection and motion tracks are not claimed.

## Convert and inspect the outputs

Use an EXIF-oriented single-frame input. Lens conversion requires FFmpeg. Replace the example field of view and pose with the camera’s calibration. The dual example expects a back-to-back pair.

```sh
pano-convert ./gpano.jpg -o ./gpano-tour
pano-convert ./fisheye.jpg --lens fisheye --lens-fov 180 -o ./partial-tour
pano-convert ./dual.jpg --lens dual-fisheye --lens-fov 190 --secondary-yaw 180 -o ./full-tour
```

Use `--lens-yaw`, `--lens-pitch` and `--lens-roll` to supply pose angles in degrees (default 0). `--secondary-yaw` defaults to 180°. Use `--ignore-gpano` only when you want to ignore embedded crop and pose metadata. A cropped image may then fail normal aspect-ratio validation. Keep the generated `viewer.json`, previews, tiles and optional `calibration.json` together for import.
