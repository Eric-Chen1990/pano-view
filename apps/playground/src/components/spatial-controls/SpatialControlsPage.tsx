import { usePlaygroundLanguage } from "../../i18n/language";
import { cubeTileJsx, SPACE_WALK_MP4, SPACE_WALK_POSTER } from "../../constants";
import { hotspotSurfaceDistance } from "@ericchen1990/pano-view";
import { useState } from "react";
import { cn } from "../../cn";
import {
  controlLabelClassName,
  pageControlsClassName,
  playgroundViewerHeight,
  segmentedButtonActiveClassName,
  segmentedButtonClassName,
} from "../../ui";
import { ExamplePage } from "../ExamplePage";
import { ExampleCode } from "../ExampleCode";
import { CodeSnippet } from "../CodeSnippet";
import {
  SpatialExample,
  spatialDialogExamples,
  spatialDialogHotspot,
  type SpatialExampleKind,
} from "./spatial-example";
import source from "./spatial-example.tsx?raw";
import mediaSource from "./media-examples.tsx?raw";
import modelSource from "./host-model-example.tsx?raw";
import {
  SCENE_MOVIE_HEIGHT,
  SCENE_MOVIE_POSITION,
  SCENE_MOVIE_WIDTH,
  sceneMovieControlAnchor,
} from "./media-examples";

const examples = [
  { id: "scene-video", label: "Scene video" },
  { id: "model", label: "Model" },
  { id: "scroll", label: "Scrolling" },
] as const;

const panorama = cubeTileJsx(undefined, "        ");

function dialogHotspotJsx(kind: keyof typeof spatialDialogExamples) {
  const { id, label } = spatialDialogExamples[kind];
  const { position, width, height, scaleMode } = spatialDialogHotspot;
  return `<TextHotspot id="${id}" text="${label}" ariaLabel="${label}"
          position={{ yaw: ${position.yaw}, pitch: ${position.pitch} }}
          width={${width}} height={${height}} scaleMode="${scaleMode}" onClick={() => setOpen(true)} />`;
}

const modelPreview = `function ModelPreview() {
  const preview = useRef<HTMLDivElement>(null);
  const [angle, setAngle] = useState(0);
  const [scale, setScale] = useState(1);
  const adapter = useMemo(() => ({
    rotateBy: (yaw: number) => setAngle((angle) => angle + yaw),
    zoomBy: (factor: number) => setScale((scale) => Math.max(0.5, Math.min(2, scale * factor))),
    resetView: () => { setAngle(0); setScale(1); },
  }), []);
  usePanoSpatialControls(preview, adapter);

  return <div ref={preview} style={{ padding: 32 }}>
    <div style={{ width: 100, height: 100, background: "teal",
      transform: \`perspective(200px) rotateY(\${angle}deg) scale(\${scale})\` }} />
  </div>;
}

`;

const sceneMovieAnchor = sceneMovieControlAnchor("surface");
const sceneMovieDistance = hotspotSurfaceDistance(SCENE_MOVIE_WIDTH, SCENE_MOVIE_HEIGHT);

const snippets = {
  "scene-video": {
    hooks: "useState",
    imports: "Tile, VideoHotspot, ImageHotspot, PanoSpatialControls, PanoMediaControls, type PanoMediaController",
    state: `  const [controller, setController] = useState<PanoMediaController | null>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [playback, setPlayback] = useState("paused");
  const actionLabel = playing ? "Pause scene video" : playback === "ended" ? "Replay scene video" : "Play scene video";`,
    scene: `${panorama}
        <VideoHotspot ref={setController} id="movie" src="${SPACE_WALK_MP4}" poster="${SPACE_WALK_POSTER}"
          position={${JSON.stringify(SCENE_MOVIE_POSITION)}} width={${SCENE_MOVIE_WIDTH}} height={${SCENE_MOVIE_HEIGHT}}
          mode="surface" preload="none" playing={playing} showPlaybackIcon renderOrder={0} ariaLabel={actionLabel}
          tooltip={playback === "blocked" ? "Playback was blocked. Click to try again." : undefined}
          onClick={() => setPlaying((value) => !value)}
          onPlaybackStateChange={(state) => {
            setPlayback(state);
            setPlaying(state === "playing");
            if (state === "playing") setStarted(true);
          }} />
        {!started ? (
          <ImageHotspot id="movie-poster" src="${SPACE_WALK_POSTER}" position={${JSON.stringify(SCENE_MOVIE_POSITION)}}
            width={${SCENE_MOVIE_WIDTH}} height={${SCENE_MOVIE_HEIGHT}} mode="surface" interactive={false} renderOrder={1} />
        ) : null}`,
    controls: `<PanoSpatialControls position={${JSON.stringify(sceneMovieAnchor.position)}} width={${sceneMovieAnchor.width}} distance={${sceneMovieDistance}}>
            <PanoMediaControls controller={controller} />
          </PanoSpatialControls>`,
  },
  model: {
    hooks: "useMemo, useRef, useState",
    imports: "Tile, TextHotspot, usePanoSpatialControls",
    state: "  const [open, setOpen] = useState(false);",
    scene: `${panorama}\n        ${dialogHotspotJsx("model")}`,
    controls: `<PanoDialog title="${spatialDialogExamples.model.title}" open={open} onOpenChange={setOpen}>
            <ModelPreview />
          </PanoDialog>`,
  },
  scroll: {
    hooks: "useRef, useState",
    imports: "Tile, TextHotspot, PanoScrollControls",
    state: `  const [open, setOpen] = useState(false);
  const article = useRef<HTMLDivElement>(null);`,
    scene: `${panorama}\n        ${dialogHotspotJsx("scroll")}`,
    controls: `<PanoDialog title="${spatialDialogExamples.scroll.title}" open={open} onOpenChange={setOpen}>
            <div ref={article} tabIndex={0} style={{ height: 160, overflow: "auto" }}>
              {Array.from({ length: 12 }, (_, index) => <p key={index}>Chapter {index + 1}</p>)}
            </div>
            <PanoScrollControls targetRef={article} />
          </PanoDialog>`,
  },
} satisfies Record<SpatialExampleKind, { hooks: string; imports: string; state: string; scene: string; controls: string }>;

function spatialSnippet(kind: SpatialExampleKind) {
  const { hooks, imports, state, scene, controls } = snippets[kind];
  const dialog = kind === "model" || kind === "scroll";
  return `import { ${hooks} } from "react";
import { PanoOverlay, PanoViewer, WebVR, usePanoViewer, ${imports} } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";
${dialog ? 'import { PanoDialog } from "@ericchen1990/pano-view/ui";\nimport "@ericchen1990/pano-view/ui/styles.css";\n' : ""}
${kind === "model" ? modelPreview : ""}export function SpatialControlsExample() {
  const viewer = usePanoViewer();
${state}

  return (
    <>
      <button type="button" onClick={() => void viewer.toggleVR().catch(console.error)}>Toggle VR</button>
      <PanoViewer ref={viewer.ref}${kind === "scene-video" ? ` initialView={{ yaw: ${SCENE_MOVIE_POSITION.yaw}, pitch: ${SCENE_MOVIE_POSITION.pitch}, fov: 75 }}` : ""} style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}>
        <WebVR />
${scene}
        <PanoOverlay>
          ${controls}
        </PanoOverlay>
      </PanoViewer>
    </>
  );
}`;
}

export function SpatialControlsPage() {
  const { t } = usePlaygroundLanguage();
  const [kind, setKind] = useState<SpatialExampleKind>("scene-video");
  return (
    <ExamplePage
      title={t("Spatial controls")}
      description={t("Learn one VR control target at a time: media playback, a host-rendered model, or scrolling content. Gaze until the reticle fills to activate an icon; scrolling continues while you keep looking. Switching examples exits the current session.")}
    >
      <div className={pageControlsClassName}>
        <div className={controlLabelClassName}>{t("Spatial control example")}<div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label={t("Spatial control example")}
          >
            {examples.map((example) => (
              <button
                type="button"
                key={example.id}
                aria-pressed={kind === example.id}
                className={cn(
                  segmentedButtonClassName,
                  kind === example.id && segmentedButtonActiveClassName,
                )}
                onClick={() => setKind(example.id)}
              >
                {t(example.label)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <SpatialExample key={kind} kind={kind} />
      <p className="px-6 text-sm text-muted-2">{kind === "model" || kind === "scroll"
        ? t("In VR, select the hotspot with gaze or your controller. To move the dialog, aim at its header and hold the controller trigger, then release it to place the dialog.")
        : t("The scene video stays on the panorama. Click it to play or pause. Icon groups appear only in VR.")}</p>
      <ExampleCode react={{
        label: examples.find(({ id }) => id === kind)!.label,
        blurb: t("Connect the selected target to its controls inside the viewer."),
        code: spatialSnippet(kind),
      }} />
      <details className="border-t border-line p-5">
        <summary>{t("Complete spatial controls example")}</summary>
        <CodeSnippet
        label={t("Spatial controls: complete integration")}
        blurb={t("The running component mounts only the selected target. PanoOverlay owns the dialog and spatial controls; the media and model implementations are below.")}
        code={source}
        />
      {kind === "scene-video" ? (
        <CodeSnippet
          label={t("Media controllers")}
          blurb={t("VideoHotspot supplies a controller ref that feeds PanoMediaControls. A centered play icon appears while the video is paused; pass showPlaybackIcon={false} to hide it.")}
          code={mediaSource}
        />
      ) : null}
      {kind === "model" ? (
        <CodeSnippet
          label={t("Host model adapter")}
          blurb={t("The host owns model view state. usePanoSpatialControls connects rotation, zoom and reset to the VR control adapter.")}
          code={modelSource}
        />
      ) : null}
      </details>
    </ExamplePage>
  );
}
