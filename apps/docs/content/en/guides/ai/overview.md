# Agent Skills

Run the following commands from your application project to list the skills and install the one you need.

```sh
npx skills add Eric-Chen1990/pano-view --list
npx skills add Eric-Chen1990/pano-view --skill pano-view-react
```

| Skill | Use it to |
| --- | --- |
| [`pano-view-react`](./skills/pano-view-react/SKILL.md) | Integrate and troubleshoot the React viewer. |
| [`pano-view-project`](./skills/pano-view-project/SKILL.md) | Build and validate a tour with `project.json` and `viewer.json`. |
| [`pano-view-editor`](./skills/pano-view-editor/SKILL.md) | Embed the editor and connect host callbacks. |
| [`pano-view-converter`](./skills/pano-view-converter/SKILL.md) | Convert images to tiles or restore images from tiles. |

The installer lets you select your coding agent. Each skill includes a local quickstart. In Codex, for example, ask “Use `$pano-view-react` to display my 2:1 panorama in this Next.js app.”

For tools that read documentation directly, use the [AI documentation index](https://pano-view-playground.vercel.app/llms.txt) or [all four quickstarts in one file](https://pano-view-playground.vercel.app/llms-full.txt).
