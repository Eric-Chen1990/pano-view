import assert from "node:assert/strict";
import { copyFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { staticClient } from "fumadocs-core/search/client/orama-static";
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
for (const path of paths) {
  const filename = join(site, path, "index.html");
  const html = await readFile(filename, "utf8");
  assert.match(html, /<main\b[^>]*id="main"/, filename);
  assert.match(html, path.startsWith("/zh-cn") ? /<html lang="zh-CN"/ : /<html lang="en"/, filename);
  if (pages[path]) {
    assert.ok(html.includes('<div class="prose">'), "Missing pre-rendered article at " + path);
    for (const { id } of pages[path].anchors) assert.ok(html.includes('id="' + id + '"'), "Missing anchor " + path + "#" + id);
  }
}
await copyFile(join(site, "404", "index.html"), join(site, "404.html"));

const oldFetch = globalThis.fetch;
globalThis.fetch = async (url) => new Response(await readFile(join(site, new URL(url).pathname)), {
  headers: { "Content-Type": "application/json" },
});
try {
  for (const [language, samples] of Object.entries({
    en: [["PanoViewer", "/api/viewer/index"], ["events.click", "/config/project"], ["pano-convert restore", "/guides/converter/cli"]],
    "zh-cn": [["热点", "/guides/"], ["draftKey", "/api/editor/index"], ["timeRange.enter", "/config/project"], ["鱼眼", "/guides/converter/"]],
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
if (settings.published && settings.origin) {
  assert.ok(sitemap.includes(settings.origin + "/zh-cn/guides/viewer/tour"));
}
console.log("Verified " + paths.length + " pre-rendered routes.");
