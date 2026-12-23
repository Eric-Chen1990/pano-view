import { data } from "react-router";
import type { Route } from "./+types/docs";
import pages from "../../.generated/pages.json";
import { PageMetadata } from "../seo";
import { Home } from "../home";
import { Article, NotFound, Sections } from "../site";
import { isLanguage, isSection, localPath, copy, type Section, type ArticlePage } from "../model";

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

export default function Docs({ loaderData }: Route.ComponentProps) {
  const { language, kind } = loaderData;
  if (kind === "missing") return <NotFound language={language} />;
  if (kind === "home") return <Home language={language} />;
  if (kind === "section") return <>
    <PageMetadata language={language} slug={loaderData.section} title={copy[language].sections[loaderData.section]}
      description={copy[language].sectionDescriptions[loaderData.section]} />
    <Sections language={language} section={loaderData.section} />
  </>;
  const { page } = loaderData;
  return <>
    <PageMetadata language={language} slug={page.slug} title={page.title}
      description={page.description} section={page.slug.split("/")[0] as Section} />
    <Article language={language} page={page} />
  </>;
}
