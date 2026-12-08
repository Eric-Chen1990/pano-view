import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { Vector4 } from "three";
import { usePanoUiTranslation } from "../ui-translation";
import { anchorPoint, clampPoint, projectAnchor, type Point, type Size, type TextAnnotation } from "./geometry";
import type { createAnnotationHost } from "./host";

type VisibleRect = Size & { left: number; top: number };
type Drag = { id: number; target: HTMLDivElement; pointer: Point; start: Point | number; moved: boolean };

const inset = 6;
const rightInset = 14;
const minimumWidth = 64;
const maximumWidth = 480;

export function AnnotationTextBox({
  mark, host, size, visibleRect, viewportKey, selected, editing, onInput, onEdit, onFinish, onDismiss, onMove, onResize,
}: {
  mark: TextAnnotation;
  host: ReturnType<typeof createAnnotationHost>;
  size: Size;
  visibleRect: VisibleRect;
  viewportKey: boolean;
  selected: boolean;
  editing: boolean;
  onInput: (text: string) => void;
  onEdit: (mark: TextAnnotation) => void;
  onFinish: (save: boolean) => void;
  onDismiss: (text: string) => void;
  onMove: (id: number, anchor: TextAnnotation["anchor"]) => void;
  onResize: (id: number, width: number) => void;
}) {
  const t = usePanoUiTranslation();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const measuredWidth = useRef("");
  const measureKey = useRef("");
  const [autoWidth, setAutoWidth] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const closed = useRef(false);
  const preserve = useRef(false);
  const dismissText = useRef(onDismiss);
  dismissText.current = onDismiss;
  const preview = useRef<Point | number | null>(null);
  const scratch = useRef(new Vector4());
  const composing = useRef(false);
  const { color, opacity, fontSize } = mark.style;
  const alpha = Math.round(opacity * 255).toString(16).padStart(2, "0");
  const style: CSSProperties & { "--pano-annotation-text-outline": string; "--pano-annotation-text-width": string } = {
    "--pano-annotation-text-outline": color,
    "--pano-annotation-text-width": mark.width !== undefined ? `${mark.width}px` : autoWidth ?? "max-content",
    color: `${color}${alpha}`,
    fontSize,
    textShadow: `0 1px 3px rgb(0 0 0 / ${opacity * 0.65})`,
  };

  const position = useCallback(() => {
    const node = box.current;
    if (!node) return;
    const camera = host.getCamera();
    const previewPoint = typeof preview.current === "number" ? null : preview.current;
    const point = camera && (previewPoint ?? projectAnchor(mark.anchor, camera, size, scratch.current));
    const { left, top, width, height } = selected ? visibleRect : { left: 0, top: 0, ...size };
    const visibility = point && width > inset + rightInset && height > inset * 2 ? "visible" : "hidden";
    if (node.style.visibility !== visibility) node.style.visibility = visibility;
    if (!point || visibility === "hidden") return;
    const right = left + width - rightInset;
    const bottom = top + height - inset;
    // Fit the origin using the smallest box, so adding text or saving never shifts it.
    const x = Math.max(left + inset, Math.min(point.x, right - minimumWidth));
    const y = Math.max(top + inset, Math.min(point.y, bottom - fontSize * 1.25 - 8));
    const transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
    const availableWidth = Math.min(maximumWidth, right - x);
    const maxWidth = `${availableWidth.toFixed(2)}px`;
    const minWidth = `${Math.min(minimumWidth, availableWidth).toFixed(2)}px`;
    const maxHeight = `${(bottom - y).toFixed(2)}px`;
    if (node.style.transform !== transform) node.style.transform = transform;
    if (node.style.maxWidth !== maxWidth) node.style.maxWidth = maxWidth;
    if (node.style.minWidth !== minWidth) node.style.minWidth = minWidth;
    if (node.style.maxHeight !== maxHeight) node.style.maxHeight = maxHeight;
    if (mark.width !== undefined) return;
    const probe = measure.current;
    if (!probe) return;
    const limit = Number.isFinite(availableWidth) ? Math.round(availableWidth) : maximumWidth;
    const floor = Math.min(minimumWidth, limit);
    const key = `${mark.text}\0${fontSize}\0${limit}\0${floor}`;
    if (measureKey.current === key) return;
    const natural = Math.ceil(probe.getBoundingClientRect().width);
    if (mark.text && natural < 1) return;
    measureKey.current = key;
    const next = `${Math.min(limit, Math.max(floor, natural))}px`;
    if (measuredWidth.current === next) return;
    measuredWidth.current = next;
    setAutoWidth(next);
  }, [fontSize, host, mark.anchor, mark.text, mark.width, selected, size, visibleRect]);

  useLayoutEffect(() => {
    position();
    return host.subscribe(position);
  }, [host, position]);

  useLayoutEffect(() => {
    if (!editing) {
      composing.current = false;
      return;
    }
    closed.current = false;
    input.current?.focus({ preventScroll: true });
    const win = box.current?.ownerDocument.defaultView;
    if (!win) return;
    const rememberTarget = (event: globalThis.PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      const target = event.target;
      const insideBox = target instanceof Node && !!box.current?.contains(target);
      const insideChrome = target instanceof Element && !!target.closest(".pano-annotation-toolbar, .pano-annotation-actions, [data-pano-annotation-toggle]");
      preserve.current = insideBox || insideChrome;
    };
    const dismissOutside = (event: globalThis.PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || preserve.current || closed.current) return;
      const target = event.target;
      if (target instanceof Node && box.current?.contains(target)) return;
      dismissEditor();
    };
    win.addEventListener("pointerdown", rememberTarget, true);
    win.addEventListener("pointerup", dismissOutside, true);
    return () => {
      win.removeEventListener("pointerdown", rememberTarget, true);
      win.removeEventListener("pointerup", dismissOutside, true);
    };
  }, [editing]);

  function dismissEditor() {
    if (closed.current) return;
    closed.current = true;
    dismissText.current(input.current?.value ?? mark.text);
  }

  function blurInput(event: FocusEvent<HTMLTextAreaElement>) {
    const next = event.relatedTarget;
    const insideBox = next === box.current || (next instanceof Node && !!box.current?.contains(next));
    if (preserve.current || insideBox) return;
    if (next instanceof Element && next.closest(".pano-annotation-toolbar, .pano-annotation-actions, [data-pano-annotation-toggle]")) return;
    dismissEditor();
  }

  const cancelDrag = useCallback(() => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    preview.current = null;
    box.current?.style.removeProperty("--pano-annotation-text-preview-width");
    if (current.target.hasPointerCapture(current.id)) current.target.releasePointerCapture(current.id);
    position();
  }, [position]);

  useLayoutEffect(() => {
    if (!selected) return;
    const win = box.current?.ownerDocument.defaultView;
    win?.addEventListener("blur", cancelDrag);
    return () => {
      win?.removeEventListener("blur", cancelDrag);
      cancelDrag();
    };
  }, [cancelDrag, editing, selected, viewportKey]);

  function startDrag(event: PointerEvent<HTMLDivElement>, resize = false) {
    if (event.button !== 0 || !event.isPrimary) return;
    const camera = host.getCamera();
    const start = resize ? box.current?.offsetWidth : camera && projectAnchor(mark.anchor, camera, size);
    if (start == null) return;
    event.stopPropagation();
    if (editing) event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, target: event.currentTarget, pointer: { x: event.clientX, y: event.clientY }, start, moved: false };
  }

  function fitWidth(value: number) {
    const available = Number.parseFloat(box.current?.style.maxWidth ?? "");
    const limit = Number.isFinite(available) ? Math.max(1, Math.floor(available)) : maximumWidth;
    return Math.min(limit, Math.max(minimumWidth, Math.round(value)));
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    const node = box.current;
    if (current?.id !== event.pointerId || !node) return;
    event.stopPropagation();
    const bounds = node.parentElement?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    const dx = event.clientX - current.pointer.x;
    const dy = event.clientY - current.pointer.y;
    current.moved ||= (typeof current.start === "number" ? Math.abs(dx) : Math.hypot(dx, dy)) >= 4;
    if (!current.moved) return;
    const x = dx * size.width / bounds.width;
    if (typeof current.start === "number") {
      const width = fitWidth(current.start + x);
      preview.current = width;
      node.style.setProperty("--pano-annotation-text-preview-width", `${width}px`);
    } else {
      preview.current = clampPoint({ x: current.start.x + x, y: current.start.y + dy * size.height / bounds.height }, size);
      position();
    }
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    moveDrag(event);
    const result = preview.current;
    const camera = host.getCamera();
    cancelDrag();
    if (typeof result === "number") {
      if (result !== current.start) onResize(mark.id, result);
    } else if (result && camera) onMove(mark.id, anchorPoint(result, size, camera));
    else if (!current.moved && typeof current.start !== "number" && !editing) onEdit(mark);
  }

  function adjustWithKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && (drag.current || editing)) {
      event.preventDefault();
      event.stopPropagation();
      if (drag.current) cancelDrag();
      else {
        closed.current = true;
        onFinish(false);
      }
      return;
    }
    if (event.key === "Enter" && !editing) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) onEdit(mark);
      return;
    }
    const left = event.key === "ArrowLeft";
    const right = event.key === "ArrowRight";
    const up = event.key === "ArrowUp";
    const down = event.key === "ArrowDown";
    const resize = event.shiftKey && (left || right);
    if (!(left || right || up || down) || (editing && !resize)) return;
    event.preventDefault();
    event.stopPropagation();
    const step = 10;
    if (resize) {
      const width = box.current?.offsetWidth;
      if (!width) return;
      const next = fitWidth(width + (left ? -step : step));
      if (next !== width) onResize(mark.id, next);
      return;
    }
    const camera = host.getCamera();
    const point = camera && projectAnchor(mark.anchor, camera, size);
    if (!camera || !point) return;
    const x = point.x + (left ? -step : right ? step : 0);
    const y = point.y + (up ? -step : down ? step : 0);
    onMove(mark.id, anchorPoint(clampPoint({ x, y }, size), size, camera));
  }

  return (
    <div ref={box} className="pano-annotation-text-box" data-text-annotation={mark.id}
      data-selected={selected || undefined} data-typing={editing || undefined} style={style}
      role={selected ? "group" : undefined} tabIndex={selected ? 0 : undefined}
      aria-label={selected ? t("Selected text annotation") : undefined}
      aria-description={selected ? t("Press Enter to edit. Use arrow keys to move, or Shift+Left and Shift+Right to resize.") : undefined}
      onPointerDown={selected && !editing ? (event) => startDrag(event) : undefined}
      onPointerMove={selected ? moveDrag : undefined} onPointerUp={selected ? finishDrag : undefined}
      onPointerCancel={selected ? cancelDrag : undefined} onLostPointerCapture={selected ? cancelDrag : undefined}
      onClick={selected ? (event) => event.stopPropagation() : undefined}
      onKeyDown={selected ? adjustWithKeys : undefined}>
      <div className="pano-annotation-text-content" aria-hidden={editing || undefined}>{mark.text}</div>
      <span ref={measure} className="pano-annotation-text-measure" aria-hidden="true">{mark.text}</span>
      {editing && <textarea ref={input} rows={1} aria-label={t("Annotation text")} value={mark.text} enterKeyHint="done"
        aria-description={t("Enter to save, Shift+Enter for a new line, Escape to cancel.")}
        onChange={(event) => onInput(event.currentTarget.value)}
        onBlur={blurInput}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (event.key === "Escape" && drag.current) {
            event.preventDefault();
            cancelDrag();
            return;
          }
          const submit = event.key === "Enter" && !event.shiftKey;
          if (!submit && event.key !== "Escape") return;
          event.preventDefault();
          if (event.repeat || closed.current) return;
          closed.current = true;
          onFinish(submit);
        }}
      />}
      {selected && <div className="pano-annotation-text-resize-edge" aria-hidden="true"
        onPointerDown={(event) => startDrag(event, true)} />}
    </div>
  );
}
