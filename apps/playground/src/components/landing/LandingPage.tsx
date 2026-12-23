import { useEffect, useRef } from "react";
import { usePlaygroundLanguage } from "../../i18n/language";
import { PLAYGROUND_CATALOG_ID, playgroundNavSections } from "../../routes";
import { PAGE_META } from "../../page-meta";
import { trackCta, trackDemoOpened, trackInstallCopied } from "../../analytics";
import { installViewer, installViewerPeers } from "../../guides/examples";
import { DemoTopics, GuideLinks } from "../GuideLinks";
import { LandingIntro } from "../LandingIntro";
import { docsGuide, LANDING_LINKS, legacyGuideDestination } from "../../links";
import {
  cardClassName,
  monoLabelClassName,
  sectionHeadingTitleClassName,
  shellClassName,
} from "../../ui";
import { CodeSnippet } from "../CodeSnippet";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";

const featuredDemos = [
  {
    eyebrow: "1 · Load a panorama",
    title: "Start with one panorama source",
    description:
      "Compare cube tiles, single panoramas, and spherical tiles. Explore resource paths, previews, and loading.",
    href: "/basics",
    demo: "basics",
  },
  {
    eyebrow: "2 · Add interaction",
    title: "Control the view, then place hotspots",
    description:
      "Learn direct input, view navigation, rotation and gyro. Continue with the hotspot bench to add content.",
    href: "/controls",
    demo: "controls",
  },
  {
    eyebrow: "3 · Build a tour",
    title: "Connect scenes with static JSON",
    description:
      "See how project loading, navigation, hotspot actions and shared popup content work together.",
    href: "/project",
    demo: "project",
  },
] as const;

export function LandingPage() {
  const { locale, t } = usePlaygroundLanguage();
  const englishTiles = legacyGuideDestination("en", "/guides/krpano-tiles-in-react");
  const chineseTiles = docsGuide("zh-CN", "viewer/krpano-migration") || LANDING_LINKS.krpanoGuideChinese;
  const englishVideo = legacyGuideDestination("en", "/guides/react-360-video-player");
  const chineseVideo = docsGuide("zh-CN", "viewer/video-quick-start") || LANDING_LINKS.videoGuideChinese;
  const catalogRef = useRef<HTMLElement>(null);
  const catalogHash = `#${PLAYGROUND_CATALOG_ID}`;

  useEffect(() => {
    // A direct link can arrive before React mounts the fragment target.
    if (window.location.hash === catalogHash) {
      catalogRef.current?.focus({ preventScroll: true });
      catalogRef.current?.scrollIntoView();
    }
  }, [catalogHash]);

  return (
    <main className={shellClassName}>
      <SiteHeader />

      <LandingIntro t={t} onAction={trackCta} />
      <DemoTopics locale={locale} trackClicks />
      <div id="guides">
        <GuideLinks locale={locale} onOpen={(path) => trackCta("open_integration_guide", path)} />
      </div>

      <section
        aria-labelledby="featured-demos"
        className="border-t border-[#244047] py-10"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className={monoLabelClassName}>{t("Choose a starting point")}</p>
            <h2
              className={`${sectionHeadingTitleClassName} mt-2`}
              id="featured-demos"
            >{t("Follow the learning path.")}</h2>
          </div>
          <a
            className="font-mono text-xs tracking-[0.08em] text-[#75cbd3] uppercase"
            href={catalogHash}
            onClick={() => trackCta("browse_examples", catalogHash)}
          >{t("Browse all examples →")}</a>
        </div>
        <div className="mt-7 grid gap-4 lg:grid-cols-3">
          {featuredDemos.map((demo) => (
            <a
              className={
                cardClassName +
                " group flex min-h-60 flex-col p-6 no-underline transition hover:border-[#75cbd3] hover:bg-[#102b31]"
              }
              href={demo.href}
              key={demo.demo}
              onClick={() => trackDemoOpened(demo.demo)}
            >
              <span className={monoLabelClassName}>{t(demo.eyebrow)}</span>
              <h3 className="m-0 mt-5 text-2xl leading-tight font-bold text-[#f5fbfc]">
                {t(demo.title)}
              </h3>
              <p className="mb-0 mt-4 text-sm leading-6 text-[#9ab1b7]">
                {t(demo.description)}
              </p>
              <span className="mt-auto pt-6 font-mono text-xs tracking-[0.08em] text-[#75cbd3] uppercase">{t("Open demo →")}</span>
            </a>
          ))}
        </div>
      </section>

      <section
        id={PLAYGROUND_CATALOG_ID}
        aria-labelledby="catalog-title"
        className="border-t border-line py-10"
        ref={catalogRef}
        tabIndex={-1}
      >
        <p className={monoLabelClassName}>{t("Examples by learning task")}</p>
        <h2 id="catalog-title" className={`${sectionHeadingTitleClassName} mt-2`}>{t("Choose a focused topic or a complete integration.")}</h2>
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {playgroundNavSections().map((section) => (
            <section key={section.id} className={cardClassName + " p-5"}>
              <h3 className="mt-0 text-lg font-bold text-accent">
                {t(section.label)}
              </h3>
              <ul className="m-0 list-none space-y-5 p-0">
                {section.routes.map((route) => (
                  <li key={route.path}>
                    <a
                      href={route.path}
                      className="font-semibold underline decoration-line-3 underline-offset-4 hover:text-accent"
                      onClick={() => trackDemoOpened(route.path.slice(1))}
                    >
                      {t(route.navLabel)} →
                    </a>
                    <p className="mb-0 mt-2 text-xs leading-6 text-muted-2">
                      {t(PAGE_META[route.path].description)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>

      <section
        className="grid grid-cols-1 gap-6 border-t border-[#244047] py-10 lg:grid-cols-[0.8fr_1.2fr]"
        id="krpano"
      >
        <div>
          <p className={monoLabelClassName}>{t("Moving from krpano")}</p>
          <h2 className={`${sectionHeadingTitleClassName} mt-2`}>{t("Reuse the tile pyramid. Own the experience.")}</h2>
        </div>
        <div className={cardClassName + " p-6"}>
          <p className="m-0 text-base leading-7 text-[#c2d7da]">
            {t("Copy the existing krpano")} <code>&lt;cube&gt;</code>{" "}
            {t("URL and multires values into")} <code>urlTemplate</code>{" "}
            {t("and")} <code>multires</code>{t(", then pass")} <code>&lt;preview url&gt;</code>{" "}
            {t("to")} <code>previewUrl</code>
            {t(". Pano View supports this tile output format, but is not a krpano plugin, wrapper, or affiliated project.")}
          </p>
          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-3 text-sm">
            <a
              className="text-[#75cbd3]"
              href={englishTiles} hrefLang="en"
              onClick={() =>
                trackCta("open_integration_guide", englishTiles)
              }
            >{t("Read the English migration guide →")}</a>
            <a
              className="text-[#75cbd3]"
              href={chineseTiles} hrefLang="zh-CN"
              onClick={() =>
                trackCta(
                  "read_krpano_guide_zh",
                  chineseTiles,
                )
              }
            >
              阅读中文迁移指南 →
            </a>
          </div>
        </div>
      </section>

      <section className="border-t border-[#244047] py-10" id="install">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className={monoLabelClassName}>{t("Start in minutes")}</p>
            <h2 className={`${sectionHeadingTitleClassName} mt-2`}>{t("Install the package. Keep the canvas yours.")}</h2>
            <p className="mt-5 max-w-[34rem] text-sm leading-7 text-[#9ab1b7]">{t("Install the package in your React application, then use the compatible peer dependencies already chosen by your app. Read the package README before upgrading peer versions.")}</p>
          </div>
          <div className="grid gap-4">
            <CodeSnippet
              blurb={t("Add the package to an existing React application.")}
              code={installViewer}
              label={t("Install Pano View")}
              language="bash"
              onCopy={() => trackInstallCopied("pnpm")}
            />
            <CodeSnippet
              blurb={t("Install these only when your app does not already provide the required peer dependencies.")}
              code={installViewerPeers}
              label={t("Peer dependencies")}
              language="bash"
              onCopy={() => trackInstallCopied("pnpm-peer-dependencies")}
            />
          </div>
        </div>
      </section>

      <section
        aria-labelledby="documentation-links"
        className="border-t border-[#244047] py-10"
      >
        <p className={monoLabelClassName}>{t("Documentation")}</p>
        <h2
          className={`${sectionHeadingTitleClassName} mt-2`}
          id="documentation-links"
        >{t("Keep exploring in the format you need.")}</h2>
        <div className="mt-7 flex flex-wrap gap-x-6 gap-y-4 text-sm">
          <a
            href={LANDING_LINKS.github}
            onClick={() => trackCta("open_github", LANDING_LINKS.github)}
          >{t("GitHub repository →")}</a>
          <a
            href={LANDING_LINKS.npm}
            onClick={() => trackCta("open_npm", LANDING_LINKS.npm)}
          >{t("npm package →")}</a>
          <a
            href={englishVideo} hrefLang="en"
            onClick={() =>
              trackCta("open_integration_guide", englishVideo)
            }
          >{t("English 360 video guide →")}</a>
          <a
            href={chineseVideo} hrefLang="zh-CN"
            onClick={() =>
              trackCta("read_video_guide_zh", chineseVideo)
            }
          >
            中文 360 视频指南 →
          </a>
        </div>
      </section>

      <SiteFooter label="@ericchen1990/pano-view · React panorama components" />
    </main>
  );
}
