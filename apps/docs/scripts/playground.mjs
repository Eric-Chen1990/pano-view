import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { zhCN } from "../../playground/src/i18n/zh-CN.ts";

import { demoGuides as targets } from "../../../shared/pano-site-links.mts";

export async function playgroundPages(languages, origin) {
  const routesFile = await readFile(new URL("../../playground/src/routes.tsx", import.meta.url), "utf8");
  const routes = [...routesFile.split("const PLAYGROUND_ROUTES:")[1].matchAll(
    /path: "\/([a-z0-9-]+)",\s+jsonExample: "[^"]+",\s+navLabel: "([^"]+)"/g)];
  assert.deepEqual(routes.map(([, path]) => "/" + path).sort(), Object.keys(targets).sort(),
    "Update the documentation links for new or removed Playground routes.");
  return languages.map((language) => {
    const chinese = language === "zh-cn";
    const body = routes.map(([, path, label]) =>
      "| [" + (chinese ? zhCN[label] ?? label : label) + "](" + origin + "/" + path + ") | [" +
      (chinese ? "阅读指南" : "Read guide") + "](/@lang/guides/" + targets["/" + path] + ") |").join("\n");
    return {
      language, slug: "guides/get-started/playground-examples",
      title: chinese ? "Playground 示例索引" : "Playground example index",
      body: (chinese ? "| 互动示例 | 文档 |" : "| Interactive example | Documentation |") + "\n| --- | --- |\n" + body,
    };
  });
}
