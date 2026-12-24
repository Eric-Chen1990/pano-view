import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { staticClient } from "fumadocs-core/search/client/orama-static";
import { topicEntries } from "../../../shared/pano-site-links.mts";
import { slug } from "github-slugger";

const site = "build/client";
const paths = JSON.parse(await readFile(".generated/paths.json", "utf8"));
const pages = JSON.parse(await readFile(".generated/pages.json", "utf8"));
const { settings } = JSON.parse(await readFile(".generated/navigation.json", "utf8"));
const coverage = JSON.parse(await readFile(".generated/coverage.json", "utf8"));
for (const [product, entries] of Object.entries(coverage)) {
  for (const locale of ["en", "zh-cn"]) {
    for (const [entry, exports] of Object.entries(entries)) {
      const path = "/" + locale + "/api/" + product + "/" + (entry === "." ? "index" : entry.slice(2));
      const anchors = new Set(pages[path]?.anchors.map(({ id }) => id));
      for (const name of exports) assert.ok(anchors.has(slug(name)), "Missing API symbol " + path + "#" + name);
    }
  }
  const releaseHeadings = (locale) => pages["/" + locale + "/changelog/" + product].anchors
    .filter(({ title }) => /^\d+\.\d+\.\d+$/.test(title)).map(({ title }) => title);
  assert.deepEqual(releaseHeadings("en"), releaseHeadings("zh-cn"), "Missing localized release entry for " + product);
}
const exactTargets = JSON.parse(await readFile(".generated/exact-targets.json", "utf8"));
for (const [title, url] of [
  ["map-sources.json", "/zh-cn/guides/editor/customization#map-sourcesjson"],
  ["关键帧", "/zh-cn/guides/viewer/scenes#" + encodeURIComponent("关键帧")],
]) {
  assert.ok(exactTargets["zh-cn"].some((target) => target.title === title && target.url === url),
    "Missing exact guide search target: " + title);
}
assert.equal(pages["/zh-cn/guides/viewer/static-projects"].alternateAnchors["平面图地图"], "floor-plan-maps");
const indexablePaths = paths.filter((path) => /^\/(en|zh-cn)(\/|$)/.test(path));
const published = Boolean(settings.published && settings.origin);
const descriptions = new Map();
for (const path of paths) {
  const filename = join(site, path, "index.html");
  const html = await readFile(filename, "utf8");
  assert.match(html, /<main\b[^>]*id="main"/, filename);
  assert.match(html, path.startsWith("/zh-cn") ? /<html lang="zh-CN"/ : /<html lang="en"/, filename);
  assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, filename);
  if (path !== "/404") {
    assert.equal((html.match(/<title>[^<]+<\/title>/g) ?? []).length, 1, filename);
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(description?.trim(), "Missing description " + path);
    descriptions.set(path, description);
    assert.match(html, /property="og:title"/, filename);
    if (published) {
      const canonical = settings.origin + (path === "/" ? "/en" : path);
      assert.deepEqual([...html.matchAll(/rel="canonical" href="([^"]+)"/g)].map((match) => match[1]), [canonical]);
      const slug = path.replace(/^\/(?:en|zh-cn)(?=\/|$)/, "").replace(/^\/$/, "");
      for (const [locale, language] of [["en", "en"], ["zh-cn", "zh-CN"]]) {
        assert.ok(html.replaceAll("hrefLang=", "hreflang=").includes(`hreflang="${language}" href="${settings.origin}/${locale}${slug}"`), path);
      }
      assert.doesNotMatch(html, /name="robots" content="noindex"/);
      if (pages[path]) {
        const breadcrumb = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1];
        const entries = JSON.parse(breadcrumb).itemListElement;
        assert.equal(entries.length, 2, path);
        assert.equal(entries.at(-1).item, canonical, path);
      }
    } else {
      assert.doesNotMatch(html, /rel="canonical"/);
      assert.match(html, /name="robots" content="noindex"/);
    }
  } else {
    assert.match(html, /name="robots" content="noindex"/);
  }
  if (path === "/en" || path === "/zh-cn") {
    for (const { slug } of topicEntries) assert.ok(html.includes(`href="${path}/guides/${slug}"`), path);
  }
  if (pages[path]) {
    assert.ok(html.includes('<div class="prose">'), "Missing pre-rendered article at " + path);
    for (const { id } of pages[path].anchors) assert.ok(html.includes('id="' + id + '"'), "Missing anchor " + path + "#" + id);
  }
}
// A static host can serve this document at any missing URL. The /404 router
// payload only matches its own route, so the shared error page uses plain links.
const notFound = await readFile(join(site, "404", "index.html"), "utf8");
await writeFile(join(site, "404.html"), notFound
  .replace(/<header class="site-header">[\s\S]*?<\/header>/, "")
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "")
  .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/g, ""));

const oldFetch = globalThis.fetch;
globalThis.fetch = async (url) => new Response(await readFile(join(site, new URL(url).pathname)), {
  headers: { "Content-Type": "application/json" },
});
try {
  for (const [language, samples] of Object.entries({
    en: [["PanoViewer", "/api/viewer/index"], ["events.click", "/config/project"], ["pano-convert restore", "/guides/converter/cli"]],
    "zh-cn": [["map-sources.json", "/guides/editor/customization"], ["关键帧", "/guides/viewer/scenes"], ["热点", "/guides/"], ["draftKey", "/api/editor/index"], ["timeRange.enter", "/config/project"], ["鱼眼", "/guides/converter/"]],
  })) {
    const from = "http://localhost/search/" + language + ".json";
    const client = staticClient({ from });
    const index = await readFile(join(site, "search", language + ".json"));
    console.log(language + " search index: " + gzipSync(index).byteLength + " bytes gzip");
    for (const [query, expected] of samples) {
      const start = performance.now();
      const result = await client.search(query);
      const localePath = "/" + language + expected;
      assert.ok(result.slice(0, 16).some((item) => item.url.startsWith(localePath)),
        query + " did not return " + localePath + ": " + result.slice(0, 6).map((item) => item.url).join(", "));
      console.log("  " + query + " (" + Math.round(performance.now() - start) + "ms)");
    }
    assert.equal((await client.search("zzqnotavaliddocstermprod")).length, 0);
  }
} finally {
  globalThis.fetch = oldFetch;
}
const sitemap = await readFile(join(site, "sitemap.xml"), "utf8");
const robots = await readFile(join(site, "robots.txt"), "utf8");
const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort();
assert.deepEqual(listed, published ? indexablePaths.map((path) => settings.origin + path).sort() : []);
assert.equal(robots, published
  ? `User-agent: *\nAllow: /\nSitemap: ${settings.origin}/sitemap.xml\n`
  : "User-agent: *\nDisallow: /\n");
assert.equal(descriptions.size, indexablePaths.length + 1);
for (const [path, article] of Object.entries(pages)) {
  if (!["viewer/react-panorama", "viewer/tour", "viewer/video-quick-start", "viewer/krpano-quick-start"]
    .some((slug) => path.endsWith("/guides/" + slug))) continue;
  assert.match(article.html.replace(/<[^>]+>/g, ""), /pnpm add @ericchen1990\/pano-view/, path);
  if (path.endsWith("/tour")) assert.ok(article.html.includes(`href="${settings.playground}/editor"`), path);
}
console.log("Verified " + paths.length + " pre-rendered routes.");
