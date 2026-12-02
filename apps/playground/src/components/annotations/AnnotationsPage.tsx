import { useState } from "react";
import {
  PANO_OVERLAY_ALIGNS, PanoAnnotations, PanoOverlay, PanoViewer, Tile, usePanoViewer,
  type PanoAnnotationsProps, type PanoOverlayAlign,
} from "@ericchen1990/pano-view";
import { cubeTileJsx, cubeTileProps, INITIAL_VIEW } from "../../constants";
import { usePlaygroundLanguage } from "../../i18n/language";
import { controlInputClassName, controlLabelClassName, pageControlsClassName, playgroundViewerHeightClassName, viewerChromeButtonClassName } from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePage } from "../ExamplePage";

const source = cubeTileProps();
function snippet(anchor: PanoAnnotationsProps["anchor"], appearance: PanoAnnotationsProps["appearance"]) {
  return `import { PanoAnnotations, PanoOverlay, PanoViewer, Tile } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function ClassroomPanorama() {
  return (
    <PanoViewer style={{ height: 480 }} initialView={${JSON.stringify(INITIAL_VIEW)}}>
${cubeTileJsx(source)}
      <PanoOverlay>
        <PanoAnnotations
          anchor={${JSON.stringify(anchor)}}
          appearance={${JSON.stringify(appearance)}}
        />
      </PanoOverlay>
    </PanoViewer>
  );
}`;
}

export function AnnotationsPage() {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const [align, setAlign] = useState<PanoOverlayAlign>("top-left");
  const [appearance, setAppearance] = useState<NonNullable<PanoAnnotationsProps["appearance"]>>({ theme: "dark" });
  const anchor = { align };
  const fullscreenPosition = align.startsWith("bottom") ? "top-3" : "bottom-3";
  const selectClassName = `${controlInputClassName} focus-visible:ring-2 focus-visible:ring-brand`;

  return (
    <ExamplePage
      title={t("Panorama annotations")}
      description={t("Draw or add text directly to the panorama. Choose Text, then click the scene to type. Switch back to Browse to look around with your marks still in place.")}
    >
      <div className={pageControlsClassName}>
        <label className={controlLabelClassName}>
          {t("Toolbar position")}
          <select className={selectClassName} value={align} onChange={(event) => setAlign(event.currentTarget.value as PanoOverlayAlign)}>
            {PANO_OVERLAY_ALIGNS.map((value) => <option key={value} value={value}>{t(value)}</option>)}
          </select>
        </label>
        <label className={controlLabelClassName}>
          {t("Toolbar theme")}
          <select className={selectClassName} value={appearance.theme} onChange={(event) => setAppearance({ theme: event.currentTarget.value === "light" ? "light" : "dark" })}>
            <option value="dark">{t("Dark theme")}</option>
            <option value="light">{t("Light theme")}</option>
          </select>
        </label>
      </div>
      <PanoViewer
        ref={viewer.ref}
        aria-label={t("Panorama annotations")}
        className={playgroundViewerHeightClassName}
        initialView={INITIAL_VIEW}
      >
        <Tile {...source} />
        <PanoOverlay>
          <PanoAnnotations anchor={anchor} appearance={appearance} />
          <button
            type="button"
            className={`pointer-events-auto absolute right-3 ${fullscreenPosition} ${viewerChromeButtonClassName}`}
            onClick={() => void viewer.toggleFullscreen()}
          >{t("Fullscreen")}</button>
        </PanoOverlay>
      </PanoViewer>
      <ExampleCode react={{
        label: t("Add annotations to a panorama"),
        blurb: t("Mount the toolbar inside the viewer overlay. Marks stay with the current viewer session."),
        code: snippet(anchor, appearance),
      }} />
    </ExamplePage>
  );
}
