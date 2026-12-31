import { useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref, type RefObject } from "react";
import {
  isLazyPanoProject, projectFloorMap, PanoMapOverlay, PanoGeoMapOverlay,
  PanoFilter, PanoOverlay, PanoSceneLoadProgress, PanoViewer, PanoPlayerChrome, PanoVisitSession,
  ProjectScenes, resolvePlayerChrome, usePanoUiTranslation, usePanoViewer, useGuidedTourController,
  AutoRotate, BackgroundAudio, Gyro, WebVR, PanoEvents, playerDeviceForSize, resolvePlayerAppearance,
  type LazyPanoProject, type LoadedPanoProject, type PanoGeoMapSource,
  type PanoPlayerDevice, type PanoViewerProps, type ProjectScenesProps,
  type ProjectPopupDefinition, type PanoPlaybackSettings, type GyroHandle, type UsePanoViewerResult,
  type PlayerAppearance, type PanoViewerHandle,
} from "../index";
import { PlayerBrand, PlayerIntro, PlayerToolbar, playerThemeStyle, usePlayerAppearance } from "./player-controls";
import { shouldAutoStartTour, visitorOpeningRequired } from "./player-session";
import { ProjectPopupDialog } from "./project-popup-dialog";

type PlayerProject = LoadedPanoProject | LazyPanoProject;

export type PanoPlayerProps = Pick<PanoViewerProps, "className" | "style" | "renderer"> & {
  project: PlayerProject;
  geoMapSources?: readonly PanoGeoMapSource[];
  device?: PanoPlayerDevice;
  ref?: Ref<PanoViewerHandle>;
  activeSceneId?: string;
  onActiveSceneIdChange?: (id: string) => void;
  skipOpening?: boolean;
  onCustomAction?: ProjectScenesProps["onCustomAction"];
  onTransitionError?: ProjectScenesProps["onTransitionError"];
};

/** Read-only authored controls displayed over the editor's own viewer. */
export function PanoPlayerControlSample({ project, device, panel }: {
  project: Pick<LoadedPanoProject, "player" | "title" | "scenes">;
  device?: PanoPlayerDevice;
  panel: "brand" | "toolbar" | "intro" | "hints" | "navigation" | "viewing" | "audio";
}) {
  const settings = project.player;
  const appearance = usePlayerAppearance(settings, device);
  const gyro = useRef<GyroHandle | null>(null);
  const viewer = usePanoViewer();
  const t = usePanoUiTranslation();
  const noAction = () => {};
  if (!settings) return null;
  return <div inert style={{ ...playerThemeStyle(appearance), display: "contents" }}>
    {panel === "brand" ? <PlayerBrand settings={{ ...settings, brandUrl: undefined }} appearance={appearance} /> : null}
    {panel === "intro" && settings.startScreen ? <PlayerIntro title={project.title} settings={settings}
      appearance={appearance} onStart={noAction} sample /> : null}
    {panel === "hints" && settings.hint && appearance.hintsVisible !== false ?
      <aside className="pano-player-hint" data-position={appearance.hintPosition}><p>{settings.hint}</p><button type="button">{t("Dismiss")}</button></aside>
      : null}
    {panel === "toolbar" || panel === "navigation" || panel === "viewing" || panel === "audio" ?
      <PlayerToolbar appearance={appearance} settings={settings} viewer={viewer} gyro={gyro} gyroAvailable={false}
        gyroEnabled={false} onGyro={noAction} rotating={false} onRotate={noAction} sceneId={project.scenes[0]?.scene.id ?? ""}
        sceneIds={project.scenes.map(({ scene }) => scene.id)} onScene={noAction} sample /> : null}
  </div>;
}

/** Render an authored tour with its visitor controls using the loaded project. */
export function PanoPlayer({
  project, geoMapSources, device, className, style, renderer, ref, activeSceneId, onActiveSceneIdChange,
  skipOpening = false, onCustomAction, onTransitionError,
}: PanoPlayerProps) {
  const [selection, setSelection] = useState<{ project: PlayerProject; sceneId: string }>();
  const [popup, setPopup] = useState<{ project: PlayerProject; sceneId: string; value: ProjectPopupDefinition }>();
  const [started, setStarted] = useState(() => !visitorOpeningRequired(skipOpening, project.player?.startScreen));
  const [session, setSession] = useState(0);
  const [ready, setReady] = useState<{ project: PlayerProject; id: string }>();
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [gyroAvailable, setGyroAvailable] = useState(false);
  const [viewportDevice, setViewportDevice] = useState<PanoPlayerDevice>("desktop");
  const [rotate, setRotate] = useState<{ sceneId: string; enabled: boolean }>();
  const viewer = usePanoViewer();
  useImperativeHandle(ref, () => viewer, [viewer]);
  const gyro = useRef<GyroHandle | null>(null);
  const sceneId = activeSceneId ?? (selection?.project === project ? selection.sceneId : project.initialSceneId);
  const navigate = useCallback((id: string) => {
    if (activeSceneId === undefined) setSelection({ project, sceneId: id });
    onActiveSceneIdChange?.(id);
    setPopup(undefined);
  }, [activeSceneId, onActiveSceneIdChange, project]);
  const onSceneReady = useCallback((id: string) => {
    setReady((current) => current?.project === project && current.id === id ? current : { project, id });
  }, [project]);
  const settings = project.player;
  const isLazy = isLazyPanoProject(project);
  const entry = isLazy ? project.getLoadedScene(sceneId) : project.scenes.find((item) => item.scene.id === sceneId);
  const playback: PanoPlaybackSettings = { ...settings, ...entry?.playback };
  const opening = visitorOpeningRequired(skipOpening, settings?.startScreen);
  const sessionStarted = started || !opening;
  const sceneReady = ready?.project === project && ready.id === sceneId;
  useEffect(() => {
    setStarted(!visitorOpeningRequired(skipOpening, settings?.startScreen));
    setSession((value) => value + 1);
  }, [skipOpening, settings?.startScreen]);
  const rotating = rotate?.sceneId === sceneId ? rotate.enabled : playback.autoRotate ?? false;
  const currentPopup = popup?.project === project && popup.sceneId === sceneId ? popup.value : null;
  const vr = useSyncExternalStore(viewer.subscribeVR, viewer.isVREnabled, () => false);
  useEffect(() => {
    if (vr) setGyroEnabled(false);
  }, [vr]);

  return (
    <PanoViewer ref={viewer.ref} className={className} style={{
      ...resolvePlayerChrome(project.skin).style, ...playerThemeStyle(resolvePlayerAppearance(settings, device ?? viewportDevice)), ...style,
    }}
      renderer={renderer} littlePlanetIntro={!skipOpening && settings?.introAnimation}
      controls={playback.dragSpeed === undefined ? undefined : { rotateSpeed: playback.dragSpeed * 0.35 }}
      aria-label={project.title ?? "Panorama tour"}>
      {settings?.adjustments ? <PanoFilter adjustments={settings.adjustments} /> : null}
      <PanoVisitSession enabled />
      {sessionStarted || !settings?.introAnimation ? <ProjectScenes project={project} device={device} activeSceneId={sceneId} onActiveSceneIdChange={navigate}
        onSceneReady={onSceneReady} useProjectPlayback transition="dissolve" onCustomAction={onCustomAction}
        onTransitionError={onTransitionError}
        onPopupRequest={({ popup: value, sceneId }) => { if (sessionStarted) setPopup({ project, sceneId, value }); }} /> : null}
      <PlayerMotion playback={playback} viewer={viewer} enabled={sessionStarted && rotating && !gyroEnabled && !currentPopup && sceneReady} />
      {sessionStarted && playback.audio ? <PlayerAudio viewer={viewer} playback={playback} src={playback.audio}
        autoplay={settings?.audioAutoplay} /> : null}
      {settings?.gyro ? <Gyro ref={gyro} enabled={sessionStarted && gyroEnabled && !vr} /> : null}
      {settings?.vr ? <WebVR fakeSupport={false} /> : null}
      <PanoEvents onResize={({ width, height }) => {
        if (!device && width > 0 && height > 0) setViewportDevice(playerDeviceForSize(width, height));
      }} onGyroAvailable={() => setGyroAvailable(true)} onGyroUnavailable={() => { setGyroAvailable(false); setGyroEnabled(false); }}
        onGyroDisable={() => setGyroEnabled(false)} />
      <PanoOverlay>
        <PlayerInterface key={session} project={project} sceneId={sceneId} device={device} geoMapSources={geoMapSources}
          navigate={navigate} started={sessionStarted} onStart={() => {
            void viewer.activateMedia().catch(() => {});
            setStarted(true);
          }}
          autoStartTour={shouldAutoStartTour({ startTour: settings?.startTour, skipOpening, started: sessionStarted })}
          popup={currentPopup} onClosePopup={() => setPopup(undefined)}
          viewer={viewer} gyro={gyro} gyroAvailable={gyroAvailable} gyroEnabled={gyroEnabled}
          onGyro={(enabled) => {
            if (enabled && vr) void viewer.toggleVR();
            setGyroEnabled(enabled);
          }}
          rotating={rotating} onRotate={() => setRotate({ sceneId, enabled: !rotating })} audio={playback.audio} />
      </PanoOverlay>
    </PanoViewer>
  );
}

function PlayerAudio({ viewer, playback, src, autoplay }: {
  viewer: UsePanoViewerResult; playback: PanoPlaybackSettings; src: string; autoplay?: boolean;
}) {
  const audible = useSyncExternalStore(viewer.subscribeVideo, () => {
    const video = viewer.getVideo()?.getSnapshot();
    return Boolean(video?.playing && !video.muted && video.volume > 0);
  }, () => false);
  const volume = (playback.audioVolume ?? 1) * (audible ? playback.audioDuckVolume ?? 0.3 : 1);
  return <BackgroundAudio src={src} volume={volume} loop={playback.audioLoop} fadeMs={playback.audioFadeMs} defaultPlaying={autoplay} />;
}

function PlayerMotion({ playback, viewer, enabled }: {
  playback: PanoPlaybackSettings; viewer: UsePanoViewerResult; enabled: boolean;
}) {
  const tour = useGuidedTourController();
  const playing = useSyncExternalStore(tour.subscribe, () => tour.getSnapshot().status === "playing", () => false);
  const vr = useSyncExternalStore(viewer.subscribeVR, viewer.isVREnabled, () => false);
  return <AutoRotate enabled={enabled && !playing && !vr} speed={playback.rotationSpeed}
    startDelay={playback.rotationStartMs} resumeDelay={playback.rotationResumeMs} />;
}

function PlayerInterface({ project, geoMapSources, device, sceneId, navigate, started, onStart, autoStartTour, popup, onClosePopup,
  viewer, gyro, gyroAvailable, gyroEnabled, onGyro, rotating, onRotate, audio }: {
  project: PlayerProject;
  geoMapSources?: readonly PanoGeoMapSource[];
  device?: PanoPlayerDevice;
  sceneId: string;
  navigate: (id: string) => void;
  started: boolean;
  onStart: () => void;
  autoStartTour: boolean;
  popup: ProjectPopupDefinition | null;
  onClosePopup: () => void;
  viewer: UsePanoViewerResult;
  gyro: RefObject<GyroHandle | null>;
  gyroAvailable: boolean;
  gyroEnabled: boolean;
  onGyro: (enabled: boolean) => void;
  rotating: boolean;
  onRotate: () => void;
  audio?: string;
}) {
  const settings = project.player;
  const appearance = usePlayerAppearance(settings, device);
  const t = usePanoUiTranslation();
  const tour = useGuidedTourController();
  const canStartTour = useSyncExternalStore(tour.subscribe, () => tour.getSnapshot().canStart, () => false);
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStartTour || !canStartTour || autoStarted.current) return;
    autoStarted.current = true;
    void tour.start();
  }, [autoStartTour, canStartTour, tour]);
  const [hintDismissed, setHintDismissed] = useState(false);
  const entries = isLazyPanoProject(project) ? project.sceneIndex : project.scenes.map(({ scene, title, floorId }) => ({ id: scene.id, title, floorId }));
  const floorId = entries.find(({ id }) => id === sceneId)?.floorId;
  const map = projectFloorMap(project, floorId);
  const sceneTitles = Object.fromEntries(entries.map(({ id, title }) => [id, title ?? id]));
  const select = (id: string) => {
    if (id === sceneId) return;
    tour.stop();
    navigate(id);
  };
  const mapProps = {
    anchor: appearance.mapAnchor ? { align: appearance.mapAnchor } as const : undefined,
    presentation: appearance.mapPresentation, width: appearance.mapWidth, height: appearance.mapHeight,
  };
  if (!started && settings) return <PlayerIntro title={project.title} settings={settings} appearance={appearance} onStart={onStart} />;
  return <>
    {appearance.loader !== false ? <PanoSceneLoadProgress label={settings?.loadLabel} variant={appearance.loaderStyle}
      showPercentage={appearance.loaderPercent} showDelayMs={settings?.loadDelay}
      appearance={{ width: appearance.loaderWidth, background: appearance.loaderBackground }} /> : null}
    {settings ? <>
      <PlayerBrand settings={settings} appearance={appearance} />
      <PlayerToolbar appearance={appearance} settings={settings} viewer={viewer} gyro={gyro}
        gyroAvailable={gyroAvailable} gyroEnabled={gyroEnabled} onGyro={onGyro} rotating={rotating} onRotate={onRotate}
        audio={audio} sceneId={sceneId} sceneIds={entries.map(({ id }) => id)} onScene={select} />
      {settings.hint && appearance.hintsVisible !== false && !hintDismissed ? <aside className="pano-player-hint" data-position={appearance.hintPosition}>
        <p>{settings.hint}</p>
        <button type="button" onClick={() => setHintDismissed(true)}>{t("Dismiss")}</button>
      </aside> : null}
    </> : null}
    <PanoPlayerChrome project={project} activeSceneId={sceneId} onSelectScene={select} device={device}
      appearance={appearance} loop={settings?.loopNavigation} />
    {appearance.mapVisible !== false ? <>
      <PlayerFloorPlans key={sceneId} project={project} sceneId={sceneId} floorId={floorId} onSelectScene={select} device={device}
        defaultCollapsed={appearance.mapExpanded === undefined ? undefined : !appearance.mapExpanded} {...mapProps} />
      {project.geoMap && geoMapSources?.length ? <PanoGeoMapOverlay
        geoMap={project.geoMap} device={device} contentStyles={project.contentStyles} sources={geoMapSources} activeSceneId={sceneId}
        sceneTitles={sceneTitles} onSelectScene={select} {...mapProps}
        anchor={mapProps.anchor ?? (map && !project.geoMap.presentation?.anchor ? { align: "top-right" } : undefined)}
      /> : null}
    </> : null}
    <ProjectPopupDialog device={device} contentStyles={project.contentStyles} onSelectScene={select}
      closeLabel={t("Close")} pauseTourDefault={settings?.pauseTourWithPopup ?? true} popup={popup}
      onOpenChange={(open) => { if (!open) onClosePopup(); }} />
  </>;
}


function PlayerFloorPlans({ project, sceneId, floorId, onSelectScene, device, anchor, presentation, width, height, defaultCollapsed }: {
  project: PlayerProject;
  sceneId: string;
  floorId?: string;
  anchor?: { align: NonNullable<PlayerAppearance["mapAnchor"]> };
  presentation?: PlayerAppearance["mapPresentation"];
  width?: number;
  height?: number;
  defaultCollapsed?: boolean;
  device?: PanoPlayerDevice;
  onSelectScene: (sceneId: string) => void;
}) {
  const t = usePanoUiTranslation();
  const [selectedFloor, setSelectedFloor] = useState<string>();
  const floors = (project.floors ?? []).filter((floor) => floor.map);
  const activeFloor = floors.find((floor) => floor.id === floorId);
  const selection = selectedFloor ?? activeFloor?.id ?? (project.map ? "" : floors[0]?.id);
  const map = selection ? projectFloorMap(project, selection) : project.map;
  const count = floors.length + (project.map ? 1 : 0);
  return (
    <>
      {count > 1 ? <label className="pano-player-floor-select">
        {t("Floor plan")}
        <select value={selection ?? ""} onChange={(event) => setSelectedFloor(event.currentTarget.value)}>
          {project.map ? <option value="">{t("Overview")}</option> : null}
          {floors.map((floor) => <option key={floor.id} value={floor.id}>{floor.title || floor.id}</option>)}
        </select>
      </label> : null}
      {map ? <PanoMapOverlay key={selection} map={map} device={device} contentStyles={project.contentStyles} activeSceneId={sceneId}
        anchor={anchor} presentation={presentation} width={presentation === "dialog" ? undefined : width}
        height={presentation === "dialog" ? undefined : height} defaultCollapsed={defaultCollapsed}
        showCollapseControl={defaultCollapsed === undefined ? undefined : true}
        dialogWidth={width} dialogHeight={height} onSelectScene={onSelectScene} /> : null}
    </>
  );
}
