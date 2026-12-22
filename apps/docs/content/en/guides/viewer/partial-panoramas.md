# Partial panoramas and projection

`coverage` places a cropped equirectangular image on the full sphere using the full size, crop size, and top-left origin. Directions without pixels show the background and do not receive panorama hits. A full 2:1 image omits the field.

A JPEG with GPano XMP can use `gpano="jpeg"` on `Sphere`. Explicit `coverage` wins. Pose maps to the existing `northYaw`, `levelCorrection`, and `initialView` fields. Horizontal FOV is converted from the current viewport and does not replace an `initialView.fov` you already set. A partial image whose EXIF orientation is not 1 is rejected.

The converter writes a cropped image as `type: "partialSphereTile"`. Older viewers reject that type instead of stretching the crop. `parseConfig` normalizes it to `sphereTile` plus `coverage`.

`viewProjection` accepts `perspective`, `architectural`, or `fisheye`. Architectural projection keeps vertical lines upright and eases off near the zenith and nadir. Fisheye changes the viewing projection. WebXR and mobile stereo use the device projection. `stereo` reads side-by-side or top-bottom equirectangular images and video; `stereoPreview` selects the eye shown on a normal screen.

Native VR180 mesh projection and camera-motion tracks are not supported. Pre-unwrapped 180° stereo equirectangular media is.
