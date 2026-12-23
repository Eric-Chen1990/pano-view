# 还原图片

`restoreImage(descriptionPath, options)` 接受本包生成的本地 `manifest.json` 或完整的标准 DZI 文件，按描述文件所在目录读取瓦片，默认选最高层级并输出 PNG。支持不足一块的边缘瓦片和标准 DZI 重叠裁切。远程下载及旧 converter 参数由调用方处理。拒绝 DTD/实体和稀疏 DZI；路径和符号链接不可逃出输入目录。缺块、损坏或尺寸错误均明确报错。

还原专用参数：`level` 是实际存储层号；`format` / `quality` 控制编码；立方体可用 `exportCubeFaces` 同时导出六个完整面，`outputWidth` 指定偶数的 2:1 全景宽度，默认所选面边长的四倍。输出为普通大图 `image.png` 或全景 `panorama.png`，可额外生成 `faces/{face}.png`。共享任务参数和回调同样适用。

PNG 无损切图可以保留规范化后的像素。有损编码、缩放、透明合成和立方体重投影不能恢复已丢失的信息；输出尺寸依所选层级决定，不保证与原始上传文件一致。编码器和 FFmpeg 的尺寸上限会预检。还原需要完整 RGBA 画布，瓦片解码并发受限；内存紧张时应选择较低层级或像素上限。
