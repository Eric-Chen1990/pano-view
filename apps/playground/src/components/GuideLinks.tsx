import type { PlaygroundLocale } from "../i18n/locale";
import { guidePages, guidesForLocale } from "../guides/content";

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
          <li key={path}><a href={path} hrefLang={guide.locale} lang={guide.locale} onClick={() => onOpen?.(path)} className="text-accent underline underline-offset-4">{guide.title}</a></li>
        ))}
      </ul>
    </section>
  );
}
