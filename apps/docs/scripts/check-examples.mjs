import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";

import { packageRoot } from "./packages.mjs";

const viewer = packageRoot("viewer");
const examples = resolve(".generated/examples");
const files = (await readdir(examples)).filter((name) => name.endsWith(".tsx")).map((name) => resolve(examples, name));
assert.equal(files.length, 4, "Expected all four complete Playground guide examples");
const compiler = ts.createProgram(files, {
  target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  skipLibCheck: true,
  strict: true,
  noEmit: true,
  noUncheckedSideEffectImports: false,
  paths: { "@ericchen1990/pano-view": [resolve(viewer, "dist/index.d.ts")] },
});
const diagnostics = ts.getPreEmitDiagnostics(compiler);
const errors = ts.formatDiagnosticsWithColorAndContext(diagnostics, {
  getCanonicalFileName: (file) => file,
  getCurrentDirectory: process.cwd,
  getNewLine: () => "\n",
});
assert.equal(errors, "", errors);
console.log("Compiled " + files.length + " complete Playground guide examples.");
