import { legacyGuides, publicOrigin } from "../../../shared/pano-site-links.mjs";
import type { PlaygroundLocale } from "./i18n/locale";

export function readDocsOrigin() {
  return process.env.PANO_DOCS_ORIGIN
    ? publicOrigin(process.env.PANO_DOCS_ORIGIN, "PANO_DOCS_ORIGIN")
    : "";
}

export function docsPage(locale: PlaygroundLocale, path: string) {
  const origin = readDocsOrigin();
  return origin ? `${origin}/${locale === "en" ? "en" : "zh-cn"}/${path}` : "";
}

export function docsHome(locale: PlaygroundLocale) {
  const origin = readDocsOrigin();
  return origin ? `${origin}/${locale === "en" ? "en" : "zh-cn"}` : "";
}

export function docsGuide(locale: PlaygroundLocale, slug: string) {
  return docsPage(locale, "guides/" + slug);
}

const chinesePlaygroundGuides: Record<string, string> = {
  "react-360-panorama-viewer": "/zh-cn/guides/react-360-panorama-viewer",
  "react-360-virtual-tour": "/zh-cn/guides/react-360-virtual-tour",
};

const GITHUB_REPO = "https://github.com/Eric-Chen1990/pano-view";
const NPM_PACKAGE = "https://www.npmjs.com/package/@ericchen1990/pano-view";
const AUTHOR_PROFILE = "https://github.com/Eric-Chen1990";

type UtmOptions = {
  campaign: string;
  content: string;
};

function withUtm(baseUrl: string, { campaign, content }: UtmOptions): string {
  const url = new URL(baseUrl);
  url.searchParams.set("utm_source", "playground");
  url.searchParams.set("utm_medium", "product");
  url.searchParams.set("utm_campaign", campaign);
  url.searchParams.set("utm_content", content);
  return url.toString();
}

export const PROJECT_LINKS = {
  github: GITHUB_REPO,
  npm: NPM_PACKAGE,
  author: AUTHOR_PROFILE,
  docs: {
    krpanoGuide: `${GITHUB_REPO}/blob/main/docs/krpano-migration.md`,
    krpanoGuideChinese: `${GITHUB_REPO}/blob/main/docs/krpano-migration.zh-CN.md`,
    videoGuide: `${GITHUB_REPO}/blob/main/docs/react-360-video.md`,
    videoGuideChinese: `${GITHUB_REPO}/blob/main/docs/react-360-video.zh-CN.md`,
  },
} as const;

export function legacyGuideDestination(locale: PlaygroundLocale, path: string) {
  const id = path.split("/").at(-1) as keyof typeof legacyGuides;
  const slug = legacyGuides[id];
  if (!slug) return path;
  const docs = docsGuide(locale, slug);
  if (docs) return docs;
  if (locale === "zh-CN") {
    if (chinesePlaygroundGuides[id]) return chinesePlaygroundGuides[id];
    if (id === "react-360-video-player") return PROJECT_LINKS.docs.videoGuideChinese;
    if (id === "krpano-tiles-in-react") return PROJECT_LINKS.docs.krpanoGuideChinese;
    return path;
  }
  return path.startsWith("/zh-cn/") ? path.replace("/zh-cn", "") : path;
}

export const HEADER_LINKS = {
  github: withUtm(GITHUB_REPO, { campaign: "site-header", content: "github" }),
  npm: withUtm(NPM_PACKAGE, { campaign: "site-header", content: "npm" }),
} as const;

export function headerDocsLink(locale: PlaygroundLocale) {
  const href = docsHome(locale);
  return href ? withUtm(href, { campaign: "site-header", content: "docs" }) : "";
}

export const FOOTER_LINKS = {
  author: withUtm(AUTHOR_PROFILE, { campaign: "site-footer", content: "author" }),
} as const;

export const AI_DOC_PATHS = {
  en: "/llms.txt",
  "zh-CN": "/llms.zh-CN.txt",
  full: "/llms-full.txt",
} as const;

export const LANDING_LINKS = {
  github: withUtm(GITHUB_REPO, { campaign: "landing-page", content: "github" }),
  npm: withUtm(NPM_PACKAGE, { campaign: "landing-page", content: "npm" }),
} as const;

export function landingDocsLink(locale: PlaygroundLocale) {
  const href = docsHome(locale);
  return href ? withUtm(href, { campaign: "landing-page", content: "docs" }) : "";
}

export function landingKrpanoGuide(locale: PlaygroundLocale) {
  return docsGuide(locale, "viewer/krpano-migration")
    || (locale === "zh-CN"
      ? withUtm(PROJECT_LINKS.docs.krpanoGuideChinese, { campaign: "landing-page", content: "krpano-guide-zh" })
      : legacyGuideDestination("en", "/guides/krpano-tiles-in-react"));
}

export function landingVideoGuide(locale: PlaygroundLocale) {
  return docsGuide(locale, "viewer/video-quick-start")
    || (locale === "zh-CN"
      ? withUtm(PROJECT_LINKS.docs.videoGuideChinese, { campaign: "landing-page", content: "video-guide-zh" })
      : legacyGuideDestination("en", "/guides/react-360-video-player"));
}
