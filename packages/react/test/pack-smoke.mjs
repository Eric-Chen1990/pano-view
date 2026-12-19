import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { access, mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

const packageDir = fileURLToPath(new URL("..", import.meta.url));
const directory = await mkdtemp(join(tmpdir(), "pano-view-data-consumer-"));
const run = (command, args, cwd = directory) =>
  execFileSync(command, args, { cwd, stdio: "pipe" }).toString();
try {
  const output = JSON.parse(
    run("npm", ["pack", "--json", "--pack-destination", directory], packageDir)
  );
  const archive = Array.isArray(output) ? output[0] : Object.values(output)[0];
  const destination = join(directory, "node_modules/@ericchen1990/pano-view");
  await mkdir(destination, { recursive: true });
  run("tar", [
    "-xzf",
    join(directory, archive.filename),
    "--strip-components=1",
    "-C",
    destination,
  ]);
  const data = await readFile(join(destination, "dist/data.mjs"), "utf8");
  assert.ok(!data.includes('"use client"') && !data.includes("'use client'"));
  assert.ok(!data.includes("../../../shared/"));
  const main = await readFile(join(destination, "dist/index.mjs"), "utf8");
  assert.ok(!main.includes("@radix-ui/react-dialog"), "Core must not load Dialog code");
  for (const entry of [main, await readFile(join(destination, "dist/index.cjs"), "utf8")]) {
    assert.match(entry, /import\(["']three\/webgpu["']\)/, "WebGPU must load only when requested");
    for (const name of ["WebVRMenu", "WebVRMenuLabel", "WebVRMenuButton"]) {
      assert.match(entry, new RegExp(`\\b${name}\\b`), `${name} must be exported from the core package`);
    }
    assert.match(entry, /\bPanoSun\b/, "PanoSun must be exported from the core package");
    assert.match(entry, /data:audio\/mpeg;base64,/, "The shutter recording must be embedded in the core package");
  }
  for (const extension of ["mjs", "cjs"]) {
    const ui = await readFile(join(destination, `dist/ui.${extension}`), "utf8");
    assert.ok(ui.includes(`./index.${extension}`), "UI must share the core runtime");
    assert.ok(!ui.includes("createContext("), "UI must not duplicate overlay Context");
    assert.ok(ui.includes("PanoFilterControls") && ui.includes("PanoFilterPreviewModes"), "Filter UI must be exported");
    assert.ok(ui.includes("ProjectPopupDialog"), "Shared popup UI must be exported");
    assert.ok(ui.includes("PanoPlayer"), "The authored player must be exported from UI");
    const blurEditor = await readFile(join(destination, `dist/blur-editor.${extension}`), "utf8");
    assert.ok(blurEditor.includes(`./index.${extension}`), "Blur editor must share the core runtime");
    assert.ok(blurEditor.includes("PanoBlurEditor"), "Blur editor must be exported");
  }
  assert.ok((await readFile(join(destination, "dist/ui/styles.css"), "utf8")).includes(".pano-dialog-content"));
  assert.ok(!main.includes("pano-blur-panel"), "Core must not contain the blur editor UI");
  assert.ok((await readFile(join(destination, "dist/blur-editor.css"), "utf8")).includes(".pano-blur-panel"));
  await Promise.all(["dialogs.md", "dialogs.zh-CN.md", "geo-map.md"].map((name) => access(join(destination, "docs", name))));
  const resolveFromConsumer = createRequire(join(directory, "consumer.cjs")).resolve;
  const ajv = new Ajv2020({ strict: true });
  for (const name of ["project.schema.json", "viewer.schema.json"]) {
    const packed = await readFile(resolveFromConsumer(`@ericchen1990/pano-view/schemas/${name}`), "utf8");
    const skill = new URL(`../../../skills/pano-view-project/references/${name}`, import.meta.url);
    assert.equal(packed, await readFile(skill, "utf8"), `${name} must match the Skill copy`);
    ajv.compile(JSON.parse(packed));
  }
  const config = {
    type: "tile",
    multires: { tileSize: 512, levels: [512] },
    urlTemplate: "tiles/%s/%l/%v_%h.webp",
    previewUrl: "preview.webp",
    previewFaceOrder: ["l", "f", "r", "b", "u", "d"],
  };
  const packedManifest = JSON.parse(await readFile(join(destination, "package.json"), "utf8"));
  const cli = join(destination, packedManifest.bin["pano-validate"]);
  const project = { schemaVersion: 1, scenes: [{ id: "room", source: { viewerUrl: "./room/viewer.json" } }] };
  const viewer = { schemaVersion: 1, ...config };
  const projectV2 = { ...project, schemaVersion: 2, player: { appearance: { toolbar: true, buttons: ["reset", "fullscreen"] } } };
  for (const [kind, input] of [["project", project], ["project", projectV2], ["viewer", viewer]]) {
    const path = `${kind} case.json`;
    await writeFile(join(directory, path), JSON.stringify(input));
    assert.match(run(process.execPath, [cli, kind, path]), new RegExp(`valid ${kind} JSON`));
  }
  for (const [kind, input, message] of [
    ["project", { ...project, scenez: [] }, /Schema validation failed[\s\S]*scenez/],
    ["project", { ...project, initialSceneId: "missing" }, /initialSceneId: scene does not exist/],
    ["viewer", { ...viewer, multires: { tileSize: 512, levels: [1024, 512] } }, /face sizes must increase/],
  ]) {
    await writeFile(join(directory, "invalid.json"), JSON.stringify(input));
    const result = spawnSync(process.execPath, [cli, kind, "invalid.json"], { cwd: directory, encoding: "utf8" });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, message);
  }
  const example = `
const geoMap = api.parsePanoGeoMap({spots:[{id:"deck",sceneId:"room",positions:{wgs84:{lat:37.8,lng:-122.4}}}],controlsLayout:"vertical"},new Set(["room"]));
assert.equal(geoMap.controlsLayout,"vertical");
const limits={yaw:{min:170,max:-170},fov:{min:60,max:60}};
const config = ${JSON.stringify(config)};
const scene = api.sceneFromViewerConfig(config,{id:"room",baseUrl:"https://cdn.test/room/"});
if(scene.previewUrl!=="https://cdn.test/room/preview.webp") throw Error("Incorrect URL");
const project=await api.loadPanoProject({schemaVersion:1,scenes:[{id:"room",source:{viewerConfig:config},viewLimits:limits}]},{baseUrl:"https://cdn.test/room/"});
if(project.initialSceneId!=="room")throw Error("Incorrect initial scene");
if(project.scenes[0].scene.viewLimits.yaw.min!==170)throw Error("Limits missing from packed loader");
const position={yaw:0,pitch:0};
const correction={pitch:15};
const leveled=api.toLeveledPanoPosition(position,correction);
assert.ok(Math.abs(leveled.pitch-15)<1e-9);
assert.ok(Math.abs(api.toSourcePanoPosition(leveled,correction).pitch)<1e-9);
const marker={id:"custom",type:"text",text:"Hi",position:{yaw:0,pitch:0},events:{pointerenter:{type:"custom",actionId:"show",params:{src:"blob:business"}}}};
const corners=[{yaw:175,pitch:8},{yaw:-176,pitch:10},{yaw:-171,pitch:-7},{yaw:172,pitch:-9}];
const image={id:"image",type:"image",src:"image.webp",position:{yaw:180,pitch:0},corners};
const parseHotspots=(hotspots)=>api.parsePanoProject({schemaVersion:1,scenes:[{id:"room",source:{viewerConfig:config},hotspots}]}).scenes[0].hotspots;
const [parsedMarker,parsedImage]=parseHotspots([marker,image]);
if(api.hotspotAction(parsedMarker,"pointerenter").params.src!=="blob:business")throw Error("Missing custom action parameters");
assert.deepEqual(parsedImage.corners,corners);
assert.throws(()=>parseHotspots([{...image,corners:[corners[0],corners[2],corners[1],corners[3]]}]),/corners: expected a convex, clockwise quadrilateral/);
const popup=api.resolveProjectPopupAssets({id:"story",title:"Story",blocks:[{id:"photo",type:"image",src:"photo.jpg"}]},"https://cdn.test/tour/");
if(popup.blocks[0].src!=="https://cdn.test/tour/photo.jpg")throw Error("Incorrect popup URL");
`;
  // The extracted package has no React, Three.js or Sharp installation.
  await writeFile(
    join(directory, "consumer.mjs"),
    `import assert from "node:assert/strict";\nimport * as api from "@ericchen1990/pano-view/data";\n${example}`
  );
  await writeFile(
    join(directory, "consumer.cjs"),
    `const assert=require("node:assert/strict");\nconst api=require("@ericchen1990/pano-view/data");\n(async()=>{${example}})().catch(e=>{console.error(e);process.exitCode=1});`
  );
  run(process.execPath, ["consumer.mjs"]);
  run(process.execPath, ["consumer.cjs"]);
  const typeExample = `import {sceneFromViewerConfig,loadPanoProject,isLazyPanoProject,type ViewerConfig,type PanoViewLimits,type LoadedPanoProject,type LazyPanoProject} from "@ericchen1990/pano-view/data";
import type {WebVRMenuProps,WebVRMenuButtonProps,WebVRMenuLabelProps,PanoSunProps,ProjectScenesProps} from "@ericchen1990/pano-view";
import type {PanoScreenshotOptions,PanoScreenshotMode,PanoScreenshotFocus} from "@ericchen1990/pano-view";
import type {PanoDialogProps,PanoDialogContentProps,ProjectPopupDialogProps} from "@ericchen1990/pano-view/ui";
import type {PanoMediaController,PanoControlAction,PanoSpatialControlsProps,PanoOverlayRenderContext,PanoViewerProps,PanoViewerHandle,PanoRendererBackend} from "@ericchen1990/pano-view";
declare const config:ViewerConfig;
const limits:PanoViewLimits={yaw:{min:170,max:-170},fov:{min:60,max:60}};
const action:PanoControlAction={id:"custom",label:"Custom",update:seconds=>{void seconds;}};
const menu:WebVRMenuProps={"aria-label":"Tour actions",children:null};
const menuButton:WebVRMenuButtonProps={children:"Show markers",pressed:true,onClick:()=>{}};
const menuLabel:WebVRMenuLabelProps={children:"Tour actions"}; void [menu,menuButton,menuLabel];
const spatial:PanoSpatialControlsProps={children:null,position:{yaw:0,pitch:-20}};
void [action,spatial];
const viewer:PanoViewerProps={viewLimits:limits,renderer:"auto"};
const sun:PanoSunProps={position:{yaw:140,pitch:55},angularSize:0.55,glowAngularSize:22,raysAngularSize:14}; void sun;
declare const handle:PanoViewerHandle;
const backend:PanoRendererBackend|null=handle.getRendererBackend(); void backend;
const mode:PanoScreenshotMode="viewer";
const focus:PanoScreenshotFocus="both";
const screenshotOptions:PanoScreenshotOptions={mode,format:"jpeg",quality:85,outputWidth:1280,feedback:{focus}};
const screenshot:Promise<Blob>=handle.captureScreenshot(screenshotOptions); void screenshot;
const scene=sceneFromViewerConfig(config,{id:"room",baseUrl:"https://cdn.test/"});
const loaded:Promise<LoadedPanoProject>=loadPanoProject({schemaVersion:1,scenes:[{id:"room",source:{viewerConfig:config},viewLimits:limits}]},{baseUrl:"https://cdn.test/"});
const lazy:Promise<LazyPanoProject>=loadPanoProject({schemaVersion:1,scenes:[{id:"room",source:{viewerConfig:config},viewLimits:limits}]},{baseUrl:"https://cdn.test/",mode:"lazy"});
declare const project:LoadedPanoProject;
declare const lazyProject:LazyPanoProject;
const props:ProjectScenesProps={project,onHotspotEvent:event=>{void event.trigger;event.preventDefault();},onCustomAction:async event=>{void [event.action.actionId,event.action.params,event.trigger];},onPopupRequest:({popup,sceneId,hotspot})=>{void [popup.blocks,sceneId,hotspot.action];}};
const lazyProps:ProjectScenesProps={project:lazyProject};
const popupDialog:ProjectPopupDialogProps={popup:null,onOpenChange:()=>{}};
const dialog:PanoDialogProps={open:true,onOpenChange:(_open:boolean)=>{},title:"Details",children:null};
const content:PanoDialogContentProps={"aria-label":"Details"};
const overlay:NonNullable<PanoViewerProps["renderOverlay"]>=(context:PanoOverlayRenderContext)=>{const width:number=context.size.width;const left:number=context.visibleRect.left;void [width,left,context.portalContainer,context.isFullscreen];return null;};
scene.viewLimits=limits;void [viewer,scene,loaded,lazy,isLazyPanoProject(lazyProject),props,lazyProps,dialog,content,overlay,popupDialog];`;
  for (const extension of ["mts", "cts"])
    await writeFile(join(directory, `consumer.${extension}`), typeExample);
  const tsc = fileURLToPath(
    new URL("../node_modules/typescript/bin/tsc", import.meta.url)
  );
  run(process.execPath, [
    tsc,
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
  console.log("Isolated tarball: ESM/CJS data runtime, client-free entry, UI runtime boundary, CSS, JSON Schemas, validation CLI and NodeNext declarations passed");
} finally {
  await rm(directory, { recursive: true, force: true });
}
