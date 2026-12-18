import { demoContent } from "../../public-content";
import { usePlaygroundLanguage } from "../../i18n/language";
import { useEffect, useMemo, useState } from "react";
import {
  PanoDataError,
  PanoOverlay,
  PanoTourControls,
  PanoViewer,
  ProjectScenes,
  loadPanoProject,
  parsePanoProject,
  type LoadedPanoProject,
  type PanoProjectDefinition,
  usePanoViewer,
} from "@ericchen1990/pano-view";
import { CUBE_VIEWER_CONFIG, SPACE_WALK_MP4, SPACE_WALK_POSTER } from "../../constants";
import { playgroundRenderMode, useReportedRendererBackend } from "../../viewer-mode";
import { ExampleCode } from "../ExampleCode";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";
import {
  controlLabelClassName,
  pageSectionClassName,
  playgroundViewerHeight,
  shellClassName,
} from "../../ui";
import { cn } from "../../cn";

function tourProject(firstDuration: number): PanoProjectDefinition {
  return {
    schemaVersion: 1,
    initialSceneId: "arrival",
    scenes: [
      {
        id: "arrival",
        title: "Arrival",
        source: {
          type: "sphere",
          src: "/fixtures/panorama/panos/1/sphere.webp",
          previewUrl: "/fixtures/panorama/panos/1/preview.webp",
        },
        timeline: {
          keyframes: [
            { time: 0, yaw: 20, pitch: 0, fov: 90 },
            { time: firstDuration, yaw: -30, pitch: -8, fov: 70 },
          ],
        },
        hotspots: [{
          id: "welcome",
          type: "graphic",
          position: { yaw: 20, pitch: 0 },
          graphic: { kind: "arrow" },
          label: "Welcome",
          timeRange: { start: 0, end: Math.min(2, firstDuration) },
        }],
      },
      {
        id: "gallery",
        title: "Gallery",
        source: { viewerConfig: CUBE_VIEWER_CONFIG, baseUrl: "/fixtures/panorama/cube-tiles/1" },
        timeline: {
          keyframes: [
            { time: 0, yaw: 0, pitch: 0, fov: 95 },
            { time: 4, yaw: 70, pitch: 6, fov: 75 },
          ],
        },
      },
      {
        id: "walk",
        title: "Space walk",
        source: {
          type: "video",
          src: SPACE_WALK_MP4,
          poster: SPACE_WALK_POSTER,
          muted: true,
          autoPlay: true,
        },
        timeline: {
          keyframes: [
            { time: 0, yaw: 0, pitch: 0, fov: 100 },
            { time: 6, yaw: 40, pitch: -10, fov: 80 },
          ],
        },
      },
      {
        id: "departure",
        title: "Departure",
        source: {
          type: "sphere",
          src: "/fixtures/panorama/panos/2/sphere.webp",
          previewUrl: "/fixtures/panorama/panos/2/preview.webp",
        },
      },
    ],
    tour: {
      steps: [
        { sceneId: "arrival", duration: firstDuration },
        { sceneId: "gallery", duration: 4 },
        { sceneId: "walk", duration: 6 },
        { sceneId: "departure", duration: 4 },
      ],
    },
  };
}

function reactExample(project: PanoProjectDefinition): string {
  return `import { useEffect, useState } from "react";
import {
  PanoOverlay,
  PanoTourControls,
  PanoViewer,
  ProjectScenes,
  loadPanoProject,
  type LoadedPanoProject,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

const project = ${JSON.stringify(project, null, 2)};

export function GuidedTour() {
  const [loaded, setLoaded] = useState<LoadedPanoProject>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject(project, {
      baseUrl: window.location.origin + "/",
      requestInit: { signal: controller.signal },
    })
      .then((next) => {
        if (!controller.signal.aborted) setLoaded(next);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => controller.abort();
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!loaded) return <p role="status">Loading tour…</p>;

  return (
    <PanoViewer style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}>
      <ProjectScenes project={loaded} transition="dissolve" />
      <PanoOverlay>
        <PanoTourControls />
      </PanoOverlay>
    </PanoViewer>
  );
}
`;
}

export function GuidedTourPage() {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const renderMode = playgroundRenderMode();
  useReportedRendererBackend(viewer);
  const [firstDuration, setFirstDuration] = useState(6);
  const definition = useMemo(() => tourProject(firstDuration), [firstDuration]);
  const [project, setProject] = useState<LoadedPanoProject>();
  const [error, setError] = useState<string>();
  const snippet = useMemo(() => reactExample(definition), [definition]);

  useEffect(() => {
    const controller = new AbortController();
    setProject(undefined);
    setError(undefined);
    try {
      parsePanoProject(definition);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return;
    }
    loadPanoProject(definition, {
      baseUrl: window.location.origin + "/",
      requestInit: { signal: controller.signal },
    })
      .then((loaded) => {
        if (!controller.signal.aborted) setProject(loaded);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof PanoDataError ? `${cause.code}: ${cause.message}` : String(cause));
      });
    return () => controller.abort();
  }, [definition]);

  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section className={cn(pageSectionClassName, "mt-8")} aria-labelledby="guided-tour-title">
        <ExamplePageHeading
          id="guided-tour-title"
          title={t(demoContent["/guided-tour"].title)}
          description={t(demoContent["/guided-tour"].description)}
        />
        <label className={cn(controlLabelClassName, "mb-4")}>
          {t("First scene duration")}
          <input
            type="range"
            min={3}
            max={10}
            step={1}
            value={firstDuration}
            aria-valuetext={t("{seconds} seconds", { seconds: firstDuration })}
            onChange={(event) => setFirstDuration(Number(event.target.value))}
          />
        </label>
        {error ? <p role="alert">{error}</p> : null}
        {project ? (
          <PanoViewer
            ref={viewer.ref}
            renderer={renderMode.renderer}
            frameloop={renderMode.frameloop}
            style={{ height: playgroundViewerHeight }}
          >
            <ProjectScenes project={project} transition="dissolve" />
            <PanoOverlay>
              <PanoTourControls />
            </PanoOverlay>
          </PanoViewer>
        ) : error ? null : <p role="status">{t("Loading tour…")}</p>}
        <ExampleCode
          react={{
            label: "React",
            blurb: "Load the same project, then start the tour from the viewer controls.",
            code: snippet,
          }}
          json={{
            format: "project",
            files: [{
              label: "project.json",
              blurb: "Direct sphere and video sources sit beside an existing viewer.json tile scene.",
              value: definition,
            }],
          }}
        />
      </section>
      <SiteFooter label="@ericchen1990/pano-view · guided tour" />
    </main>
  );
}
