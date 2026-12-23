import { demoGuides, topicEntries } from "../../../../shared/pano-site-links.mjs";
import { docsGuide, docsOrigin, legacyGuideDestination } from "../links";
import { translateMessage } from "../i18n/locale";
import { PAGE_META } from "../page-meta";
import { trackCta, trackDemoOpened } from "../analytics";
import type { PlaygroundLocale } from "../i18n/locale";
import { guidePages, guidesForLocale } from "../guides/content";

const topicLabels = {
  react: ["React and Next.js panorama viewer", "React 与 Next.js 全景查看器"],
  tiles: ["Panorama tiles and hotspots", "全景瓦片与热点"],
  tour: ["Virtual tour editor", "虚拟导览编辑器"],
  video: ["360° video player", "360° 视频播放"],
  converter: ["Converter tile output example", "Converter 瓦片输出示例"],
} as const;

export function DemoTopics({ locale, trackClicks = false }: { locale: PlaygroundLocale; trackClicks?: boolean }) {
  return <nav className="border-t border-line py-6" aria-label={locale === "en" ? "Try a feature" : "体验功能"}>
    <ul className="grid gap-2 pl-5 sm:grid-cols-2">
      {topicEntries.map(({ id, demo }) => <li key={id}>
        <a className="text-accent underline underline-offset-4" href={demo}
          onClick={trackClicks ? () => trackDemoOpened(demo.slice(1), id) : undefined}>
          {topicLabels[id][locale === "en" ? 0 : 1]}
        </a>
      </li>)}
    </ul>
  </nav>;
}

export function DemoDocsLink({ path, locale, trackClicks = false }: {
  path: keyof typeof demoGuides;
  locale: PlaygroundLocale;
  trackClicks?: boolean;
}) {
  const href = docsGuide(locale, demoGuides[path]) ||
    `https://github.com/Eric-Chen1990/pano-view/blob/main/README${locale === "en" ? "" : ".zh-CN"}.md`;
  const title = translateMessage(locale, PAGE_META[path].title).split(/ [|·] /)[0];
  return <a className="text-accent underline underline-offset-4" href={href}
    onClick={trackClicks ? () => trackCta("open_demo_documentation", href) : undefined}>
    {locale === "en" ? `Read the guide for ${title}` : `阅读「${title}」的接入指南`}
  </a>;
}

export function GuideLinks({ locale, paths, onOpen }: {
  locale: PlaygroundLocale;
  paths?: readonly string[];
  onOpen?: (path: string) => void;
}) {
  const guides = paths
    ? paths.map((path) => {
        const page = guidePages[path];
        const localizedPath = page.locale === "en" && locale === "zh-CN" ? page.alternate : undefined;
        return localizedPath ? [localizedPath, guidePages[localizedPath]] as const : [path, page] as const;
      })
    : guidesForLocale(locale);

  return (
    <section className="border-t border-line py-6" aria-label={locale === "en" ? "Integration guides" : "接入指南"}>
      <h2 className="m-0 text-xl font-semibold">{locale === "en" ? "Integration guides" : "接入指南"}</h2>
      <ul className="mt-3 grid gap-2 pl-5">
        {guides.map(([path, guide]) => (
          <li key={path}><a href={legacyGuideDestination(locale, path)} hrefLang={docsOrigin ? locale : guide.locale} lang={guide.locale} onClick={() => onOpen?.(legacyGuideDestination(locale, path))} className="text-accent underline underline-offset-4">{guide.title}</a></li>
        ))}
      </ul>
    </section>
  );
}
