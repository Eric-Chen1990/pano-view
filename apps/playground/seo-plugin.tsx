import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { Connect, Plugin } from "vite";
import { DemoFallback, HomeFallback, NotFoundPage } from "./src/StaticPage";
import { guidePages } from "./src/guides/content";
import { GuidePage } from "./src/guides/GuidePage";
import { translateMessage, type PlaygroundLocale } from "./src/i18n/locale";
import { chineseHome, demoContent, homeDescription, homeTitle } from "./src/public-content";
import { AI_DOC_PATHS } from "./src/links";
import { PAGE_META, SITE_URL, type PlaygroundPath } from "./src/page-meta";

const exampleSdkVersion = "5.25.0";
const notFoundPath = "/404";
const SEO_BLOCK = /<!-- playground:seo:start -->[\s\S]*?<!-- playground:seo:end -->/;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

const homeAlternates = { "/": chineseHome, [chineseHome]: "/" } as const;
const pages = new Set([...Object.keys(PAGE_META), chineseHome, ...Object.keys(guidePages)]);

function pageLocale(path: string): PlaygroundLocale {
  return path === chineseHome ? "zh-CN" : guidePages[path]?.locale ?? "en";
}

function pageMetadata(path: string) {
  if (path === "/" || path === chineseHome) {
    const locale = pageLocale(path);
    return {
      title: `${translateMessage(locale, homeTitle)} | Pano View`,
      description: translateMessage(locale, homeDescription),
      alternate: homeAlternates[path],
    };
  }
  const guide = guidePages[path];
  if (guide) return { ...guide, title: `${guide.title} | Pano View` };
  return { ...PAGE_META[path as PlaygroundPath], alternate: undefined };
}

function renderSeo(path: string): string {
  if (path === notFoundPath) return '<title>Page not found | Pano View</title><meta name="robots" content="noindex" />';
  const { title, description, alternate } = pageMetadata(path);
  const locale = pageLocale(path);
  const canonical = new URL(path, SITE_URL).href;
  const image = `${SITE_URL}/og-image.jpg`;
  const imageAlt = "Pano View React panorama viewer with a thumbnail scene menu and a lakeside 360° scene";
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${canonical}" />`,
    `<link rel="describedby" href="${AI_DOC_PATHS[locale]}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Pano View" />',
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:type" content="image/jpeg" />',
    '<meta property="og:image:width" content="1920" />',
    '<meta property="og:image:height" content="1080" />',
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:site" content="@EricChen_Dev" />',
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />`,
  ];
  if (path === "/") {
    tags.push('<meta name="google-site-verification" content="GxO0rFrkf-6CjvMLC_Tf8seIluKG4tmm83X-ANWSUCg" />');
  }
  if (alternate) {
    const alternateUrl = new URL(alternate, SITE_URL).href;
    tags.push(
      `<link rel="alternate" hreflang="${locale}" href="${canonical}" />`,
      `<link rel="alternate" hreflang="${pageLocale(alternate)}" href="${alternateUrl}" />`,
      `<link rel="alternate" hreflang="x-default" href="${locale === "en" ? canonical : alternateUrl}" />`,
    );
  }
  if (path === "/" || path === chineseHome) {
    const structuredData = {
      "@context": "https://schema.org",
      "@type": "SoftwareSourceCode",
      name: "Pano View",
      url: canonical,
      description,
      image,
      codeRepository: "https://github.com/Eric-Chen1990/pano-view",
      programmingLanguage: ["TypeScript", "JavaScript"],
      runtimePlatform: "React",
      license: "https://opensource.org/license/mit/",
    };
    tags.push(`<script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, "\\u003c")}</script>`);
  }
  return `<!-- playground:seo:start -->\n    ${tags.join("\n    ")}\n    <!-- playground:seo:end -->`;
}

function renderPage(html: string, path: string): string {
  if (!SEO_BLOCK.test(html)) throw new Error("Missing Playground SEO block");
  if (!html.includes('<div id="root"></div>')) throw new Error("Missing Playground page root");

  let body = "";
  if (path === "/" || path === chineseHome) {
    body = renderToStaticMarkup(<HomeFallback locale={pageLocale(path)} />);
  } else if (guidePages[path]) {
    body = renderToStaticMarkup(<GuidePage path={path} version={exampleSdkVersion} />);
  } else if (Object.prototype.hasOwnProperty.call(demoContent, path)) {
    body = renderToStaticMarkup(<DemoFallback path={path as keyof typeof demoContent} />);
  } else if (path === notFoundPath) {
    body = renderToStaticMarkup(<NotFoundPage />);
  }

  return html
    .replace(SEO_BLOCK, () => renderSeo(path))
    .replace('<html lang="en">', `<html lang="${pageLocale(path)}">`)
    .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
}

function pageFile(path: string): string {
  return path === "/" ? "index.html" : `${path.slice(1)}.html`;
}

function servePages(readPage: (path: string, url: string) => Promise<string>): Connect.NextHandleFunction {
  return async (request, response, next) => {
    if (!request.url || (request.method !== "GET" && request.method !== "HEAD")) return next();
    const url = new URL(request.url, SITE_URL);
    const path = url.pathname;
    const clean = path.replace(/\/+$/, "").replace(/\.html$/, "") || "/";
    if (path === "/index" || (path !== clean && (pages.has(clean) || clean === notFoundPath || clean === "/index"))) {
      response.writeHead(308, { Location: `${clean === "/index" ? "/" : clean}${url.search}` }).end();
      return;
    }
    if (!pages.has(path) && path !== notFoundPath && path !== "/guide.html") return next();
    const target = path === "/guide.html" ? notFoundPath : path;
    try {
      const html = await readPage(target, request.url);
      response.writeHead(target === notFoundPath ? 404 : 200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(request.method === "HEAD" ? undefined : html);
    } catch (error) {
      next(error);
    }
  };
}

function serveMissingPage(readPage: () => Promise<string>): Connect.NextHandleFunction {
  return async (request, response, next) => {
    if (request.method !== "GET" && request.method !== "HEAD") return next();
    try {
      const html = await readPage();
      response.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      response.end(request.method === "HEAD" ? undefined : html);
    } catch (error) {
      next(error);
    }
  };
}

export function playgroundSeo(): Plugin {
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...pages].map((path) => `  <url><loc>${new URL(path, SITE_URL).href}</loc></url>`).join("\n")}\n</urlset>\n`;
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
  return {
    name: "playground-seo",
    configureServer(server) {
      async function readPage(path: string, url: string) {
        const template = guidePages[path] || path === notFoundPath ? "guide.html" : "index.html";
        const source = await readFile(resolve(server.config.root, template), "utf8");
        const html = renderPage(source, path);
        return server.transformIndexHtml(`/${template}`, path === notFoundPath ? withoutScript(html) : html, url);
      }
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0];
        if (path !== "/robots.txt" && path !== "/sitemap.xml") return next();
        response.setHeader("Content-Type", path === "/robots.txt" ? "text/plain; charset=utf-8" : "application/xml; charset=utf-8");
        response.end(path === "/robots.txt" ? robots : sitemap);
      });
      server.middlewares.use(servePages(readPage));
      return () => server.middlewares.use(serveMissingPage(() => readPage(notFoundPath, notFoundPath)));
    },
    configurePreviewServer(server) {
      const outDir = resolve(server.config.root, server.config.build.outDir);
      const readPage = (path: string) => readFile(resolve(outDir, pageFile(path)), "utf8");
      server.middlewares.use(servePages(readPage));
      const missing = serveMissingPage(() => readPage(notFoundPath));
      return () => server.middlewares.use(async (request, response, next) => {
        // Vite resolves extensionless static HTML before this hook and serves it after.
        const path = new URL(request.url ?? "/", SITE_URL).pathname;
        if (path.endsWith(".html") && await access(resolve(outDir, `.${path}`)).then(() => true, () => false)) {
          return next();
        }
        return missing(request, response, next);
      });
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const index = bundle["index.html"];
        const guide = bundle["guide.html"];
        if (
          !index || index.type !== "asset" || typeof index.source !== "string" ||
          !guide || guide.type !== "asset" || typeof guide.source !== "string"
        ) this.error("Missing Playground HTML build outputs");

        const homeTemplate = index.source;
        for (const path of pages) {
          const html = renderPage(guidePages[path] ? guide.source : homeTemplate, path);
          if (path === "/") {
            index.source = html;
          } else {
            this.emitFile({ type: "asset", fileName: pageFile(path), source: html });
          }
        }
        this.emitFile({ type: "asset", fileName: "404.html", source: withoutScript(renderPage(guide.source, notFoundPath)) });
        delete bundle["guide.html"];
        this.emitFile({ type: "asset", fileName: "robots.txt", source: robots });
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap });
      },
    },
  };
}

function withoutScript(html: string): string {
  return html
    .replace(/<script\b[^>]*type="module"[^>]*><\/script>\s*/g, "")
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/g, "");
}
