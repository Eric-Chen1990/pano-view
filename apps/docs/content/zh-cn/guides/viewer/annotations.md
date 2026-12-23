# 全景课堂标注

在 `<PanoOverlay>` 中挂载 `<PanoAnnotations />`，并导入包的 `styles.css`。视图内工具栏支持文字、箭头、方框、圆圈和手绘。点击笔迹可修改颜色、线宽和透明度。右键点击标注可发起删除确认，右键点击空白处返回浏览。切回浏览后恢复全景控制，标注仍贴在原来的位置。每个场景的标注与历史保留到组件卸载。每个查看器挂载一个实例即可。

选择「文本」后点击场景，在透明的多行输入框内输入。按回车提交，Shift+回车换行，Esc 取消。选中文字后再点击框内或按回车可重编辑，字号、颜色和透明度可在工具栏调整。直接拖动文字框内或用方向键即可移动。各绘制工具共用新建标注的颜色，默认红色，可用 `defaultStroke.color` 设置初始颜色。输入框随内容增大，拖动右边缘或按 Shift 加左右方向键即可调整宽度，让文字自动换行。浏览时文字随场景位置移动，字号保持固定，编辑轮廓会隐藏。

```tsx
<PanoOverlay>
  <PanoAnnotations
    anchor={{ align: "bottom-left", inset: { left: 16, bottom: 56 } }}
    appearance={{ theme: "light", accent: "#096777" }}
    defaultCollapsed
    defaultStroke={{ color: "#40c8ff", width: 6, opacity: 0.85 }}
  />
</PanoOverlay>
```

- `anchor` 默认在左上角（`top-left`），四边各留 8 px。支持四角和每条边的中点，边距可以统一设置，也可以按边分别设置，单位为 CSS 像素。工具栏保持在查看器的可视区域内，修改锚点或边距会重新对齐，即使用户已经移动过工具栏。
- `appearance.theme` 默认是 `dark`，使用 `light` 可获得白色背景。`background`、`color` 和 `accent` 可分别覆盖面板背景色、前景色和交互强调色。
- `defaultCollapsed` 和 `defaultStroke` 在首次挂载时读取。默认展开，笔刷为 `#ff453a`、4 px、完全不透明。颜色使用 `#RRGGBB`，线宽可设为 1–16 px，不透明度可设为 `0.05`–`1`，步长为 `0.05`。

通过 `annotations` 和 `onAnnotationsChange` 可以在多个播放器之间共享已提交的场景标注。由宿主按场景保存快照，并为场景的编辑历史设置独立的 React key。观看端可传入同一份快照并设置 `toolbarVisible={false}`。如果宿主通过 `toolbarVisible` 控制工具栏，可给开关按钮加上 `data-pano-annotation-toggle`，以便关闭工具栏时取消文字草稿。
