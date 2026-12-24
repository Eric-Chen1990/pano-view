# 嵌入 React 项目

安装编辑器及兼容的 `@ericchen1990/pano-view` 对等依赖，导入两份样式。编辑器 CSS 带独立作用域，宿主无需配置 Tailwind。

```tsx
import { PanoEditor } from "@ericchen1990/pano-editor";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-editor/styles.css";

<PanoEditor
  defaultValue={project}
  baseUrl="https://cdn.example.com/tour/"
  locale="zh-CN"
  style={{ height: 780 }}
  onSave={async (updated) => {
    const response = await fetch("/api/my-project", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    if (!response.ok) throw new Error("保存失败");
  }}
/>
```

受控模式使用 `value/onChange`，非受控模式使用 `defaultValue`，不要同时提供。`onChange` 返回编辑草稿；删掉最后一个场景后可以是空场景列表。宿主保存和工程 ZIP 允许空场景列表，单独导出 JSON 或静态网站 ZIP 则需要至少一个有效场景。浏览视角、选中状态、预览播放和未完成绘制不写进文档。

宿主切换项目时通过不同的 React `key` 重新挂载组件。外部替换受控文档会清空历史，正常回传 `onChange` 的文档保留历史。多个实例的文档、文件映射和取消状态相互独立。
