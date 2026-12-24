# Node.js

```ts
import { convertImage, restoreImage } from "@ericchen1990/pano-converter";

const result = await convertImage("./room.jpg", {
  projection: "cubemap",
  outputDir: "./output/room",
});

console.log(result.manifest); // 完整归档及还原清单
console.log(result.viewerConfig); // 精简的 pano-view 配置

await restoreImage("./output/room/manifest.json", {
  outputDir: "./restored",
  exportCubeFaces: true,
});
```

也支持 CommonJS：`const { convertImage } = require("@ericchen1990/pano-converter")`。

输入为本地路径或非空 `Buffer`。仅接受当前 Sharp 可解码的单帧栅格图，包括相应构建支持的 JPEG、PNG、WebP、TIFF、AVIF/HEIF、单帧 GIF。自动校正 EXIF 方向、转为 sRGB，并去除 EXIF 等私有元数据。普通完整全景输入必须为 2:1 图像，允许输入比例有 1% 误差，处理时规范为精确 2:1（超出精确 2:1 时按 `cover` 裁切后缩放）。立方体投影使用 FFmpeg `v360` 的默认双线性插值，并将透明区域合成为白色；其他 PNG/WebP 输出保留透明度。

[GPano 裁切与标定鱼眼输入](/@lang/guides/converter/fisheye)有专门的转换流程。
