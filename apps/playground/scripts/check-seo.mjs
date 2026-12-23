import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { demoGuides, legacyGuides, legacyPlaygroundOrigin, publicOrigin } from "../../../shared/pano-site-links.mts";

const app = fileURLToPath(new URL("../", import.meta.url));
const dist = process.env.PANO_SEO_DIST ? resolve(process.env.PANO_SEO_DIST) : join(app, "dist");
const origin = publicOrigin(process.env.PANO_PLAYGROUND_ORIGIN || legacyPlaygroundOrigin, "PANO_PLAYGROUND_ORIGIN");
const docsOrigin = process.env.PANO_DOCS_ORIGIN
  ? publicOrigin(process.env.PANO_DOCS_ORIGIN, "PANO_DOCS_ORIGIN") : "";
const read = (file) => readFileSync(join(dist, file), "utf8");
const pageFile = (path) => path === "/" ? "index.html" : `${path.slice(1)}.html`;
const sitemap = read("sitemap.xml");
const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => {
  const parsed = new URL(url);
  assert.equal(parsed.origin, origin);
  assert.equal(parsed.search, "");
  assert.equal(parsed.hash, "");
  return parsed.pathname;
});
const pages = new Set(paths);
assert.equal(pages.size, paths.length, "Sitemap contains duplicate URLs");
assert.doesNotMatch(sitemap, /\/404|\/guide\.html/);
assert.match(read("robots.txt"), /Allow: \/\n/);
assert.ok(read("robots.txt").includes(`Sitemap: ${origin}/sitemap.xml`));
assert.match(read("404.html"), /<meta name="robots" content="noindex"/);
assert.match(read("404.html"), /Page not found/);
assert.doesNotMatch(read("404.html"), /<script[^>]*type="module"/);

const requiredStatic = new Set(["/", "/zh-cn", ...Object.keys(demoGuides)]);
for (const path of requiredStatic) assert.ok(pages.has(path), `Missing static page ${path}`);
const guides = paths.filter((path) => /^(?:\/zh-cn)?\/guides\//.test(path));
assert.equal(guides.length, 6);
assert.equal(paths.length, requiredStatic.size + guides.length);
for (const file of ["llms.txt", "llms.zh-CN.txt", "llms-full.txt", ...["react", "project", "editor", "converter"].map((topic) => `ai-docs/${topic}.md`)]) {
  assert.match(read(file), /^# .+/m, file);
}
for (const path of Object.keys(demoGuides)) {
  for (const file of ["llms.txt", "llms.zh-CN.txt"]) assert.ok(read(file).includes(origin + path + ")"), path);
}
const snippets = new Set();

for (const path of paths) {
  const html = read(pageFile(path));
  const canonical = new URL(path, origin).href;
  const language = path.startsWith("/zh-cn") ? "zh-CN" : "en";
  assert.ok(html.includes(`<html lang="${language}">`), path);
  assert.ok(html.includes(`<link rel="canonical" href="${canonical}"`), path);
  assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1, path);
  assert.match(html, /<title>.+<\/title>/, path);
  assert.match(html, /<meta name="description" content="[^"]+"/, path);

  for (const [, lang, href] of html.matchAll(/rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)) {
    const target = new URL(href);
    assert.equal(target.origin, origin, path);
    assert.ok(pages.has(target.pathname), `${path} has an unlisted alternate ${href}`);
    const alternate = read(pageFile(target.pathname));
    assert.ok(alternate.includes(`hreflang="${language}" href="${canonical}"`), `${path} lacks a reciprocal alternate`);
    assert.ok(alternate.includes(`<html lang="${lang === "x-default" ? "en" : lang}">`), href);
  }

  const guide = /^(?:\/zh-cn)?\/guides\//.test(path);
  if (!requiredStatic.has(path) && !guide) continue;
  const body = html.split("<body>")[1];
  assert.equal((body.match(/<h1[ >]/g) ?? []).length, 1, path);
  assert.match(body, /<p[ >][\s\S]+?<\/p>/, path);

  for (const [, href] of body.matchAll(/<a\s+[^>]*?href="(\/[^"]*)"/g)) {
    const target = new URL(href, origin).pathname;
    assert.ok(pages.has(target) || existsSync(join(dist, target)), `${path} links to missing ${href}`);
  }
  if (Object.hasOwn(demoGuides, path) && docsOrigin) {
    assert.ok(body.includes(`href="${docsOrigin}/en/guides/${demoGuides[path]}"`), path);
  }
  if (!guide) continue;
  assert.match(body, /data-demo-link/);
  assert.match(body, /data-reference-link/);
  assert.match(html, /\/assets\/guide-[^"]+\.js/);
  assert.doesNotMatch(html, /\/assets\/(?:three|index-.*\.js)/);
  const llms = read(language === "en" ? "llms.txt" : "llms.zh-CN.txt");
  const guideDestination = docsOrigin ? `${docsOrigin}/${path.startsWith("/zh-cn") ? "zh-cn" : "en"}/guides/${legacyGuides[path.split("/").at(-1)]}` : canonical;
  assert.ok(llms.includes(guideDestination), `${path} is missing from the AI documentation index`);
  for (const [, code] of body.matchAll(/<code data-language="tsx">([\s\S]*?)<\/code>/g)) {
    snippets.add(code.replace(/&(quot|amp|lt|gt|#x27);/g, (_, entity) => ({
      quot: '"', amp: "&", lt: "<", gt: ">", "#x27": "'",
    })[entity]));
  }
}

assert.equal(snippets.size, 4);
const tsconfig = ts.readConfigFile(join(app, "tsconfig.json"), ts.sys.readFile);
assert.ifError(tsconfig.error);
const { options, errors } = ts.parseJsonConfigFileContent(tsconfig.config, ts.sys, app);
assert.equal(errors.length, 0);
const publishedSdk = process.argv[2];
if (publishedSdk) {
  options.paths["@ericchen1990/pano-view"] = [resolve(publishedSdk, "dist/index.d.ts")];
}
const sources = new Map([...snippets].map((snippet, index) => [join(app, "src", `__guide-example-${index}.tsx`), snippet]));
const host = ts.createCompilerHost(options);
const readSource = host.getSourceFile.bind(host);
host.getSourceFile = (path, target, ...args) => sources.has(path)
  ? ts.createSourceFile(path, sources.get(path), target)
  : readSource(path, target, ...args);
const program = ts.createProgram({ rootNames: [...sources.keys()], options, host });
const diagnostics = ts.getPreEmitDiagnostics(program);
assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
  getCanonicalFileName: (path) => path,
  getCurrentDirectory: () => app,
  getNewLine: () => "\n",
}));
console.log(`Checked ${pages.size} canonical pages, six guides and ${snippets.size} TypeScript examples.`);
