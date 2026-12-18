import { usePlaygroundLanguage } from "../../i18n/language";
import { PanoViewer, Sphere, usePanoViewer, type PanoViewerProps } from "@ericchen1990/pano-view";
import { useEffect, useMemo, useState } from "react";
import { cn } from "../../cn";
import {
  controlLabelClassName,
  pageControlsClassName,
  pageSectionClassName,
  playgroundViewerHeight,
  segmentedButtonClassName,
  shellClassName,
} from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";

const partialCoverage = { fullWidth: 1280, fullHeight: 640, width: 640, height: 320, x: 160, y: 80 };
const stereoCoverage = { fullWidth: 640, fullHeight: 320, width: 320, height: 320, x: 160, y: 0 };

function drawImage(stereo: boolean): string {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 320;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const paint = (x: number, width: number, color: string, label: string) => {
    context.fillStyle = color;
    context.fillRect(x, 0, width, 320);
    context.strokeStyle = "#e8fff8";
    context.lineWidth = 2;
    for (let column = 1; column < 8; column += 1) {
      context.beginPath();
      context.moveTo(x + (width * column) / 8, 0);
      context.lineTo(x + (width * column) / 8, 320);
      context.stroke();
    }
    context.fillStyle = "#ffb020";
    context.fillRect(x + width / 2 - 18, 142, 36, 36);
    context.fillStyle = "#102027";
    context.font = "24px sans-serif";
    context.fillText(label, x + width / 2 - 8, 168);
  };
  if (stereo) {
    paint(0, 320, "#1b4d4a", "L");
    paint(320, 320, "#24345c", "R");
  } else {
    paint(0, 640, "#1b4d4a", "D");
  }
  return canvas.toDataURL("image/png");
}

const projections = ["perspective", "architectural", "fisheye"] as const;

export function ProjectionPage() {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const [source, setSource] = useState<"partial" | "stereo">("partial");
  const [projection, setProjection] = useState<(typeof projections)[number]>("perspective");
  const [strength, setStrength] = useState(1);
  const [containCoverage, setContainCoverage] = useState(true);
  const [renderer, setRenderer] = useState<"auto" | "webgl">("auto");
  const [backend, setBackend] = useState("…");
  const image = useMemo(() => drawImage(source === "stereo"), [source]);
  const coverage = source === "stereo" ? stereoCoverage : partialCoverage;
  const stereo = source === "stereo" ? { packing: "sbs" as const, firstEye: "left" as const } : undefined;
  useEffect(() => {
    const timer = window.setInterval(() => {
      setBackend(viewer.getRendererBackend() ?? t("starting"));
    }, 400);
    return () => window.clearInterval(timer);
  }, [t, viewer]);

  const viewerProps: Pick<PanoViewerProps, "viewProjection" | "architectural" | "fisheye" | "containCoverage"> = {
    viewProjection: projection,
    architectural: projection === "architectural" ? strength : 0,
    fisheye: projection === "fisheye" ? strength : 0,
    containCoverage,
  };
  const code = `import { PanoViewer, Sphere } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

const coverage = ${JSON.stringify(coverage)};

export function CroppedPanorama() {
  return (
    <PanoViewer
      viewProjection="${projection}"
      architectural={${viewerProps.architectural}}
      fisheye={${viewerProps.fisheye}}
      containCoverage={${containCoverage}}
      style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}
    >
      <Sphere
        src="/panorama.png"
        previewUrl="/preview.png"
        coverage={coverage}${stereo ? `
        stereo={{ packing: "sbs", firstEye: "left" }}` : ""}
      />
    </PanoViewer>
  );
}`;
  const viewerJson = {
    schemaVersion: 1,
    type: "partialSphereTile",
    previewUrl: "preview.webp",
    urlTemplate: "tiles/%l/%h_%v.webp",
    indexBase: 1,
    multires: { tileSize: 512, levels: [{ width: coverage.width, height: coverage.height }] },
    coverage,
  };

  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section aria-labelledby="projection-title" className={cn(pageSectionClassName, "mt-8")}>
        <ExamplePageHeading
          id="projection-title"
          title={t("Image and projection")}
          description={t("A cropped equirectangular image keeps its place on the sphere. Architectural view holds vertical lines upright, and fisheye changes only the camera projection.")}
        />
          <div className={controlLabelClassName}>
            {t("Renderer")}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Renderer")}>
              {(["auto", "webgl"] as const).map((value) => (
                <button key={value} type="button" className={segmentedButtonClassName} aria-pressed={renderer === value} onClick={() => setRenderer(value)}>
                  {value === "auto" ? `Auto (${backend})` : "WebGL"}
                </button>
              ))}
            </div>
          </div>
        <div className={pageControlsClassName}>
          <div className={controlLabelClassName}>
            {t("Source")}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Source")}>
              {(["partial", "stereo"] as const).map((value) => (
                <button key={value} type="button" className={segmentedButtonClassName} aria-pressed={source === value} onClick={() => setSource(value)}>
                  {t(value === "partial" ? "Partial panorama" : "Stereo 180")}
                </button>
              ))}
            </div>
          </div>
          <div className={controlLabelClassName}>
            {t("Projection")}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Projection")}>
              {projections.map((value) => (
                <button key={value} type="button" className={segmentedButtonClassName} aria-pressed={projection === value} onClick={() => setProjection(value)}>
                  {t(value === "perspective" ? "Perspective" : value === "architectural" ? "Architectural" : "Fisheye")}
                </button>
              ))}
            </div>
          </div>
          <label className={controlLabelClassName}>
            {t("Strength")}
            <input type="range" min={0} max={1} step={0.05} value={strength} onChange={(event) => setStrength(event.currentTarget.valueAsNumber)} />
          </label>
          <label className={controlLabelClassName}>
            <input type="checkbox" checked={containCoverage} onChange={(event) => setContainCoverage(event.currentTarget.checked)} />
            {t("Contain cropped view")}
          </label>
        </div>
        <PanoViewer
          ref={viewer.ref}
          renderer={renderer}
          aria-label={t("Image and projection demo")}
          style={{ height: playgroundViewerHeight, background: "#10181c" }}
          {...viewerProps}
        >
          <Sphere src={image} previewUrl={image} coverage={coverage} stereo={stereo} />
        </PanoViewer>
        <ExampleCode
          json={{
            format: "viewer",
            files: [{
              label: "viewer.json",
              blurb: t("A cropped sphere uses partialSphereTile. Older viewers reject that type instead of stretching the crop across the whole sphere."),
              value: viewerJson,
            }],
          }}
          react={{
            label: t("Sphere: cropped panorama"),
            blurb: t("Replace the data URL with your image. GPano JPEG files can set gpano=\"jpeg\" instead of passing coverage."),
            code,
          }}
        />
      </section>
      <SiteFooter label="@ericchen1990/pano-view · Image and projection" />
    </main>
  );
}
