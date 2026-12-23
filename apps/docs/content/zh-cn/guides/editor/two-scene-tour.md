# 用编辑器制作双场景导览

在桌面浏览器打开[编辑器演示](https://pano-view-playground.vercel.app/editor)。下载并解压示例工程 ZIP，打开解压后的工程根目录。保留工程文件和 `panoramas/` 下各个资源目录的相对位置。

## 连接入口和大厅

1. 在场景列表选择入口，添加一个图形热点并在画面中放置。
2. 在热点属性中将点击动作设为切换场景，目标选择大厅。
3. 打开预览并点击热点，确认预览跳转到大厅。

编辑器把动作保存为 [`events.click`](/@lang/config/project#eventsclick)，目标是大厅的场景 ID `hall`。

## 导出结果

只导出 JSON 会保留已有资源结构。把导出的文件放在原工程根目录。演示 ZIP 从该目录读取 `panoramas/entrance/viewer.json`，[React 导览教程](/@lang/guides/viewer/tour)则使用自己的 `entrance/viewer.json` 目录。两者都以各自的 `project.json` 为相对路径基准。

导出网站 ZIP 可以打包静态播放器和可纳入的资源。编辑器可读取 v1 工程，保存时使用 v2，请使用支持 v2 的播放器。远程素材和草稿的处理方法见[本地工程指南](/@lang/guides/editor/local-editor)。
