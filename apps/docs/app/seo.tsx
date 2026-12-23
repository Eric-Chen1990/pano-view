import { copy, localPath, settings, type Language, type Section } from "./model";

export function PageMetadata({ language, slug = "", title, description, section }: {
  language: Language;
  slug?: string;
  title: string;
  description: string;
  section?: Section;
}) {
  const origin = settings.published ? settings.origin : "";
  const canonical = origin ? origin + localPath(language, slug) : "";
  const breadcrumbs = section && canonical ? {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: copy[language].sections[section], item: origin + localPath(language, section) },
      { "@type": "ListItem", position: 2, name: title, item: canonical },
    ],
  } : undefined;
  const pageTitle = slug ? `${title} | ${copy[language].home}` : title;

  return <>
    <title>{pageTitle}</title>
    <meta name="description" content={description} />
    <meta property="og:type" content={section ? "article" : "website"} />
    <meta property="og:site_name" content="Pano View" />
    <meta property="og:title" content={pageTitle} />
    <meta property="og:description" content={description} />
    <meta property="og:locale" content={language === "en" ? "en_US" : "zh_CN"} />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content={pageTitle} />
    <meta name="twitter:description" content={description} />
    {canonical ? <>
      <meta property="og:url" content={canonical} />
      <link rel="canonical" href={canonical} />
      <link rel="alternate" hrefLang="en" href={origin + localPath("en", slug)} />
      <link rel="alternate" hrefLang="zh-CN" href={origin + localPath("zh-cn", slug)} />
    </> : <meta name="robots" content="noindex" />}
    {breadcrumbs && <script type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs).replace(/</g, "\\u003c") }} />}
  </>;
}
