import { demoGuides } from "../../../shared/pano-site-links.mjs";
import { DemoDocsLink } from "./components/GuideLinks";
import { captureEntrySource, filterAnalytics } from "./analytics";
import { usePlaygroundLanguage } from "./i18n/language";
import { getPlaygroundHomeLocale, getPlaygroundHomePath } from "./i18n/locale";
import { getHomePageMeta, PAGE_META, SITE_URL } from "./page-meta";
import { SiteHeader } from "./components/SiteHeader";
import { shellClassName } from "./ui";
import { Suspense, useEffect } from "react";
import { Analytics } from "@vercel/analytics/react";
import { matchPlaygroundRoute } from "./routes";

export function App() {
  const pathname = window.location.pathname;
  const { locale, t } = usePlaygroundLanguage();
  const { Component, path } = matchPlaygroundRoute(pathname);

  useEffect(() => {
    document.documentElement.lang = locale;
    const isHome = getPlaygroundHomeLocale(pathname) !== undefined;
    const { title, description } = isHome ? getHomePageMeta(t) : {
      title: t(PAGE_META[path].title),
      description: t(PAGE_META[path].description),
    };
    if (isHome) {
      const canonical = SITE_URL + getPlaygroundHomePath(locale);
      document.querySelector('link[rel="canonical"]')?.setAttribute("href", canonical);
      document.querySelector('meta[property="og:url"]')?.setAttribute("content", canonical);
      document.querySelector('meta[property="og:title"]')?.setAttribute("content", title);
      document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
      document.querySelector('meta[name="twitter:title"]')?.setAttribute("content", title);
      document.querySelector('meta[name="twitter:description"]')?.setAttribute("content", description);
    }
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
  }, [locale, path, pathname, t]);

  useEffect(() => {
    captureEntrySource();
  }, []);

  return (
    <>
      <Suspense fallback={(
        <main className={shellClassName}>
          <SiteHeader />
          <p role="status">{t("Loading…")}</p>
        </main>
      )}>
        <Component />
      </Suspense>
      {Object.hasOwn(demoGuides, path) && <nav className={`${shellClassName} py-4`} aria-label={locale === "en" ? "Documentation" : "文档"}>
        <DemoDocsLink locale={locale} path={path as keyof typeof demoGuides} trackClicks />
      </nav>}
      {pathname !== "/editor" ? <Analytics beforeSend={filterAnalytics} /> : null}
    </>
  );
}
