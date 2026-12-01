import { PanoAnnotations, PanoOverlay, PanoViewer, Tile, usePanoViewer } from "@ericchen1990/pano-view";
import { cubeTileJsx, cubeTileProps, INITIAL_VIEW } from "../../constants";
import { usePlaygroundLanguage } from "../../i18n/language";
import { playgroundViewerHeightClassName, viewerChromeButtonClassName } from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePage } from "../ExamplePage";

const source = cubeTileProps();
const snippet = `import { PanoAnnotations, PanoOverlay, PanoViewer, Tile } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function ClassroomPanorama() {
  return (
    <PanoViewer style={{ height: 480 }} initialView={${JSON.stringify(INITIAL_VIEW)}}>
${cubeTileJsx(source)}
      <PanoOverlay>
        <PanoAnnotations />
      </PanoOverlay>
    </PanoViewer>
  );
}`;

export function AnnotationsPage() {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();

  return (
    <ExamplePage
      title={t("Panorama annotations")}
      description={t("Draw directly on the panorama while teaching. Switch back to Browse to look around with your marks still in place.")}
    >
      <PanoViewer
        ref={viewer.ref}
        aria-label={t("Panorama annotations")}
        className={playgroundViewerHeightClassName}
        initialView={INITIAL_VIEW}
      >
        <Tile {...source} />
        <PanoOverlay>
          <PanoAnnotations />
          <button
            type="button"
            className={`pointer-events-auto absolute right-3 bottom-3 ${viewerChromeButtonClassName}`}
            onClick={() => void viewer.toggleFullscreen()}
          >{t("Fullscreen")}</button>
        </PanoOverlay>
      </PanoViewer>
      <ExampleCode react={{
        label: t("Add annotations to a panorama"),
        blurb: t("Mount the toolbar inside the viewer overlay. Marks stay with the current viewer session."),
        code: snippet,
      }} />
    </ExamplePage>
  );
}
