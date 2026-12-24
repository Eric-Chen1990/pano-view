import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import ts from "typescript";
import { packageRoot, products } from "./packages.mjs";

const published = process.env.PANO_DOCS_PACKAGE_DIR;
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const printer = ts.createPrinter({ removeComments: true });

function findDeclaration(target, condition = "types") {
  if (typeof target === "string") return target.endsWith(".d.ts") || target.endsWith(".d.cts") ? target : undefined;
  return target[condition] ?? Object.values(target).map((value) => findDeclaration(value, condition)).find(Boolean);
}

const notes = {
  PanoViewer: ["Provide an explicit container height and mount one panorama source or ProjectScenes. See the [Viewer guide](/@lang/guides/viewer/pano-viewer).", "为容器设置明确高度，挂载一个全景数据源或 ProjectScenes。参见 [Viewer 指南](/@lang/guides/viewer/pano-viewer)。"],
  ProjectScenes: ["Render a loaded project. If controlling the active scene, update your active scene ID in onActiveSceneIdChange. See the [two-scene tour](/@lang/guides/viewer/tour).", "渲染已加载的工程。使用受控场景时，在 onActiveSceneIdChange 中更新当前场景 ID。参见[双场景导览](/@lang/guides/viewer/tour)。"],
  PanoEditor: ["Import both editor and viewer styles once. A local draft requires a nonempty draftKey in an uncontrolled, non-host-managed session. See the [editor integration guide](/@lang/guides/editor/embed).", "各导入一次编辑器与查看器的样式。只有在非受控、非宿主托管的会话传入非空 draftKey 才会开启本地草稿。参见[嵌入编辑器指南](/@lang/guides/editor/embed)。"],
  useGuidedTourController: ["Call inside a viewer that hosts a guided tour. The controller can start, pause, resume and stop the current tour. Check the snapshot before starting. Call selectStep when available to select a step. See the [tour guide](/@lang/guides/viewer/scenes).", "在包含导览的查看器内部调用。控制器可开始、暂停、继续和停止导览。开始前可检查快照，支持 selectStep 时可选择导览步骤。参见[导览指南](/@lang/guides/viewer/scenes)。"],
  sampleSceneKeyframes: ["Sample the camera view at scene-local time in seconds. Uses the outgoing keyframe’s easing, holds the nearest endpoint outside the range, and returns undefined for an empty track or non-finite time.", "按场景内时间（秒）计算视角。使用当前关键帧的缓动，区间外使用最近端点。没有关键帧或时间不是有限数值时返回 undefined。"],
  resolvePlayerAppearance: ["Merge the player’s base appearance with the tablet or phone overrides. Desktop uses the base appearance. Omitted properties remain unset.", "合并播放器通用外观与平板或手机的覆盖项。桌面使用通用外观，省略的属性保持未设置。"],
  resolvePlayerAssets: ["Return a copy with audio, logo and cover URLs resolved against the project root. The optional URL resolver receives kind player and the scene ID, if supplied.", "返回一份副本，将音频、Logo 和封面地址相对于工程根地址解析。若传入地址映射函数，它会收到 player 类型以及可选场景 ID。"],
  PanoPlayer: ["Import the viewer stylesheet and load a v2 project to use player appearance and shared content. See [player release notes](/@lang/changelog/viewer#670).", "导入 Viewer 样式。使用 v2 工程可设置播放器外观及共享内容。参见[播放器更新记录](/@lang/changelog/viewer#670)。"],
  PanoBlurEditor: ["Mount inside PanoOverlay. Persist changes through onChange in your host, or provide it to PanoEditor as blurRegionEditor. See the [blur guide](/@lang/guides/viewer/blur).", "挂载在 PanoOverlay 内，由宿主在 onChange 中持久化，或作为 blurRegionEditor 交给 PanoEditor。参见[模糊区域指南](/@lang/guides/viewer/blur)。"],
  PanoEditorProps: ["The host controls saving via onSave, panorama imports via onImportPanorama, and asset selection via onPickAsset. Return undefined from the picker to cancel. A host-managed session does not use draftKey.", "宿主通过 onSave 保存、onImportPanorama 导入全景图、onPickAsset 选择素材。选择器返回 undefined 表示取消。宿主托管会话不使用 draftKey。"],
  PanoAssetRequest: ["Inspect kind, field and sceneId to scope the asset picker to the initiating field. Return a durable path that the host can resolve when loading the tour.", "用 kind、field 和 sceneId 确定触发选择的字段。返回持久路径，保证宿主加载工程时能解析素材。"],
  loadPanoProject: ["Resolves scene and asset paths using the project URL. See [static projects](/@lang/guides/viewer/static-projects).", "使用工程 URL 解析场景和素材路径。参见[静态工程](/@lang/guides/viewer/static-projects)。"],
  parsePanoProject: ["Validates scene IDs and references in addition to the JSON structure. Use it before loading a project authored outside the editor.", "除 JSON 结构外，也校验场景 ID 和引用。可用于加载编辑器外生成的工程之前。"],
};
const knownMembers = {
  draftKey: ["Uncontrolled local editor only. Keep a unique key per project workspace.", "仅对非受控的本地编辑器生效。每个工程工作区应使用独立键值。"],
  onPickAsset: ["Called by the editor when the user requests an existing host asset. Resolve a persistent asset path, or undefined to cancel.", "用户在编辑器中选择宿主素材时调用。返回持久路径，取消时返回 undefined。"],
  feedback: ["Controls the visual feedback shown in the viewer when taking a screenshot. Use false for a capture without the animation.", "控制查看器截图时的动画反馈。设为 false 可在截图时关闭动画。"],
};
const fence = (language, code) => "~~~" + language + "\n" + code.trimEnd() + "\n~~~\n";
const titleFor = (name, entry) => name + (entry === "." ? "" : entry.slice(1));
const localized = (language, en, zh) => language === "en" ? en : zh;

function getExports(file) {
  const compiler = ts.createProgram([file], {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
  });
  const source = compiler.getSourceFile(file);
  const checker = compiler.getTypeChecker();
  const module = source && checker.getSymbolAtLocation(source);
  assert(module, "Expected a declaration module at " + file);

  return checker.getExportsOfModule(module).map((symbol) => {
    const original = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declarations = original.getDeclarations() ?? [];
    assert(declarations.length, "Cannot resolve " + symbol.name + " from " + file);
    const printed = declarations.map((declaration) => {
      const node = ts.isVariableDeclaration(declaration) ? declaration.parent.parent : declaration;
      return printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile());
    });
    const members = new Map();
    for (const declaration of declarations) {
      const list = ts.isTypeAliasDeclaration(declaration) && ts.isTypeLiteralNode(declaration.type)
        ? declaration.type.members
        : ts.isInterfaceDeclaration(declaration) || ts.isClassDeclaration(declaration) ? declaration.members : [];
      for (const member of list) {
        if (!member.name || !ts.isIdentifier(member.name) || member.modifiers?.some((modifier) =>
          modifier.kind === ts.SyntaxKind.PrivateKeyword || modifier.kind === ts.SyntaxKind.ProtectedKeyword)) continue;
        const name = member.name.text;
        const property = checker.getSymbolAtLocation(member.name);
        const comment = property ? ts.displayPartsToString(property.getDocumentationComment(checker)).trim() : "";
        members.set(name, { name, optional: !!member.questionToken, comment });
      }
    }
    return {
      members: [...members.values()],
      name: symbol.name,
      typeOnly: !(original.flags & ts.SymbolFlags.Value),
      signatures: [...new Set(printed)].join("\n"),
      comment: ts.displayPartsToString(original.getDocumentationComment(checker)).trim(),
      tags: original.getJsDocTags(checker),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

function explain(symbol, language) {
  const special = notes[symbol.name];
  if (special) return special[language === "en" ? 0 : 1];
  if (symbol.typeOnly) return localized(language, "Use this type with the related public API or configuration. The declaration lists the accepted fields and values.", "此类型描述相关公开 API 或配置接受的字段与值，可从当前入口通过 import type 导入。");
  return "";
}

export async function referencePages(languages) {
  const pages = [];
  const coverage = {};
  const versions = {};
  for (const [product, { directory }] of Object.entries(products)) {
    const root = packageRoot(product);
    const manifest = await readJson(join(root, "package.json"));
    const workspace = await readJson(resolve("../../packages", directory, "package.json"));
    assert.equal(manifest.name, workspace.name);
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
    versions[product] = manifest.version;
    coverage[product] = {};
    for (const [entry, target] of Object.entries(manifest.exports)) {
      const typePath = findDeclaration(target);
      if (!typePath) continue;
      const file = join(root, typePath);
      const symbols = getExports(file);
      const entrySlug = entry === "." ? "index" : entry.slice(2);
      const slug = "api/" + product + "/" + entrySlug;
      const importPath = titleFor(manifest.name, entry);
      coverage[product][entry] = symbols.map((entry) => entry.name);
      for (const language of languages) {
        const body = [
          localized(language, "Public entry in", "公开入口，版本") + " `" + manifest.version + "`. [" +
            localized(language, "Package updates", "包更新日志") + "](/@lang/changelog/" + product + ").",
          ...symbols.map((symbol) => {
            const notes = explain(symbol, language);
            const tags = symbol.tags.map((tag) =>
              "**@" + tag.name + "** " + ts.displayPartsToString(tag.text)).join("\n\n");
            const usage = "import " + (symbol.typeOnly ? "type " : "") + "{ " + symbol.name + " } from " + JSON.stringify(importPath) + ";";
            const memberList = symbol.members.map(({ name, optional, comment }) => {
              const supplement = knownMembers[name]?.[language === "en" ? 0 : 1];
              return "- `" + name + "`" + (optional ? localized(language, " (optional)", "（可选）") : "") +
                (supplement || comment ? " · " + (supplement || comment).replaceAll("\n", " ") : "");
            }).join("\n");
            const sourceComment = symbol.comment ? " > " + symbol.comment.replaceAll("\n", "\n> ") : "";
            const explanation = [notes, tags, sourceComment, memberList].filter(Boolean).join("\n\n");
            const description = explanation ? "<div>\n\n" + explanation + "\n\n</div>" : "";
            return "## " + symbol.name + "\n\n<div class=\"reference-block\">" + description + "<div>\n\n"
              + fence("ts", usage) + "\n" + fence("ts", symbol.signatures) + "\n</div></div>";
          }),
        ].join("\n\n");
        pages.push({ slug, title: importPath, language, body });
      }
    }

    const binEntries = Object.entries(manifest.bin ?? {});
    const files = Object.entries(manifest.exports).filter(([, target]) => !findDeclaration(target));
    for (const language of languages) {
      if (binEntries.length) {
        const command = binEntries.map(([name, executable]) => {
          const help = execFileSync(process.execPath, [join(root, executable), "--help"], { encoding: "utf8", maxBuffer: 2 ** 20 });
          return "## " + name + "\n\n" + fence("text", help);
        }).join("\n");
        const topic = product === "converter" ? "guides/converter/cli" : "guides/viewer/static-projects";
        pages.push({ slug: "api/" + product + "/cli", title: binEntries.map(([name]) => name).join(", "),
          language, body: localized(language, "[Command examples]", "[命令示例]") + "(/@lang/" + topic + ")\n\n" + command });
      }
      if (files.length) {
        pages.push({ slug: "api/" + product + "/assets", title: localized(language, "Styles and schemas", "样式与 Schema"),
          language, body: files.map(([entry]) => "- `" + titleFor(manifest.name, entry) + "`").join("\n") });
      }
    }
  }
  for (const [name, explanation, zh] of [
    ["project", "A scene collection, shared content, a tour timeline, hotspot actions and player settings. See [static tour data](/@lang/guides/viewer/static-projects).", "配置场景、共享内容、导览时间轴、热点动作和播放器外观。参见[静态导览工程](/@lang/guides/viewer/static-projects)。"],
    ["viewer", "The panorama source, tiles, calibration and preview for a single scene. The converter can produce this document along with the panorama assets.", "配置单个场景的图源、瓦片、校准和预览。Converter 可随全景素材一起生成此文件。"],
  ]) {
    const schema = await readJson(join(packageRoot("viewer"), "dist", "schemas", name + ".schema.json"));
    for (const language of languages) {
      const shard = { ...schema };
      delete shard.$defs;
      const reference = [localized(language, explanation, zh)];
      if (name === "project") {
        reference.push(localized(language,
          "## events.click\n\nSet `{ \"type\": \"scene\", \"sceneId\": \"hall\" }` as `events.click`. The ID must exist in `scenes`. See the [tour](/@lang/guides/viewer/tour).\n\n## timeRange.enter\n\nEnter and exit effects require Viewer 6.8.0 and Editor 5.1.0. See the [Viewer changes](/@lang/changelog/viewer#680).",
          "## events.click\n\n将 `{ \"type\": \"scene\", \"sceneId\": \"hall\" }` 写入 `events.click`。目标 ID 必须存在于 `scenes`。参见[双场景导览](/@lang/guides/viewer/tour)。\n\n## timeRange.enter\n\n进入和退出过渡要求 Viewer 6.8.0 和 Editor 5.1.0。参见 [Viewer 更新](/@lang/changelog/viewer#680)。"));
      }
      reference.push("## " + localized(language, "Root object", "根对象") + "\n\n" + fence("json", JSON.stringify(shard, null, 2)));
      for (const [definition, value] of Object.entries(schema.$defs ?? {})) {
        reference.push("## " + definition + "\n\n" + fence("json", JSON.stringify(value, null, 2)));
      }
      pages.push({ slug: "config/" + name, title: name + ".json", language, body: reference.join("\n\n") });
    }
  }
  return { pages, versions, coverage, published: Boolean(published) };
}
