# 可选的全景模糊工具

从 `@ericchen1990/pano-view/blur-editor` 导入 `PanoBlurEditor`，加载 `@ericchen1990/pano-view/blur-editor/styles.css`，再为有编辑权限的用户传入 `blurRegionEditor={PanoBlurEditor}`。场景设置中的「模糊区域」可框选、涂抹、调整强度和笔刷直径。右键点击已绘制区域可打开删除菜单，确认后可通过项目撤销恢复。

区域随 `onSave`、项目 JSON 和项目包保存在 `scenes[].blurRegions`。播放器实时显示模糊，项目包仍包含原始素材。可在 [Playground 演示](https://pano-view-playground.vercel.app/blur) 切换两种接入方式。
