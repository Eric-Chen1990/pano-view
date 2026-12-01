import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { PanoOverlayAlign, PanoOverlayCollapseEdge } from "../overlay/align";
import { usePanoOverlay } from "../overlay/pano-overlay";
import { IDLE_SCENE_LOAD_PROGRESS, SceneLoadProgressContext } from "../scene-load-progress";
import { AnnotationActions } from "./actions";
import { annotationPaths, type Annotation, type Point, type StrokeStyle } from "./geometry";
import { AnnotationContext } from "./host";
import { AnnotationSurface, type AnnotationTool } from "./surface";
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
  /** Initial brush on mount. Use #RRGGBB, a width of 1–16px, and an opacity of 0.05–1. */
  defaultStroke?: Partial<StrokeStyle>;
};

type History = {
  past: Array<readonly Annotation[]>;
  present: readonly Annotation[];
  future: Array<readonly Annotation[]>;
};

const emptyHistory: History = { past: [], present: [], future: [] };
const emptyProgress = () => IDLE_SCENE_LOAD_PROGRESS;

/** Session-local classroom markup. Mount one inside a PanoViewer's PanoOverlay. */
export function PanoAnnotations({ anchor, appearance, defaultCollapsed = false, defaultStroke }: PanoAnnotationsProps) {
  const context = useContext(AnnotationContext);
  const progressStore = useContext(SceneLoadProgressContext);
  const { size, isFullscreen } = usePanoOverlay();
  if (!context || !progressStore) throw new Error("PanoAnnotations must be mounted inside a PanoViewer overlay.");

  const { host, blocked } = context;
  const progress = useSyncExternalStore(progressStore.subscribe, progressStore.getSnapshot, emptyProgress);
  const cameraReady = useSyncExternalStore(host.subscribe, () => host.getCamera() !== null, () => false);
  const [tool, setTool] = useState<AnnotationTool>("browse");
  const [brush, setBrush] = useState(() => resolveDefaultStroke(defaultStroke));
  const [selected, setSelected] = useState<number | null>(null);
  const [actions, setActions] = useState<{ id: number; anchor: Point; confirm: boolean } | null>(null);
  const actionTrigger = useRef<HTMLElement | null>(null);
  const [stylePreview, setStylePreview] = useState<Partial<StrokeStyle> | null>(null);
  const [histories, setHistories] = useState(() => new Map<string | null, History>());
  const nextId = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const browseButton = useRef<HTMLButtonElement>(null);
  const focusSurface = useRef(false);
  const scene = progress.sceneId;
  const history = histories.get(scene) ?? emptyHistory;
  const current = history.present.find((mark) => mark.id === selected);
  const committedStyle = current ?? brush;
  const style = useMemo(() => stylePreview ? { ...committedStyle, ...stylePreview } : committedStyle, [committedStyle, stylePreview]);
  const ready = !blocked && cameraReady && progress.status === "ready";
  const activeTool = ready ? tool : "browse";
  const mode = ready && current ? "select" : activeTool;
  const editing = mode !== "browse";

  useLayoutEffect(() => {
    setSelected(null);
    setActions(null);
    setTool("browse");
    focusSurface.current = false;
  }, [scene, ready]);

  useLayoutEffect(() => {
    setStylePreview(null);
  }, [activeTool, current?.id, ready]);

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
    setHistories((previous) => {
      const next = new Map(previous);
      next.set(scene, change(previous.get(scene) ?? emptyHistory));
      return next;
    });
  }

  function commit(update: (marks: readonly Annotation[]) => readonly Annotation[]) {
    changeHistory(({ past, present }) => ({
      past: [...past.slice(-49), present], present: update(present), future: [],
    }));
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
    if (color === committedStyle.color && width === committedStyle.width && opacity === committedStyle.opacity) return;
    if (current) {
      commit((marks) => marks.map((mark) => mark.id === current.id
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
        tool={mode}
        marks={ready ? history.present : emptyHistory.present}
        selected={selected}
        style={style}
        size={size}
        viewportKey={isFullscreen}
        canvasRef={canvas}
        onAdd={(mark) => {
          const id = ++nextId.current;
          commit((marks) => [...marks, { ...mark, id }]);
        }}
        onSelect={selectMark}
        onActions={openActions}
        onBrowse={exitEditing}
      />
      <AnnotationToolbar
        anchor={anchor}
        defaultCollapsed={defaultCollapsed}
        tool={activeTool}
        style={style}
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
      />
      {ready && actions && current?.id === actions.id && (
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
