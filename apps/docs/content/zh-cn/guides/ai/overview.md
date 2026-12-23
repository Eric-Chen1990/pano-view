# Agent Skills

在你的应用项目中运行以下命令，查看技能并按需安装。

```sh
npx skills add Eric-Chen1990/pano-view --list
npx skills add Eric-Chen1990/pano-view --skill pano-view-react
```

| 技能 | 用途 |
| --- | --- |
| [`pano-view-react`](./skills/pano-view-react/SKILL.md) | 接入 React 查看器并排查显示问题。 |
| [`pano-view-project`](./skills/pano-view-project/SKILL.md) | 使用 `project.json` 和 `viewer.json` 创建并校验漫游。 |
| [`pano-view-editor`](./skills/pano-view-editor/SKILL.md) | 嵌入编辑器并连接宿主回调。 |
| [`pano-view-converter`](./skills/pano-view-converter/SKILL.md) | 将图像切成瓦片，或从瓦片还原图像。 |

安装时可选择你使用的编程 Agent。每个技能都附带可离线查看的快速入门。以 Codex 为例，可以说「用 `$pano-view-react` 在这个 Next.js 应用里显示我的 2:1 全景图」。

支持直接读取文档的工具可以使用 [中文 AI 文档索引](https://pano-view-playground.vercel.app/llms.zh-CN.txt) 或 [四份快速入门合辑（英文）](https://pano-view-playground.vercel.app/llms-full.txt)。
