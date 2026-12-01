import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePanoOverlay } from "../overlay/pano-overlay";
import { IDLE_SCENE_LOAD_PROGRESS, SceneLoadProgressContext } from "../scene-load-progress";
import type { Annotation, StrokeStyle } from "./geometry";
import { AnnotationContext } from "./host";
import { AnnotationSurface, type AnnotationTool } from "./surface";
import { AnnotationToolbar, defaultStroke } from "./toolbar";

type History = {
  past: Array<readonly Annotation[]>;
  present: readonly Annotation[];
  future: Array<readonly Annotation[]>;
};

const emptyHistory: History = { past: [], present: [], future: [] };
const emptyProgress = () => IDLE_SCENE_LOAD_PROGRESS;

/** Session-local classroom markup. Mount one inside a PanoViewer's PanoOverlay. */
export function PanoAnnotations() {
  const context = useContext(AnnotationContext);
  const progressStore = useContext(SceneLoadProgressContext);
  const { size, isFullscreen } = usePanoOverlay();
  if (!context || !progressStore) throw new Error("PanoAnnotations must be mounted inside a PanoViewer overlay.");

  const { host, blocked } = context;
  const progress = useSyncExternalStore(progressStore.subscribe, progressStore.getSnapshot, emptyProgress);
  const cameraReady = useSyncExternalStore(host.subscribe, () => host.getCamera() !== null, () => false);
  const [tool, setTool] = useState<AnnotationTool>("browse");
  const [brush, setBrush] = useState(defaultStroke);
  const [selected, setSelected] = useState<number | null>(null);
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
      commit((marks) => marks.map((mark) => mark.id === current.id ? { ...mark, ...change } : mark));
    } else {
      setBrush((previous) => ({ ...previous, ...change }));
    }
  }

  return (
    <div className="pano-annotations" data-pano-screenshot-exclude="">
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
        onBrowse={exitEditing}
      />
      <AnnotationToolbar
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
        onDelete={() => {
          commit((marks) => marks.filter((mark) => mark.id !== selected));
          setSelected(null);
        }}
        onClear={() => {
          commit(() => []);
          setSelected(null);
        }}
        browseButtonRef={browseButton}
      />
    </div>
  );
}
