import { data } from "react-router";
import type { Route } from "./+types/docs";
import pages from "../../.generated/pages.json";
import { Home } from "../home";
import { Article, NotFound, Sections } from "../site";
import { isLanguage, isSection, localPath, otherLanguage, settings, type ArticlePage } from "../model";

export function loader({ params }: Route.LoaderArgs) {
  const language = isLanguage(params.language) ? params.language : "en";
  const slug = (params["*"] ?? "").replace(/\/$/, "");
  if (!isLanguage(params.language)) return data({ language, kind: "missing" } as const, { status: 404 });
  if (!slug) return { language, kind: "home" } as const;
  if (isSection(slug)) return { language, kind: "section", section: slug } as const;
  const page: ArticlePage | undefined = (pages as Record<string, ArticlePage>)[localPath(language, slug)];
  if (!page) return data({ language, kind: "missing" } as const, { status: 404 });
  return { language, kind: "article", page } as const;
}

export function meta({ data: result }: Route.MetaArgs) {
  if (!result || result.kind !== "article") return [];
  return [
    { title: `${result.page.title} | Pano View Docs` },
    { name: "description", content: result.page.description },
  ];
}

export default function Docs({ loaderData }: Route.ComponentProps) {
  const { language, kind } = loaderData;
  if (kind === "missing") return <NotFound language={language} />;
  if (kind === "home") return <Home language={language} />;
  if (kind === "section") return <Sections language={language} section={loaderData.section} />;
  const { page } = loaderData;
  const alternate = otherLanguage(language);
  return <>
    {settings.origin && <>
      <link rel="canonical" href={settings.origin + localPath(language, page.slug)} />
      <link rel="alternate" hrefLang={alternate === "zh-cn" ? "zh-CN" : "en"} href={settings.origin + localPath(alternate, page.slug)} />
    </>}
    <Article language={language} page={page} />
  </>;
}
