import { useEffect, useId, useState, type ChangeEvent } from "react";
import { PanoEditor } from "@ericchen1990/pano-editor";
import { PanoOverlay, PanoViewer, Scenes, usePanoViewer } from "@ericchen1990/pano-view";
import { PanoBlurEditor } from "@ericchen1990/pano-view/blur-editor";
import { loadPanoProject, parsePanoProject, type LoadedPanoProject, type PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import "@ericchen1990/pano-editor/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";
import "@ericchen1990/pano-view/blur-editor/styles.css";
import { CUBE_VIEWER_CONFIG } from "../../constants";
import { usePlaygroundLanguage } from "../../i18n/language";
import { playgroundViewerHeight, segmentedButtonClassName, segmentedButtonActiveClassName } from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePage } from "../ExamplePage";

const sample = parsePanoProject({
  schemaVersion: 1,
  title: "Panorama blur",
  scenes: [{
    id: "sample",
    title: "Panorama",
    source: { viewerConfig: CUBE_VIEWER_CONFIG, baseUrl: "/fixtures/panorama/cube-tiles/1/" },
    blurRegions: [
      { id: "window", type: "rectangle", strength: "high", center: { yaw: 19, pitch: 1 }, width: 14, height: 9, rotation: 0 },
      { id: "round", type: "ellipse", strength: "high", center: { yaw: 3, pitch: -9 }, width: 10, height: 7, rotation: -10 },
      { id: "stroke", type: "brush", strength: "medium", path: [{ yaw: -22, pitch: 3 }, { yaw: -19, pitch: 0 }, { yaw: -16, pitch: 2 }], radius: 2.5 },
    ],
  }],
});

type Integration = "viewer" | "editor";

function codeFor(mode: Integration, project: PanoProjectDefinition, locale: string) {
  const document = JSON.stringify(project, null, 2);
  if (mode === "editor") return `import { PanoEditor } from "@ericchen1990/pano-editor";
import { PanoBlurEditor } from "@ericchen1990/pano-view/blur-editor";
import { parsePanoProject } from "@ericchen1990/pano-view/data";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";
import "@ericchen1990/pano-view/blur-editor/styles.css";
import "@ericchen1990/pano-editor/styles.css";

const project = parsePanoProject(${document});

export function TourEditor() {
  return <PanoEditor defaultValue={project} baseUrl={window.location.origin + "/"}
    blurRegionEditor={PanoBlurEditor} locale="${locale}" style={{ height: 600 }} />;
}`;
  return `import { useEffect, useState } from "react";
import { PanoOverlay, PanoViewer, ProjectScenes, usePanoViewer } from "@ericchen1990/pano-view";
import { PanoBlurEditor } from "@ericchen1990/pano-view/blur-editor";
import { loadPanoProject, parsePanoProject, type LoadedPanoProject } from "@ericchen1990/pano-view/data";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-view/blur-editor/styles.css";

const definition = parsePanoProject(${document});

export function BlurDemo() {
  const viewer = usePanoViewer();
  const [project, setProject] = useState<LoadedPanoProject>();
  const [error, setError] = useState<string>();
  const [id, setId] = useState(definition.initialSceneId);
  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject(definition, { baseUrl: window.location.origin + "/", requestInit: { signal: controller.signal } })
      .then((value) => { if (!controller.signal.aborted) setProject(value); })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!project) return <p role="status">Loading panorama…</p>;
  const scene = (project.scenes.find(({ scene }) => scene.id === id) ?? project.scenes[0]).scene;
  return (
    <PanoViewer ref={viewer.ref} style={{ height: 480 }}>
      <ProjectScenes project={project} activeSceneId={id} onActiveSceneIdChange={setId} />
      <PanoOverlay>
        <PanoBlurEditor sceneId={scene.id} value={scene.blurRegions ?? []} viewerRef={viewer.ref}
          levelCorrection={scene.levelCorrection} yawOffset={scene.type === "sphereTile" ? scene.yawOffset : undefined} locale="${locale}"
          onChange={(blurRegions) => setProject((current) => current && ({
            ...current, scenes: current.scenes.map((item) => item.scene.id === scene.id
              ? { ...item, scene: { ...item.scene, blurRegions } } : item),
          }))} />
      </PanoOverlay>
    </PanoViewer>
  );
}`;
}

function BlurViewer({ project, onChange }: {
  project: PanoProjectDefinition;
  onChange: (value: PanoProjectDefinition) => void;
}) {
  const { locale, t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const [selectedId, setSelectedId] = useState(project.initialSceneId);
  const [sources, setSources] = useState<{ key: string; loaded?: LoadedPanoProject; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(project.scenes.map(({ id, source }) => ({ id, source })));
  useEffect(() => {
    const controller = new AbortController();
    const input = parsePanoProject({ schemaVersion: 1, scenes: JSON.parse(key) });
    loadPanoProject(input, { baseUrl: window.location.origin + "/", requestInit: { signal: controller.signal } })
      .then((loaded) => { if (!controller.signal.aborted) setSources({ key, loaded }); })
      .catch((error: Error) => { if (!controller.signal.aborted) setSources({ key, error: error.message }); });
    return () => controller.abort();
  }, [key, attempt]);

  const scenes = sources?.key === key && sources.loaded?.scenes.map(({ scene }) => {
    const definition = project.scenes.find((item) => item.id === scene.id)!;
    return { ...scene, initialView: definition.initialView, levelCorrection: definition.levelCorrection, blurRegions: definition.blurRegions };
  });
  const active = scenes && (scenes.find((scene) => scene.id === selectedId) ?? scenes[0]);
  if (sources?.key === key && sources.error) return (
    <p role="alert">{sources.error} <button type="button" className={segmentedButtonClassName} onClick={() => {
      setSources(undefined);
      setAttempt((value) => value + 1);
    }}>{t("Retry")}</button></p>
  );
  if (!active || !scenes) return <p role="status">{t("Loading panorama…")}</p>;

  return (
    <>
      {scenes.length > 1 ? <label className="mb-3 flex items-center gap-2">{t("Scene")}
        <select value={active.id} onChange={(event) => setSelectedId(event.currentTarget.value)}>
          {project.scenes.map((scene) => <option key={scene.id} value={scene.id}>{scene.title ?? scene.id}</option>)}
        </select>
      </label> : null}
      <PanoViewer ref={viewer.ref} aria-label={t("Panorama blur")} style={{ height: playgroundViewerHeight }}>
        <Scenes scenes={scenes} activeSceneId={active.id} onActiveSceneIdChange={setSelectedId} />
        <PanoOverlay>
          <PanoBlurEditor sceneId={active.id} value={active.blurRegions ?? []} viewerRef={viewer.ref}
            locale={locale} levelCorrection={active.levelCorrection}
            yawOffset={active.type === "sphereTile" ? active.yawOffset : undefined}
            onChange={(blurRegions) => onChange({
              ...project, scenes: project.scenes.map((scene) => scene.id === active.id ? { ...scene, blurRegions } : scene),
            })} />
        </PanoOverlay>
      </PanoViewer>
    </>
  );
}

export function BlurPage() {
  const { locale, t } = usePlaygroundLanguage();
  const [mode, setMode] = useState<Integration>("viewer");
  const [project, setProject] = useState(sample);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const fileId = useId();

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      setProject(parsePanoProject(JSON.parse(await file.text())));
      setRevision((current) => current + 1);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not open project JSON."));
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "project.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <ExamplePage title={t("Panorama blur")} description={t("Draw blur regions on a sample panorama, then switch integrations to keep editing the same project.")}>
      <div className="mb-3 flex flex-wrap gap-2">
        <div role="group" aria-label={t("Integration")} className="flex flex-wrap gap-2">
          {(["viewer", "editor"] as const).map((value) => (
            <button type="button" key={value} aria-pressed={mode === value} onClick={() => setMode(value)}
              className={`${segmentedButtonClassName} ${mode === value ? segmentedButtonActiveClassName : ""}`}>
              {t(value === "viewer" ? "Viewer integration" : "Project editor integration")}
            </button>
          ))}
        </div>
        <button type="button" className={segmentedButtonClassName} onClick={download}>{t("Download Project JSON")}</button>
        <label htmlFor={fileId} className={`${segmentedButtonClassName} cursor-pointer focus-within:outline`}>
          {t("Open Project JSON")}
          <input className="sr-only" id={fileId} type="file" accept=".json,application/json" onChange={(event) => void open(event)} />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="mb-5">
        {mode === "viewer" ? <BlurViewer key={revision} project={project} onChange={setProject} /> :
          <PanoEditor key={revision} value={project} onChange={setProject} blurRegionEditor={PanoBlurEditor}
            baseUrl={window.location.origin + "/"} locale={locale} style={{ height: 620 }} />}
      </div>
      <ExampleCode
        react={{ label: t(mode === "viewer" ? "Viewer integration" : "Project editor integration"), code: codeFor(mode, project, locale),
          blurb: t("Load this project with the panorama resources under the same /fixtures paths.") }}
        json={{ format: "project", files: [{ label: "project.json", value: project,
          blurb: t("Load this project with the panorama resources under the same /fixtures paths.") }] }}
      />
    </ExamplePage>
  );
}
