import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { packageRoot } from "./packages.mjs";
import { legacyGuides } from "../../../shared/pano-site-links.mts";
import { installViewer, installViewerPeers, pictureExample, tourExample, tourProject, videoExample, tileExample } from "../../playground/src/guides/examples.ts";

export async function guideExamples(playground) {
  const guideSource = new URL("../../playground/src/guides/content.ts", import.meta.url);
  const examples = new URL("../../playground/src/guides/examples.ts", import.meta.url);
  const source = await readFile(guideSource, "utf8");
  const { outputText } = ts.transpileModule(source.replace('"./examples"', JSON.stringify(examples.href)), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
  });
  const { guidePages } = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));
  const { parsePanoProject } = await import(pathToFileURL(join(packageRoot("viewer"), "dist/data.mjs")).href);
  parsePanoProject(tourProject);
  assert.equal(tourProject.scenes[0].hotspots[0].events.click.sceneId, tourProject.scenes[1].id);

  const pages = [];
  for (const [path, guide] of Object.entries(guidePages)) {
    const id = path.split("/").at(-1);
    const slug = legacyGuides[id];
    assert(slug, "Register a document destination for " + path);
    const language = guide.locale === "en" ? "en" : "zh-cn";
    const en = language === "en";
    const install = en ? "Install the viewer" : "安装查看器";
    const tryDemo = en ? "Open the interactive example" : "打开交互示例";
    const tryEditor = en ? "Open the tour editor" : "打开导览编辑器";
    const body = guide.description + `\n\n## ${install}\n\n~~~sh\n${installViewer}\n~~~\n\n~~~sh\n${installViewerPeers}\n~~~\n\n` + guide.sections.map(({ heading, body, example }) =>
      "## " + heading + "\n\n" + body + (example ? "\n\n~~~" + example.language + "\n" + example.code + "\n~~~" : "")).join("\n\n")
      + `\n\n[${tryDemo}](${playground}${guide.demo})`
      + (guide.relatedDemo ? ` · [${tryEditor}](${playground}${guide.relatedDemo})` : "");
    const details = slug === "viewer/tour"
      ? (language === "en"
        ? "\n\nSee [ProjectScenes](/@lang/api/viewer/index#projectscenes), the [click action](/@lang/config/project#eventsclick), and the [editor walkthrough](/@lang/guides/editor/two-scene-tour)."
        : "\n\n查阅 [ProjectScenes](/@lang/api/viewer/index#projectscenes)、[点击动作](/@lang/config/project#eventsclick)及[编辑器操作步骤](/@lang/guides/editor/two-scene-tour)。")
      : slug === "viewer/react-panorama"
        ? (language === "en" ? "\n\nNext, [connect two scenes](/@lang/guides/viewer/tour)." : "\n\n继续学习[连接两个场景](/@lang/guides/viewer/tour)。")
        : "";
    pages.push({ slug: "guides/" + slug, title: guide.title, language, body: body + details });
  }
  assert.equal(pages.length, Object.keys(guidePages).length);

  // Exercise the four complete, copyable Playground examples with the public declarations.
  const snippets = [pictureExample, tourExample, videoExample, tileExample];
  const { mkdir, writeFile } = await import("node:fs/promises");
  await mkdir(".generated/examples", { recursive: true });
  await Promise.all(snippets.map((snippet, index) => writeFile(".generated/examples/" + index + ".tsx", snippet)));
  return pages;
}
