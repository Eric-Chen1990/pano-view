import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import {
  cp,
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  writeFile,
  symlink,
  rm,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const editor = fileURLToPath(new URL("..", import.meta.url));
const viewer = fileURLToPath(new URL("../../react", import.meta.url));
const directory = await mkdtemp(join(tmpdir(), "pano-editor-consumer-"));
const pnpmCommand = execFileSync("sh", ["-c", "command -v pnpm"], {
  encoding: "utf8",
}).trim();
const pnpmResolved = realpathSync(pnpmCommand);
// Homebrew pnpm 12's bin is a shebang-less shell script. macOS returns ENOEXEC
// when Node spawns it, so run the package's bin/pnpm.mjs. pnpm 10's npm bin is
// bin/pnpm.cjs. action-setup's self-update binary is PNPM_HOME/bin/pnpm and
// must be executed itself; it has no sibling bin/pnpm.mjs.
const pnpmScript = [join(dirname(pnpmResolved), "bin/pnpm.mjs"), pnpmResolved].find(
  (candidate) =>
    (candidate.endsWith(".mjs") || candidate.endsWith(".cjs")) &&
    existsSync(candidate),
);
const run = (command, args, cwd = directory) => {
  const invocation =
    command === "pnpm"
      ? pnpmScript
        ? [process.execPath, [pnpmScript, ...args]]
        : [pnpmCommand, args]
      : [command, args];
  return execFileSync(invocation[0], invocation[1], {
    cwd,
    stdio: "pipe",
  }).toString();
};
try {
  for (const [name, source] of [
    ["pano-view", viewer],
    ["pano-editor", editor],
  ]) {
    const archive = JSON.parse(
      run("pnpm", ["pack", "--json", "--pack-destination", directory], source),
    );
    const destination = join(directory, "node_modules/@ericchen1990", name);
    await mkdir(destination, { recursive: true });
    run("tar", [
      "-xzf",
      resolve(directory, archive.filename),
      "--strip-components=1",
      "-C",
      destination,
    ]);
  }
  const manifest = JSON.parse(
    await readFile(
      join(directory, "node_modules/@ericchen1990/pano-editor/package.json"),
      "utf8",
    ),
  );
  const viewerManifest = JSON.parse(
    await readFile(
      join(directory, "node_modules/@ericchen1990/pano-view/package.json"),
      "utf8",
    ),
  );
  assert.equal(
    manifest.peerDependencies["@ericchen1990/pano-view"],
    `^${viewerManifest.version}`,
    "pnpm must rewrite workspace peer ranges for published consumers",
  );
  for (const name of [
    "react",
    "react-dom",
    "three",
    "@react-three",
    "@radix-ui",
    "@types",
  ]) {
    await symlink(
      join(viewer, "node_modules", name),
      join(directory, "node_modules", name),
    );
  }
  assert.ok(manifest.dependencies?.fflate, "ZIP runtime dependency must be declared");
  // This fixture assembles an isolated tarball consumer without a registry install.
  // Copy the declared ZIP runtime just as the fixture supplies React and viewer peers.
  await cp(join(editor, "node_modules/fflate"), join(directory, "node_modules/fflate"), {
    recursive: true,
    dereference: true,
  });
  const css = await readFile(
    join(directory, "node_modules/@ericchen1990/pano-editor/dist/styles.css"),
    "utf8",
  );
  assert.match(css, /--pne-accent/);
  assert.match(css, /@ericchen1990\/pano-view\/ui\/styles\.css/);
  const distFiles = await readdir(
    join(directory, "node_modules/@ericchen1990/pano-editor/dist"),
  );
  assert.ok(
    distFiles.some((name) => /site-player|project-package|chunk/i.test(name)),
    "Published package must ship deferred packaging/player chunks",
  );
  assert.ok(viewerManifest.dependencies["@radix-ui/react-dialog"], "Viewer must declare the preview dialog runtime dependency");
  const example = `
const html=server.renderToString(React.createElement(api.PanoEditor,{locale:"zh-CN"}));
if(!html.includes("漫游编辑器")||html.includes('accept="image/*"'))throw Error("Local editor contract failed");
const host=server.renderToString(React.createElement(api.PanoEditor,{onImportPanorama:async()=>({viewerUrl:"https://cdn.test/viewer.json"})}));
if(!host.includes('accept="image/*"'))throw Error("Missing host import control");
`;
  await writeFile(
    join(directory, "consumer.mjs"),
    `import * as api from "@ericchen1990/pano-editor";import * as React from "react";import * as server from "react-dom/server";${example}`,
  );
  await writeFile(
    join(directory, "consumer.cjs"),
    `const api=require("@ericchen1990/pano-editor"),React=require("react"),server=require("react-dom/server");${example}`,
  );
  run(process.execPath, ["consumer.mjs"]);
  run(process.execPath, ["consumer.cjs"]);
  const typeExample = `import {PanoEditor,type PanoEditorProps} from "@ericchen1990/pano-editor";
import type {PanoProjectSceneDefinition} from "@ericchen1990/pano-view/data";
const props:PanoEditorProps={customActions:[{id:"show",label:"Show",fields:[{name:"message",label:"Message",type:"string",required:true}]}],onPreviewCustomAction:async event=>{void [event.trigger,event.action.params];},locale:"zh-CN",onImportPanorama:async(file,{signal,onProgress})=>{void file;void signal;onProgress({stage:"convert",progress:0.5});return {viewerUrl:"https://cdn.test/viewer.json"} satisfies PanoProjectSceneDefinition["source"];},onPickAsset:async request=>{void request.field;return undefined;},onPickPopupAsset:async request=>{void [request.popupId,request.blockId,request.kind,request.field];return undefined;},resolvePopupAssetUrl:(path,context)=>{void [path,context.popupId,context.blockId,context.field];return context.defaultUrl;},onSave:async project=>{void project.scenes;}};void[PanoEditor,props];`;
  for (const extension of ["mts", "cts"])
    await writeFile(join(directory, `consumer.${extension}`), typeExample);
  run(process.execPath, [
    join(editor, "node_modules/typescript/bin/tsc"),
    "--noEmit",
    "--strict",
    "--skipLibCheck",
    "--target",
    "ES2022",
    "--module",
    "NodeNext",
    "--moduleResolution",
    "NodeNext",
    "consumer.mts",
    "consumer.cts",
  ]);
  console.log(
    "Isolated editor tarball: ESM/CJS, SSR, CSS export and NodeNext integration types passed",
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
