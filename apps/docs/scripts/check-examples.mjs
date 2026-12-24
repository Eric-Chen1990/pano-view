import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";

import { packageRoot } from "./packages.mjs";

const viewer = packageRoot("viewer");
const examples = resolve(".generated/examples");
const files = (await readdir(examples)).filter((name) => name.endsWith(".tsx")).map((name) => resolve(examples, name));
assert.equal(files.length, 4, "Expected all four complete Playground guide examples");
const snippets = new Map();
for (const language of ["en", "zh-cn"]) {
  for (const [name, component] of [["filters", "FilterExample"], ["sun", "SunExample"]]) {
    const markdown = await readFile(`content/${language}/guides/viewer/${name}.md`, "utf8");
    const code = [...markdown.matchAll(/```tsx\n([\s\S]*?)```/g)]
      .find(([, example]) => example.includes(`export function ${component}(`))?.[1];
    assert(code, `Missing ${component} example in ${language}`);
    snippets.set(resolve(examples, `${language}-${name}.tsx`), code);
  }
}
const options = {
  target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  skipLibCheck: true,
  strict: true,
  noEmit: true,
  noUncheckedSideEffectImports: false,
  paths: {
    "@ericchen1990/pano-view": [resolve(viewer, "dist/index.d.ts")],
    "@ericchen1990/pano-view/ui": [resolve(viewer, "dist/ui.d.ts")],
  },
};
const host = ts.createCompilerHost(options);
const readSource = host.getSourceFile.bind(host);
host.getSourceFile = (file, ...args) => {
  const snippet = snippets.get(file);
  return snippet === undefined ? readSource(file, ...args) : ts.createSourceFile(file, snippet, options.target);
};
const compiler = ts.createProgram([...files, ...snippets.keys()], options, host);
const diagnostics = ts.getPreEmitDiagnostics(compiler);
const errors = ts.formatDiagnosticsWithColorAndContext(diagnostics, {
  getCanonicalFileName: (file) => file,
  getCurrentDirectory: process.cwd,
  getNewLine: () => "\n",
});
assert.equal(errors, "", errors);
console.log("Compiled " + (files.length + snippets.size) + " complete guide examples.");
