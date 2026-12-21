import {
  forwardRef,
  useEffect,
  useId,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import type { PanoViewerHandle, PanoViewerState } from "@ericchen1990/pano-view";
import {
  SCENE_KEYFRAME_EASINGS,
  resolvedHotspotTransitions,
  type PanoHotspotTimeRange,
  type PanoHotspotTransition,
  type PanoProjectDefinition,
  type PanoSceneKeyframe,
  type PanoSceneKeyframeEasing,
} from "@ericchen1990/pano-view/data";
import { EditorMenu, openMenuAt, type MenuState } from "./context-menu";
import { ConceptHelp, useEditorOverlay } from "./field-help";
import { IconChevron, IconFit, IconMore, IconPause, IconPlay, IconZoomIn, IconZoomOut } from "./icons";
import type { Translate } from "./i18n";
import {
  insertTourStep,
  isVideoScene,
  removeTourKeyframe,
  removeTourStep,
  reorderTourStep,
  resolvedStepCamera,
  resolvedStepHotspotRange,
  sceneContentEnd,
  scenePlaybackEnd,
  setSceneDuration,
  setTourHotspotTimeRange,
  setTourKeyframe,
  setTourStepDuration,
  stepContentEnd,
} from "./tour-document";
import {
  dragTourTime,
  emptyRehearsal,
  locateTourTime,
  parseTimelineClock,
  roundTourTime,
  sceneEditSpan,
  scheduleTour,
  snapTourTime,
  tourTimeAt,
  type RehearsalFrame,
  type ScheduledClip,
  type TourSchedule,
  type UnscheduledClip,
} from "./tour-schedule";

export const SCENE_DRAG_TYPE = "application/x-pano-scene-id";
const LANE = 112;
const TIMELINE_MIN_HEIGHT = 168;
const TIMELINE_MAX_HEIGHT = 420;
const TIMELINE_CANVAS_RESERVE = 112;
const TIMELINE_COMPACT_WIDTH = 820;
const TIMELINE_NARROW_WIDTH = 520;

function timelineHeightBounds(centerHeight: number) {
  const max = Math.min(
    TIMELINE_MAX_HEIGHT,
    Math.max(120, centerHeight - TIMELINE_CANVAS_RESERVE),
  );
  return { min: Math.min(TIMELINE_MIN_HEIGHT, max), max };
}

export type TimelineSelection =
  | { kind: "step"; index: number }
  | { kind: "keyframe"; sceneId: string; time: number; stepIndex?: number }
  | { kind: "segment"; sceneId: string; time: number; stepIndex?: number }
  | { kind: "hotspot"; sceneId: string; hotspotId: string; stepIndex?: number };

export type TimelineHandle = {
  pause: () => void;
  togglePlay: () => void;
  seekScene: (sceneId: string) => void;
  cancelDrag: () => void;
  addHotspotTiming: (sceneId: string, hotspotId: string) => void;
  clearHotspotSelection: () => void;
};

type Drag =
  | { kind: "playhead"; pointerId: number }
  | { kind: "move"; pointerId: number; index: number; originX: number; insert: number; moved: boolean }
  | { kind: "resize"; pointerId: number; index: number; originX: number; duration: number; draft: number; video: boolean }
  | { kind: "keyframe"; pointerId: number; sceneId: string; origin: number; time: number }
  | { kind: "hotspot"; pointerId: number; sceneId: string; hotspotId: string; edge: "move" | "start" | "end" | "enter" | "exit"; originX: number; originStart: number; originEnd: number; start: number; end: number; enter?: PanoHotspotTransition; exit?: PanoHotspotTransition; moved: boolean };

type ClipView = (ScheduledClip & { pending: false }) | (UnscheduledClip & { start?: undefined });

function formatClock(time: number): string {
  const rounded = Math.max(0, roundTourTime(time));
  const minutes = Math.floor(rounded / 60);
  const seconds = (rounded - minutes * 60).toFixed(1).padStart(minutes ? 4 : 1, "0");
  return `${minutes}:${seconds}`;
}


function trackLocalX(clientX: number, canvas: HTMLElement | null): number {
  const ruler = canvas?.querySelector(".pne-timeline-ruler");
  const origin = ruler?.getBoundingClientRect().left ?? canvas?.getBoundingClientRect().left ?? 0;
  return clientX - origin;
}

export const TourTimeline = forwardRef<TimelineHandle, {
  project: PanoProjectDefinition;
  activeSceneId?: string;
  selectedHotspotId?: string;
  suspended: boolean;
  /** Hide the timeline without forgetting whether it was open. */
  hidden?: boolean;
  rehearsalRef: RefObject<RehearsalFrame | null>;
  viewerRef: RefObject<PanoViewerHandle | null>;
  onChange: (project: PanoProjectDefinition) => void;
  onBegin: () => void;
  onEnd: () => void;
  onActivateScene: (sceneId: string) => void;
  onSelectHotspot: (sceneId: string, hotspotId: string, options?: { revealInspector?: boolean }) => void;
  onSelectionChange: (selection: TimelineSelection | undefined) => void;
  getView: () => PanoViewerState | undefined;
  t: Translate;
}>(function TourTimeline({
  project,
  activeSceneId,
  selectedHotspotId,
  suspended,
  hidden = false,
  rehearsalRef,
  viewerRef,
  onChange,
  onBegin,
  onEnd,
  onActivateScene,
  onSelectHotspot,
  onSelectionChange,
  getView,
  t,
}, ref) {
  const helpId = useId();
  const overlay = useEditorOverlay();
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const pickerButtonRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);
  const timelineRootRef = useRef<HTMLElement>(null);
  const heightLimitRef = useRef({ min: TIMELINE_MIN_HEIGHT, max: TIMELINE_MAX_HEIGHT });
  const [open, setOpen] = useState(true);
  const [height, setHeight] = useState(248);
  const [timelineWidth, setTimelineWidth] = useState(0);
  const [pps, setPps] = useState(48);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selection, setSelection] = useState<TimelineSelection>();
  const [mediaDurations, setMediaDurations] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [dropIndex, setDropIndex] = useState<number>();
  const [preview, setPreview] = useState<Drag>();
  const [hotspotsOpen, setHotspotsOpen] = useState(true);
  const [revealTiming, setRevealTiming] = useState<{ sceneId: string; hotspotId: string; stepIndex?: number }>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hotspotQuery, setHotspotQuery] = useState("");
  const [pickerBox, setPickerBox] = useState({ left: 0, top: 0, width: 220, maxHeight: 240 });
  const [menu, setMenu] = useState<MenuState>();
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [clockDraft, setClockDraft] = useState<string>();
  const [snapAt, setSnapAt] = useState<number>();
  const [previewStop, setPreviewStop] = useState<number>();
  const [reach, setReach] = useState(0);
  const [durationDraft, setDurationDraft] = useState<string>();
  const [selectionMenuOpen, setSelectionMenuOpen] = useState(false);
  const fitted = useRef(false);
  const userZoomed = useRef(false);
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
  const mediaDuration = activeSceneId ? mediaDurations[activeSceneId] : undefined;
  const contentEnd = sceneContentEnd(activeScene);
  const playbackEnd = hasTour ? schedule.knownDuration : scenePlaybackEnd(activeScene, mediaDuration);
  const localSpan = sceneEditSpan(playbackEnd, contentEnd, time, reach);
  const detailSpan = focus
    ? Math.max(focus.duration, stepContentEnd(project, focus.index))
    : hasTour ? 0 : localSpan;
  const trackSpan = hasTour ? Math.max(schedule.knownDuration, detailOrigin + detailSpan, 1) : localSpan;
  const trackWidth = LANE + Math.max(320, trackSpan * pps + 48);
  const sharedCount = new Map<string, number>();
  for (const step of steps) sharedCount.set(step.sceneId, (sharedCount.get(step.sceneId) ?? 0) + 1);
  const hotspots = detailScene?.hotspots ?? [];
  const hotspotRange = (hotspotId: string) => detailScene
    ? resolvedStepHotspotRange(project, focus?.index, detailScene.id, hotspotId)
    : undefined;
  const timedHotspots = hotspots.filter((hotspot) => hotspotRange(hotspot.id) || (preview?.kind === "hotspot" && preview.hotspotId === hotspot.id));
  const untimedHotspots = hotspots.filter((hotspot) => !hotspotRange(hotspot.id));
  const timedCount = hotspots.filter((hotspot) => hotspotRange(hotspot.id)).length;
  const selectedUntimed = untimedHotspots.find((hotspot) => hotspot.id === selectedHotspotId);
  const query = hotspotQuery.trim().toLowerCase();
  const filteredUntimed = untimedHotspots.filter((hotspot) => {
    const name = (hotspot.label || hotspot.id).toLowerCase();
    return !query || name.includes(query) || hotspot.id.toLowerCase().includes(query);
  });

  const api = useRef({
    time,
    playing,
    open,
    pps,
    hasTour,
    schedule,
    localSpan,
    playbackEnd,
    detailOrigin,
    project,
    activeSceneId,
    suspended,
    hidden,
    t,
    viewerRef,
    onChange,
    onBegin,
    onEnd,
    onActivateScene,
    onSelectHotspot,
    onSelectionChange,
  });
  api.current = {
    time, playing, open, pps, hasTour, schedule, localSpan, playbackEnd, detailOrigin, project, activeSceneId, suspended, hidden, t,
    viewerRef, onChange, onBegin, onEnd, onActivateScene, onSelectHotspot, onSelectionChange,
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
      enabled: current.open && !current.hidden && !current.suspended,
      sceneId,
      stepIndex: follow ? location?.index : undefined,
      localTime,
      applyView,
      playing: playingNow,
      generation: bump ? previous.generation + 1 : previous.generation,
      video: Boolean(sceneId && isVideoScene(current.project.scenes.find((scene) => scene.id === sceneId))),
      transition: follow && location ? current.project.tour?.steps[location.index]?.transition : undefined,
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

  const playheadMax = () => api.current.hasTour ? api.current.schedule.knownDuration : Math.max(api.current.localSpan, api.current.time);
  const clampPlayhead = (next: number) => {
    const safe = Math.max(0, next);
    if (api.current.hasTour) return Math.min(safe, api.current.schedule.knownDuration);
    if (safe > api.current.localSpan) setReach(roundTourTime(safe + 2));
    return safe;
  };

  const commitTime = (next: number, applyView: boolean, bump = false) => {
    const clamped = clampPlayhead(next);
    api.current.time = clamped;
    setClockDraft(undefined);
    setTime(clamped);
    writeFrame(applyView, bump, api.current.playing);
  };

  const restartIfEnded = () => {
    const current = api.current;
    const ended = current.hasTour
      ? current.schedule.complete && current.time >= current.schedule.knownDuration
      : current.playbackEnd > 0 && current.time >= current.playbackEnd;
    if (!ended) return;
    current.time = 0;
    setTime(0);
  };

  const addTiming = (sceneId: string, hotspotId: string) => {
    const current = api.current;
    const scene = current.project.scenes.find((item) => item.id === sceneId);
    const hotspot = scene?.hotspots?.find((item) => item.id === hotspotId);
    if (!hotspot || hotspot.locked || resolvedStepHotspotRange(current.project, locateTourTime(current.schedule, current.time)?.index, sceneId, hotspotId)) return;
    const location = current.hasTour ? locateTourTime(current.schedule, current.time) : undefined;
    const sameScene = !current.hasTour || location?.sceneId === sceneId;
    const start = roundTourTime(sameScene ? (location?.localTime ?? current.time) : 0);
    current.onBegin();
    current.onChange(setTourHotspotTimeRange(current.project, sameScene ? location?.index : undefined, sceneId, hotspotId, { start, end: roundTourTime(start + 2) }));
    current.onEnd();
    current.onSelectHotspot(sceneId, hotspotId);
    setOpen(true);
    setHotspotsOpen(true);
    setPickerOpen(false);
    setRevealTiming({ sceneId, hotspotId, stepIndex: sameScene ? location?.index : undefined });
  };
  const addTimingRef = useRef(addTiming);
  addTimingRef.current = addTiming;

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
        restartIfEnded();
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
      const clips = api.current.schedule.clips.filter((item) => item.sceneId === sceneId);
      const clip = clips.find((item) => item.start >= api.current.time) ?? clips.at(-1);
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
    addHotspotTiming: (sceneId: string, hotspotId: string) => addTimingRef.current(sceneId, hotspotId),
    clearHotspotSelection: () => {
      setSelection((current) => {
        if (current?.kind !== "hotspot") return current;
        api.current.onSelectionChange(undefined);
        return undefined;
      });
    },
  }), [rehearsalRef, t, viewerRef]);

  useEffect(() => {
    if (dragRef.current?.kind === "playhead") return;
    if (hidden) {
      if (playing) setPlaying(false);
      viewerRef.current?.getVideo()?.pause();
      writeFrame(false, false, false);
      return;
    }
    writeFrame(false, false, playing);
  }, [time, open, suspended, hidden, project, activeSceneId, mediaDurations, playing]);

  const selectionCallback = useRef(onSelectionChange);
  selectionCallback.current = onSelectionChange;
  useEffect(() => {
    setReach(0);
  }, [activeSceneId, hasTour]);

  useEffect(() => {
    if (!selectedHotspotId || !activeSceneId) return;
    const next = { kind: "hotspot", sceneId: activeSceneId, hotspotId: selectedHotspotId, stepIndex: focus?.index } as const;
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
        const limit = current.playbackEnd;
        if (!(limit > 0)) {
          pause();
          return;
        }
        const next = Math.min(limit, current.time + delta);
        current.time = next;
        setClockDraft(undefined);
        setTime(next);
        writeFrame(true, false, true);
        scrollInto(scrollRef.current, LANE + next * current.pps);
        if (previewStop !== undefined && next >= previewStop) {
          pause();
          setPreviewStop(undefined);
          return;
        }
        if (next >= limit) pause();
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
      setClockDraft(undefined);
      setTime(next);
      writeFrame(true, false, true);
      scrollInto(scrollRef.current, LANE + next * current.pps);
      if (previewStop !== undefined && next >= previewStop) {
        pause();
        setPreviewStop(undefined);
        return;
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [playing, previewStop]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const current = api.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const localX = trackLocalX(event.clientX, canvas);
      if (drag.kind === "playhead") {
        const rawTime = localX / current.pps;
        const snapped = event.altKey ? roundTourTime(rawTime) : snapTourTime(rawTime, playheadSnapPoints(current), Math.max(0.08, 8 / current.pps));
        const nextTime = Math.max(0, snapped);
        if (!current.hasTour && nextTime > current.localSpan) setReach(roundTourTime(nextTime + 2));
        current.time = current.hasTour ? Math.min(nextTime, current.schedule.knownDuration) : nextTime;
        setSnapAt(event.altKey || snapped === roundTourTime(rawTime) ? undefined : current.time);
        setClockDraft(undefined);
        setTime(current.time);
        writeFrame(true, false, false);
        scrollInto(scrollRef.current, LANE + current.time * current.pps);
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
        const frames = resolvedStepCamera(current.project, locateTourTime(current.schedule, current.time)?.index, drag.sceneId);
        const index = frames.findIndex((frame) => frame.time === drag.origin);
        const previous = index > 0 ? frames[index - 1]!.time + 0.1 : 0;
        const nextFrame = index >= 0 && index < frames.length - 1 ? frames[index + 1]!.time - 0.1 : Number.POSITIVE_INFINITY;
        const target = snapTourTime(Math.min(nextFrame, Math.max(previous, localX / current.pps - current.detailOrigin)), [previous, nextFrame], Math.max(0.08, 8 / current.pps));
        if (target >= nextFrame || target <= previous - 0.05) return;
        drag.time = target;
        setPreview({ ...drag });
        return;
      }
      const pixelDelta = event.clientX - drag.originX;
      const minimum = 0.1;
      const threshold = Math.max(0.08, 8 / current.pps);
      const points = event.altKey ? [] : hotspotSnapPoints(current, drag.hotspotId);
      const snap = (origin: number) => {
        const next = dragTourTime(origin, pixelDelta, current.pps);
        return event.altKey ? next : snapTourTime(next, points, threshold);
      };
      drag.moved = drag.moved || Math.abs(pixelDelta) >= 2;
      if (drag.edge === "move") {
        const length = drag.originEnd - drag.originStart;
        const start = Math.max(0, snap(drag.originStart));
        drag.start = start;
        drag.end = roundTourTime(start + length);
        setSnapAt(nearPoint(points, start) ? current.detailOrigin + start : undefined);
      } else if (drag.edge === "start") {
        drag.start = Math.max(0, Math.min(drag.originEnd - minimum, snap(drag.originStart)));
        drag.end = drag.originEnd;
        setSnapAt(nearPoint(points, drag.start) ? current.detailOrigin + drag.start : undefined);
      } else if (drag.edge === "end") {
        drag.start = drag.originStart;
        drag.end = Math.max(drag.originStart + minimum, snap(drag.originEnd));
        setSnapAt(nearPoint(points, drag.end) ? current.detailOrigin + drag.end : undefined);
      } else if (drag.edge === "enter") {
        const duration = Math.max(0, Math.min(drag.originEnd - drag.originStart, roundTourTime(snap(drag.originStart) - drag.originStart)));
        drag.enter = duration > 0 ? { effect: drag.enter?.effect ?? "fade", duration } : undefined;
        drag.start = drag.originStart;
        drag.end = drag.originEnd;
      } else {
        const duration = Math.max(0, Math.min(drag.originEnd - drag.originStart, roundTourTime(drag.originEnd - snap(drag.originEnd))));
        drag.exit = duration > 0 ? { effect: drag.exit?.effect ?? "fade", duration } : undefined;
        drag.start = drag.originStart;
        drag.end = drag.originEnd;
      }
      setPreview({ ...drag });
    };
    const finish = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = undefined;
      setPreview(undefined);
      setSnapAt(undefined);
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
        const frame = resolvedStepCamera(current.project, locateTourTime(current.schedule, current.time)?.index, drag.sceneId).find((item) => item.time === drag.origin);
        if (!frame || frame.time === drag.time) return;
        current.onChange(setTourKeyframe(current.project, locateTourTime(current.schedule, current.time)?.index, drag.sceneId, { ...frame, time: drag.time }, drag.origin));
        const next = { kind: "keyframe", sceneId: drag.sceneId, time: drag.time, stepIndex: locateTourTime(current.schedule, current.time)?.index } as const;
        setSelection(next);
        current.onSelectionChange(next);
        return;
      }
      if (!drag.moved) return;
      current.onChange(setTourHotspotTimeRange(current.project, locateTourTime(current.schedule, current.time)?.index, drag.sceneId, drag.hotspotId, rangeWithTransitions(drag)));
    };
    const cancel = () => {
      if (!dragRef.current) return;
      dragRef.current = undefined;
      setPreview(undefined);
      setSnapAt(undefined);
      api.current.onEnd();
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

  useLayoutEffect(() => {
    if (!pickerOpen || !overlay || !pickerButtonRef.current) return;
    const place = () => {
      if (!pickerButtonRef.current || !overlay) return;
      const host = overlay.getBoundingClientRect();
      const anchor = pickerButtonRef.current.getBoundingClientRect();
      const viewport = document.documentElement;
      const leftBound = Math.max(0, host.left) + 8;
      const rightBound = Math.min(viewport.clientWidth, host.right) - 8;
      const topBound = Math.max(0, host.top) + 8;
      const bottomBound = Math.min(viewport.clientHeight, host.bottom) - 8;
      const width = Math.min(240, Math.max(180, rightBound - leftBound));
      const below = bottomBound - anchor.bottom - 8;
      const above = anchor.top - topBound - 8;
      const needed = pickerRef.current?.scrollHeight ?? 280;
      const useBelow = below >= Math.min(needed, 160) && below >= above;
      const maxHeight = Math.max(0, useBelow ? below : above);
      const height = Math.min(needed, maxHeight);
      setPickerBox({
        width,
        maxHeight,
        left: Math.max(leftBound, Math.min(anchor.left, rightBound - width)) - host.left,
        top: (useBelow ? anchor.bottom + 8 : Math.max(topBound, anchor.top - height - 8)) - host.top,
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(overlay);
    if (pickerRef.current) observer.observe(pickerRef.current);
    const close = (event: PointerEvent) => {
      if (pickerButtonRef.current?.contains(event.target as Node)) return;
      if ((event.target as HTMLElement | null)?.closest?.(".pne-hotspot-picker")) return;
      setPickerOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setPickerOpen(false);
      }
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("resize", place);
    const scroll = scrollRef.current;
    scroll?.addEventListener("scroll", place);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", place);
      scroll?.removeEventListener("scroll", place);
    };
  }, [overlay, pickerOpen, hotspotQuery, filteredUntimed.length]);

  useLayoutEffect(() => {
    if (!open || hidden || fitted.current || userZoomed.current) return;
    const width = (scrollRef.current?.clientWidth ?? 0) - LANE - 16;
    if (width <= 0) return;
    setPps(Math.max(16, Math.min(240, width / Math.max(trackSpan, 1))));
    fitted.current = true;
  }, [open, hidden, trackSpan]);

  useLayoutEffect(() => {
    if (!revealTiming || !open || hidden || !hotspotsOpen) return;
    const scroll = scrollRef.current;
    const canvas = canvasRef.current;
    if (!scroll || !canvas) return;
    const range = [...canvas.querySelectorAll<HTMLElement>(".pne-timeline-range")].find((node) => (
      node.dataset.sceneId === revealTiming.sceneId && node.dataset.hotspotId === revealTiming.hotspotId
    ));
    if (!range) return;
    revealTimelineRange(scroll, range);
    setRevealTiming(undefined);
  }, [revealTiming, open, hidden, hotspotsOpen, project, timedCount, pps, detailOrigin]);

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
    if (resolvedStepCamera(project, focus?.index, scene.id).some((item) => item.time === frame.time)) return;
    onEnd();
    onChange(setTourKeyframe(project, focus?.index, scene.id, frame));
    choose({ kind: "keyframe", sceneId: scene.id, time: frame.time, stepIndex: focus?.index });
  };

  const clips: ClipView[] = [
    ...schedule.clips.map((clip) => ({ ...clip, pending: false as const })),
    ...schedule.blocked,
  ];
  const overrun = Boolean(focus && stepContentEnd(project, focus.index) > focus.duration + 0.001);
  const totalLabel = !hasTour
    ? formatClock(playbackEnd)
    : schedule.complete ? formatClock(schedule.knownDuration) : `${formatClock(schedule.knownDuration)}+`;

  const removeStep = (index: number) => {
    onEnd();
    onChange(removeTourStep(project, index));
    choose(undefined);
  };
  const removeKeyframe = (sceneId: string, frameTime: number) => {
    onEnd();
    onChange(removeTourKeyframe(project, focus?.index, sceneId, frameTime));
    choose(undefined);
  };
  const clearTiming = (sceneId: string, hotspotId: string) => {
    onBegin();
    onChange(setTourHotspotTimeRange(project, focus?.index, sceneId, hotspotId, undefined));
    onEnd();
  };
  const setSelectedEdge = (edge: "start" | "end") => {
    if (!detailScene || !selectedHotspotId) return;
    const range = hotspotRange(selectedHotspotId);
    if (!range) return;
    const local = focus && located ? located.localTime : time;
    const next = edge === "start"
      ? { ...range, start: roundTourTime(Math.max(0, Math.min(range.end - 0.1, local))) }
      : { ...range, end: roundTourTime(Math.max(range.start + 0.1, local)) };
    onBegin();
    onChange(setTourHotspotTimeRange(project, focus?.index, detailScene.id, selectedHotspotId, next));
    onEnd();
  };
  const commitSceneDuration = (raw: string | undefined) => {
    if (!activeSceneId || !activeScene || isVideoScene(activeScene)) return;
    const trimmed = raw?.trim() ?? "";
    if (!trimmed) {
      onChange(setSceneDuration(project, activeSceneId, undefined));
      setNotice("");
      return;
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value <= 0) return;
    const minimum = sceneContentEnd(activeScene);
    if (value + 0.001 < minimum) {
      setNotice(`${t("Scene duration cannot be shorter than")} ${roundTourTime(minimum)}s`);
      return;
    }
    onChange(setSceneDuration(project, activeSceneId, roundTourTime(value)));
    setNotice("");
  };
  const previewSelectedSegment = () => {
    if (!detailScene || (selection?.kind !== "segment" && selection?.kind !== "keyframe")) return;
    const frames = resolvedStepCamera(project, focus?.index, detailScene.id);
    const startFrame = frames.find((frame) => frame.time === selection.time);
    const endFrame = frames.find((frame) => frame.time > selection.time);
    if (!startFrame || !endFrame) return;
    const start = hasTour && focus ? focus.start + startFrame.time : startFrame.time;
    const stop = hasTour && focus ? focus.start + endFrame.time : endFrame.time;
    commitTime(start, true, true);
    setPreviewStop(stop);
    restartIfEnded();
    setPlaying(true);
  };
  const previewSelectedRange = () => {
    if (!selectedHotspotId) return;
    const range = hotspotRange(selectedHotspotId);
    if (!range) return;
    const lead = Math.max(0.2, range.enter?.duration ?? 0);
    const startLocal = Math.max(0, range.start - lead);
    const stopLocal = range.end + 0.15;
    const start = hasTour && focus ? focus.start + startLocal : startLocal;
    const stop = hasTour && focus ? Math.min(focus.start + (focus.duration ?? stopLocal), focus.start + stopLocal) : stopLocal;
    commitTime(start, true, true);
    setPreviewStop(stop);
    restartIfEnded();
    setPlaying(true);
  };
  const zoomAround = (factor: number, clientX?: number) => {
    userZoomed.current = true;
    const scroll = scrollRef.current;
    const next = Math.max(16, Math.min(240, pps * factor));
    const anchorTime = clientX !== undefined && canvasRef.current
      ? Math.max(0, trackLocalX(clientX, canvasRef.current) / pps)
      : time;
    setPps(next);
    if (scroll) {
      const viewX = clientX !== undefined ? clientX - scroll.getBoundingClientRect().left : LANE + (time * pps) - scroll.scrollLeft;
      scroll.scrollLeft = Math.max(0, LANE + anchorTime * next - viewX);
    }
  };
  const fitTimeline = () => {
    const width = (scrollRef.current?.clientWidth ?? 640) - LANE - 16;
    userZoomed.current = true;
    setPps(Math.max(16, Math.min(240, width / Math.max(trackSpan, 1))));
  };
  const compactTimeline = timelineWidth > 0 && timelineWidth <= TIMELINE_COMPACT_WIDTH;
  const narrowTimeline = timelineWidth > 0 && timelineWidth <= TIMELINE_NARROW_WIDTH;

  useLayoutEffect(() => {
    const node = timelineRootRef.current;
    const center = node?.parentElement;
    if (!node || !center || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      setTimelineWidth(node.clientWidth);
      const bounds = timelineHeightBounds(center.clientHeight);
      heightLimitRef.current = bounds;
      setHeight((current) => Math.min(bounds.max, Math.max(bounds.min, current)));
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    observer.observe(center);
    return () => observer.disconnect();
  }, [hidden, open]);

  useEffect(() => {
    if (!overflowOpen && !selectionMenuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (overflowOpen && !overflowRef.current?.contains(target)) setOverflowOpen(false);
      if (selectionMenuOpen && !(target instanceof Element && target.closest(".pne-timeline-selection .pne-more"))) {
        setSelectionMenuOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (overflowOpen) setOverflowOpen(false);
      if (selectionMenuOpen) setSelectionMenuOpen(false);
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [overflowOpen, selectionMenuOpen]);

  useEffect(() => {
    if (!compactTimeline) setOverflowOpen(false);
  }, [compactTimeline]);

  if (hidden) return null;
  if (!open) {
    return (
      <section ref={timelineRootRef} className="pne-timeline" data-open="false" aria-label={t("Timeline")}>
        <button
          type="button"
          className="pne-timeline-toggle"
          aria-expanded={false}
          aria-label={t("Show timeline")}
          data-tip={t("Show timeline")}
          onClick={() => setOpen(true)}
        >
          <IconChevron className="pne-collapse-up" />
        </button>
      </section>
    );
  }
  return (
    <section
      ref={timelineRootRef}
      className="pne-timeline"
      data-open="true"
      style={{ height }}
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
          const move = (pointer: PointerEvent) => {
            const bounds = heightLimitRef.current;
            setHeight(Math.min(bounds.max, Math.max(bounds.min, start + startY - pointer.clientY)));
          };
          const end = () => {
            target.removeEventListener("pointermove", move);
            target.removeEventListener("pointerup", end);
          };
          target.addEventListener("pointermove", move);
          target.addEventListener("pointerup", end);
        }}
      /> : null}
      <button
        type="button"
        className="pne-timeline-toggle"
        aria-expanded={true}
        aria-label={t("Hide timeline")}
        data-tip={t("Hide timeline")}
        onClick={() => setOpen(false)}
      >
        <IconChevron className="pne-collapse-down" />
      </button>
      <header className="pne-timeline-toolbar">
        <div className="pne-timeline-group" role="group" aria-label={t("Playback")}>
          <button
            type="button"
            className="pne-icon-button"
            aria-label={t(playing ? "Pause" : "Play")}
            data-tip={`${t(playing ? "Pause" : "Play")} (Space)`}
            disabled={(!activeScene && !hasTour) || (!hasTour && !(playbackEnd > 0))}
            onClick={() => {
              setClockDraft(undefined);
              if (playing) pause();
              else {
                restartIfEnded();
                setPlaying(true);
              }
            }}
          >
            {playing ? <IconPause /> : <IconPlay />}
          </button>
          <label className="pne-timeline-clock">
            <input
              value={clockDraft ?? formatClock(time)}
              aria-label={t("Playhead time")}
              onFocus={() => setClockDraft(formatClock(time))}
              onChange={(event) => setClockDraft(event.currentTarget.value)}
              onBlur={() => {
                const parsed = clockDraft === undefined ? undefined : parseTimelineClock(clockDraft);
                setClockDraft(undefined);
                if (parsed === undefined) return;
                commitTime(parsed, true, true);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                const parsed = parseTimelineClock(event.currentTarget.value);
                setClockDraft(undefined);
                if (parsed !== undefined) commitTime(parsed, true, true);
                event.currentTarget.blur();
              }}
            />
            {!hasTour && activeScene && !isVideoScene(activeScene) ? (
              <>
                <span>/</span>
                <input
                  className="pne-timeline-duration"
                  inputMode="decimal"
                  value={durationDraft ?? (activeScene.timeline?.duration !== undefined ? String(activeScene.timeline.duration) : "")}
                  placeholder={playbackEnd > 0 ? String(roundTourTime(playbackEnd)) : t("Auto")}
                  aria-label={t("Scene duration (seconds)")}
                  onFocus={() => {
                    onBegin();
                    setDurationDraft(activeScene.timeline?.duration !== undefined ? String(activeScene.timeline.duration) : "");
                  }}
                  onChange={(event) => setDurationDraft(event.currentTarget.value)}
                  onBlur={(event) => {
                    commitSceneDuration(event.currentTarget.value);
                    setDurationDraft(undefined);
                    onEnd();
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    commitSceneDuration(event.currentTarget.value);
                    setDurationDraft(undefined);
                    event.currentTarget.blur();
                  }}
                />
                <button
                  type="button"
                  disabled={activeScene.timeline?.duration === undefined}
                  onClick={() => {
                    if (!activeSceneId) return;
                    onEnd();
                    onChange(setSceneDuration(project, activeSceneId, undefined));
                    setNotice("");
                  }}
                >{t("Auto")}</button>
              </>
            ) : <span>/ {totalLabel}</span>}
          </label>
          <span className="pne-timeline-scope">
            {hasTour && focus
              ? `${t("Tour step")} ${focus.index + 1}${located ? ` · ${formatClock(located.localTime)}` : ""}`
              : t("Scene time")}
          </span>
          <ConceptHelp
            label={t("Rehearsal")}
            help={t("Rehearsal previews the tour in the editor. It does not save or export.")}
            action={t("Field help")}
          />
        </div>
        <div className="pne-timeline-group pne-timeline-secondary">
          <button type="button" disabled={!activeSceneId} onClick={() => {
            if (!activeSceneId) return;
            onEnd();
            onChange(insertTourStep(project, activeSceneId, steps.length));
            setOpen(true);
          }}>{t("Insert current scene")}</button>
          <button type="button" disabled={!detailScene && !activeScene} onClick={captureKeyframe}>{t("Add keyframe from current view")}</button>
        </div>
        <div className="pne-timeline-group pne-timeline-scale" role="group" aria-label={t("Timeline scale")}>
          <button type="button" className="pne-icon-button" aria-label={t("Zoom out")} data-tip={t("Zoom out")} onClick={() => zoomAround(1 / 1.25)}><IconZoomOut /></button>
          <button type="button" className="pne-icon-button" aria-label={t("Zoom in")} data-tip={t("Zoom in")} onClick={() => zoomAround(1.25)}><IconZoomIn /></button>
          <button type="button" className="pne-icon-button" aria-label={t("Fit timeline")} data-tip={t("Fit timeline")} onClick={fitTimeline}><IconFit /></button>
        </div>
        <div className="pne-more pne-timeline-overflow" ref={overflowRef}>
          <button
            type="button"
            className="pne-icon-button"
            aria-haspopup="menu"
            aria-expanded={overflowOpen}
            aria-label={t("More")}
            data-tip={t("More")}
            onClick={() => setOverflowOpen((value) => !value)}
          >
            <IconMore />
          </button>
          {overflowOpen ? (
            <div className="pne-more-menu" role="menu">
              <button type="button" role="menuitem" disabled={!activeSceneId} onClick={() => {
                setOverflowOpen(false);
                if (!activeSceneId) return;
                onEnd();
                onChange(insertTourStep(project, activeSceneId, steps.length));
                setOpen(true);
              }}>{t("Insert current scene")}</button>
              <button type="button" role="menuitem" disabled={!detailScene && !activeScene} onClick={() => {
                setOverflowOpen(false);
                captureKeyframe();
              }}>{t("Add keyframe from current view")}</button>
              {narrowTimeline ? (
                <>
                  <button type="button" role="menuitem" onClick={() => {
                    setOverflowOpen(false);
                    zoomAround(1 / 1.25);
                  }}>{t("Zoom out")}</button>
                  <button type="button" role="menuitem" onClick={() => {
                    setOverflowOpen(false);
                    zoomAround(1.25);
                  }}>{t("Zoom in")}</button>
                  <button type="button" role="menuitem" onClick={() => {
                    setOverflowOpen(false);
                    fitTimeline();
                  }}>{t("Fit timeline")}</button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>
      <TimelineSelectionBar
        project={project}
        selection={selection}
        preview={preview}
        detailScene={detailScene}
        focusIndex={focus?.index}
        selectedHotspotId={selectedHotspotId}
        hotspotRange={hotspotRange}
        menuOpen={selectionMenuOpen}
        t={t}
        onMenuOpen={setSelectionMenuOpen}
        onPreviewRange={previewSelectedRange}
        onPreviewSegment={previewSelectedSegment}
        onSetEdge={setSelectedEdge}
        onClearTiming={() => detailScene && selectedHotspotId && clearTiming(detailScene.id, selectedHotspotId)}
        onEasing={(easing) => {
          if (!detailScene || (selection?.kind !== "keyframe" && selection?.kind !== "segment")) return;
          const frames = resolvedStepCamera(project, focus?.index, detailScene.id);
          const frame = frames.find((item) => item.time === selection.time);
          const next = frames.find((item) => item.time > selection.time);
          if (!frame || !next) return;
          onBegin();
          const updated = { ...frame };
          if (!easing || easing === "linear") delete updated.easing;
          else updated.easing = easing;
          onChange(setTourKeyframe(project, focus?.index, detailScene.id, updated, frame.time));
          onEnd();
        }}
      />
      {open ? (
        <div
          className="pne-timeline-scroll"
          ref={scrollRef}
          onWheel={(event) => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            userZoomed.current = true;
            zoomAround(event.deltaY > 0 ? 0.9 : 1.1, event.clientX);
          }}
        >
          <div
            className="pne-timeline-canvas"
            ref={canvasRef}
            style={{ width: trackWidth }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              if ((event.target as HTMLElement).closest("button, input, .pne-timeline-range, .pne-timeline-clip, .pne-timeline-key, .pne-playhead-handle, .pne-timeline-ruler, .pne-hotspot-track-head")) return;
              beginPlayhead(event);
            }}
          >
            <div
              className="pne-timeline-ruler"
              role="slider"
              aria-label={t("Playhead")}
              aria-valuemin={0}
              aria-valuemax={hasTour ? schedule.knownDuration : Math.max(localSpan, time)}
              aria-valuenow={roundTourTime(time)}
              aria-valuetext={formatClock(time)}
              tabIndex={0}
              onPointerDown={(event) => beginPlayhead(event)}
              onKeyDown={(event) => {
                if (event.key === "Home") {
                  event.preventDefault();
                  commitTime(0, false, true);
                  return;
                }
                if (event.key === "End") {
                  event.preventDefault();
                  commitTime(hasTour ? schedule.knownDuration : playbackEnd || localSpan, false, true);
                  return;
                }
                const delta = event.key === "ArrowRight" ? 0.1 : event.key === "ArrowLeft" ? -0.1 : 0;
                if (!delta) return;
                event.preventDefault();
                commitTime(time + delta, false, true);
              }}
            >
              {ticks(trackSpan, pps).map((tick) => (
                <span key={tick} style={{ left: tick * pps }}>{formatClock(tick)}</span>
              ))}
              <div
                className="pne-playhead-handle"
                style={{ left: Math.min(time, trackSpan) * pps }}
                onPointerDown={(event) => beginPlayhead(event)}
              />
            </div>
            <div
              className="pne-playhead-hit"
              style={{ left: Math.min(time, trackSpan) * pps }}
              onPointerDown={(event) => beginPlayhead(event)}
            />
              <div className="pne-playhead" style={{ left: Math.min(time, trackSpan) * pps }} />
              {snapAt !== undefined ? <div className="pne-snap-line" style={{ left: snapAt * pps }} /> : null}
              <div className="pne-timeline-ticks" aria-hidden="true">
                {ticks(trackSpan, pps).map((tick) => <span key={tick} style={{ left: tick * pps }} />)}
              </div>
            <div
              className="pne-timeline-lane"
              data-lane="clips"
              onDragOver={(event) => overScene(event)}
              onDrop={(event) => dropScene(event)}
              onDragLeave={() => setDropIndex(undefined)}
            >
              <span className="pne-timeline-label" title={t("Clips")}>{t("Clips")}</span>
              {!clips.length ? (
                <p className="pne-timeline-empty">
                  {t("Drag a scene here to start the tour.")}
                  {activeSceneId ? <button type="button" onClick={() => {
                    onEnd();
                    onChange(insertTourStep(project, activeSceneId, steps.length));
                    setOpen(true);
                  }}>{t("Insert current scene")}</button> : null}
                </p>
              ) : null}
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
                    title={title}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const resize = timed && event.clientX >= rect.right - 12;
                      const next: Drag = resize
                        ? { kind: "resize", pointerId: event.pointerId, index: clip.index, originX: event.clientX, duration: clip.duration ?? 8, draft: clip.duration ?? 8, video: clip.video }
                        : { kind: "move", pointerId: event.pointerId, index: clip.index, originX: event.clientX, insert: clip.index, moved: false };
                      onBegin();
                      dragRef.current = next;
                      setPreview(next);
                    }}
                    onContextMenu={(event) => {
                      choose({ kind: "step", index: clip.index });
                      setMenu(openMenuAt(event, [{
                        id: "remove",
                        label: `${t("Remove from tour")}: ${title}`,
                        onSelect: () => removeStep(clip.index),
                      }]));
                    }}
                    onKeyDown={(event) => {
                      if ((event.key === "Delete" || event.key === "Backspace") && !keyboardRef.current) {
                        event.preventDefault();
                        event.stopPropagation();
                        removeStep(clip.index);
                        return;
                      }
                      if (event.key === "F10" && event.shiftKey) {
                        event.preventDefault();
                        event.stopPropagation();
                        const rect = event.currentTarget.getBoundingClientRect();
                        choose({ kind: "step", index: clip.index });
                        setMenu({
                          x: rect.left,
                          y: rect.bottom,
                          items: [{ id: "remove", label: `${t("Remove from tour")}: ${title}`, onSelect: () => removeStep(clip.index) }],
                        });
                        return;
                      }
                      clipKey(event, clip.index);
                    }}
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
              <span className="pne-timeline-label" title={t("Camera")}>{t("Camera")}</span>
              {(detailScene ? resolvedStepCamera(project, focus?.index, detailScene.id) : []).slice(0, -1).map((frame, index, list) => {
                const frames = detailScene ? resolvedStepCamera(project, focus?.index, detailScene.id) : [];
                const next = frames[index + 1];
                if (!next || !detailScene) return null;
                const start = preview?.kind === "keyframe" && preview.origin === frame.time ? preview.time : frame.time;
                const end = preview?.kind === "keyframe" && preview.origin === next.time ? preview.time : next.time;
                void list;
                return (
                  <button
                    key={`span-${frame.time}`}
                    type="button"
                    className="pne-timeline-span"
                    data-easing={frame.easing ?? "linear"}
                    data-selected={selection?.kind === "segment" && selection.time === frame.time ? "true" : "false"}
                    style={{ left: (detailOrigin + start) * pps, width: Math.max(8, (end - start) * pps) }}
                    aria-label={`${t("Camera segment")} ${formatClock(start)}–${formatClock(end)}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      choose({ kind: "segment", sceneId: detailScene.id, time: frame.time, stepIndex: focus?.index });
                    }}
                  />
                );
              })}
              {(detailScene ? resolvedStepCamera(project, focus?.index, detailScene.id) : []).map((frame) => {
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
                      onBegin();
                      dragRef.current = next;
                      setPreview(next);
                      choose({ kind: "keyframe", sceneId: detailScene.id, time: frame.time, stepIndex: focus?.index });
                    }}
                    onContextMenu={(event) => {
                      if (!detailScene) return;
                      choose({ kind: "keyframe", sceneId: detailScene.id, time: frame.time, stepIndex: focus?.index });
                      setMenu(openMenuAt(event, [{
                        id: "remove",
                        label: `${t("Remove keyframe")} ${shown}`,
                        onSelect: () => removeKeyframe(detailScene.id, frame.time),
                      }]));
                    }}
                    onKeyDown={(event) => {
                      if (!detailScene) return;
                      if (event.key === "Delete" || event.key === "Backspace") {
                        event.preventDefault();
                        event.stopPropagation();
                        removeKeyframe(detailScene.id, frame.time);
                      } else if (event.key === "F10" && event.shiftKey) {
                        event.preventDefault();
                        event.stopPropagation();
                        const rect = event.currentTarget.getBoundingClientRect();
                        choose({ kind: "keyframe", sceneId: detailScene.id, time: frame.time, stepIndex: focus?.index });
                        setMenu({
                          x: rect.left,
                          y: rect.bottom,
                          items: [{ id: "remove", label: `${t("Remove keyframe")} ${shown}`, onSelect: () => removeKeyframe(detailScene.id, frame.time) }],
                        });
                      }
                    }}
                  />
                );
              })}
            </div>
            <div className="pne-timeline-hotspots">
              <div className="pne-hotspot-track-head">
                <button
                  type="button"
                  className="pne-icon-button"
                  aria-expanded={hotspotsOpen && timedCount > 0}
                  aria-label={t(hotspotsOpen && timedCount ? "Collapse hotspot tracks" : "Expand hotspot tracks")}
                  data-tip={t(hotspotsOpen && timedCount ? "Collapse hotspot tracks" : "Expand hotspot tracks")}
                  disabled={!timedCount}
                  onClick={() => setHotspotsOpen((value) => !value)}
                >
                  <IconChevron className="pne-scene-chevron" data-expanded={hotspotsOpen && timedCount > 0} />
                </button>
                <span title={`${t("Hotspots")} · ${t("Timed")} ${timedCount}/${hotspots.length}`}>
                  {t("Hotspots")} · {t("Timed")} {timedCount}/{hotspots.length}
                </span>
                <button
                  ref={pickerButtonRef}
                  type="button"
                  disabled={!untimedHotspots.length || !detailScene}
                  onClick={() => {
                    setPickerOpen((value) => !value);
                    setHotspotQuery("");
                  }}
                >
                  {t("Add timing")}
                </button>
              </div>
              {selectedUntimed && detailScene ? (
                <button type="button" className="pne-timeline-inline" onClick={() => addTiming(detailScene.id, selectedUntimed.id)}>
                  {t("Add timing for the current hotspot")}
                </button>
              ) : null}
              {hotspotsOpen ? timedHotspots.map((hotspot) => {
                const stored = hotspotRange(hotspot.id);
                const draft = preview?.kind === "hotspot" && preview.hotspotId === hotspot.id ? preview : undefined;
                const range = draft ? rangeWithTransitions(draft) : stored;
                if (!range) return null;
                const name = hotspot.label || hotspot.id;
                const selected = selectedHotspotId === hotspot.id || (selection?.kind === "hotspot" && selection.hotspotId === hotspot.id);
                const width = Math.max(8, (range.end - range.start) * pps);
                const transitions = resolvedHotspotTransitions(range);
                const enterWidth = Math.max(0, transitions.enter * pps);
                const exitWidth = Math.max(0, transitions.exit * pps);
                return (
                  <div className="pne-timeline-row" key={hotspot.id} data-selected={selected ? "true" : "false"} data-locked={hotspot.locked ? "true" : "false"}>
                    <span className="pne-timeline-name" title={name}>{name}{hotspot.locked ? ` · ${t("Locked")}` : ""}</span>
                    <button
                      type="button"
                      className="pne-timeline-range"
                      data-scene-id={detailScene?.id}
                      data-hotspot-id={hotspot.id}
                      data-overrun={detailLimit !== undefined && range.end > detailLimit ? "true" : "false"}
                      data-selected={selected}
                      disabled={hotspot.locked}
                      style={{ left: (detailOrigin + range.start) * pps, width }}
                      aria-label={`${name} ${range.start}–${range.end}`}
                      title={selected || draft ? `${formatClock(range.start)}–${formatClock(range.end)} · ${roundTourTime(range.end - range.start)}s` : undefined}
                      onPointerDown={(event) => {
                        if (event.button !== 0 || !detailScene || hotspot.locked) return;
                        event.stopPropagation();
                        const rect = event.currentTarget.getBoundingClientRect();
                        const x = event.clientX - rect.left;
                        const inner = width >= 48;
                        const edge = x <= 8 ? "start"
                          : x >= rect.width - 8 ? "end"
                          : inner && enterWidth > 0 && Math.abs(x - enterWidth) <= 6 ? "enter"
                          : inner && exitWidth > 0 && Math.abs(x - (rect.width - exitWidth)) <= 6 ? "exit"
                          : "move";
                        const next: Drag = {
                          kind: "hotspot", pointerId: event.pointerId, sceneId: detailScene.id, hotspotId: hotspot.id,
                          edge, originX: event.clientX, originStart: range.start, originEnd: range.end,
                          start: range.start, end: range.end, enter: range.enter, exit: range.exit, moved: false,
                        };
                        onBegin();
                        dragRef.current = next;
                        setPreview(next);
                        onSelectHotspot(detailScene.id, hotspot.id, { revealInspector: false });
                      }}
                      onContextMenu={(event) => {
                        if (!detailScene) return;
                        onSelectHotspot(detailScene.id, hotspot.id);
                        setMenu(openMenuAt(event, [
                          { id: "edit", label: `${t("Edit hotspot")}: ${name}`, onSelect: () => onSelectHotspot(detailScene.id, hotspot.id) },
                          { id: "clear", label: `${t("Clear timing")}: ${name}`, onSelect: () => clearTiming(detailScene.id, hotspot.id) },
                        ]));
                      }}
                      onKeyDown={(event) => {
                        if (!detailScene) return;
                        if (event.key === "Delete" || event.key === "Backspace") {
                          event.preventDefault();
                          event.stopPropagation();
                          clearTiming(detailScene.id, hotspot.id);
                        } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                          event.preventDefault();
                          event.stopPropagation();
                          if (hotspot.locked) return;
                          const delta = event.key === "ArrowRight" ? 0.1 : -0.1;
                          const next = event.shiftKey
                            ? { ...range, end: roundTourTime(Math.max(range.start + 0.1, range.end + delta)) }
                            : event.altKey
                              ? { ...range, start: roundTourTime(Math.max(0, Math.min(range.end - 0.1, range.start + delta))) }
                              : { ...range, start: roundTourTime(Math.max(0, range.start + delta)), end: roundTourTime(range.end + delta) };
                          onBegin();
                          onChange(setTourHotspotTimeRange(project, focus?.index, detailScene.id, hotspot.id, next));
                          onEnd();
                        } else if (event.key === "F10" && event.shiftKey) {
                          event.preventDefault();
                          event.stopPropagation();
                          const rect = event.currentTarget.getBoundingClientRect();
                          onSelectHotspot(detailScene.id, hotspot.id);
                          setMenu({
                            x: rect.left,
                            y: rect.bottom,
                            items: [
                              { id: "edit", label: `${t("Edit hotspot")}: ${name}`, onSelect: () => onSelectHotspot(detailScene.id, hotspot.id) },
                              { id: "clear", label: `${t("Clear timing")}: ${name}`, onSelect: () => clearTiming(detailScene.id, hotspot.id) },
                            ],
                          });
                        }
                      }}
                    >
                      {enterWidth > 0 ? <span className="pne-timeline-fade" data-edge="enter" style={{ width: enterWidth }} /> : null}
                      {exitWidth > 0 ? <span className="pne-timeline-fade" data-edge="exit" style={{ width: exitWidth }} /> : null}
                      <span className="pne-timeline-handle" data-edge="start" />
                      <span className="pne-timeline-handle" data-edge="end" />
                      {selected && width >= 48 && enterWidth > 0 ? <span className="pne-timeline-handle" data-edge="enter" style={{ left: enterWidth }} /> : null}
                      {selected && width >= 48 && exitWidth > 0 ? <span className="pne-timeline-handle" data-edge="exit" style={{ left: width - exitWidth }} /> : null}
                    </button>
                  </div>
                );
              }) : null}
            </div>
            {overrun ? <p className="pne-timeline-note" role="status">{t("Some camera or hotspot times extend past a step on this scene.")}</p> : null}
          </div>
        </div>
      ) : null}
      {notice ? <p className="pne-timeline-note" role="status">{notice}</p> : null}
      <p className="pne-sr-only" id={helpId}>{t("Press Space or Enter to pick up a clip, arrow keys to move, and Space or Enter to drop. Escape cancels.")}</p>
      <span className="pne-sr-only" role="status">{announcement}</span>
      {menu ? <EditorMenu {...menu} label={t("Context menu")} onClose={() => setMenu(undefined)} /> : null}
      {pickerOpen && overlay ? createPortal(
        <div
          ref={pickerRef}
          className="pne-hotspot-picker"
          style={pickerBox}
          role="dialog"
          aria-label={t("Search hotspots")}
        >
          <input
            autoFocus
            value={hotspotQuery}
            placeholder={t("Search hotspots")}
            aria-label={t("Search hotspots")}
            onChange={(event) => setHotspotQuery(event.currentTarget.value)}
          />
          <div className="pne-hotspot-picker-list" role="listbox" aria-label={t("Search hotspots")}>
            {filteredUntimed.length ? filteredUntimed.map((hotspot) => {
              const name = hotspot.label || hotspot.id;
              return (
                <button
                  key={hotspot.id}
                  type="button"
                  role="option"
                  onClick={() => detailScene && addTiming(detailScene.id, hotspot.id)}
                >
                  {name}
                </button>
              );
            }) : <p>{t("No matching hotspots")}</p>}
          </div>
        </div>,
        overlay,
      ) : null}
    </section>
  );

  function beginPlayhead(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setPlaying(false);
    viewerRef.current?.getVideo()?.pause();
    const next: Drag = { kind: "playhead", pointerId: event.pointerId };
    dragRef.current = next;
    const localX = trackLocalX(event.clientX, canvasRef.current);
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

function easingLabel(easing: PanoSceneKeyframeEasing | undefined, t: Translate): string {
  const kind = easing ?? "linear";
  switch (kind) {
    case "linear": return t("Linear");
    case "easeIn": return t("Ease in");
    case "easeOut": return t("Ease out");
    case "easeInOut": return t("Ease in out");
    case "hold": return t("Hold then switch");
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function TimelineSelectionBar({
  project,
  selection,
  preview,
  detailScene,
  focusIndex,
  selectedHotspotId,
  hotspotRange,
  menuOpen,
  t,
  onMenuOpen,
  onPreviewRange,
  onPreviewSegment,
  onSetEdge,
  onClearTiming,
  onEasing,
}: {
  project: PanoProjectDefinition;
  selection: TimelineSelection | undefined;
  preview: Drag | undefined;
  detailScene: PanoProjectDefinition["scenes"][number] | undefined;
  focusIndex: number | undefined;
  selectedHotspotId: string | undefined;
  hotspotRange: (hotspotId: string) => PanoHotspotTimeRange | undefined;
  menuOpen: boolean;
  t: Translate;
  onMenuOpen: (open: boolean) => void;
  onPreviewRange: () => void;
  onPreviewSegment: () => void;
  onSetEdge: (edge: "start" | "end") => void;
  onClearTiming: () => void;
  onEasing: (easing: PanoSceneKeyframeEasing | undefined) => void;
}) {
  const step = selection?.kind === "step" ? project.tour?.steps[selection.index] : undefined;
  const stepScene = step ? project.scenes.find((scene) => scene.id === step.sceneId) : undefined;
  const frames = detailScene && (selection?.kind === "keyframe" || selection?.kind === "segment")
    ? resolvedStepCamera(project, selection.stepIndex ?? focusIndex, detailScene.id)
    : [];
  const startFrame = selection?.kind === "keyframe" || selection?.kind === "segment"
    ? frames.find((frame) => frame.time === selection.time)
    : undefined;
  const endFrame = startFrame ? frames.find((frame) => frame.time > startFrame.time) : undefined;
  const hotspotId = selection?.kind === "hotspot" ? selection.hotspotId : selectedHotspotId;
  const hotspot = detailScene?.hotspots?.find((item) => item.id === hotspotId);
  const stored = hotspotId ? hotspotRange(hotspotId) : undefined;
  const draft = preview?.kind === "hotspot" && preview.hotspotId === hotspotId ? preview : undefined;
  const range = draft ? rangeWithTransitions(draft) : stored;
  if (selection?.kind === "step" && step && stepScene) {
    return (
      <div className="pne-timeline-selection" role="status">
        <strong title={stepScene.title ?? stepScene.id}>{stepScene.title ?? stepScene.id}</strong>
        <span className="pne-timeline-selection-range">{t("Stay (seconds)")} {step.duration ?? t("Play to the end")}</span>
        <span className="pne-timeline-selection-meta">{t(step.transition ? step.transition : "Follow project")}</span>
      </div>
    );
  }
  if ((selection?.kind === "segment" || selection?.kind === "keyframe") && startFrame && endFrame) {
    return (
      <div className="pne-timeline-selection">
        <strong>{t("Camera")}</strong>
        <span className="pne-timeline-selection-range">{formatClock(startFrame.time)} – {formatClock(endFrame.time)}</span>
        <span className="pne-timeline-selection-meta">{t("Duration")} {roundTourTime(endFrame.time - startFrame.time)}s</span>
        <label>
          {t("Easing")}
          <select
            value={startFrame.easing ?? "linear"}
            aria-label={t("Easing")}
            onChange={(event) => onEasing(SCENE_KEYFRAME_EASINGS.find((item) => item === event.currentTarget.value))}
          >
            {SCENE_KEYFRAME_EASINGS.map((item) => <option key={item} value={item}>{easingLabel(item, t)}</option>)}
          </select>
        </label>
        <button type="button" onClick={onPreviewSegment}>{t("Preview this segment")}</button>
      </div>
    );
  }
  if (hotspot && range && (selection?.kind === "hotspot" || selectedHotspotId === hotspot.id)) {
    return (
      <div className="pne-timeline-selection">
        <strong title={hotspot.label || hotspot.id}>{hotspot.label || hotspot.id}</strong>
        <span className="pne-timeline-selection-range">{formatClock(range.start)} – {formatClock(range.end)}</span>
        <span className="pne-timeline-selection-meta">{t("Duration")} {roundTourTime(range.end - range.start)}s</span>
        <button type="button" onClick={onPreviewRange}>{t("Preview this range")}</button>
        <div className="pne-more">
          <button type="button" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={t("More")} onClick={() => onMenuOpen(!menuOpen)}>{t("More")}</button>
          {menuOpen ? (
            <div className="pne-more-menu" role="menu">
              <button type="button" role="menuitem" disabled={hotspot.locked} onClick={() => { onMenuOpen(false); onSetEdge("start"); }}>{t("Set start to playhead")}</button>
              <button type="button" role="menuitem" disabled={hotspot.locked} onClick={() => { onMenuOpen(false); onSetEdge("end"); }}>{t("Set end to playhead")}</button>
              <button type="button" role="menuitem" disabled={hotspot.locked} onClick={() => { onMenuOpen(false); onClearTiming(); }}>{t("Clear timing")}</button>
            </div>
          ) : null}
        </div>
      </div>
    );
  }
  return null;
}

function rangeWithTransitions(range: { start: number; end: number; enter?: PanoHotspotTransition; exit?: PanoHotspotTransition }): PanoHotspotTimeRange {
  return {
    start: roundTourTime(range.start),
    end: roundTourTime(range.end),
    ...(range.enter && range.enter.effect !== "none" ? { enter: range.enter } : {}),
    ...(range.exit && range.exit.effect !== "none" ? { exit: range.exit } : {}),
  };
}

function nearPoint(points: readonly number[], value: number): boolean {
  return points.some((point) => Math.abs(point - value) < 0.051);
}

function playheadSnapPoints(current: {
  schedule: TourSchedule;
  project: PanoProjectDefinition;
  time: number;
  detailOrigin: number;
  hasTour: boolean;
}): number[] {
  const clipPoints = current.schedule.clips.flatMap((clip) => {
    const scene = current.project.scenes.find((item) => item.id === clip.sceneId);
    return [clip.start, clip.start + clip.duration, ...resolvedStepCamera(current.project, clip.index, clip.sceneId).map((frame) => clip.start + frame.time)];
  });
  const location = current.hasTour ? locateTourTime(current.schedule, current.time) : undefined;
  const sceneId = location?.sceneId;
  const scene = current.project.scenes.find((item) => item.id === sceneId);
  const hotspots = (scene?.hotspots ?? []).flatMap((hotspot) => {
    const range = resolvedStepHotspotRange(current.project, location?.index, scene?.id ?? "", hotspot.id);
    return range ? [current.detailOrigin + range.start, current.detailOrigin + range.end] : [];
  });
  return [...clipPoints, ...hotspots];
}

function hotspotSnapPoints(current: {
  schedule: TourSchedule;
  project: PanoProjectDefinition;
  time: number;
  detailOrigin: number;
  hasTour: boolean;
}, ignoreHotspotId?: string): number[] {
  const location = current.hasTour ? locateTourTime(current.schedule, current.time) : undefined;
  const localPlayhead = current.hasTour ? (location?.localTime ?? 0) : current.time;
  const scene = current.project.scenes.find((item) => item.id === (location?.sceneId ?? current.project.scenes.find((item) => item.hotspots?.length)?.id));
  const frames = scene ? resolvedStepCamera(current.project, location?.index, scene.id).map((frame) => frame.time) : [];
  const clipEdges = location ? [0, location.video ? Number.POSITIVE_INFINITY : (current.schedule.clips.find((clip) => clip.index === location.index)?.duration ?? 0)] : [0];
  const hotspots = (scene?.hotspots ?? []).flatMap((hotspot) => {
    if (hotspot.id === ignoreHotspotId) return [];
    const range = resolvedStepHotspotRange(current.project, location?.index, scene?.id ?? "", hotspot.id);
    return range ? [range.start, range.end] : [];
  });
  return [localPlayhead, ...frames, ...clipEdges.filter((value) => Number.isFinite(value)), ...hotspots];
}

function ticks(span: number, pps: number): number[] {
  const step = pps >= 64 ? 1 : pps >= 28 ? 2 : pps >= 16 ? 5 : pps >= 8 ? 10 : 30;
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

function revealTimelineRange(scroll: HTMLDivElement, range: HTMLElement) {
  const gap = 16;
  const row = range.closest(".pne-timeline-row") ?? range;
  const scrollBox = scroll.getBoundingClientRect();
  const rowBox = row.getBoundingClientRect();
  const rangeBox = range.getBoundingClientRect();
  const rowTop = rowBox.top - scrollBox.top + scroll.scrollTop;
  const rowBottom = rowTop + rowBox.height;
  if (rowTop < scroll.scrollTop) scroll.scrollTop = Math.max(0, rowTop);
  else if (rowBottom + gap > scroll.scrollTop + scroll.clientHeight) {
    scroll.scrollTop = Math.max(0, rowBottom + gap - scroll.clientHeight);
  }
  const rangeLeft = rangeBox.left - scrollBox.left + scroll.scrollLeft;
  const rangeRight = rangeLeft + rangeBox.width;
  const viewLeft = scroll.scrollLeft + LANE;
  const viewRight = scroll.scrollLeft + scroll.clientWidth;
  const viewWidth = Math.max(0, scroll.clientWidth - LANE);
  if (rangeBox.width > viewWidth || rangeLeft < viewLeft) {
    scroll.scrollLeft = Math.max(0, rangeLeft - LANE);
  } else if (rangeRight > viewRight) {
    scroll.scrollLeft = Math.max(0, rangeRight - scroll.clientWidth);
  }
}
