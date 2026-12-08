import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { PerspectiveCamera } from "three";
import { createPanoramaTap } from "../video/panorama-tap";
import { usePanoUiTranslation } from "../ui-translation";
import { anchorPoint, annotationPaths, clampPoint, createAnnotation, drawingPaths, hitsPaths, projectPaths, type DrawingTool, type Point, type Size, type StrokeAnnotation, type StrokeStyle, type TextAnnotation } from "./geometry";
import type { createAnnotationHost } from "./host";

export type AnnotationTool = "browse" | "text" | DrawingTool;
export type AnnotationMode = AnnotationTool | "select" | "text-edit";

type Draft = {
  pointerId: number | null;
  camera: PerspectiveCamera;
  size: Size;
  points: Point[];
  moved: boolean;
};

function sameProjection(a: PerspectiveCamera, b: PerspectiveCamera) {
  return a.matrixWorld.equals(b.matrixWorld) && a.projectionMatrix.equals(b.projectionMatrix);
}

function drawPaths(context: CanvasRenderingContext2D, paths: Point[][], color: string, width: number, opacity = 1) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.globalAlpha = opacity;
  context.beginPath();
  for (const path of paths) {
    const start = path[0]!;
    context.moveTo(start.x, start.y);
    for (let index = 1; index < path.length; index++) {
      const point = path[index]!;
      context.lineTo(point.x, point.y);
    }
  }
  context.stroke();
}

function drawSelection(context: CanvasRenderingContext2D, paths: Point[][], width: number) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const path of paths) {
    for (const { x, y } of path) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (!Number.isFinite(left)) return;
  const inset = width / 2 + 4;
  context.save();
  context.globalAlpha = 1;
  context.lineWidth = 1.5;
  context.strokeStyle = "#ffffff";
  context.shadowColor = "#102029";
  context.shadowBlur = 3;
  context.setLineDash([4, 4]);
  context.strokeRect(left - inset, top - inset, right - left + inset * 2, bottom - top + inset * 2);
  context.restore();
}

function isDrawing(tool: AnnotationMode): tool is DrawingTool {
  return tool === "pen" || tool === "arrow" || tool === "rectangle" || tool === "circle";
}

export function AnnotationSurface({
  host, interactive, tool, marks, selected, style, size, viewportKey, canvasRef, textLayer, hasText, onAdd, onText, onTextOutside, onSelect, onActions, onBrowse,
}: {
  host: ReturnType<typeof createAnnotationHost>;
  interactive: boolean;
  tool: AnnotationMode;
  marks: readonly StrokeAnnotation[];
  selected: number | null;
  style: StrokeStyle;
  size: Size;
  viewportKey: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  textLayer: RefObject<HTMLDivElement | null>;
  hasText: boolean;
  onAdd: (mark: Omit<StrokeAnnotation, "id">) => void;
  onText: (anchor: TextAnnotation["anchor"]) => void;
  onTextOutside: () => void;
  onSelect: (id: number | null) => void;
  onActions: (point: Point, id: number | null) => void;
  onBrowse: () => void;
}) {
  const t = usePanoUiTranslation();
  const draft = useRef<Draft | null>(null);
  const cursor = useRef<Point | null>(null);
  const dirty = useRef(true);
  const frameRequest = useRef<number | null>(null);
  const paint = useRef<() => void>(() => {});

  const redraw = useCallback(() => {
    dirty.current = true;
    const win = canvasRef.current?.ownerDocument.defaultView;
    if (win && frameRequest.current === null) {
      frameRequest.current = win.requestAnimationFrame(() => {
        frameRequest.current = null;
        paint.current();
      });
    }
  }, [canvasRef]);

  const cancelDraft = useCallback(() => {
    const current = draft.current;
    draft.current = null;
    const canvas = canvasRef.current;
    if (current?.pointerId != null && canvas?.hasPointerCapture(current.pointerId)) {
      canvas.releasePointerCapture(current.pointerId);
    }
    redraw();
  }, [canvasRef, redraw]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const win = canvas?.ownerDocument.defaultView;
    const context = canvas?.getContext("2d");
    if (!canvas || !win || !context) return;
    let lastCamera: PerspectiveCamera | null = null;
    let lastRatio = 0;
    let projectedMarks: Point[][][] = [];

    paint.current = () => {
      const camera = host.getCamera();
      const ratio = Math.min(win.devicePixelRatio || 1, 2);
      const current = draft.current;
      if (current && (!camera || !sameProjection(current.camera, camera))) cancelDraft();
      const sameCamera = camera && lastCamera ? sameProjection(camera, lastCamera) : camera === lastCamera;
      if (!dirty.current && ratio === lastRatio && sameCamera) return;
      dirty.current = false;
      lastRatio = ratio;
      if (!sameCamera) {
        if (!camera) {
          lastCamera = null;
          projectedMarks = [];
        } else {
          if (lastCamera) lastCamera.copy(camera);
          else lastCamera = camera.clone();
          projectedMarks = marks.map((mark) => {
            const width = mark.id === selected ? style.width : mark.width;
            return projectPaths(annotationPaths(mark, width), camera, size);
          });
        }
      }

      const width = Math.max(1, Math.round(size.width * ratio));
      const height = Math.max(1, Math.round(size.height * ratio));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, size.width, size.height);
      if (!camera || size.width <= 0 || size.height <= 0) return;

      context.lineCap = "round";
      context.lineJoin = "round";
      for (const [index, mark] of marks.entries()) {
        const paths = projectedMarks[index]!;
        const isSelected = tool === "select" && mark.id === selected;
        const stroke = isSelected ? style : mark;
        drawPaths(context, paths, stroke.color, stroke.width, stroke.opacity);
        if (isSelected) drawSelection(context, paths, stroke.width);
      }
      if (draft.current && isDrawing(tool)) {
        drawPaths(context, drawingPaths(tool, draft.current.points, style.width), style.color, style.width, style.opacity);
      }
      const position = cursor.current;
      if (position && canvas === canvas.ownerDocument.activeElement) {
        const { x, y } = position;
        const paths = [[{ x: x - 8, y }, { x: x + 8, y }], [{ x, y: y - 8 }, { x, y: y + 8 }]];
        drawPaths(context, paths, "#102029", 4);
        drawPaths(context, paths, "#ffffff", 2);
      }
    };
    return () => { paint.current = () => {}; };
  }, [canvasRef, cancelDraft, host, marks, selected, size, style, tool]);

  useLayoutEffect(() => {
    redraw();
  }, [marks, selected, size, style, tool, redraw]);

  useLayoutEffect(() => {
    const win = canvasRef.current?.ownerDocument.defaultView;
    const unsubscribe = host.subscribe(() => paint.current());
    win?.addEventListener("blur", cancelDraft);
    return () => {
      unsubscribe();
      win?.removeEventListener("blur", cancelDraft);
      if (frameRequest.current !== null) {
        win?.cancelAnimationFrame(frameRequest.current);
        frameRequest.current = null;
      }
      draft.current = null;
    };
  }, [canvasRef, cancelDraft, host]);

  useLayoutEffect(() => {
    cancelDraft();
    cursor.current = null;
  }, [cancelDraft, size.width, size.height, tool, viewportKey]);

  const pointAt = useCallback((bounds: DOMRect, event: Pick<PointerEvent, "clientX" | "clientY">) => (
    clampPoint({
      x: (event.clientX - bounds.left) * size.width / bounds.width,
      y: (event.clientY - bounds.top) * size.height / bounds.height,
    }, size)
  ), [size]);

  const hitMark = useCallback((point: Point, camera: PerspectiveCamera, tolerance: number) => {
    const layer = hasText ? textLayer.current : null;
    if (layer) {
      const bounds = layer.getBoundingClientRect();
      const x = bounds.left + point.x * bounds.width / size.width;
      const y = bounds.top + point.y * bounds.height / size.height;
      for (let index = layer.children.length - 1; index >= 0; index--) {
        const node = layer.children[index] as HTMLElement;
        if (node.style.visibility !== "visible") continue;
        const rect = node.getBoundingClientRect();
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return Number(node.dataset.textAnnotation);
      }
    }
    for (let i = marks.length - 1; i >= 0; i--) {
      const mark = marks[i]!;
      if (hitsPaths(point, projectPaths(mark.paths, camera, size), mark.width / 2 + tolerance)) {
        return mark.id;
      }
    }
    return null;
  }, [hasText, marks, size, textLayer]);

  const hasMarks = hasText || marks.length > 0;

  useLayoutEffect(() => {
    if (!interactive || tool !== "browse" || !hasMarks) return;
    const canvas = canvasRef.current;
    const viewer = canvas?.closest<HTMLElement>("[data-pano-viewer]");
    const win = canvas?.ownerDocument.defaultView;
    if (!canvas || !viewer || !win) return;
    const tap = createPanoramaTap();

    const startTap = (event: PointerEvent) => {
      if (event.target === host.getInputSurface()) tap.start(event);
    };

    const selectOnClick = (event: MouseEvent) => {
      const gesture = tap.take(event);
      const camera = host.getCamera();
      if (!gesture || !camera || event.target !== host.getInputSurface()) return;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const hit = hitMark(pointAt(bounds, gesture.end), camera, gesture.start.pointerType === "touch" ? 12 : 6);
      if (hit === null) return;
      event.preventDefault();
      event.stopPropagation();
      onSelect(hit);
    };

    // Leave the panorama's pointer events intact until a completed tap hits a mark.
    win.addEventListener("pointerdown", tap.clear, true);
    win.addEventListener("pointermove", tap.move, true);
    win.addEventListener("pointerup", tap.end, true);
    win.addEventListener("pointercancel", tap.clear, true);
    win.addEventListener("blur", tap.clear);
    viewer.addEventListener("pointerdown", startTap, true);
    viewer.addEventListener("click", selectOnClick, true);
    return () => {
      win.removeEventListener("pointerdown", tap.clear, true);
      win.removeEventListener("pointermove", tap.move, true);
      win.removeEventListener("pointerup", tap.end, true);
      win.removeEventListener("pointercancel", tap.clear, true);
      win.removeEventListener("blur", tap.clear);
      viewer.removeEventListener("pointerdown", startTap, true);
      viewer.removeEventListener("click", selectOnClick, true);
    };
  }, [canvasRef, hasMarks, hitMark, host, interactive, onSelect, pointAt, tool]);

  useLayoutEffect(() => {
    if (!interactive || (tool === "browse" && !hasMarks)) return;
    const canvas = canvasRef.current;
    const viewer = canvas?.closest<HTMLElement>("[data-pano-viewer]");
    if (!canvas || !viewer) return;

    const openActions = (event: MouseEvent) => {
      const target = event.target as Element;
      const textBox = tool !== "text-edit" && textLayer.current?.contains(target)
        ? target.closest<HTMLElement>("[data-text-annotation]") : null;
      if (!textBox && target !== canvas && target !== host.getInputSurface()) return;
      const camera = host.getCamera();
      const bounds = canvas.getBoundingClientRect();
      if (!camera || !bounds.width || !bounds.height) return;
      const point = pointAt(bounds, event);
      const hit = textBox ? Number(textBox.dataset.textAnnotation) : hitMark(point, camera, 6);
      if (hit === null && tool === "browse") return;
      event.preventDefault();
      event.stopPropagation();
      cancelDraft();
      if (tool === "text-edit") onTextOutside();
      else onActions(point, hit);
    };

    viewer.addEventListener("contextmenu", openActions, true);
    return () => viewer.removeEventListener("contextmenu", openActions, true);
  }, [cancelDraft, canvasRef, hasMarks, hitMark, host, interactive, onActions, onTextOutside, pointAt, textLayer, tool]);

  function activatePoint(point: Point, camera: PerspectiveCamera, tolerance: number) {
    if (tool === "text-edit") {
      onTextOutside();
      return;
    }
    const hit = hitMark(point, camera, tolerance);
    if (hit === null && tool === "text") onText(anchorPoint(point, size, camera));
    else if (hit !== null || tool === "select") onSelect(hit);
  }

  function start(point: Point, pointerId: number | null) {
    const camera = host.getCamera();
    if (!camera || size.width <= 0 || size.height <= 0) return false;
    draft.current = { pointerId, camera: camera.clone(), size, points: [point, point], moved: false };
    redraw();
    return true;
  }

  function update(point: Point) {
    const current = draft.current;
    if (!current) return;
    const start = current.points[0]!;
    const last = current.points[current.points.length - 1]!;
    current.moved ||= Math.hypot(start.x - point.x, start.y - point.y) >= 4;
    if (tool === "pen") {
      if (Math.hypot(last.x - point.x, last.y - point.y) < 1) return;
      current.points.push(point);
    } else {
      current.points[1] = point;
    }
    redraw();
  }

  function finish(point: Point, tolerance: number) {
    const current = draft.current;
    if (!current) return;
    update(point);
    cancelDraft();
    const camera = host.getCamera();
    if (!camera || !sameProjection(current.camera, camera)) return;
    if (!current.moved) {
      if (current.pointerId !== null) {
        activatePoint(point, camera, tolerance);
      }
      return;
    }
    if (!isDrawing(tool)) return;
    const start = current.points[0]!;
    const dx = Math.abs(point.x - start.x);
    const dy = Math.abs(point.y - start.y);
    if (tool === "rectangle" && (dx < 4 || dy < 4)) return;
    if ((tool === "arrow" || tool === "circle") && Math.hypot(dx, dy) < 4) return;
    onAdd(createAnnotation(tool, current.points, current.size, current.camera, style));
  }

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.stopPropagation();
    if (!event.isPrimary) {
      cancelDraft();
      return;
    }
    if (event.button !== 0) return;
    // Leaving a focused textarea must not preventDefault: that swallows the first
    // outside click, so a second click was required before the selection cleared.
    if (tool === "text-edit") return;
    const camera = host.getCamera();
    const point = pointAt(event.currentTarget.getBoundingClientRect(), event);
    if (camera && tool === "select" && hitMark(point, camera, event.pointerType === "touch" ? 12 : 6) === null) {
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      onSelect(null);
      return;
    }
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    cursor.current = null;
    cancelDraft();
    if (start(point, event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.stopPropagation();
    if (draft.current?.pointerId !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const samples = tool === "pen" ? event.nativeEvent.getCoalescedEvents?.() : undefined;
    if (samples?.length) {
      for (const sample of samples) update(pointAt(bounds, sample));
    }
    update(pointAt(bounds, event));
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === "Escape") {
      if (draft.current) cancelDraft();
      else onBrowse();
    } else if (event.key === "ContextMenu" || event.shiftKey && event.key === "F10") {
      const camera = host.getCamera();
      const point = cursor.current ?? { x: size.width / 2, y: size.height / 2 };
      if (camera) {
        cancelDraft();
        if (tool === "text-edit") onTextOutside();
        else onActions(point, hitMark(point, camera, 6));
      }
    } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      const point = cursor.current ?? { x: size.width / 2, y: size.height / 2 };
      const step = event.shiftKey ? 2 : 10;
      cursor.current = clampPoint({
        x: point.x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
        y: point.y + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0),
      }, size);
      if (draft.current?.pointerId === null) update(cursor.current);
      redraw();
    } else if (event.key === "Enter" || event.key === " ") {
      if (!event.repeat && draft.current?.pointerId == null) {
        const point = cursor.current ?? { x: size.width / 2, y: size.height / 2 };
        cursor.current = point;
        if (isDrawing(tool)) {
          if (draft.current) finish(point, 6);
          else start(point, null);
        } else {
          const camera = host.getCamera();
          if (camera) activatePoint(point, camera, 6);
          redraw();
        }
      }
    } else return;
    event.stopPropagation();
    event.preventDefault();
  }

  return (
    <canvas
      ref={canvasRef}
      className="pano-annotation-surface"
      data-editing={tool !== "browse" || undefined}
      aria-hidden={!interactive || (tool === "browse" && !hasMarks) || undefined}
      aria-label={t(tool === "text" ? "Annotation canvas. Move with arrow keys. Press Enter to place text." : "Annotation canvas. Move with arrow keys. Press Enter to draw or select.")}
      tabIndex={interactive && (tool !== "browse" || hasMarks) ? 0 : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => {
        event.stopPropagation();
        if (draft.current?.pointerId === event.pointerId) {
          finish(pointAt(event.currentTarget.getBoundingClientRect(), event), event.pointerType === "touch" ? 12 : 6);
        }
      }}
      onPointerCancel={cancelDraft}
      onLostPointerCapture={(event) => {
        if (draft.current?.pointerId === event.pointerId) cancelDraft();
      }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      onKeyDown={onKeyDown}
      onBlur={cancelDraft}
    />
  );
}
