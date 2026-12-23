# 局部全景与投影

`coverage` 用全幅宽高、裁切宽高和左上角，把一张不完整的等距圆柱图放到整球上。缺少像素的方向显示背景，也不会响应全景拾取。完整 2:1 图不需要这个字段。

带 GPano XMP 的 JPEG 可在 `Sphere` 上设置 `gpano="jpeg"`。显式 `coverage` 优先。姿态会映射为已有的 `northYaw`、`levelCorrection` 和 `initialView`；水平初始视场通过当前视口换算，且不会覆盖已经设置的 `initialView.fov`。EXIF 方向不是 1 的局部图会被拒绝。

转换器把局部图写成 `type: "partialSphereTile"`。旧版查看器会拒绝该类型，而不会把它拉满整球。`parseConfig` 会把它还原成带 `coverage` 的 `sphereTile`。

`viewProjection` 可取 `perspective`、`architectural` 或 `fisheye`。建筑投影保持竖线直立，并在接近天顶和地底时减弱。鱼眼只改变观看投影。进入 WebXR 或手机分屏时使用设备自己的投影。`stereo` 支持左右或上下排列的双眼等距圆柱图和视频，普通屏幕用 `stereoPreview` 选择单眼。

原生 VR180 网格投影和相机运动轨不在当前支持范围内。可以播放已经展开成等距圆柱的 180° 立体素材。
