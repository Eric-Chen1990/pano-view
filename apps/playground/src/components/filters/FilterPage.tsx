import { PlaygroundVRViewer } from "../webvr/PlaygroundVRViewer";
import { usePlaygroundLanguage } from "../../i18n/language";
import {
  GraphicHotspot,
  ImageHotspot,
  PanoFilter,
  PanoVideo,
  Tile,
  WebVR,
  usePanoViewer,
  PANO_FILTER_PRESETS,
  type PanoFilterProps,
  type PanoFilterPreset,
  type PanoVideoVariant,
} from "@ericchen1990/pano-view";
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { cubeTileProps } from "../../constants";
import { PanoFilterControls, PanoFilterPreviewModes } from "@ericchen1990/pano-view/ui";
import "@ericchen1990/pano-view/ui/styles.css";
import { cn } from "../../cn";
import {
  pageControlsClassName,
  pageSectionClassName,
  playgroundViewerHeight,
  playgroundSplitDemoClassName,
  segmentedButtonActiveClassName,
  segmentedButtonClassName,
  shellClassName,
} from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";

const TILE_PROPS = {
  ...cubeTileProps(3),
  maxConcurrentLoads: 3,
  maxTextureMemoryMb: 96,
};

const SOURCES = [
  { id: "tile", component: "Tile", label: "Cube tiles" },
  { id: "video", component: "PanoVideo", label: "360° video" },
] as const;
type SourceKind = (typeof SOURCES)[number]["id"];

const VIDEO_VARIANTS: readonly PanoVideoVariant[] = [
  { width: 1024, height: 512 },
  { width: 1920, height: 960 },
].map(({ width, height }) => {
  const base = `/fixtures/360video/1/video-${width}x${height}`;
  return {
    id: String(width),
    label: `${width} × ${height}`,
    poster: `${base}-poster.jpg`,
    sources: [
      { src: `${base}.mp4`, type: "video/mp4" },
      { src: `${base}.webm`, type: "video/webm" },
    ],
  };
});

const VIDEO_TRACKS = [
  { src: "/fixtures/360video/1/en.vtt", srcLang: "en", label: "English", default: true },
];

const THUMBNAILS = Object.fromEntries(PANO_FILTER_PRESETS.map((preset) => [
  preset, `/fixtures/creative-filters-v1/${preset}.webp`,
])) as Record<PanoFilterPreset, string>;

const DEMO_HEIGHT = "clamp(270px, 40svh, 380px)";
type Renderer = "auto" | "webgl";

function FilterSource({ source }: { source: SourceKind }) {
  return source === "tile"
    ? <Tile {...TILE_PROPS} />
    : <PanoVideo loop muted variants={VIDEO_VARIANTS} tracks={VIDEO_TRACKS} />;
}

function FilterHotspots() {
  const { t } = usePlaygroundLanguage();
  return (
    <>
      <ImageHotspot
        ariaLabel={t("Unfiltered image hotspot")}
        height={6}
        id="filter-image-marker"
        position={{ yaw: 18, pitch: 5 }}
        src="/fixtures/hotspots/signal.svg"
        tooltip={t("Hotspots stay unfiltered")}
        tooltipTrigger="hover"
        width={6}
      />
      <GraphicHotspot
        ariaLabel={t("Unfiltered graphic hotspot")}
        graphic={{ fill: "#df6b42", kind: "circle" }}
        height={8}
        id="filter-graphic-marker"
        position={{ yaw: -28, pitch: -6 }}
        tooltip={t("Original hotspot color")}
        tooltipTrigger="hover"
        width={8}
      />
    </>
  );
}

function buildFilterSnippet(
  source: SourceKind,
  filter: PanoFilterProps,
  renderer: Renderer,
): string {
  const component = SOURCES.find((option) => option.id === source)!.component;
  const sourceProps = source === "tile"
    ? TILE_PROPS
    : { variants: VIDEO_VARIANTS, tracks: VIDEO_TRACKS, loop: true, muted: true };
  const attributes = (values: object) => Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => typeof value === "string"
      ? `        ${key}=${JSON.stringify(value)}`
      : `        ${key}={${JSON.stringify(value)}}`)
    .join("\n");

  return `import {
  GraphicHotspot,
  ImageHotspot,
  PanoFilter,
  PanoViewer,
  ${component},
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function PanoramaFilter() {
  return (
    <PanoViewer renderer="${renderer}" style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}>
      <PanoFilter
${attributes(filter)}
      />
      <${component}
${attributes(sourceProps)}
      />
      <ImageHotspot
        id="filter-image-marker"
        position={{ yaw: 18, pitch: 5 }}
        src="/fixtures/hotspots/signal.svg"
        tooltip="Hotspots stay unfiltered"
        tooltipTrigger="hover"
        width={6}
        height={6}
      />
      <GraphicHotspot
        id="filter-graphic-marker"
        position={{ yaw: -28, pitch: -6 }}
        graphic={{ fill: "#df6b42", kind: "circle" }}
        tooltip="Original hotspot color"
        tooltipTrigger="hover"
        width={8}
        height={8}
      />
    </PanoViewer>
  );
}`;
}

export function FilterPage() {
  const { t } = usePlaygroundLanguage();
  const [source, setSource] = useState<SourceKind>("tile");
  const [filter, setFilter] = useState<PanoFilterProps>({ preset: "none", intensity: 1 });
  const [renderer, setRenderer] = useState<Renderer>("auto");
  const viewer = usePanoViewer();
  const vr = useSyncExternalStore(viewer.subscribeVR, viewer.getVRState, viewer.getVRState);
  const snippet = useMemo(() => buildFilterSnippet(source, filter, renderer), [source, filter, renderer]);

  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section aria-labelledby="filter-bench-title" className={cn(pageSectionClassName, "mt-8")}>
        <ExamplePageHeading
          id="filter-bench-title"
          title={t("Creative panorama filters")}
          description={t("Explore illustrated, printed, and photographic looks on a panorama or 360° video.")}
        />
        <div className={cn(pageControlsClassName, "items-center")}>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Panorama source")}>
            {SOURCES.map(({ id, label }) => (
              <button
                aria-pressed={source === id}
                className={cn(segmentedButtonClassName, source === id && segmentedButtonActiveClassName)}
                key={id}
                onClick={() => setSource(id)}
                type="button"
              >
                {t(label)}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-[#a9c0c5]">
            {t("Renderer")}
            <select className="rounded border border-line bg-[#0a1c20] px-2 py-1.5 text-ink" value={renderer}
              onChange={(event) => setRenderer(event.currentTarget.value === "webgl" ? "webgl" : "auto")}>
              <option value="auto">{t("Auto")}</option>
              <option value="webgl">WebGL</option>
            </select>
          </label>
          <PanoFilterPreviewModes value={filter} onChange={setFilter} translate={t} className="sm:ml-auto" />
          {vr.available ? (
            <button className={segmentedButtonClassName} type="button"
              onClick={() => void (vr.enabled ? viewer.exitVR() : viewer.enterVR())}>
              {vr.enabled ? t("Exit VR") : t("Enter VR")}
            </button>
          ) : null}
        </div>
        <div className={cn(playgroundSplitDemoClassName, "lg:grid-cols-[minmax(0,1fr)_22rem]")}>
          <div
            className="sticky top-0 z-10 h-(--filter-mobile-height) min-w-0 bg-[#020607] lg:static lg:h-(--filter-desktop-height)"
            style={{ "--filter-mobile-height": DEMO_HEIGHT, "--filter-desktop-height": playgroundViewerHeight } as CSSProperties}
          >
            <PlaygroundVRViewer key={renderer} viewer={viewer} renderer={renderer}
              aria-label={t("Panorama filter demo")} style={{ height: "100%" }}>
              <WebVR />
              <PanoFilter {...filter} />
              <FilterSource source={source} />
              <FilterHotspots />
            </PlaygroundVRViewer>
          </div>
          <PanoFilterControls value={filter} onChange={setFilter} thumbnails={THUMBNAILS} translate={t} showPreviewModes={false}
            className="border-t border-line lg:h-[clamp(420px,68dvh,640px)] lg:overflow-y-auto lg:border-t-0 lg:border-l" />
        </div>
        <ExampleCode react={{
          blurb: t("Copy the current style, adjustments, and comparison settings."),
          code: snippet,
          label: "PanoFilter",
        }} />
      </section>
      <SiteFooter label="@ericchen1990/pano-view · panorama filters" />
    </main>
  );
}
