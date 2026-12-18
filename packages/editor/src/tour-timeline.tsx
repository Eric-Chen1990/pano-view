import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type { PanoViewerHandle, PanoViewerState } from "@ericchen1990/pano-view";
import type { PanoProjectDefinition, PanoSceneKeyframe } from "@ericchen1990/pano-view/data";
import { IconPlay } from "./icons";
import type { Translate } from "./i18n";
import {
  insertTourStep,
  isVideoScene,
  reorderTourStep,
  setHotspotTimeRange,
  setSceneKeyframe,
  setTourStepDuration,
} from "./tour-document";
import {
  emptyRehearsal,
  locateTourTime,
  roundTourTime,
  scheduleTour,
  snapTourTime,
  tourTimeAt,
  type RehearsalFrame,
  type ScheduledClip,
  type TourSchedule,
  type UnscheduledClip,
} from "./tour-schedule";

export const SCENE_DRAG_TYPE = "application/x-pano-scene-id";

export type TimelineSelection =
  | { kind: "step"; index: number }
  | { kind: "keyframe"; sceneId: string; time: number }
  | { kind: "hotspot"; sceneId: string; hotspotId: string };

export type TimelineHandle = {
  pause: () => void;
  togglePlay: () => void;
  seekScene: (sceneId: string) => void;
  cancelDrag: () => void;
};

type Drag =
  | { kind: "playhead"; pointerId: number }
  | { kind: "move"; pointerId: number; index: number; originX: number; insert: number; moved: boolean }
  | { kind: "resize"; pointerId: number; index: number; originX: number; duration: number; draft: number; video: boolean }
  | { kind: "keyframe"; pointerId: number; sceneId: string; origin: number; time: number }
  | { kind: "hotspot"; pointerId: number; sceneId: string; hotspotId: string; edge: "move" | "start" | "end"; originX: number; start: number; end: number };

type ClipView = (ScheduledClip & { pending: false }) | (UnscheduledClip & { start?: undefined });

function formatClock(time: number): string {
  const rounded = Math.max(0, roundTourTime(time));
  const minutes = Math.floor(rounded / 60);
  const seconds = (rounded - minutes * 60).toFixed(1).padStart(minutes ? 4 : 1, "0");
  return `${minutes}:${seconds}`;
}

function sceneContentEnd(scene: PanoProjectDefinition["scenes"][number] | undefined): number {
  const frames = scene?.timeline?.keyframes.map((frame) => frame.time) ?? [];
  const ends = scene?.hotspots?.flatMap((hotspot) => hotspot.timeRange ? [hotspot.timeRange.end] : []) ?? [];
  return Math.max(0, ...frames, ...ends);
}

export const TourTimeline = forwardRef<TimelineHandle, {
  project: PanoProjectDefinition;
  activeSceneId?: string;
  selectedHotspotId?: string;
  suspended: boolean;
  rehearsalRef: RefObject<RehearsalFrame | null>;
  viewerRef: RefObject<PanoViewerHandle | null>;
  onChange: (project: PanoProjectDefinition) => void;
  onBegin: () => void;
  onEnd: () => void;
  onActivateScene: (sceneId: string) => void;
  onSelectHotspot: (sceneId: string, hotspotId: string) => void;
  onSelectionChange: (selection: TimelineSelection | undefined) => void;
  getView: () => PanoViewerState | undefined;
  t: Translate;
}>(function TourTimeline({
  project,
  activeSceneId,
  selectedHotspotId,
  suspended,
  rehearsalRef,
  viewerRef,
  onChange,
  onEnd,
  onActivateScene,
  onSelectHotspot,
  onSelectionChange,
  getView,
  t,
}, ref) {
  const helpId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  const [height, setHeight] = useState(248);
  const [pps, setPps] = useState(48);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selection, setSelection] = useState<TimelineSelection>();
  const [mediaDurations, setMediaDurations] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [dropIndex, setDropIndex] = useState<number>();
  const [preview, setPreview] = useState<Drag>();
  const dragRef = useRef<Drag | undefined>(undefined);
  const keyboardRef = useRef<{ index: number; insert: number } | undefined>(undefined);
  const steps = project.tour?.steps ?? [];
  const hasTour = steps.length > 0;
  const schedule = scheduleTour(
    steps,
    (sceneId) => isVideoScene(project.scenes.find((scene) => scene.id === sceneId)),
    (sceneId) => mediaDurations[sceneId],
  );
  const activeScene = project.scenes.find((scene) => scene.id === activeSceneId);
  const located = hasTour ? locateTourTime(schedule, time) : undefined;
  const canvasDiffers = Boolean(hasTour && activeSceneId && located?.sceneId && activeSceneId !== located.sceneId);
  const focus = canvasDiffers ? undefined : schedule.clips.find((clip) => clip.index === located?.index);
  const detailScene = focus
    ? project.scenes.find((scene) => scene.id === focus.sceneId)
    : activeScene;
  const detailOrigin = focus?.start ?? 0;
  const detailLimit = focus?.duration;
  const localSpan = Math.max(8, time, sceneContentEnd(activeScene));
  const detailSpan = focus
    ? Math.max(focus.duration, sceneContentEnd(detailScene))
    : hasTour ? 0 : localSpan;
  const trackSpan = hasTour ? Math.max(schedule.knownDuration, detailOrigin + detailSpan, 1) : localSpan;
  const trackWidth = Math.max(360, trackSpan * pps + 48);
  const sharedCount = new Map<string, number>();
  for (const step of steps) sharedCount.set(step.sceneId, (sharedCount.get(step.sceneId) ?? 0) + 1);

  const api = useRef({
    time,
    playing,
    open,
    pps,
    hasTour,
    schedule,
    localSpan,
    detailOrigin,
    project,
    activeSceneId,
    suspended,
    t,
    viewerRef,
    onChange,
    onEnd,
    onActivateScene,
    onSelectionChange,
  });
  api.current = {
    time, playing, open, pps, hasTour, schedule, localSpan, detailOrigin, project, activeSceneId, suspended, t,
    viewerRef, onChange, onEnd, onActivateScene, onSelectionChange,
  };

  const choose = (next: TimelineSelection | undefined) => {
    setSelection(next);
    onSelectionChange(next);
  };

  const writeFrame = (applyView: boolean, bump: boolean, playingNow = playing) => {
    const current = api.current;
    const location = current.hasTour ? locateTourTime(current.schedule, current.time) : undefined;
    const sameScene = !location || location.sceneId === current.activeSceneId;
    const follow = applyView || playingNow || sameScene;
    const sceneId = follow ? location?.sceneId ?? current.activeSceneId : current.activeSceneId;
    const localTime = follow ? location?.localTime ?? current.time : 0;
    const previous = rehearsalRef.current ?? emptyRehearsal();
    rehearsalRef.current = {
      enabled: current.open && !current.suspended,
      sceneId,
      localTime,
      applyView,
      playing: playingNow,
      generation: bump ? previous.generation + 1 : previous.generation,
      video: Boolean(sceneId && isVideoScene(current.project.scenes.find((scene) => scene.id === sceneId))),
    };
    if ((applyView || playingNow) && sceneId && sceneId !== current.activeSceneId) {
      current.onActivateScene(sceneId);
    }
  };

  const pause = () => {
    setPlaying(false);
    viewerRef.current?.getVideo()?.pause();
    writeFrame(false, true, false);
  };

  const commitTime = (next: number, applyView: boolean, bump = false) => {
    const clamped = api.current.hasTour
      ? Math.min(Math.max(0, next), api.current.schedule.knownDuration)
      : Math.max(0, next);
    api.current.time = clamped;
    setTime(clamped);
    writeFrame(applyView, bump, api.current.playing);
  };

  useImperativeHandle(ref, () => ({
    pause,
    togglePlay: () => {
      if (api.current.playing) pause();
      else {
        const location = api.current.hasTour ? locateTourTime(api.current.schedule, api.current.time) : undefined;
        if (location?.pending || (api.current.hasTour && !api.current.schedule.clips.length)) {
          setNotice(t("Video duration is not available yet."));
          return;
        }
        if (api.current.hasTour && api.current.schedule.complete && api.current.time >= api.current.schedule.knownDuration) {
          api.current.time = 0;
          setTime(0);
        }
        if (location?.sceneId) api.current.onActivateScene(location.sceneId);
        setNotice("");
        setPlaying(true);
      }
    },
    seekScene: (sceneId: string) => {
      const current = locateTourTime(api.current.schedule, api.current.time);
      if (current?.sceneId === sceneId) {
        setNotice("");
        return;
      }
      pause();
      const clip = api.current.schedule.clips.find((item) => item.sceneId === sceneId);
      if (!clip) return;
      setNotice("");
      choose({ kind: "step", index: clip.index });
      commitTime(clip.start, false, true);
      api.current.onActivateScene(sceneId);
    },
    cancelDrag: () => {
      dragRef.current = undefined;
      keyboardRef.current = undefined;
      setPreview(undefined);
      setDropIndex(undefined);
    },
  }), [rehearsalRef, t, viewerRef]);

  useEffect(() => {
    if (dragRef.current?.kind === "playhead") return;
    writeFrame(false, false, playing);
  }, [time, open, suspended, project, activeSceneId, mediaDurations, playing]);

  const selectionCallback = useRef(onSelectionChange);
  selectionCallback.current = onSelectionChange;
  useEffect(() => {
    if (!selectedHotspotId || !activeSceneId) return;
    const next = { kind: "hotspot", sceneId: activeSceneId, hotspotId: selectedHotspotId } as const;
    setSelection(next);
    selectionCallback.current(next);
  }, [selectedHotspotId, activeSceneId]);

  useEffect(() => {
    const read = () => {
      const viewer = viewerRef.current;
      const sceneId = viewer?.getActiveSceneId();
      const duration = sceneId ? viewer?.getVideo()?.getSnapshot().duration : undefined;
      if (!sceneId || !duration || duration <= 0) return;
      setMediaDurations((current) => current[sceneId] === duration ? current : { ...current, [sceneId]: duration });
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [viewerRef, activeSceneId]);

  useEffect(() => {
    if (!playing) return;
    let frameId = 0;
    let last = performance.now();
    let videoStep = -1;
    const tick = (now: number) => {
      const current = api.current;
      if (!current.playing) return;
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!current.hasTour) {
        const next = Math.min(current.localSpan, current.time + delta);
        current.time = next;
        setTime(next);
        writeFrame(true, false, true);
        if (next >= current.localSpan) pause();
        else frameId = requestAnimationFrame(tick);
        return;
      }
      const location = locateTourTime(current.schedule, current.time);
      if (!location || location.pending) {
        setNotice(current.t("Video duration is not available yet."));
        pause();
        return;
      }
      let next = current.time + delta;
      if (location.video) {
        const viewer = current.viewerRef.current;
        const ready = Boolean(viewer && viewer.getActiveSceneId() === location.sceneId && !viewer.isSceneTransitioning());
        const controller = ready ? viewer?.getVideo() : null;
        const snapshot = controller?.getSnapshot();
        if (!ready || !snapshot?.ready) {
          frameId = requestAnimationFrame(tick);
          return;
        }
        if (snapshot.duration > 0) {
          setMediaDurations((durations) => durations[location.sceneId] === snapshot.duration ? durations : { ...durations, [location.sceneId]: snapshot.duration });
        }
        const limit = current.project.tour?.steps[location.index]?.duration ?? (snapshot.duration > 0 ? snapshot.duration : undefined);
        if (!limit) {
          setNotice(current.t("Video duration is not available yet."));
          pause();
          return;
        }
        if (videoStep !== location.index) {
          videoStep = location.index;
          controller?.seek(location.localTime);
        }
        if (!snapshot.playing) {
          void controller?.play().catch(() => {
            setNotice(current.t("Could not move the playhead to this scene."));
            pause();
          });
        }
        const local = controller?.getSnapshot().currentTime ?? location.localTime;
        next = local >= limit - 0.05
          ? (tourTimeAt(current.schedule, location.index, limit) ?? current.time) + 0.0001
          : tourTimeAt(current.schedule, location.index, local) ?? current.time;
      } else if (videoStep !== -1) {
        current.viewerRef.current?.getVideo()?.pause();
        videoStep = -1;
      }
      if (next >= current.schedule.knownDuration) {
        current.time = current.schedule.knownDuration;
        setTime(current.schedule.knownDuration);
        pause();
        return;
      }
      current.time = next;
      setTime(next);
      writeFrame(true, false, true);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [playing]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const current = api.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const localX = event.clientX - canvas.getBoundingClientRect().left;
      if (drag.kind === "playhead") {
        const raw = snapTourTime(localX / current.pps, boundaries(current.schedule, current.project), Math.max(0.08, 8 / current.pps));
        current.time = current.hasTour ? Math.min(raw, current.schedule.knownDuration) : raw;
        setTime(current.time);
        writeFrame(true, false, false);
        scrollInto(scrollRef.current, current.time * current.pps);
        return;
      }
      if (drag.kind === "move") {
        if (!drag.moved && Math.abs(event.clientX - drag.originX) < 5) return;
        drag.moved = true;
        drag.insert = insertAt(event.clientX);
        setPreview({ ...drag });
        return;
      }
      if (drag.kind === "resize") {
        drag.draft = roundTourTime(Math.max(0.1, drag.duration + (event.clientX - drag.originX) / current.pps));
        setPreview({ ...drag });
        return;
      }
      if (drag.kind === "keyframe") {
        const scene = current.project.scenes.find((item) => item.id === drag.sceneId);
        const frames = scene?.timeline?.keyframes ?? [];
        const index = frames.findIndex((frame) => frame.time === drag.origin);
        const previous = index > 0 ? frames[index - 1]!.time + 0.1 : 0;
        const nextFrame = index >= 0 && index < frames.length - 1 ? frames[index + 1]!.time - 0.1 : Number.POSITIVE_INFINITY;
        const target = snapTourTime(Math.min(nextFrame, Math.max(previous, localX / current.pps - current.detailOrigin)), [previous, nextFrame], Math.max(0.08, 8 / current.pps));
        if (target >= nextFrame || target <= previous - 0.05) return;
        drag.time = target;
        setPreview({ ...drag });
        return;
      }
      const seconds = (event.clientX - drag.originX) / current.pps;
      const minimum = 0.1;
      if (drag.edge === "move") {
        const length = drag.end - drag.start;
        const start = Math.max(0, roundTourTime(drag.start + seconds));
        drag.start = start;
        drag.end = roundTourTime(start + length);
      } else if (drag.edge === "start") {
        drag.start = roundTourTime(Math.max(0, Math.min(drag.end - minimum, drag.start + seconds)));
      } else {
        drag.end = roundTourTime(Math.max(drag.start + minimum, drag.end + seconds));
      }
      drag.originX = event.clientX;
      setPreview({ ...drag });
    };
    const finish = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = undefined;
      setPreview(undefined);
      const current = api.current;
      current.onEnd();
      if (drag.kind === "playhead") {
        writeFrame(false, true, false);
        return;
      }
      if (drag.kind === "move") {
        if (!drag.moved) {
          choose({ kind: "step", index: drag.index });
          const clip = current.schedule.clips.find((item) => item.index === drag.index);
          if (clip) commitTime(clip.start, false, true);
          return;
        }
        const target = drag.insert > drag.index ? drag.insert - 1 : drag.insert;
        current.onChange(reorderTourStep(current.project, drag.index, target));
        setAnnouncement(current.t("Reordering finished."));
        return;
      }
      if (drag.kind === "resize") {
        current.onChange(setTourStepDuration(current.project, drag.index, drag.draft));
        return;
      }
      if (drag.kind === "keyframe") {
        const scene = current.project.scenes.find((item) => item.id === drag.sceneId);
        const frame = scene?.timeline?.keyframes.find((item) => item.time === drag.origin);
        if (!frame || frame.time === drag.time) return;
        current.onChange(setSceneKeyframe(current.project, drag.sceneId, { ...frame, time: drag.time }, drag.origin));
        const next = { kind: "keyframe", sceneId: drag.sceneId, time: drag.time } as const;
        setSelection(next);
        current.onSelectionChange(next);
        return;
      }
      current.onChange(setHotspotTimeRange(current.project, drag.sceneId, drag.hotspotId, {
        start: roundTourTime(drag.start),
        end: roundTourTime(drag.end),
      }));
    };
    const cancel = () => {
      if (!dragRef.current) return;
      dragRef.current = undefined;
      setPreview(undefined);
      setAnnouncement(api.current.t("Reordering cancelled."));
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const captureKeyframe = () => {
    const scene = detailScene ?? activeScene;
    const view = getView();
    if (!scene || !view) return;
    const local = focus && located ? located.localTime : time;
    const frame: PanoSceneKeyframe = {
      time: roundTourTime(local),
      yaw: view.yaw,
      pitch: view.pitch,
      ...(view.fov === undefined ? {} : { fov: view.fov }),
    };
    if ((scene.timeline?.keyframes ?? []).some((item) => item.time === frame.time)) return;
    onEnd();
    onChange(setSceneKeyframe(project, scene.id, frame));
    choose({ kind: "keyframe", sceneId: scene.id, time: frame.time });
  };

  const clips: ClipView[] = [
    ...schedule.clips.map((clip) => ({ ...clip, pending: false as const })),
    ...schedule.blocked,
  ];
  const overrun = Boolean(focus && sceneContentEnd(detailScene) > focus.duration + 0.001);
  const totalLabel = !hasTour
    ? formatClock(localSpan)
    : schedule.complete ? formatClock(schedule.knownDuration) : `${formatClock(schedule.knownDuration)}+`;

  return (
    <section
      className="pne-timeline"
      data-open={open ? "true" : "false"}
      style={open ? { height } : undefined}
      aria-label={t("Timeline")}
    >
      {open ? <div
        className="pne-timeline-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t("Resize timeline")}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const startY = event.clientY;
          const start = height;
          const target = event.currentTarget;
          target.setPointerCapture(event.pointerId);
          const move = (pointer: PointerEvent) => setHeight(Math.min(420, Math.max(168, start + startY - pointer.clientY)));
          const end = () => {
            target.removeEventListener("pointermove", move);
            target.removeEventListener("pointerup", end);
          };
          target.addEventListener("pointermove", move);
          target.addEventListener("pointerup", end);
        }}
      /> : null}
      <header className="pne-timeline-toolbar">
        <button type="button" aria-pressed={open} onClick={() => setOpen((value) => !value)}>
          {t(open ? "Hide timeline" : "Show timeline")}
        </button>
        <button
          type="button"
          className="pne-icon-button"
          aria-label={t(playing ? "Pause" : "Play")}
          title={t(playing ? "Pause" : "Play")}
          disabled={!activeScene && !hasTour}
          onClick={() => {
            if (playing) pause();
            else {
              if (hasTour && schedule.complete && time >= schedule.knownDuration) {
                api.current.time = 0;
                setTime(0);
              }
              setPlaying(true);
            }
          }}
        >
          {playing ? <span aria-hidden="true">II</span> : <IconPlay />}
        </button>
        <span className="pne-timeline-clock">{formatClock(hasTour ? time : time)} / {totalLabel}</span>
        <button type="button" onClick={() => setPps((value) => Math.max(16, value / 1.25))}>{t("Zoom out")}</button>
        <button type="button" onClick={() => setPps((value) => Math.min(240, value * 1.25))}>{t("Zoom in")}</button>
        <button type="button" onClick={() => {
          const width = (scrollRef.current?.clientWidth ?? 640) - 72;
          setPps(Math.max(16, Math.min(240, width / Math.max(trackSpan, 1))));
        }}>{t("Fit timeline")}</button>
        <button type="button" disabled={!activeSceneId} onClick={() => {
          if (!activeSceneId) return;
          onEnd();
          onChange(insertTourStep(project, activeSceneId, steps.length));
          setOpen(true);
        }}>{t("Insert current scene")}</button>
        <button type="button" disabled={!detailScene && !activeScene} onClick={captureKeyframe}>{t("Add keyframe from current view")}</button>
      </header>
      {open ? (
        <div
          className="pne-timeline-scroll"
          ref={scrollRef}
          onWheel={(event) => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            setPps((value) => Math.max(16, Math.min(240, value * (event.deltaY > 0 ? 0.9 : 1.1))));
          }}
        >
          <div className="pne-timeline-canvas" ref={canvasRef} style={{ width: trackWidth }}>
            <div
              className="pne-timeline-ruler"
              role="slider"
              aria-label={t("Playhead")}
              aria-valuemin={0}
              aria-valuemax={hasTour ? schedule.knownDuration : localSpan}
              aria-valuenow={roundTourTime(time)}
              aria-valuetext={formatClock(time)}
              tabIndex={0}
              onPointerDown={(event) => beginPlayhead(event)}
              onKeyDown={(event) => {
                const delta = event.key === "ArrowRight" ? 0.1 : event.key === "ArrowLeft" ? -0.1 : event.key === "Home" ? -time : event.key === "End" ? trackSpan : 0;
                if (!delta && event.key !== "Home" && event.key !== "End") return;
                event.preventDefault();
                commitTime(time + delta, false, true);
              }}
            >
              {ticks(trackSpan, pps).map((tick) => (
                <span key={tick} style={{ left: tick * pps }}>{formatClock(tick)}</span>
              ))}
            </div>
            <div className="pne-playhead" style={{ left: Math.min(time, trackSpan) * pps }} />
            <div
              className="pne-timeline-lane"
              data-lane="clips"
              onDragOver={(event) => overScene(event)}
              onDrop={(event) => dropScene(event)}
              onDragLeave={() => setDropIndex(undefined)}
            >
              <span className="pne-timeline-label">{t("Clips")}</span>
              {!clips.length ? <p className="pne-timeline-empty">{t("Drag a scene here to start the tour.")}</p> : null}
              {clips.map((clip) => {
                const title = project.scenes.find((scene) => scene.id === clip.sceneId)?.title ?? clip.sceneId;
                const timed = "start" in clip && clip.start !== undefined;
                const left = timed ? clip.start * pps : schedule.knownDuration * pps + 28 + (clip.index - schedule.clips.length) * 148;
                const width = timed ? Math.max(28, clip.duration * pps) : 136;
                const resizing = preview?.kind === "resize" && preview.index === clip.index ? preview.draft : undefined;
                return (
                  <button
                    key={clip.index}
                    type="button"
                    className="pne-timeline-clip"
                    data-step-index={clip.index}
                    data-pending={clip.pending ? "true" : "false"}
                    data-selected={selection?.kind === "step" && selection.index === clip.index}
                    data-drop={dropIndex === clip.index || (preview?.kind === "move" && preview.insert === clip.index)}
                    style={{ left, width: resizing === undefined ? width : Math.max(28, resizing * pps) }}
                    aria-describedby={helpId}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const resize = timed && event.clientX >= rect.right - 12;
                      const next: Drag = resize
                        ? { kind: "resize", pointerId: event.pointerId, index: clip.index, originX: event.clientX, duration: clip.duration ?? 8, draft: clip.duration ?? 8, video: clip.video }
                        : { kind: "move", pointerId: event.pointerId, index: clip.index, originX: event.clientX, insert: clip.index, moved: false };
                      dragRef.current = next;
                      setPreview(next);
                    }}
                    onKeyDown={(event) => clipKey(event, clip.index)}
                  >
                    <strong>{title}</strong>
                    <small>
                      {clip.pending ? t("Duration pending") : `${formatClock(resizing ?? ("duration" in clip ? clip.duration : 0) ?? 0)}`}
                      {(sharedCount.get(clip.sceneId) ?? 0) > 1 ? ` · ${t("Shared")}` : ""}
                    </small>
                  </button>
                );
              })}
            </div>
            {!schedule.complete ? <p className="pne-timeline-note">{t("This part of the tour has no total duration yet.")}</p> : null}
            {canvasDiffers ? <p className="pne-timeline-note" role="status">{t("Playhead is in another scene.")}</p> : null}
            <div className="pne-timeline-lane" data-lane="camera">
              <span className="pne-timeline-label">{t("Camera")}</span>
              {(detailScene?.timeline?.keyframes ?? []).map((frame) => {
                const shown = preview?.kind === "keyframe" && preview.origin === frame.time ? preview.time : frame.time;
                const past = detailLimit !== undefined && shown > detailLimit;
                return (
                  <button
                    key={frame.time}
                    type="button"
                    className="pne-timeline-key"
                    data-overrun={past ? "true" : "false"}
                    data-selected={selection?.kind === "keyframe" && selection.time === frame.time}
                    style={{ left: (detailOrigin + shown) * pps }}
                    aria-label={`${t("Camera keyframes")} ${shown}`}
                    onPointerDown={(event) => {
                      if (event.button !== 0 || !detailScene) return;
                      event.stopPropagation();
                      const next: Drag = { kind: "keyframe", pointerId: event.pointerId, sceneId: detailScene.id, origin: frame.time, time: frame.time };
                      dragRef.current = next;
                      setPreview(next);
                      choose({ kind: "keyframe", sceneId: detailScene.id, time: frame.time });
                    }}
                  />
                );
              })}
            </div>
            <div className="pne-timeline-hotspots">
              <span className="pne-timeline-label">{t("Hotspots")}</span>
              {(detailScene?.hotspots ?? []).map((hotspot) => {
                const draft = preview?.kind === "hotspot" && preview.hotspotId === hotspot.id ? preview : undefined;
                const range = draft ? { start: draft.start, end: draft.end } : hotspot.timeRange;
                return (
                  <div className="pne-timeline-row" key={hotspot.id}>
                    <span>{hotspot.label || hotspot.id}</span>
                    {range ? (
                      <button
                        type="button"
                        className="pne-timeline-range"
                        data-overrun={detailLimit !== undefined && range.end > detailLimit ? "true" : "false"}
                        data-selected={selectedHotspotId === hotspot.id}
                        style={{ left: (detailOrigin + range.start) * pps, width: Math.max(8, (range.end - range.start) * pps) }}
                        onPointerDown={(event) => {
                          if (event.button !== 0 || !detailScene) return;
                          event.stopPropagation();
                          const rect = event.currentTarget.getBoundingClientRect();
                          const edge = event.clientX <= rect.left + 8 ? "start" : event.clientX >= rect.right - 8 ? "end" : "move";
                          const next: Drag = {
                            kind: "hotspot", pointerId: event.pointerId, sceneId: detailScene.id, hotspotId: hotspot.id,
                            edge, originX: event.clientX, start: range.start, end: range.end,
                          };
                          dragRef.current = next;
                          setPreview(next);
                          onSelectHotspot(detailScene.id, hotspot.id);
                        }}
                      />
                    ) : (
                      <button type="button" className="pne-timeline-always" onClick={() => {
                        if (!detailScene) return;
                        const start = roundTourTime(focus && located ? located.localTime : time);
                        onEnd();
                        onChange(setHotspotTimeRange(project, detailScene.id, hotspot.id, { start, end: start + 2 }));
                        onSelectHotspot(detailScene.id, hotspot.id);
                      }}>{t("Add timing")}</button>
                    )}
                  </div>
                );
              })}
            </div>
            {overrun ? <p className="pne-timeline-note" role="status">{t("Some camera or hotspot times extend past a step on this scene.")}</p> : null}
          </div>
        </div>
      ) : null}
      {notice ? <p className="pne-timeline-note" role="status">{notice}</p> : null}
      <p className="pne-sr-only" id={helpId}>{t("Press Space or Enter to pick up a clip, arrow keys to move, and Space or Enter to drop. Escape cancels.")}</p>
      <span className="pne-sr-only" role="status">{announcement}</span>
    </section>
  );

  function beginPlayhead(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    setPlaying(false);
    viewerRef.current?.getVideo()?.pause();
    const next: Drag = { kind: "playhead", pointerId: event.pointerId };
    dragRef.current = next;
    const localX = event.clientX - (canvasRef.current?.getBoundingClientRect().left ?? 0);
    commitTime(localX / pps, true);
  }

  function overScene(event: ReactDragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes(SCENE_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDropIndex(insertAt(event.clientX));
  }

  function dropScene(event: ReactDragEvent<HTMLDivElement>) {
    const sceneId = event.dataTransfer.getData(SCENE_DRAG_TYPE);
    setDropIndex(undefined);
    if (!sceneId) return;
    event.preventDefault();
    onEnd();
    onChange(insertTourStep(project, sceneId, insertAt(event.clientX)));
    setOpen(true);
  }

  function insertAt(clientX: number): number {
    const nodes = Array.from(canvasRef.current?.querySelectorAll<HTMLElement>("[data-step-index]") ?? []);
    const match = nodes.find((node) => clientX < node.getBoundingClientRect().left + node.getBoundingClientRect().width / 2);
    return match ? Number(match.dataset.stepIndex) : steps.length;
  }

  function clipKey(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const pickup = keyboardRef.current;
    if (event.key === "Escape" && pickup) {
      event.preventDefault();
      keyboardRef.current = undefined;
      setPreview(undefined);
      setAnnouncement(t("Reordering cancelled."));
      return;
    }
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (pickup?.index === index) {
        const target = pickup.insert > index ? pickup.insert - 1 : pickup.insert;
        keyboardRef.current = undefined;
        setPreview(undefined);
        onEnd();
        onChange(reorderTourStep(project, index, target));
        setAnnouncement(t("Reordering finished."));
      } else {
        keyboardRef.current = { index, insert: index };
        setPreview({ kind: "move", pointerId: -1, index, originX: 0, insert: index, moved: true });
        setAnnouncement(t("Clip picked up. Use arrow keys to choose a position, then Space or Enter to drop. Escape cancels."));
      }
      return;
    }
    if (!pickup || pickup.index !== index || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    event.stopPropagation();
    const insert = Math.max(0, Math.min(steps.length, pickup.insert + (event.key === "ArrowLeft" ? -1 : 1)));
    pickup.insert = insert;
    setPreview({ kind: "move", pointerId: -1, index, originX: 0, insert, moved: true });
    setAnnouncement(`${t("Position")} ${insert + 1} / ${steps.length}`);
  }
});

function boundaries(schedule: TourSchedule, project: PanoProjectDefinition): number[] {
  const points = schedule.clips.flatMap((clip) => {
    const scene = project.scenes.find((item) => item.id === clip.sceneId);
    return [clip.start, clip.start + clip.duration, ...(scene?.timeline?.keyframes.map((frame) => clip.start + frame.time) ?? [])];
  });
  return points;
}

function ticks(span: number, pps: number): number[] {
  const step = pps >= 64 ? 1 : pps >= 28 ? 2 : 5;
  const marks: number[] = [];
  for (let time = 0; time <= span + 0.001; time += step) marks.push(roundTourTime(time));
  return marks;
}

function scrollInto(scroll: HTMLDivElement | null, x: number) {
  if (!scroll) return;
  const margin = 48;
  if (x < scroll.scrollLeft + margin) scroll.scrollLeft = Math.max(0, x - margin);
  else if (x > scroll.scrollLeft + scroll.clientWidth - margin) scroll.scrollLeft = x - scroll.clientWidth + margin;
}
