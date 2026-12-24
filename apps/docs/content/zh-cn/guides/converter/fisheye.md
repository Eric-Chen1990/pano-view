# 局部全景、GPano 与鱼眼

等距圆柱输入默认仍须是完整 2:1 图。若 JPEG/PNG 含有 GPano 裁切信息，转换器只切实际像素，不补黑边，也不做 `cover`，并默认输出等距圆柱瓦片。显式要求立方体输出时会报错。完整图继续写原来的 `viewer.json`。局部图写 `partialSphereTile`，姿态写入旁边的 `calibration.json`，供编辑器在场景尚未设置北向、调平和初始视角时使用。

`--lens fisheye` 按视场角把单鱼眼展开成局部等距圆柱。`--lens dual-fisheye` 把左右两个背靠背鱼眼拼成完整 2:1 图。并排朝前的立体双镜头不是这种拼接。未获得真实 VR180 网格和运动轨之前，不宣称原生 VR180 兼容。

## 转换与检查输出

使用已按 EXIF 方向处理的单帧素材。镜头转换需要 FFmpeg。将示例视场角和姿态换成相机标定值。双鱼眼示例使用背靠背的双镜头素材。

```sh
pano-convert ./gpano.jpg -o ./gpano-tour
pano-convert ./fisheye.jpg --lens fisheye --lens-fov 180 -o ./partial-tour
pano-convert ./dual.jpg --lens dual-fisheye --lens-fov 190 --secondary-yaw 180 -o ./full-tour
```

用 `--lens-yaw`、`--lens-pitch` 和 `--lens-roll` 设置姿态角，单位为度，默认均为 0。`--secondary-yaw` 默认 180°。`--ignore-gpano` 会忽略内嵌裁切与姿态元数据，此时裁切图可能无法通过常规宽高比校验。导入时保留 `viewer.json`、预览、瓦片及可选的 `calibration.json`。
