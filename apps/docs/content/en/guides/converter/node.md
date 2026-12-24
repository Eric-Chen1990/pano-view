# Node.js

```ts
import { convertImage, restoreImage } from "@ericchen1990/pano-converter";

const result = await convertImage("./room.jpg", {
  projection: "cubemap",
  outputDir: "./output/room",
});

console.log(result.manifest); // Full, versioned archive/reconstruction description
console.log(result.viewerConfig); // Compact serializable pano-view props

await restoreImage("./output/room/manifest.json", {
  outputDir: "./restored",
  exportCubeFaces: true,
});
```

CommonJS is also supported: `const { convertImage } = require("@ericchen1990/pano-converter")`.

Inputs are a local path or a nonempty `Buffer`. Only static, single-frame raster images decoded by Sharp are accepted; supported codecs include JPEG, PNG, WebP, TIFF, AVIF/HEIF and single-frame GIF where available in your Sharp build. EXIF orientation is applied, pixels are converted to sRGB, and EXIF/private metadata is stripped. Ordinary full panorama inputs must be 2:1 images (1% input tolerance, normalized to exact 2:1 with `cover` crop when needed). Cubemap faces use FFmpeg `v360` with its default bilinear interpolation and flatten transparency onto white; other PNG/WebP outputs preserve alpha.

[GPano crops and calibrated fisheye inputs](/@lang/guides/converter/fisheye) have dedicated conversion paths.
