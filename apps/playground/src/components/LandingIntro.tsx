import type { Translate } from "../i18n/locale";
import { homeDescription, homeTitle } from "../public-content";
import { cardClassName, landingHeroTitleClassName } from "../ui";

const heroAsset = "/fixtures/site/v1/home-hero";
const heroSrcSet = [480, 768, 1024, 1160].map((width) => `${heroAsset}-${width}.webp ${width}w`).join(", ");
// Match the capped page shell, the desktop grid column, and the figure padding.
const heroSizes = "(min-width: 1600px) 658px, (min-width: 64rem) calc(45vw - 62px), (min-width: 760px) calc(100vw - 66px), calc(100vw - 50px)";

export function LandingIntro({ t, onAction }: {
  t: Translate;
  onAction?: (action: string, href: string) => void;
}) {
  return (
    <section className="grid items-center gap-10 py-[clamp(3.5rem,9vw,8rem)] lg:grid-cols-[minmax(0,1.1fr)_minmax(20rem,0.9fr)]">
      <div>
        <h1 className={landingHeroTitleClassName}>{t(homeTitle)}</h1>
        <p className="mt-7 max-w-[41rem] text-[1.05rem] leading-8 text-[#9ab1b7]">{t(homeDescription)}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            className="inline-flex min-h-11 items-center justify-center border border-brand bg-brand px-4 text-sm font-semibold text-white no-underline transition hover:border-[#ef855e] hover:bg-[#ef855e]"
            href="/basics"
            onClick={() => onAction?.("explore_interactive_demos", "/basics")}
          >{t("Start with panorama basics")}</a>
          <a
            className="inline-flex min-h-11 items-center justify-center border border-line-3 px-4 text-sm font-semibold text-ink-strong no-underline transition hover:border-accent hover:bg-[#102b31]"
            href="#install"
            onClick={() => onAction?.("install_package", "#install")}
          >{t("Install package")}</a>
          <a className="self-center text-sm text-accent underline underline-offset-4" href="#guides">{t("Integration guides")}</a>
        </div>
      </div>
      <figure className={cardClassName + " relative m-0 overflow-hidden p-3"}>
        <img
          alt={t("Panorama preview from the Pano View playground")}
          className="aspect-[1.45/1] w-full object-cover opacity-90"
          fetchPriority="high"
          height={800}
          sizes={heroSizes}
          src={`${heroAsset}-768.webp`}
          srcSet={heroSrcSet}
          width={1160}
        />
        <figcaption className="absolute right-7 bottom-7 max-w-[16rem] border border-[#3e6c73] bg-[#071316]/90 px-4 py-3 font-mono text-[0.68rem] tracking-[0.06em] text-[#dcecef] uppercase">{t("One React-owned scene. Your controls, your UI, your data.")}</figcaption>
      </figure>
    </section>
  );
}
