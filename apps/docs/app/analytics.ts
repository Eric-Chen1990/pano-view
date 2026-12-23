import { track, type BeforeSend } from "@vercel/analytics/react";
import { demoGuides, topicEntries } from "../../../shared/pano-site-links.mjs";
import { settings } from "./model";

export const analyticsEnabled = Boolean(settings.origin && settings.published);

export const filterAnalytics: BeforeSend = (event) => {
  const url = new URL(event.url, window.location.origin);
  if (url.origin !== settings.origin || window.location.origin !== settings.origin) return null;
  return { ...event, url: url.origin + url.pathname };
};

function context(path: string) {
  const [, language, section, product, page] = path.split("/");
  const direct = topicEntries.find(({ slug }) => slug === `${product}/${page}`)?.id;
  const topic = product === "converter" ? "converter"
    : product === "editor" ? "tour"
    : product === "viewer" && page?.startsWith("krpano") ? "tiles"
    : product === "viewer" && page?.startsWith("video") ? "video"
    : product === "viewer" && page === "tour" ? "tour"
    : product === "viewer" && (section === "api" || ["nextjs", "install", "pano-viewer"].includes(page)) ? "react"
    : direct ?? "general";
  return { site: "docs", source_path: path, language: language === "zh-cn" ? "zh-CN" : "en", topic };
}

export function trackDocsLink(anchor: HTMLAnchorElement, path: string) {
  if (!analyticsEnabled) return;
  const target = new URL(anchor.href);
  const props = context(path);
  if (target.origin === settings.playground) {
    if (target.pathname === "/" || target.pathname === "/zh-cn") {
      track("pano_view_cta_clicked", { ...props, cta: "open_playground" });
    } else if (Object.hasOwn(demoGuides, target.pathname)) {
      track("pano_view_demo_opened", { ...props, demo: target.pathname.slice(1) });
    }
  } else if (target.hostname === "github.com" || ["npmjs.com", "www.npmjs.com"].includes(target.hostname)) {
    track("pano_view_cta_clicked", { ...props, destination: target.hostname === "github.com" ? "github" : "npm" });
  }
}

export function trackDocsCopy(code: HTMLElement, value: string, path: string) {
  if (!analyticsEnabled) return;
  const props = context(path);
  const install = /^(npm install|pnpm add|yarn add|bun add)\b/m.test(value);
  const pkg = value.match(/@ericchen1990\/pano-(view|converter|editor)\b/)?.[1];
  if (install && (pkg || props.topic === "react" && /\bthree\b/m.test(value))) {
    track("pano_view_install_copied", {
      ...props, package_manager: value.match(/^\s*(npm|pnpm|yarn|bun)\b/m)?.[1],
      package: pkg ?? "peers",
    });
  } else if ((props.topic === "converter" && /^(?:npx |pnpm exec |yarn |bunx )?pano-convert\s+(?!-|help\b)/m.test(value)) ||
    (["react", "tour", "tiles", "video"].includes(props.topic) && code.classList.contains("language-tsx"))) {
    track("pano_view_example_copied", { ...props, format: props.topic === "converter" ? "command" : "react" });
  }
}
