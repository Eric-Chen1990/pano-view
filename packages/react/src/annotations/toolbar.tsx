import { useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import { usePanoOverlay } from "../overlay/pano-overlay";
import { usePanoUiTranslation } from "../ui-translation";
import type { AnnotationTextStyle, Point, StrokeStyle } from "./geometry";
import type { PanoAnnotationsProps } from "./pano-annotations";
import type { AnnotationTool } from "./surface";

const tools = [
  ["browse", "Browse panorama", "M5 3l14 10-7 1-3 7z"],
  ["pen", "Freehand", "M5 19l5-1L21 7l-4-4L6 14zM14 6l4 4"],
  ["arrow", "Arrow", "M5 19L19 5m0 0h-8m8 0v8"],
  ["rectangle", "Rectangle", "M4 6h16v12H4z"],
  ["circle", "Circle", "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z"],
  ["text", "Text", "M5 7V4h14v3M12 4v16M8 20h8"],
] as const;

const colors = [
  ["#ff453a", "Red"], ["#ffd60a", "Yellow"], ["#32d74b", "Green"],
  ["#40c8ff", "Blue"], ["#bf78f2", "Purple"], ["#ffffff", "White"], ["#101820", "Black"],
] as const;

const defaultStroke: StrokeStyle = { color: colors[0][0], width: 4, opacity: 1 };
const maxStrokeWidth = 16;
const maxTransparency = 95;
const transparencyStep = 5;

function hexColor(value?: string) {
  const match = value?.trim().match(/^#?([0-9a-f]{6})$/i);
  return match ? `#${match[1]!.toLowerCase()}` : undefined;
}

export function resolveDefaultStroke({ color, width = defaultStroke.width, opacity = defaultStroke.opacity }: Partial<StrokeStyle> = {}): StrokeStyle {
  const transparency = Number.isFinite(opacity)
    ? Math.max(0, Math.min(maxTransparency, Math.round((1 - opacity) * 100 / transparencyStep) * transparencyStep))
    : 0;
  return {
    color: hexColor(color) ?? defaultStroke.color,
    width: Number.isFinite(width) ? Math.max(1, Math.min(maxStrokeWidth, Math.round(width))) : defaultStroke.width,
    opacity: (100 - transparency) / 100,
  };
}

function toolbarInset(value = 8) {
  return Number.isFinite(value) ? Math.max(0, value) : 8;
}

function fitInsets(space: number, start: number, end: number) {
  // Leave room for a touch button, its border and padding, and a scrollbar.
  const limit = Math.max(0, space - 70);
  const before = Math.min(start, space);
  const after = Math.min(end, space);
  const total = before + after;
  const scale = total > limit ? limit / total : 1;
  return [before * scale, after * scale] as const;
}

function Icon({ path }: { path: string }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

function AnnotationSlider({ label, value, min, max, step = 1, unit, onPreview, onCommit, onCancel }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  useLayoutEffect(() => { commit.current = onCommit; }, [onCommit]);
  useLayoutEffect(() => {
    const node = input.current;
    if (!node) return;
    // A native change commits the gesture once. Input events update the preview as the thumb moves.
    const change = () => commit.current(node.valueAsNumber);
    node.addEventListener("change", change);
    return () => node.removeEventListener("change", change);
  }, []);

  return (
    <label className="pano-annotation-slider" htmlFor={id}>
      <span>{label}</span>
      <input
        ref={input}
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={`${value}${unit}`}
        onInput={(event) => onPreview(event.currentTarget.valueAsNumber)}
        onPointerCancel={onCancel}
      />
      <span aria-hidden="true">{value}{unit}</span>
    </label>
  );
}

function StyleControls({ color: value, label, onColor, stacked, children }: {
  color: string;
  label: string;
  onColor: (color: string) => void;
  stacked: boolean;
  children: ReactNode;
}) {
  const t = usePanoUiTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const customButton = useRef<HTMLButtonElement>(null);
  const customColor = hexColor(draft ?? undefined);
  const usesCustomColor = !colors.some(([color]) => color === value);

  function closePicker() {
    setDraft(null);
    customButton.current?.focus({ preventScroll: true });
  }

  function applyColor() {
    if (!customColor) return;
    onColor(customColor);
    closePicker();
  }

  return (
    <div
      className="pano-annotation-style"
      role="group"
      aria-label={t("Annotation style")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && draft !== null) {
          event.preventDefault();
          event.stopPropagation();
          closePicker();
        }
      }}
    >
      <div className="pano-annotation-bar pano-annotation-style-bar" data-stacked={stacked || undefined}>
        <div className="pano-annotation-swatches" role="group" aria-label={label}>
          {colors.map(([color, label]) => <button
            key={color}
            className="pano-annotation-swatch"
            type="button"
            aria-pressed={value === color}
            aria-label={t(label)}
            title={t(label)}
            onClick={() => {
              setDraft(null);
              onColor(color);
            }}
          ><span style={{ backgroundColor: color }} /></button>)}
          <button
            ref={customButton}
            className="pano-annotation-swatch"
            type="button"
            aria-label={t("Custom color")}
            aria-expanded={draft !== null}
            title={t("Custom color")}
            data-custom-selected={usesCustomColor || undefined}
            onClick={() => setDraft(draft === null ? value : null)}
          ><span className={usesCustomColor ? undefined : "pano-annotation-color-spectrum"} style={usesCustomColor ? { backgroundColor: value } : undefined} /></button>
        </div>
        {children}
      </div>
      {draft !== null && (
        <div className="pano-annotation-bar pano-annotation-color-picker">
          <input
            type="color"
            aria-label={t("Pick a custom color")}
            value={customColor ?? value}
            onInput={(event) => setDraft(event.currentTarget.value)}
          />
          <input
            type="text"
            aria-label={t("Hex color")}
            aria-invalid={!customColor || undefined}
            spellCheck={false}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyColor();
              }
            }}
          />
          <button type="button" disabled={!customColor} onClick={applyColor}>{t("Apply color")}</button>
        </div>
      )}
    </div>
  );
}

function StrokeControls({ style, stacked, onStyle, onPreviewStyle }: {
  style: StrokeStyle;
  stacked: boolean;
  onStyle: (style: Partial<StrokeStyle>) => void;
  onPreviewStyle: (style: Partial<StrokeStyle> | null) => void;
}) {
  const t = usePanoUiTranslation();
  return (
    <StyleControls color={style.color} label={t("Stroke color")} stacked={stacked} onColor={(color) => onStyle({ color })}>
      <div className="pano-annotation-sliders">
        <AnnotationSlider
          label={t("Line width")}
          value={style.width}
          min={1}
          max={maxStrokeWidth}
          unit=" px"
          onPreview={(width) => onPreviewStyle({ width })}
          onCommit={(width) => onStyle({ width })}
          onCancel={() => onPreviewStyle(null)}
        />
        <AnnotationSlider
          label={t("Transparency")}
          value={Math.round((1 - style.opacity) * 100)}
          min={0}
          max={maxTransparency}
          step={transparencyStep}
          unit="%"
          onPreview={(transparency) => onPreviewStyle({ opacity: (100 - transparency) / 100 })}
          onCommit={(transparency) => onStyle({ opacity: (100 - transparency) / 100 })}
          onCancel={() => onPreviewStyle(null)}
        />
      </div>
    </StyleControls>
  );
}

function TextControls({ style, stacked, onStyle, onPreviewStyle }: {
  style: AnnotationTextStyle;
  stacked: boolean;
  onStyle: (style: Partial<AnnotationTextStyle>) => void;
  onPreviewStyle: (style: Partial<AnnotationTextStyle> | null) => void;
}) {
  const t = usePanoUiTranslation();
  return (
    <StyleControls color={style.color} label={t("Text color")} stacked={stacked} onColor={(color) => onStyle({ color })}>
      <div className="pano-annotation-sliders">
        <AnnotationSlider label={t("Font size")} value={style.fontSize} min={12} max={72} unit=" px"
          onPreview={(fontSize) => onPreviewStyle({ fontSize })} onCommit={(fontSize) => onStyle({ fontSize })}
          onCancel={() => onPreviewStyle(null)} />
        <AnnotationSlider label={t("Transparency")} value={Math.round((1 - style.opacity) * 100)} min={0} max={maxTransparency}
          step={transparencyStep} unit="%" onPreview={(value) => onPreviewStyle({ opacity: (100 - value) / 100 })}
          onCommit={(value) => onStyle({ opacity: (100 - value) / 100 })} onCancel={() => onPreviewStyle(null)} />
      </div>
    </StyleControls>
  );
}

export function AnnotationToolbar({
  anchor, defaultCollapsed, hostControlled, tool, style, textStyle, textEditing, onTextStyle, onPreviewTextStyle,
  locked, canUndo, canRedo, hasMarks, selectedId,
  onTool, onExit, onStyle, onPreviewStyle, onUndo, onRedo, onDelete, onClear, browseButtonRef,
}: {
  anchor: PanoAnnotationsProps["anchor"];
  defaultCollapsed: boolean;
  hostControlled: boolean;

  tool: AnnotationTool;
  style: StrokeStyle;
  textStyle: AnnotationTextStyle | null;
  textEditing: boolean;
  onTextStyle: (style: Partial<AnnotationTextStyle>) => void;
  onPreviewTextStyle: (style: Partial<AnnotationTextStyle> | null) => void;
  locked: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasMarks: boolean;
  selectedId: number | null;
  onTool: (tool: AnnotationTool) => void;
  onExit: () => void;
  onStyle: (style: Partial<StrokeStyle>) => void;
  onPreviewStyle: (style: Partial<StrokeStyle> | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onDelete: (button: HTMLButtonElement) => void;
  onClear: () => void;
  browseButtonRef: RefObject<HTMLButtonElement | null>;
}) {
  const t = usePanoUiTranslation();
  const { size } = usePanoOverlay();
  const [locallyCollapsed, setCollapsed] = useState(defaultCollapsed);
  const collapsed = !hostControlled && locallyCollapsed;
  const [position, setPosition] = useState<Point | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ id: number; origin: Point; offset: Point } | null>(null);
  const [measured, setMeasured] = useState({ width: 0, height: 0 });
  const { align = "top-left", inset } = anchor ?? {};
  const insets = typeof inset === "number" ? { left: inset, right: inset, top: inset, bottom: inset } : inset;
  const left = toolbarInset(insets?.left);
  const right = toolbarInset(insets?.right);
  const top = toolbarInset(insets?.top);
  const bottom = toolbarInset(insets?.bottom);
  const showStyle = !collapsed && !locked && (selectedId !== null || tool !== "browse");

  useLayoutEffect(() => {
    if (selectedId !== null) setCollapsed(false);
  }, [selectedId]);

  useLayoutEffect(() => {
    drag.current = null;
    setPosition(null);
  }, [align, left, right, top, bottom]);

  const [minX, rightInset] = fitInsets(size.width, left, right);
  const [minY, bottomInset] = fitInsets(size.height, top, bottom);
  const availableWidth = size.width - minX - rightInset;
  const availableHeight = size.height - minY - bottomInset;
  const maxX = minX + Math.max(0, availableWidth - measured.width);
  const maxY = minY + Math.max(0, availableHeight - measured.height);

  function clamp(point: Point): Point {
    return {
      x: Math.max(minX, Math.min(point.x, maxX)),
      y: Math.max(minY, Math.min(point.y, maxY)),
    };
  }

  const displayed = position ? clamp(position) : {
    x: align.endsWith("left") ? minX : align.endsWith("right") ? maxX : (minX + maxX) / 2,
    y: align.startsWith("top") ? minY : align.startsWith("bottom") ? maxY : (minY + maxY) / 2,
  };

  function moveTo(point: Point) {
    const next = clamp(point);
    if (next.x !== displayed.x || next.y !== displayed.y) setPosition(next);
  }

  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const measure = () => {
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      setMeasured((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, []);

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      origin: { x: event.clientX, y: event.clientY },
      offset: displayed,
    };
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    event.stopPropagation();
    moveTo({
      x: current.offset.x + event.clientX - current.origin.x,
      y: current.offset.y + event.clientY - current.origin.y,
    });
  }

  return (
    <div
      className="pano-annotation-toolbar"
      data-align={align}
      ref={panel}
      role="group"
      aria-label={t("Annotation tools")}
      style={{
        left: displayed.x, top: displayed.y,
        maxWidth: availableWidth,
        maxHeight: availableHeight,
        visibility: availableWidth > 0 && availableHeight > 0 ? undefined : "hidden",
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Escape" && (tool !== "browse" || selectedId !== null)) {
          event.preventDefault();
          event.stopPropagation();
          onExit();
        }
      }}
    >
      <div className="pano-annotation-bar">
        {!collapsed && <button
          className="pano-annotation-handle"
          type="button"
          title={t("Move toolbar with arrow keys")}
          aria-label={t("Move toolbar with arrow keys")}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onLostPointerCapture={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const step = event.shiftKey ? 2 : 12;
            moveTo({
              x: displayed.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0),
              y: displayed.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0),
            });
          }}
        ><Icon path="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" /></button>}
        {!hostControlled && <button
          ref={toggle}
          className="pano-annotation-toggle"
          type="button"
          aria-expanded={!collapsed}
          aria-label={t(collapsed ? "Expand annotation toolbar" : "Collapse annotation toolbar")}
          title={t(collapsed ? "Expand annotation toolbar" : "Collapse annotation toolbar")}
          onClick={() => {
            if (!collapsed) onTool("browse");
            setCollapsed(!collapsed);
            toggle.current?.focus({ preventScroll: true });
          }}
        ><Icon path={collapsed ? "M5 19l5-1L21 7l-4-4L6 14zM14 6l4 4" : "M6 4v16M18 7l-6 5 6 5"} /></button>}
        {!collapsed && <>
          <div className="pano-annotation-controls" role="group" aria-label={t("Drawing tools")}>
            {tools.map(([value, label, icon]) => <button
              key={value}
              ref={value === "browse" ? browseButtonRef : undefined}
              type="button"
              aria-label={t(label)}
              title={t(label)}
              aria-pressed={selectedId === null && tool === value}
              disabled={locked && value !== "browse"}
              onClick={() => onTool(value)}
            ><Icon path={icon} /></button>)}
          </div>
          <div className="pano-annotation-controls" role="group" aria-label={t("Annotation history")}>
            <button type="button" aria-label={t("Undo annotation")} title={t("Undo annotation")} disabled={locked || textEditing || !canUndo} onClick={onUndo}><Icon path="M9 5l-5 5 5 5m-5-5h10a5 5 0 0 1 0 10" /></button>
            <button type="button" aria-label={t("Redo annotation")} title={t("Redo annotation")} disabled={locked || textEditing || !canRedo} onClick={onRedo}><Icon path="M15 5l5 5-5 5m5-5H10a5 5 0 0 0 0 10" /></button>
            <button type="button" aria-label={t("Delete selected annotation")} title={t("Delete selected annotation")} disabled={locked || textEditing || selectedId === null} onClick={(event) => onDelete(event.currentTarget)}><Icon path="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13m-6 4v5m2-5v5" /></button>
            <button type="button" aria-label={t("Clear all annotations")} title={t("Clear all annotations")} disabled={locked || textEditing || !hasMarks} onClick={onClear}><Icon path="M4 4h16v16H4zm5 5 6 6m0-6-6 6" /></button>
          </div>
        </>}
      </div>
      {showStyle && (textStyle ? <TextControls key={selectedId ?? "text"}
        style={textStyle} stacked={availableWidth < 324}
        onStyle={onTextStyle} onPreviewStyle={onPreviewTextStyle}
      /> : <StrokeControls
        key={selectedId ?? tool}
        style={style}
        stacked={availableWidth < 324}
        onStyle={onStyle}
        onPreviewStyle={onPreviewStyle}
      />)}
    </div>
  );
}
