import assert from "node:assert/strict";
import { glob, mkdir, readFile, writeFile } from "node:fs/promises";
import { posix } from "node:path";
import GithubSlugger, { slug as githubSlug } from "github-slugger";
import { createSearchAPI } from "fumadocs-core/search/server";
import { unified } from "unified";
import parse from "remark-parse";
import gfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import raw from "rehype-raw";
import sanitize, { defaultSchema } from "rehype-sanitize";
import stringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import { playgroundPages } from "./playground.mjs";
import { guideExamples } from "./guide-examples.mjs";
import { legacyPlaygroundOrigin, publicOrigin, demoGuides, topicEntries } from "../../../shared/pano-site-links.mts";
import { referencePages } from "./reference.mjs";

const languages = ["en", "zh-cn"];
const sections = ["guides", "api", "config", "changelog"];
const repository = "https://github.com/Eric-Chen1990/pano-view";
const repoFiles = repository + "/blob/main/";
const origin = process.env.PANO_DOCS_ORIGIN ? publicOrigin(process.env.PANO_DOCS_ORIGIN, "PANO_DOCS_ORIGIN") : "";
const playground = publicOrigin(process.env.PANO_DOCS_PLAYGROUND ?? legacyPlaygroundOrigin, "PANO_DOCS_PLAYGROUND");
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
    const markdown = await readFile("content/" + language + "/" + file, "utf8");
    const heading = /^# ([^\n]+)\n/.exec(markdown);
    assert(heading, file + " needs a level-one title");
    inputs.push({ slug, title: heading[1], language, body: markdown.slice(heading[0].length).trim() });
  }
}
inputs.sort((a, b) => a.slug.localeCompare(b.slug, "en"));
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

for (const input of inputs) {
  const { slug, title, body, language } = input;
  const url = "/" + language + "/" + slug;
  assert(!pages[url], "Duplicate page " + url);
  const document = md.parse(body);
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
      node.url = navigate(node.url);
      if (node.url.startsWith(legacyPlaygroundOrigin + "/")) {
        const target = new URL(node.url);
        if (target.searchParams.get("utm_source") === "github") target.search = "";
        node.url = playground + target.pathname + target.search + target.hash;
      }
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
    .use(() => function transform(tree) {
      visit(tree, "element", (node, index, parent) => {
        if (/^h[1-6]$/.test(node.tagName) && typeof node.properties.id === "string") {
          node.properties.id = node.properties.id.replace(/^user-content-/, "");
        }
        if (node.tagName === "table" && parent && index !== undefined) {
          parent.children[index] = { type: "element", tagName: "div", properties: { className: ["table-scroll"] }, children: [node] };
          return index + 1;
        }
      });
    })
    .use(stringify);
  const html = pipeline.stringify(await pipeline.run(document));
  const summary = { slug, title, description: description || (language === "en" ? `Read ${title} in the Pano View documentation.` : `查阅 Pano View 的「${title}」。`) };
  pages[url] = { ...summary, html, anchors, alternateAnchors: {} };
  navigation[language].push(summary);
  search[language].push({
    url, id: url, title,
    description: summary.description,
    breadcrumbs: [slug.split("/").slice(0, 2).join(" / "), title],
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
    ["Display a 2:1 image", "显示一张 2:1 全景图"],
    ["Choose Always render or On demand", "选择持续渲染或按需渲染"],
    ["If the viewer appears blank", "排查白屏"],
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
await writeFile(".generated/navigation.json", JSON.stringify({ pages: navigation, settings }));
await writeFile(".generated/coverage.json", JSON.stringify(coverage, null, 2) + "\n");
await writeFile("public/robots.txt", origin && published
  ? "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n"
  : "User-agent: *\nDisallow: /\n");
await writeFile("public/sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  (origin && published ? paths.filter((path) => /^\/(en|zh-cn)(\/|$)/.test(path))
    .map((path) => "<url><loc>" + origin + path + "</loc></url>").join("") : "") + "</urlset>\n");
console.log("Prepared " + Object.keys(pages).length + " articles in " + languages.length + " languages.");
