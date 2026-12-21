import { usePlaygroundLanguage } from "../../i18n/language";
import {
  PanoViewer,
  Sphere,
  usePanoViewer,
  type PanoViewerProps,
  type PanoViewerState,
  type UsePanoViewerResult,
} from "@ericchen1990/pano-view";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../cn";
import {
  controlLabelClassName,
  pageControlsClassName,
  pageSectionClassName,
  panelLabelClassName,
  playgroundViewerHeight,
  segmentedButtonClassName,
  shellClassName,
} from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";

const previewPartialCoverage = { fullWidth: 1280, fullHeight: 640, width: 640, height: 320, x: 160, y: 80 };
const previewStereoCoverage = { fullWidth: 640, fullHeight: 320, width: 320, height: 320, x: 160, y: 0 };
const previewSize = { width: 640, height: 320 };
const detailSize = {
  partial: { width: 2048, height: 1024 },
  stereo: { width: 4096, height: 2048 },
} as const;
const projections = ["perspective", "architectural", "fisheye"] as const;
const eyes = ["both", "left", "right"] as const;
type ProjectionName = (typeof projections)[number];
type EyePreview = (typeof eyes)[number];
type EyeSide = "left" | "right";
type SourceKind = "partial" | "stereo";
type Coverage = typeof previewPartialCoverage;

function scaleCoverage(coverage: Coverage, scale: number): Coverage {
  return {
    fullWidth: coverage.fullWidth * scale,
    fullHeight: coverage.fullHeight * scale,
    width: coverage.width * scale,
    height: coverage.height * scale,
    x: coverage.x * scale,
    y: coverage.y * scale,
  };
}

function coverageFor(source: SourceKind): Coverage {
  const preview = source === "stereo" ? previewStereoCoverage : previewPartialCoverage;
  return scaleCoverage(preview, detailSize[source].width / previewSize.width);
}

function drawCanvas(stereo: boolean, width: number, height: number): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const scale = height / previewSize.height;
  const paint = (x: number, paneWidth: number, color: string, label: string) => {
    context.fillStyle = color;
    context.fillRect(x, 0, paneWidth, height);
    context.strokeStyle = "#e8fff8";
    context.lineWidth = 2 * scale;
    for (let column = 1; column < 8; column += 1) {
      context.beginPath();
      context.moveTo(x + (paneWidth * column) / 8, 0);
      context.lineTo(x + (paneWidth * column) / 8, height);
      context.stroke();
    }
    const mark = 36 * scale;
    context.fillStyle = "#ffb020";
    context.fillRect(x + paneWidth / 2 - mark / 2, 142 * scale, mark, mark);
    context.fillStyle = "#102027";
    context.font = `${24 * scale}px sans-serif`;
    context.fillText(label, x + paneWidth / 2 - 8 * scale, 168 * scale);
  };
  if (stereo) {
    paint(0, width / 2, "#1b4d4a", "L");
    paint(width / 2, width / 2, "#24345c", "R");
  } else {
    paint(0, width, "#1b4d4a", "D");
  }
  return canvas;
}

function drawPreview(stereo: boolean): string {
  return drawCanvas(stereo, previewSize.width, previewSize.height)?.toDataURL("image/png") ?? "";
}

function encodeDetail(stereo: boolean): Promise<string> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      const size = stereo ? detailSize.stereo : detailSize.partial;
      const canvas = drawCanvas(stereo, size.width, size.height);
      if (!canvas) {
        resolve("");
        return;
      }
      canvas.toBlob((blob) => {
        resolve(blob ? URL.createObjectURL(blob) : "");
      }, "image/png");
    });
  });
}

function sameView(a: PanoViewerState, b: PanoViewerState) {
  return a.yaw === b.yaw && a.pitch === b.pitch && a.fov === b.fov;
}

function backendName(backend: string) {
  if (backend === "webgpu") return "WebGPU";
  if (backend === "webgl") return "WebGL";
  return backend;
}

export function ProjectionPage() {
  const { t } = usePlaygroundLanguage();
  const leftViewer = usePanoViewer();
  const rightViewer = usePanoViewer();
  const [source, setSource] = useState<SourceKind>("partial");
  const [eye, setEye] = useState<EyePreview>("both");
  const [projection, setProjection] = useState<ProjectionName>("perspective");
  const [strength, setStrength] = useState(1);
  const [containCoverage, setContainCoverage] = useState(true);
  const [renderer, setRenderer] = useState<"auto" | "webgl">("auto");
  const [backend, setBackend] = useState("…");
  const preview = useMemo(() => drawPreview(source === "stereo"), [source]);
  const [detail, setDetail] = useState<{ source: SourceKind; url: string }>();
  const detailUrl = useRef("");
  const coverage = coverageFor(source);
  const image = detail?.source === source ? detail.url : preview;
  useEffect(() => {
    let active = true;
    void encodeDetail(source === "stereo").then((url) => {
      if (!url) return;
      if (!active) {
        URL.revokeObjectURL(url);
        return;
      }
      if (detailUrl.current) URL.revokeObjectURL(detailUrl.current);
      detailUrl.current = url;
      setDetail({ source, url });
    });
    return () => {
      active = false;
    };
  }, [source]);
  useEffect(() => () => {
    if (detailUrl.current) URL.revokeObjectURL(detailUrl.current);
  }, []);
  const stereo = useMemo(
    () => source === "stereo" ? { packing: "sbs" as const, firstEye: "left" as const } : undefined,
    [source],
  );
  const showBoth = source === "stereo" && eye === "both";
  const previewEye: EyeSide = eye === "right" ? "right" : "left";
  const sharedView = useRef<PanoViewerState>({ yaw: 0, pitch: 0, fov: 75 });
  const bothRef = useRef(showBoth);
  bothRef.current = showBoth;
  const pushed = useRef<Record<EyeSide, PanoViewerState | null>>({ left: null, right: null });
  const viewers = useRef({ left: leftViewer, right: rightViewer });
  viewers.current = { left: leftViewer, right: rightViewer };
  useEffect(() => {
    const timer = window.setInterval(() => {
      const names = [leftViewer, showBoth ? rightViewer : null]
        .map((viewer) => viewer?.getRendererBackend())
        .filter((item): item is NonNullable<typeof item> => item !== null && item !== undefined)
        .map(backendName);
      setBackend(names.length ? [...new Set(names)].join(" / ") : t("starting"));
    }, 400);
    return () => window.clearInterval(timer);
  }, [leftViewer, rightViewer, showBoth, t]);

  const publishView = (sourceEye: EyeSide, view: PanoViewerState) => {
    const pending = pushed.current[sourceEye];
    if (pending && sameView(pending, view)) {
      pushed.current[sourceEye] = null;
      return;
    }
    sharedView.current.yaw = view.yaw;
    sharedView.current.pitch = view.pitch;
    sharedView.current.fov = view.fov;
    if (!bothRef.current) return;
    const other: EyeSide = sourceEye === "left" ? "right" : "left";
    const otherViewer = viewers.current[other];
    if (sameView(otherViewer.getView(), view)) return;
    pushed.current[other] = { yaw: view.yaw, pitch: view.pitch, fov: view.fov };
    otherViewer.setView(view, { immediate: true });
  };

  const viewerProps: Pick<PanoViewerProps, "viewProjection" | "architectural" | "fisheye" | "containCoverage"> = {
    viewProjection: projection,
    architectural: projection === "architectural" ? strength : 0,
    fisheye: projection === "fisheye" ? strength : 0,
    containCoverage,
  };
  const sphereProps = `
        src="/panorama.png"
        previewUrl="/preview.png"
        coverage={coverage}`;
  const stereoProps = (side: EyeSide) => stereo ? `
        stereo={{ packing: "sbs", firstEye: "left" }}
        stereoPreview="${side}"` : "";
  const viewerCode = (side: EyeSide) => `    <PanoViewer
      ref={${side}Ref}
      renderer="${renderer}"
      viewProjection="${projection}"
      architectural={${viewerProps.architectural}}
      fisheye={${viewerProps.fisheye}}
      containCoverage={${containCoverage}}
      initialView={view}
      onViewChange={(next) => sync("${side}", next)}
      style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}
    >
      <Sphere${sphereProps}${stereoProps(side)}
      />
    </PanoViewer>`;
  const code = showBoth ? `import { useRef } from "react";
import { PanoViewer, Sphere } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

const coverage = ${JSON.stringify(coverage)};
const view = { yaw: 0, pitch: 0, fov: 75 };

export function CroppedPanorama() {
  const leftRef = useRef(null);
  const rightRef = useRef(null);
  const echoed = useRef(null);
  const sync = (source, next) => {
    if (echoed.current === source) {
      echoed.current = null;
      return;
    }
    view.yaw = next.yaw;
    view.pitch = next.pitch;
    view.fov = next.fov;
    const other = source === "left" ? "right" : "left";
    echoed.current = other;
    (other === "left" ? leftRef : rightRef).current?.setView(next, { immediate: true });
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
${viewerCode("left")}
${viewerCode("right")}
    </div>
  );
}` : `import { PanoViewer, Sphere } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

const coverage = ${JSON.stringify(coverage)};

export function CroppedPanorama() {
  return (
    <PanoViewer
      renderer="${renderer}"
      viewProjection="${projection}"
      architectural={${viewerProps.architectural}}
      fisheye={${viewerProps.fisheye}}
      containCoverage={${containCoverage}}
      style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}
    >
      <Sphere${sphereProps}${stereoProps(previewEye)}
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
  const eyeLabel = (side: EyeSide) => {
    if (source !== "stereo") return t("Image and projection demo");
    const shown = showBoth ? side : previewEye;
    return t(shown === "right" ? "Right eye" : "Left eye");
  };
  const viewport = (side: EyeSide, viewer: UsePanoViewerResult) => (
    <div className="min-w-0">
      {showBoth ? <p className={cn(panelLabelClassName, "px-3 py-2")}>{t(side === "left" ? "Left eye" : "Right eye")}</p> : null}
      <PanoViewer
        ref={viewer.ref}
        renderer={renderer}
        initialView={sharedView.current}
        onViewChange={(view) => publishView(side, view)}
        aria-label={eyeLabel(side)}
        style={{ height: playgroundViewerHeight, background: "#10181c" }}
        {...viewerProps}
      >
        <Sphere
          src={image}
          previewUrl={preview}
          coverage={coverage}
          stereo={stereo}
          stereoPreview={showBoth ? side : previewEye}
        />
      </PanoViewer>
    </div>
  );

  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section aria-labelledby="projection-title" className={cn(pageSectionClassName, "mt-8")}>
        <ExamplePageHeading
          id="projection-title"
          title={t("Image and projection")}
          description={t("A cropped equirectangular image keeps its place on the sphere. Architectural view holds vertical lines upright, and fisheye changes only the camera projection.")}
        />
        <div className={pageControlsClassName}>
          <div className={controlLabelClassName}>
            {t("Renderer")}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Renderer")}>
              {(["auto", "webgl"] as const).map((value) => (
                <button key={value} type="button" className={segmentedButtonClassName} aria-pressed={renderer === value} onClick={() => setRenderer(value)}>
                  {value === "auto" ? t("Auto") : "WebGL"}
                </button>
              ))}
            </div>
          </div>
          <p className={controlLabelClassName}>{t("Active renderer")}: {backend}</p>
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
          {source === "stereo" ? (
            <div className={controlLabelClassName}>
              {t("Eyes")}
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Eyes")}>
                {eyes.map((value) => (
                  <button key={value} type="button" className={segmentedButtonClassName} aria-pressed={eye === value} onClick={() => setEye(value)}>
                    {t(value === "both" ? "Both eyes" : value === "left" ? "Left eye" : "Right eye")}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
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
          <label className={cn(controlLabelClassName, projection === "perspective" && "opacity-50")}>
            {t("Strength")}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={strength}
              disabled={projection === "perspective"}
              onChange={(event) => setStrength(event.currentTarget.valueAsNumber)}
            />
          </label>
          <label className={controlLabelClassName}>
            <input type="checkbox" checked={containCoverage} onChange={(event) => setContainCoverage(event.currentTarget.checked)} />
            {t("Contain cropped view")}
          </label>
        </div>
        <div className={showBoth ? "grid min-[760px]:grid-cols-2" : undefined}>
          {viewport("left", leftViewer)}
          {showBoth ? viewport("right", rightViewer) : null}
        </div>
        <ExampleCode
          json={{
            format: "viewer",
            files: [{
              label: "viewer.json",
              blurb: t("A cropped sphere uses partialSphereTile. Older viewers reject that type instead of stretching the crop across the whole sphere. Eye selection and view projection stay in React."),
              value: viewerJson,
            }],
          }}
          react={{
            label: t(showBoth ? "Sphere: both eyes" : "Sphere: cropped panorama"),
            blurb: t(showBoth
              ? "Replace the data URL with your image. Keep the two eyes aligned by copying onViewChange into the other viewer with setView."
              : "Replace the data URL with your image. GPano JPEG files can set gpano=\"jpeg\" instead of passing coverage."),
            code,
          }}
        />
      </section>
      <SiteFooter label="@ericchen1990/pano-view · Image and projection" />
    </main>
  );
}
