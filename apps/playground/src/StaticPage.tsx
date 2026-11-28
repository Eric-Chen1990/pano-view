import { GuideLinks } from "./components/GuideLinks";
import { LandingIntro } from "./components/LandingIntro";
import { PageHeading } from "./components/PageHeading";
import { installViewer, installViewerPeers } from "./guides/examples";
import { translateMessage, type PlaygroundLocale, type Translate } from "./i18n/locale";
import { AI_DOC_PATHS } from "./links";
import { PAGE_META } from "./page-meta";
import { chineseHome, demoContent } from "./public-content";
import { pageSectionClassName, shellClassName } from "./ui";

export function HomeFallback({ locale }: { locale: PlaygroundLocale }) {
  const t: Translate = (text, values) => translateMessage(locale, text, values);
  const en = locale === "en";
  return (
    <main className={shellClassName}>
      <nav className="flex items-center justify-between border-b border-line pb-4">
        <a href={en ? "/" : chineseHome} className="font-semibold">Pano View</a>
        <a href={en ? chineseHome : "/"} lang={en ? "zh-CN" : "en"} hrefLang={en ? "zh-CN" : "en"} className="text-accent">{en ? "简体中文" : "English"}</a>
      </nav>
      <LandingIntro t={t} />
      <div id="guides"><GuideLinks locale={locale} /></div>
      <section id="install" className="border-t border-line py-6">
        <h2 className="text-xl font-semibold">{t("Install package")}</h2>
        <pre className="overflow-x-auto"><code>{installViewer}</code></pre>
        <p>{t("Peer dependencies")}</p>
        <pre className="overflow-x-auto"><code>{installViewerPeers}</code></pre>
      </section>
      <nav aria-label={en ? "Playground examples" : "Playground 示例"} className="border-t border-line py-6">
        <ul className="grid gap-x-6 gap-y-2 pl-5 sm:grid-cols-2">
          {Object.entries(PAGE_META).filter(([path]) => path !== "/").map(([path, page]) => (
            <li key={path}><a className="text-accent" href={path}>{t(page.title)}</a></li>
          ))}
        </ul>
      </nav>
      <a className="text-accent" href={AI_DOC_PATHS[locale]}>{t("AI documentation")}</a>
    </main>
  );
}

export function DemoFallback({ path }: { path: keyof typeof demoContent }) {
  const demo = demoContent[path];
  return (
    <main className={shellClassName}>
      <a className="font-semibold text-accent" href="/">Pano View</a>
      <section className={`${pageSectionClassName} mt-8`}>
        <PageHeading id="demo-title" eyebrow="Playground" title={demo.title} description={demo.description} />
      </section>
      <GuideLinks locale="en" paths={demo.guides} />
    </main>
  );
}

export function NotFoundPage() {
  return (
    <main className={shellClassName}>
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p>Find an integration guide or open the Playground from the Pano View home page.</p>
      <a className="text-accent underline" href="/">Pano View home</a>
    </main>
  );
}
