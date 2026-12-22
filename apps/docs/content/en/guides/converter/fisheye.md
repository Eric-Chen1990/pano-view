# Partial panoramas, GPano, and fisheye

Equirectangular input still defaults to a full 2:1 image. When JPEG or PNG metadata contains a GPano crop, the converter tiles only the stored pixels: it does not pad or cover-crop, and it defaults to equirectangular tiles. An explicit cubemap request fails with an actionable error. Full spheres keep the original `viewer.json`. Cropped images use `partialSphereTile`, and pose is written to a sibling `calibration.json` for the editor to apply when north, level, and the initial view are not already set.

`--lens fisheye` unfolds one calibrated fisheye into a partial equirectangular image. `--lens dual-fisheye` stitches a back-to-back pair into a full 2:1 image. A forward-facing stereo pair is not that stitch. Native VR180 mesh projection and motion tracks are not claimed.
