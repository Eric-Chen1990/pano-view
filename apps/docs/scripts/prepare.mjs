import assert from "node:assert/strict";
import { glob, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { pathToFileURL } from "node:url";
import GithubSlugger, { slug as githubSlug } from "github-slugger";
import { createSearchAPI } from "fumadocs-core/search/server";
import { unified } from "unified";
import parse from "remark-parse";
import gfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import raw from "rehype-raw";
import sanitize, { defaultSchema } from "rehype-sanitize";
import stringify from "rehype-stringify";
import { createHighlighter } from "shiki";
import { visit } from "unist-util-visit";
import { playgroundPages } from "./playground.mjs";
import { installViewer, installViewerPeers, videoExample, tileExample } from "../../playground/src/guides/examples.ts";
import { packageRoot } from "./packages.mjs";
import { guideExamples } from "./guide-examples.mjs";
import { playgroundOrigin, publicOrigin, rewritePlaygroundUrl, demoGuides, topicEntries } from "../../../shared/pano-site-links.mts";
import { referencePages } from "./reference.mjs";
import { articleLinks, guideLabels, guideTasks } from "../content/guide-tasks.mjs";

const languages = ["en", "zh-cn"];
const sections = ["guides", "api", "config", "changelog"];
const repository = "https://github.com/Eric-Chen1990/pano-view";
const repoFiles = repository + "/blob/main/";
const origin = process.env.PANO_DOCS_ORIGIN ? publicOrigin(process.env.PANO_DOCS_ORIGIN, "PANO_DOCS_ORIGIN") : "";
const localPlaygroundOrigin = "https://localhost:5173";
const playground = publicOrigin(
  process.env.PANO_DOCS_PLAYGROUND ?? (process.argv.includes("--dev") ? localPlaygroundOrigin : playgroundOrigin),
  "PANO_DOCS_PLAYGROUND",
);
const migration = JSON.parse(await readFile("content/migration.json", "utf8"));
const sourceByPage = new Map();
for (const [file, rows] of Object.entries(migration)) {
  const language = file.includes(".zh-CN.") ? "zh-cn" : "en";
  for (const { slug } of rows) if (slug) sourceByPage.set("/" + language + "/" + slug, file);
}

const reference = await referencePages(languages);
const inputs = [...reference.pages, ...await guideExamples(playground), ...await playgroundPages(languages, playground)];
for (const language of languages) {
  for await (const file of glob("**/*.md", { cwd: "content/" + language })) {
    const slug = file.slice(0, -3);
    assert.match(slug, /^(guides|api|config|changelog)(\/[a-z0-9-]+)+$/);
    const source = await readFile("content/" + language + "/" + file, "utf8");
    const example = slug === "guides/viewer/video-quick-start" ? videoExample
      : slug === "guides/viewer/krpano-quick-start" ? tileExample : undefined;
    const markdown = example ? source
      .replace("<!-- viewer-install -->", `~~~sh
${installViewer}
~~~

~~~sh
${installViewerPeers}
~~~`)
      .replace(/<!-- (?:video|tile)Example -->/, `~~~tsx
${example}
~~~`) : source;
    const heading = /^# ([^\n]+)\n/.exec(markdown);
    assert(heading, file + " needs a level-one title");
    inputs.push({ slug, title: heading[1], language, body: markdown.slice(heading[0].length).trim() });
  }
}
inputs.sort((a, b) => a.slug.localeCompare(b.slug, "en"));
const guidePaths = new Map();
const taskIds = new Set();
for (const task of guideTasks) {
  assert(!taskIds.has(task.id), "Duplicate task ID: " + task.id);
  taskIds.add(task.id);
  const groupIds = new Set();
  for (const group of task.groups) {
    assert(!groupIds.has(group.id), "Duplicate group ID: " + task.id + "/" + group.id);
    groupIds.add(group.id);
    for (const slug of group.articles) {
      assert(!guidePaths.has(slug), "Duplicate guide assignment: " + slug);
      guidePaths.set(slug, [task, group]);
    }
  }
}
for (const language of languages) {
  const slugs = new Set(inputs.filter((page) => page.language === language && page.slug.startsWith("guides/"))
    .map((page) => page.slug));
  for (const slug of guidePaths.keys()) assert(slugs.has(slug), language + " missing guide: " + slug);
  for (const slug of slugs) assert(guidePaths.has(slug), language + " unassigned guide: " + slug);
}
for (const slug of Object.keys(guideLabels)) assert(guidePaths.has(slug), "Unused guide label: " + slug);
const tasks = Object.fromEntries(languages.map((language, locale) => [language, guideTasks.map((task) => ({
  id: task.id, title: task.title[locale],
  groups: task.groups.map((group) => ({ id: group.id, title: group.title[locale], articles: group.articles })),
}))]));
const highlighter = await createHighlighter({
  themes: ["github-light", "github-dark"],
  langs: ["bash", "css", "html", "javascript", "json", "jsx", "sh", "tsx", "typescript", "xml"],
});
const highlightLanguages = new Set(highlighter.getLoadedLanguages());

function languageFromCode(code) {
  const classNames = code.properties?.className;
  const names = Array.isArray(classNames) ? classNames : typeof classNames === "string" ? classNames.split(/\s+/) : [];
  return names.find((name) => String(name).startsWith("language-"))?.slice(9) ?? "";
}

function normalizeHast(node) {
  if (node.properties?.class && !node.properties.className) {
    node.properties.className = String(node.properties.class).split(/\s+/).filter(Boolean);
    delete node.properties.class;
  }
  for (const child of node.children ?? []) normalizeHast(child);
  return node;
}

async function highlightCode(code) {
  const language = languageFromCode(code);
  const lang = highlightLanguages.has(language) ? language : "text";
  const hast = await highlighter.codeToHast(plain(code), {
    lang,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  });
  const highlighted = hast.children.find((node) => node.type === "element" && node.tagName === "pre")
    ?.children.find((node) => node.type === "element" && node.tagName === "code");
  if (!highlighted) return;
  code.children = highlighted.children.map((child) => normalizeHast(child));
  const classNames = new Set([...(Array.isArray(code.properties.className) ? code.properties.className : []), "highlighted"]);
  code.properties.className = [...classNames];
}

const md = unified().use(parse).use(gfm);
const pages = {};
const search = Object.fromEntries(languages.map((language) => [language, []]));
const navigation = Object.fromEntries(languages.map((language) => [language, []]));
const plain = (node) => node.value ?? node.alt ?? (node.children ?? []).map(plain).join("");
const anchorsBySource = new Map();
const pagesBySlug = new Map(inputs.map((input) => ["/" + input.language + "/" + input.slug, input]));
for (const [file, targets] of Object.entries(migration)) {
  if (!file.endsWith(".md") || targets.every((target) => target.retained)) continue;
  const text = await readFile("../../" + file, "utf8");
  const source = md.parse(text);
  const language = file.includes(".zh-CN.") ? "zh-cn" : "en";
  const slugger = new GithubSlugger();
  const sourceAnchors = new Map();
  let topic;
  visit(source, "heading", (heading) => {
    const title = plain(heading);
    const id = slugger.slug(title);
    const match = targets.find((item) => item.title === title);
    if (heading.depth <= 2) {
      topic = match;
      if (topic) sourceAnchors.set(id, "/" + language + "/" + topic.slug);
    }
    if ((heading.depth > 2 || !match) && topic) {
      const url = "/" + language + "/" + topic.slug;
      const target = pagesBySlug.get(url);
      const idInPage = githubSlug(title);
      if (target && md.parse(target.body).children.some((node) => node.type === "heading" && plain(node) === title)) {
        sourceAnchors.set(id, url + "#" + idInPage);
      }
    }
  });
  anchorsBySource.set(file, sourceAnchors);
}

const { parsePanoProject } = await import(pathToFileURL(join(packageRoot("viewer"), "dist/data.mjs")).href);
for (const input of inputs) {
  const { slug, title, body, language } = input;
  const url = "/" + language + "/" + slug;
  assert(!pages[url], "Duplicate page " + url);
  const document = md.parse(body);
  if (slug === "guides/viewer/scenes") {
    const example = document.children.find((node) => node.type === "code" && node.lang === "json");
    assert(example, "Missing guided-tour JSON in " + url);
    const project = parsePanoProject(JSON.parse(example.value));
    assert(project.schemaVersion === 2 && project.tour?.steps.length, "Expected a v2 guided tour in " + url);
  }
  const anchors = [];
  const contents = [];
  const slugger = new GithubSlugger();
  const upstream = sourceByPage.get(url);
  let heading;
  const navigate = (url) => {
    if (url.startsWith("/@lang/")) return "/" + language + url.slice("/@lang".length);
    if (!upstream || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return url;
    const [file, fragment] = url.split("#", 2);
    const repoPath = !file ? upstream
      : file.startsWith("/") ? file.slice(1) : posix.normalize(posix.join(posix.dirname(upstream), file));
    const rows = migration[repoPath];
    const targetLanguage = repoPath.includes(".zh-CN.") ? "zh-cn" : "en";
    const decoded = fragment && decodeURIComponent(fragment);
    const target = decoded && anchorsBySource.get(repoPath)?.get(decoded);
    if (target) return target;
    const first = !fragment && rows?.find((row) => row.slug && !row.retained);
    if (first) return "/" + targetLanguage + "/" + first.slug;
    if (file.startsWith("/fixtures/")) return playground + url;
    if (repoPath.startsWith("../")) return url;
    return repoFiles + repoPath + (fragment ? "#" + fragment : "");
  };
  visit(document, (node) => {
    if (["link", "image", "definition"].includes(node.type)) {
      node.url = rewritePlaygroundUrl(navigate(node.url), playground);
    }
    if (node.type === "heading") {
      const text = plain(node);
      heading = slugger.slug(text);
      anchors.push({ id: heading, title: text, depth: node.depth });
      node.data = { hProperties: { id: heading } };
    } else if (node.type === "paragraph" || (node.type === "code" && !slug.startsWith("api/") && !slug.startsWith("config/"))) {
      const text = plain(node).trim();
      if (text) contents.push({ heading, content: text.slice(0, 4000) });
    }
  });
  const introduction = document.children.find((node) => node.type === "paragraph" &&
    node.children.some((child) => child.type === "text" && child.value.trim() && !/^[|\s]*$/.test(child.value)));
  const description = introduction && plain(introduction).trim().replace(/\s+/g, " ").slice(0, 165);
  const pipeline = unified()
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(raw)
    .use(sanitize, {
      ...defaultSchema,
      tagNames: [...defaultSchema.tagNames, "details", "summary", "kbd"],
      attributes: {
        ...defaultSchema.attributes,
        div: [["className", "reference-block"]],
      },
    })
    .use(() => async function highlight(tree) {
      const blocks = [];
      visit(tree, "element", (node) => {
        if (node.tagName !== "pre") return;
        const code = node.children.find((child) => child.type === "element" && child.tagName === "code");
        if (code) blocks.push(code);
      });
      await Promise.all(blocks.map((code) => highlightCode(code)));
    })
    .use(() => function transform(tree) {
      visit(tree, "element", (node, index, parent) => {
        if (/^h[1-6]$/.test(node.tagName) && typeof node.properties.id === "string") {
          node.properties.id = node.properties.id.replace(/^user-content-/, "");
        }
        if (node.tagName === "table" && parent && index !== undefined) {
          parent.children[index] = { type: "element", tagName: "div", properties: { className: ["table-scroll"] }, children: [node] };
          return index + 1;
        }
        if (node.tagName === "pre" && parent && index !== undefined) {
          parent.children[index] = { type: "element", tagName: "div", properties: { className: ["code-frame"] }, children: [node] };
          return index + 1;
        }
      });
    })
    .use(stringify);
  const html = pipeline.stringify(await pipeline.run(document));
  const locale = languages.indexOf(language);
  const label = guideLabels[slug]?.[locale] ?? title;
  const guidePath = guidePaths.get(slug)?.map((entry) => entry.title[locale]);
  const [section, product] = slug.split("/");
  const sectionLabels = {
    api: ["API reference", "API 参考"], config: ["Configuration", "配置参考"],
    changelog: ["Changelog", "更新日志"],
  };
  const productLabel = { viewer: "Viewer", editor: "Editor", converter: "Converter" }[product];
  const summary = { slug, title, label, description: description || (language === "en" ? `Read ${title} in the Pano View documentation.` : `查阅 Pano View 的「${title}」。`) };
  pages[url] = { ...summary, html, anchors, alternateAnchors: {} };
  navigation[language].push(summary);
  search[language].push({
    url, id: url, title: label,
    description: summary.description,
    breadcrumbs: [...(guidePath ?? [sectionLabels[section]?.[locale], productLabel].filter(Boolean)), label],
    structuredData: { headings: anchors.map(({ title, id }) => ({ content: title, id })), contents },
  });
}

for (const input of inputs) {
  const page = pages["/" + input.language + "/" + input.slug];
  const alternate = pages["/" + (input.language === "en" ? "zh-cn" : "en") + "/" + input.slug];
  assert(alternate, "Missing translation for " + input.language + "/" + input.slug);
  const ids = new Set(alternate.anchors.map((heading) => heading.id));
  page.alternateAnchors = Object.fromEntries(page.anchors.filter((heading) => ids.has(heading.id)).map((heading) => [heading.id, heading.id]));
}
const paths = ["/", "/404", ...languages.flatMap((lang) => ["/" + lang, ...sections.map((path) => "/" + lang + "/" + path)]), ...Object.keys(pages)];
const available = new Set(paths);
for (const target of new Set([...Object.values(demoGuides), ...topicEntries.map((entry) => entry.slug)])) {
  for (const language of languages) assert(available.has(`/${language}/guides/${target}`), "Missing demo guide " + target);
}
const pairedHeadings = {
  "guides/viewer/static-projects": [
    ["Hotspot actions and shared popup content", "热点动作与共享弹窗内容"],
    ["Online scene maps", "在线场景地图"],
    ["Floor plan maps", "平面图地图"],
    ["Mounting PanoMapOverlay", "挂载 PanoMapOverlay"],
    ["Size, align, and inset", "尺寸、对齐与边距"],
    ["Dialog mode", "对话框模式"],
    ["Zoom and controls", "缩放与控件"],
    ["Edit mode", "编辑模式"],
    ["URLs and upload mapping", "地址与上传映射"],
    ["Validate JSON authored by an agent", "校验 AI 生成的配置"],
  ],
  "guides/viewer/dialog-composition": [
    ["Contents", "目录"],
    ["Choose an approach", "选择接入方式"],
    ["Quick start", "快速开始"],
    ["Choose content by hotspot", "按热点选择内容"],
    ["Complete example: five hotspots, five pieces of content", "完整示例：五个热点，对应五份内容"],
    ["Register the corresponding markers in the project", "在项目中注册对应的热点标记"],
    ["What happens after a click", "点击后的数据流"],
    ["Customize the default appearance", "定制默认弹窗外观"],
    ["1. Theme the entire viewer with CSS variables", "1. 使用 CSS 变量设置整个 viewer 的主题"],
    ["2. Style one dialog with a class or inline styles", "2. 用 className 或内联 style 定制单个弹窗"],
    ["Compose a different layout", "组合自己的布局"],
    ["Use an existing Dialog", "接入已有 Dialog"],
    ["Nested portals", "二级 Portal"],
    ["Fullscreen and lifecycle", "全屏与生命周期"],
    ["API reference", "API 参考"],
    ["PanoDialog from /ui", "/ui 导出的 PanoDialog"],
    ["Composable parts from /ui", "/ui 导出的组成组件"],
    ["Overlay API from the main entry", "主入口导出的 Overlay API"],
    ["Troubleshooting", "常见问题"],
    ["Spatial dialogs and gaze controls", "VR 空间弹窗与凝视操作"],
    ["VR icon controls and scrolling", "VR 图标控件与滚动"],
    ["VR input and adaptive controls", "VR 输入方式与控件适配"],
  ],
  "guides/viewer/pano-viewer": [
    ["Translating built-in controls", "翻译内置控件"],
    ["Rendering backend", "渲染后端"],
    ["Props", "属性"],
    ["Choosing a frame loop", "如何选择帧循环模式"],
    ["Little Planet Intro", "小行星开场"],
    ["Mobile media activation", "移动端媒体激活"],
    ["Fullscreen", "全屏"],
    ["Screenshots", "截图"],
    ["Imperative scene switching", "命令式切换场景"],
    ["WebVR", "WebVR"],
    ["Custom video controls", "自定义视频控件"],
    ["Custom background audio controls", "自定义背景音乐控件"],
    ["All-in-one example", "综合示例"],
  ],
  "guides/viewer/scenes": [
    ["Guided tour keyframes", "关键帧"],
    ["Props", "属性"],
    ["Scene calibration", "场景标定"],
  ],
  "guides/editor/hotspot-actions": [
    ["Player appearance", "播放器外观"],
    ["Guided tour", "导览"],
    ["Scene view limits", "场景观看范围"],
    ["Hotspot interaction events and custom actions", "热点交互事件与自定义动作"],
  ],
  "guides/editor/floor-plan": [
    ["Multiple floors", "多楼层"],
  ],

  "guides/editor/two-scene-tour": [
    ["Connect entrance to hall", "连接入口和大厅"],
    ["Export the result", "导出结果"],
  ],
  "guides/viewer/tour": [
    ["Define the two scenes", "定义两个场景"],
    ["Render the tour", "加载并渲染导览"],
    ["Edit scenes and hotspots", "编辑场景和热点"],
  ],
  "guides/viewer/react-panorama": [
    ["Install the viewer", "安装查看器"],
    ["Display a 2:1 image", "显示一张 2:1 全景图"],
    ["Choose Always render or On demand", "选择持续渲染或按需渲染"],
    ["If the viewer appears blank", "排查白屏"],
  ],
  "guides/converter/cli": [
    ["Conversion examples", "转换示例"],
  ],
};
for (const [slug, pairs] of Object.entries(pairedHeadings)) {
  const en = pages["/en/" + slug];
  const zh = pages["/zh-cn/" + slug];
  for (const [english, chinese] of pairs) {
    const from = en.anchors.find((heading) => heading.title === english);
    const to = zh.anchors.find((heading) => heading.title === chinese);
    assert(from && to, "Missing corresponding section in " + slug + ": " + english);
    en.alternateAnchors[from.id] = to.id;
    zh.alternateAnchors[to.id] = from.id;
  }
}
for (const [url, page] of Object.entries(pages)) {
  for (const match of page.html.matchAll(/href="(\/(?:en|zh-cn)\/[^"#?]*)(?:#([^"]+))?"/g)) {
    assert(available.has(match[1]), "Broken link in " + url + ": " + match[1]);
    if (match[2]) assert(pages[match[1]]?.anchors.some((heading) => heading.id === decodeURIComponent(match[2])),
      "Broken anchor in " + url + ": " + match[1] + "#" + match[2]);
  }
}
const relatedLinks = Object.fromEntries(languages.map((language) => [language,
  Object.fromEntries(Object.entries(articleLinks).map(([slug, links]) => {
    assert(pages[`/${language}/${slug}`], "Missing source for article links: " + slug);
    return [slug, Object.fromEntries(Object.entries(links).map(([kind, targets]) => [kind,
      targets.map((target) => {
        const [path, anchor] = target.split("#");
        const page = pages[`/${language}/${path}`];
        assert(page, "Missing article link target: " + target);
        const heading = anchor ? page.anchors.find(({ id }) => id === anchor) : undefined;
        assert(!anchor || heading, "Missing article link anchor: " + target);
        return { target, label: heading?.title ?? page.label };
      }),
    ]))];
  })),
]));

await mkdir(".generated", { recursive: true });
await mkdir("public/search", { recursive: true });
for (const language of languages) {
  const api = createSearchAPI("advanced", { indexes: search[language] });
  const response = await api.staticGET();
  assert(response.ok, "Search export failed for " + language);
  await writeFile("public/search/" + language + ".json", await response.text());
}
const { versions, coverage, published } = reference;
const settings = { origin, playground, repository, versions, published };
await writeFile(".generated/paths.json", JSON.stringify(paths));
await writeFile(".generated/pages.json", JSON.stringify(pages));
await writeFile(".generated/navigation.json", JSON.stringify({ pages: navigation, settings, tasks, relatedLinks }));
const exactTargets = Object.fromEntries(languages.map((language) => [language,
  Object.entries(pages).filter(([url]) => url.startsWith(`/${language}/`) && !url.includes("/changelog/"))
    .flatMap(([url, page]) => page.anchors.filter(({ depth }) => depth === 2)
      .map(({ id, title }) => ({ url: url + "#" + encodeURIComponent(id), title, page: page.label }))),
]));
await writeFile(".generated/exact-targets.json", JSON.stringify(exactTargets));
await writeFile(".generated/coverage.json", JSON.stringify(coverage, null, 2) + "\n");
await writeFile("public/robots.txt", origin && published
  ? "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n"
  : "User-agent: *\nDisallow: /\n");
await writeFile("public/sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  (origin && published ? paths.filter((path) => /^\/(en|zh-cn)(\/|$)/.test(path))
    .map((path) => "<url><loc>" + origin + path + "</loc></url>").join("") : "") + "</urlset>\n");
console.log("Prepared " + Object.keys(pages).length + " articles in " + languages.length + " languages.");
