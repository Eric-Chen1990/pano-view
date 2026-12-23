# 转换产物与底图数据

全景转换产生的 `viewer.json` 描述场景图源。平面图可以使用 `manifest.json` 记录层级、路径和瓦片尺寸。标准 Deep Zoom 输出包含 `image.dzi`，这是瓦片金字塔的 XML 描述文件。按读取端要求选用相应描述文件，参见[转换产物](/@lang/guides/converter/output)和[清单示例](/@lang/guides/converter/json-examples)。

底图由宿主在运行时传入，密钥及瓦片地址留在宿主配置里。工程保存位置、初始底图 ID 和显示设置。参见[在线底图配置](/@lang/guides/viewer/online-map)。
