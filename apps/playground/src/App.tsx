import { captureEntrySource } from "./analytics";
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
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    if (isHome) {
      const canonical = new URL(getPlaygroundHomePath(locale), SITE_URL).href;
      document.querySelector('link[rel="canonical"]')?.setAttribute("href", canonical);
    }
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
      {pathname !== "/editor" ? <Analytics /> : null}
    </>
  );
}
