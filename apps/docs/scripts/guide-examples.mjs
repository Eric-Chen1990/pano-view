import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { packageRoot } from "./packages.mjs";
import { pictureExample, tourExample, tourProject, videoExample, tileExample } from "../../playground/src/guides/examples.ts";

export async function guideExamples() {
  const guideSource = new URL("../../playground/src/guides/content.ts", import.meta.url);
  const examples = new URL("../../playground/src/guides/examples.ts", import.meta.url);
  const source = await readFile(guideSource, "utf8");
  const { outputText } = ts.transpileModule(source.replace('"./examples"', JSON.stringify(examples.href)), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
  });
  const { guidePages } = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));
  const routes = {
    "react-360-panorama-viewer": "react-panorama",
    "react-360-virtual-tour": "tour",
    "react-360-video-player": "video-quick-start",
    "krpano-tiles-in-react": "krpano-quick-start",
  };
  const { parsePanoProject } = await import(pathToFileURL(join(packageRoot("viewer"), "dist/data.mjs")).href);
  parsePanoProject(tourProject);
  assert.equal(tourProject.scenes[0].hotspots[0].events.click.sceneId, tourProject.scenes[1].id);

  const pages = [];
  for (const [path, guide] of Object.entries(guidePages)) {
    const id = path.split("/").at(-1);
    const slug = routes[id];
    assert(slug, "Register a document destination for " + path);
    const language = guide.locale === "en" ? "en" : "zh-cn";
    const body = guide.description + "\n\n" + guide.sections.map(({ heading, body, example }) =>
      "## " + heading + "\n\n" + body + (example ? "\n\n~~~" + example.language + "\n" + example.code + "\n~~~" : "")).join("\n\n")
      + "\n\n[Playground examples](" + "https://pano-view-playground.vercel.app" + guide.demo + ")";
    const details = slug === "tour"
      ? (language === "en"
        ? "\n\nSee [ProjectScenes](/@lang/api/viewer/index#projectscenes), the [click action](/@lang/config/project#eventsclick), and the [editor walkthrough](/@lang/guides/editor/two-scene-tour)."
        : "\n\n查阅 [ProjectScenes](/@lang/api/viewer/index#projectscenes)、[点击动作](/@lang/config/project#eventsclick)及[编辑器操作步骤](/@lang/guides/editor/two-scene-tour)。")
      : slug === "react-panorama"
        ? (language === "en" ? "\n\nNext, [connect two scenes](/@lang/guides/viewer/tour)." : "\n\n继续学习[连接两个场景](/@lang/guides/viewer/tour)。")
        : "";
    pages.push({ slug: "guides/viewer/" + slug, title: guide.title, language, body: body + details });
  }
  assert.equal(pages.length, Object.keys(guidePages).length);

  // Exercise the four complete, copyable Playground examples with the public declarations.
  const snippets = [pictureExample, tourExample, videoExample, tileExample];
  const { mkdir, writeFile } = await import("node:fs/promises");
  await mkdir(".generated/examples", { recursive: true });
  await Promise.all(snippets.map((snippet, index) => writeFile(".generated/examples/" + index + ".tsx", snippet)));
  return pages;
}
