import { rememberPlaygroundLocale } from "./i18n/locale-preference";
import { captureEntrySource } from "./analytics";
import { chineseHome } from "./public-content";
import { usePlaygroundLanguage } from "./i18n/language";
import { PAGE_META } from "./page-meta";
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
    if (pathname === "/" || pathname === chineseHome) return;
    document.title = t(PAGE_META[path].title);
    document.querySelector('meta[name="description"]')?.setAttribute("content", t(PAGE_META[path].description));
  }, [locale, path, pathname, t]);

  useEffect(() => {
    captureEntrySource();
    if (pathname === "/" || pathname === chineseHome) rememberPlaygroundLocale(locale);
  }, [locale, pathname]);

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
