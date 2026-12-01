import { usePlaygroundLanguage } from "../../i18n/language";
import { PlanarTileViewer } from "@ericchen1990/pano-view";
import { useState } from "react";
import {
  checkboxLabelClassName,
  controlInputClassName,
  controlLabelClassName,
  pageControlsClassName,
  pageSectionClassName,
  playgroundViewerHeight,
  shellClassName,
} from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";

const manifestUrl = "/fixtures/planar-image/tower-of-babel/v1/manifest.json";
const artworkSource = "https://commons.wikimedia.org/wiki/File:Pieter_Bruegel_the_Elder_-_The_Tower_of_Babel_(Vienna)_-_Google_Art_Project.jpg";
const maxScaleOptions = [2, 3, 4, 8, 16, 32, 64];
const noEdgeBounce = { bounce: false };

export function PlanarTilePage() {
  const { locale, t } = usePlaygroundLanguage();
  const alt = t("The Tower of Babel by Pieter Bruegel the Elder");
  const [minScale, setMinScale] = useState<number>();
  const [maxScale, setMaxScale] = useState<number>();
  const [autoMaxScale, setAutoMaxScale] = useState<number>();
  const [bounce, setBounce] = useState(true);
  const [showMinimap, setShowMinimap] = useState(false);
  const autoLabel = autoMaxScale === undefined ? t("Automatic") : t("Automatic ({scale}×)", {
    scale: autoMaxScale.toLocaleString(locale, { maximumFractionDigits: 2 }),
  });
  const options = [
    minScale === undefined ? "" : `      minScale={${minScale}}\n`,
    maxScale === undefined ? "" : `      maxScale={${maxScale}}\n`,
    bounce ? "" : "      dragMotion={{ bounce: false }}\n",
    showMinimap ? "      showMinimap\n" : "",
  ].join("");
  const snippet = `import { PlanarTileViewer } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function FlatImage() {
  return (
    <PlanarTileViewer
      manifestUrl="${manifestUrl}"
      alt="${alt}"
${options}      style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}
    />
  );
}`;

  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section className={`${pageSectionClassName} mt-8`} aria-labelledby="planar-tile-title">
        <ExamplePageHeading
          id="planar-tile-title"
          title={t("Tiled flat image")}
          description={t("Drag to pan. Use the scroll wheel or pinch to zoom.")}
        />
        <div className={pageControlsClassName}>
          <label className={controlLabelClassName}>{t("Minimum zoom")}<select
              className={controlInputClassName}
              value={minScale ?? ""}
              onChange={(event) => setMinScale(event.target.value ? Number(event.target.value) : undefined)}
            >
              <option value="">{t("Fit image (1×)")}</option>
              <option value={1.25}>1.25×</option>
              <option value={1.5}>1.5×</option>
            </select>
          </label>
          <label className={controlLabelClassName}>{t("Maximum zoom")}<select
              className={controlInputClassName}
              value={maxScale ?? ""}
              onChange={(event) => setMaxScale(event.target.value ? Number(event.target.value) : undefined)}
            >
              <option value="">{autoLabel}</option>
              {maxScaleOptions.map((scale) => <option key={scale} value={scale}>{scale}×</option>)}
            </select>
          </label>
          <label className={checkboxLabelClassName}>
            <input type="checkbox" checked={bounce} onChange={(event) => setBounce(event.target.checked)} />{t("Edge bounce")}</label>
          <label className={checkboxLabelClassName}>
            <input type="checkbox" checked={showMinimap} onChange={(event) => setShowMinimap(event.target.checked)} />{t("Minimap")}</label>
        </div>
        <figure>
          <PlanarTileViewer
            manifestUrl={manifestUrl}
            alt={alt}
            minScale={minScale}
            maxScale={maxScale}
            onAutoMaxScaleChange={setAutoMaxScale}
            dragMotion={bounce ? undefined : noEdgeBounce}
            showMinimap={showMinimap}
            className="rounded-xl"
            style={{ height: playgroundViewerHeight }}
          />
          <figcaption className="mt-3 text-sm text-muted">
            {t("The Tower of Babel (1563) by Pieter Bruegel the Elder. Kunsthistorisches Museum, Vienna.")}{" "}
            <a className="text-accent underline" href={artworkSource}>
              {t("Wikimedia Commons (Public Domain Mark 1.0)")}
            </a>
          </figcaption>
        </figure>
        <div className="mt-6">
          <ExampleCode
            json={{ format: "manifest", files: [{ label: "manifest.json", blurb: t("Use this converter manifest URL as PlanarTileViewer’s manifestUrl."), url: manifestUrl }] }}
            react={{
              label: "React",
              blurb: t("Point the viewer at the generated manifest."),
              code: snippet,
            }}
          />
        </div>
      </section>
      <SiteFooter label={t("Pano View Playground by")} />
    </main>
  );
}
