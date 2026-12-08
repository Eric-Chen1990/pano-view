import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import type { PanoOverlayAlign, PanoOverlayCollapseEdge } from "../overlay/align";
import { usePanoOverlay } from "../overlay/pano-overlay";
import { IDLE_SCENE_LOAD_PROGRESS, SceneLoadProgressContext } from "../scene-load-progress";
import { AnnotationActions } from "./actions";
import { decodeAnnotations, encodeAnnotations, equalAnnotationData, type PanoAnnotationData } from "./data";
import { annotationPaths, type Annotation, type AnnotationTextStyle, type Point, type StrokeStyle, type TextAnnotation } from "./geometry";
import { AnnotationContext } from "./host";
import { AnnotationSurface, type AnnotationTool } from "./surface";
import { AnnotationTextBox } from "./text-box";
import { AnnotationToolbar, resolveDefaultStroke } from "./toolbar";

export type PanoAnnotationsProps = {
  /** Screen anchor and spacing in CSS pixels. Defaults to top-left with 8px on each edge. */
  anchor?: {
    align?: PanoOverlayAlign;
    inset?: number | Partial<Record<PanoOverlayCollapseEdge, number>>;
  };
  appearance?: {
    theme?: "dark" | "light";
    background?: string;
    color?: string;
    accent?: string;
  };
  /** Show only the expand button on mount. Defaults to false. */
  defaultCollapsed?: boolean;
  /** Committed marks for the displayed scene. Omit for standalone, viewer-local history. */
  annotations?: readonly PanoAnnotationData[];
  /** Receives a replacement snapshot after an edit, undo, redo, or clear. */
  onAnnotationsChange?: (annotations: readonly PanoAnnotationData[]) => void;
  /** Host-controlled editing. False renders marks without interaction, true shows the toolbar without its own toggle. */
  toolbarVisible?: boolean;
  /** Initial brush on mount. The #RRGGBB color is shared by all tools. Width is 1–16px and stroke opacity is 0.05–1. */
  defaultStroke?: Partial<StrokeStyle>;
};

type History = {
  past: Array<readonly Annotation[]>;
  present: readonly Annotation[];
  future: Array<readonly Annotation[]>;
};

const emptyHistory: History = { past: [], present: [], future: [] };
const emptyProgress = () => IDLE_SCENE_LOAD_PROGRESS;

function sameTextStyle(a: AnnotationTextStyle, b: AnnotationTextStyle) {
  return a.color === b.color && a.opacity === b.opacity && a.fontSize === b.fontSize;
}

/** Session-local classroom markup. Mount one inside a PanoViewer's PanoOverlay. */
export function PanoAnnotations({
  anchor, appearance, defaultCollapsed = false, defaultStroke, annotations, onAnnotationsChange, toolbarVisible,
}: PanoAnnotationsProps) {
  const context = useContext(AnnotationContext);
  const progressStore = useContext(SceneLoadProgressContext);
  const { size, visibleRect, isFullscreen } = usePanoOverlay();
  if (!context || !progressStore) throw new Error("PanoAnnotations must be mounted inside a PanoViewer overlay.");

  const { host, blocked } = context;
  const progress = useSyncExternalStore(progressStore.subscribe, progressStore.getSnapshot, emptyProgress);
  const cameraReady = useSyncExternalStore(host.subscribe, () => host.getCamera() !== null, () => false);
  const [tool, setTool] = useState<AnnotationTool>("browse");
  const [brush, setBrush] = useState(() => resolveDefaultStroke(defaultStroke));
  const [textDefaults, setTextDefaults] = useState({ fontSize: 24, opacity: 1 });
  const [textDraft, setTextDraft] = useState<TextAnnotation | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [actions, setActions] = useState<{ id: number; anchor: Point; confirm: boolean } | null>(null);
  const actionTrigger = useRef<HTMLElement | null>(null);
  const [stylePreview, setStylePreview] = useState<Partial<StrokeStyle> | null>(null);
  const [textStylePreview, setTextStylePreview] = useState<Partial<AnnotationTextStyle> | null>(null);
  const [histories, setHistories] = useState(() => new Map<string | null, History>());
  const historiesRef = useRef(histories);
  const lastAnnotations = useRef<readonly PanoAnnotationData[] | undefined>(undefined);
  const nextId = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const browseButton = useRef<HTMLButtonElement>(null);
  const focusSurface = useRef(false);
  const scene = annotations === undefined ? progress.sceneId : null;
  const history = histories.get(scene) ?? emptyHistory;
  const current = history.present.find((mark) => mark.id === selected);
  const committedStyle = current?.kind === "stroke" ? current : brush;
  const style = useMemo(() => stylePreview ? { ...committedStyle, ...stylePreview } : committedStyle, [committedStyle, stylePreview]);
  const ready = !blocked && cameraReady && progress.status === "ready";
  const interactive = ready && toolbarVisible !== false;
  const activeTool = interactive ? tool : "browse";
  const activeDraft = interactive ? textDraft : null;
  const finishingText = useRef(false);
  if (!activeDraft) finishingText.current = false;
  const mode = activeDraft ? "text-edit" : interactive && current ? "select" : activeTool;
  const editing = mode !== "browse";
  const { strokes, textMarks } = useMemo(() => {
    const marks = ready ? history.present : emptyHistory.present;
    return {
      strokes: marks.filter((mark) => mark.kind === "stroke"),
      textMarks: marks.filter((mark) => mark.kind === "text"),
    };
  }, [history.present, ready]);
  const displayedText = activeDraft
    ? [...textMarks.filter((mark) => mark.id !== activeDraft.id), activeDraft]
    : textMarks;
  const textBrush = { ...textDefaults, color: brush.color };
  const textStyle = activeDraft?.style ?? (current?.kind === "text" ? current.style : !current && activeTool === "text" ? textBrush : null);
  const displayedTextStyle = textStyle && textStylePreview ? { ...textStyle, ...textStylePreview } : textStyle;

  useLayoutEffect(() => {
    if (annotations === undefined || lastAnnotations.current === annotations) return;
    const previous = lastAnnotations.current;
    lastAnnotations.current = annotations;
    if (previous && equalAnnotationData(previous, annotations)) return;
    const present = decodeAnnotations(annotations);
    nextId.current = present.reduce((max, mark) => Math.max(max, mark.id), 0);
    const next = new Map(historiesRef.current);
    next.set(null, { ...emptyHistory, present });
    historiesRef.current = next;
    setHistories(next);
    setSelected(null);
    setTextDraft(null);
    setActions(null);
  }, [annotations]);

  useLayoutEffect(() => {
    setSelected(null);
    setTextDraft(null);
    setActions(null);
    setTool("browse");
    focusSurface.current = false;
  }, [progress.sceneId, interactive]);

  useLayoutEffect(() => {
    setStylePreview(null);
    setTextStylePreview(null);
  }, [activeTool, activeDraft?.id, current?.id, ready]);

  useLayoutEffect(() => {
    if (!editing) return;
    return host.interaction.acquire();
  }, [editing, host]);

  useLayoutEffect(() => {
    if (editing && focusSurface.current) {
      canvas.current?.focus({ preventScroll: true });
      focusSurface.current = false;
    }
  }, [editing, mode]);

  function chooseTool(next: AnnotationTool) {
    finishText(true, false);
    setActions(null);
    setSelected(null);
    if (next !== "browse") {
      if (next === mode) canvas.current?.focus({ preventScroll: true });
      else focusSurface.current = true;
    }
    setTool(next);
  }

  const selectMark = useCallback((id: number | null) => {
    if (!editing && id !== null) focusSurface.current = true;
    setSelected(id);
  }, [editing]);

  const dismissActions = useCallback((restoreFocus: boolean) => {
    setActions(null);
    if (restoreFocus) actionTrigger.current?.focus({ preventScroll: true });
  }, []);

  const openActions = useCallback((anchor: Point, id: number | null) => {
    focusSurface.current = false;
    setTool("browse");
    setSelected(id);
    actionTrigger.current = canvas.current;
    setActions(id === null ? null : { id, anchor, confirm: false });
    if (id === null) host.getInputSurface()?.focus({ preventScroll: true });
  }, [host]);

  function askDelete(button: HTMLButtonElement) {
    const bounds = canvas.current?.getBoundingClientRect();
    if (!current || !bounds?.width || !bounds.height) return;
    const origin = button.getBoundingClientRect();
    actionTrigger.current = button;
    setActions({
      id: current.id,
      anchor: {
        x: (origin.right - bounds.left) * size.width / bounds.width,
        y: (origin.bottom - bounds.top) * size.height / bounds.height,
      },
      confirm: true,
    });
  }

  function exitEditing() {
    if (activeDraft) {
      finishText(false);
      return;
    }
    if (current) {
      setSelected(null);
      if (activeTool !== "browse") {
        canvas.current?.focus({ preventScroll: true });
        return;
      }
    } else {
      chooseTool("browse");
    }
    browseButton.current?.focus({ preventScroll: true });
  }

  function changeHistory(change: (previous: History) => History) {
    if (!interactive) return;
    const next = new Map(historiesRef.current);
    const history = change(next.get(scene) ?? emptyHistory);
    next.set(scene, history);
    historiesRef.current = next;
    setHistories(next);
    if (onAnnotationsChange) {
      const data = encodeAnnotations(history.present);
      lastAnnotations.current = data;
      onAnnotationsChange(data);
    }
  }

  function commit(update: (marks: readonly Annotation[]) => readonly Annotation[]) {
    changeHistory(({ past, present }) => ({
      past: [...past.slice(-49), present], present: update(present), future: [],
    }));
  }

  function finishText(save: boolean, restoreFocus = true, select = save, text = activeDraft?.text) {
    if (!activeDraft || text === undefined || finishingText.current) return;
    finishingText.current = true;
    const next = text === activeDraft.text ? activeDraft : { ...activeDraft, text };
    setTextDraft(null);
    if (restoreFocus) canvas.current?.focus({ preventScroll: true });
    if (!save || !next.text.trim()) return;
    const original = textMarks.find((mark) => mark.id === next.id);
    if (!original || original.text !== next.text || original.width !== next.width || !sameTextStyle(original.style, next.style)) {
      commit((marks) => original ? marks.map((mark) => mark.id === original.id ? next : mark) : [...marks, next]);
    }
    if (select) setSelected(next.id);
  }

  function startText(anchor: TextAnnotation["anchor"]) {
    const draft: TextAnnotation = { kind: "text", id: ++nextId.current, text: "", anchor, style: textBrush };
    // Mount and focus the input during the originating gesture for mobile keyboards.
    flushSync(() => setTextDraft(draft));
  }

  function changeTextStyle(change: Partial<AnnotationTextStyle>) {
    setTextStylePreview(null);
    if (!textStyle) return;
    const { color } = change;
    if (color) setBrush((previous) => ({ ...previous, color }));
    const next = { ...textStyle, ...change };
    if (sameTextStyle(next, textStyle)) return;
    if (activeDraft) setTextDraft({ ...activeDraft, style: next });
    else if (current?.kind === "text") {
      commit((marks) => marks.map((mark) => mark.id === current.id ? { ...current, style: next } : mark));
    } else setTextDefaults({ fontSize: next.fontSize, opacity: next.opacity });
  }

  function moveText(id: number, anchor: TextAnnotation["anchor"]) {
    const mark = textMarks.find((item) => item.id === id);
    if (!mark || mark.anchor.distanceToSquared(anchor) < 1e-12) return;
    commit((marks) => marks.map((item) => item.id === id ? { ...mark, anchor } : item));
  }

  function resizeText(id: number, width: number) {
    if (activeDraft?.id === id) {
      setTextDraft({ ...activeDraft, width });
      return;
    }
    const mark = textMarks.find((item) => item.id === id);
    if (mark && width !== mark.width) commit((marks) => marks.map((item) => item.id === id ? { ...mark, width } : item));
  }

  function undo() {
    setSelected(null);
    changeHistory(({ past, present, future }) => {
      const previous = past[past.length - 1];
      if (!previous) return { past, present, future };
      return { past: past.slice(0, -1), present: previous, future: [present, ...future] };
    });
  }

  function redo() {
    setSelected(null);
    changeHistory(({ past, present, future }) => {
      const next = future[0];
      if (!next) return { past, present, future };
      return { past: [...past, present], present: next, future: future.slice(1) };
    });
  }

  function changeStyle(change: Partial<StrokeStyle>) {
    setStylePreview(null);
    const { color = committedStyle.color, width = committedStyle.width, opacity = committedStyle.opacity } = change;
    if (current?.kind === "stroke" && change.color) setBrush((previous) => ({ ...previous, color }));
    if (color === committedStyle.color && width === committedStyle.width && opacity === committedStyle.opacity) return;
    if (current?.kind === "stroke") {
      commit((marks) => marks.map((mark) => mark.kind === "stroke" && mark.id === current.id
        ? { ...mark, ...change, paths: annotationPaths(mark, width) }
        : mark));
    } else {
      setBrush((previous) => ({ ...previous, ...change }));
    }
  }

  const appearanceStyle: CSSProperties & Partial<Record<`--pano-annotation-${"background" | "color" | "accent"}`, string>> = {
    "--pano-annotation-background": appearance?.background,
    "--pano-annotation-color": appearance?.color,
    "--pano-annotation-accent": appearance?.accent,
  };

  return (
    <div className="pano-annotations" data-pano-annotation-theme={appearance?.theme ?? "dark"} style={appearanceStyle} data-pano-screenshot-exclude="">
      <AnnotationSurface
        host={host}
        interactive={interactive}
        tool={mode}
        marks={strokes}
        selected={selected}
        style={style}
        size={size}
        viewportKey={isFullscreen}
        canvasRef={canvas}
        textLayer={textLayer}
        hasText={displayedText.length > 0}
        onAdd={(mark) => {
          const id = ++nextId.current;
          commit((marks) => [...marks, { ...mark, id }]);
        }}
        onText={startText}
        onTextOutside={() => finishText(true, true, false)}
        onSelect={selectMark}
        onActions={openActions}
        onBrowse={exitEditing}
      />
      <div className="pano-annotation-text-layer" ref={textLayer}>
        {displayedText.map((mark) => (
          <AnnotationTextBox key={mark.id} mark={textStylePreview && displayedTextStyle && (selected === mark.id || activeDraft?.id === mark.id)
            ? { ...mark, style: displayedTextStyle } : mark} host={host} size={size} visibleRect={visibleRect}
            viewportKey={isFullscreen} selected={interactive && (selected === mark.id || activeDraft?.id === mark.id)}
            editing={activeDraft?.id === mark.id}
            onInput={(text) => setTextDraft((draft) => draft && { ...draft, text })}
            onEdit={(mark) => flushSync(() => setTextDraft(mark))} onFinish={(save) => finishText(save, true, false)}
            onDismiss={(text) => finishText(true, true, false, text)} onMove={moveText} onResize={resizeText}
          />
        ))}
      </div>
      {toolbarVisible !== false && <AnnotationToolbar
        anchor={anchor}
        defaultCollapsed={defaultCollapsed}
        hostControlled={toolbarVisible === true}
        tool={activeTool}
        style={style}
        textStyle={displayedTextStyle}
        textEditing={!!activeDraft}
        onTextStyle={changeTextStyle}
        onPreviewTextStyle={setTextStylePreview}
        locked={!ready}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        hasMarks={history.present.length > 0}
        selectedId={current?.id ?? null}
        onTool={chooseTool}
        onExit={exitEditing}
        onStyle={changeStyle}
        onPreviewStyle={setStylePreview}
        onUndo={undo}
        onRedo={redo}
        onDelete={askDelete}
        onClear={() => {
          commit(() => []);
          setSelected(null);
        }}
        browseButtonRef={browseButton}
      />}
      {interactive && actions && current?.id === actions.id && (
        <AnnotationActions
          key={actions.id}
          anchor={actions.anchor}
          confirm={actions.confirm}
          onAsk={() => setActions({ ...actions, confirm: true })}
          onDismiss={dismissActions}
          onDelete={() => {
            commit((marks) => marks.filter((mark) => mark.id !== actions.id));
            setSelected(null);
            setActions(null);
            const focusTarget = activeTool === "browse" ? browseButton.current : canvas.current;
            focusTarget?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
