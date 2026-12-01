import { useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { projectPaths, clampPoint, type Point } from "../annotations/geometry";
import { normalizePanoYaw } from "../hotspot/position-math";
import type { PanoLevelCorrection } from "../level-correction";
import { DEFAULT_PANORAMA_RADIUS } from "../panorama-radius";
import type { PanoViewerHandle } from "../types";
import { usePanoDrawingSurface, usePanoOverlay } from "./drawing-runtime";
import { blurOutline, blurPosition, blurRegionAt, direction, leveledBlurPosition } from "./geometry";
import { blurGestureRegion, makeBlurGesture, type BlurGesture, type BlurTool } from "./editor-gesture";
import { PANO_BLUR_STRENGTHS, type PanoBlurRegion, type PanoBlurStrength } from "./regions";

export type PanoBlurEditorProps = {
  sceneId: string;
  value: readonly PanoBlurRegion[];
  onChange: (regions: PanoBlurRegion[]) => void;
  viewerRef: RefObject<PanoViewerHandle | null>;
  levelCorrection?: PanoLevelCorrection;
  yawOffset?: number;
  locale?: "en" | "zh-CN";
  onClose?: () => void;
};

const labels = {
  "Blur regions": "模糊区域", Browse: "浏览", Rectangle: "矩形", Ellipse: "椭圆", Brush: "笔刷",
  Strength: "强度", Low: "弱", Medium: "中", High: "强", "Brush diameter": "笔刷直径",
  Circle: "正圆", Width: "宽度", Height: "高度", Rotation: "旋转", Yaw: "水平位置", Pitch: "垂直位置",
  Locate: "定位", Delete: "删除", Close: "关闭", "No regions": "尚无模糊区域",
  "Blur region actions": "模糊区域操作", "Delete blur region": "删除模糊区域",
  "Delete this blur region?": "要删除这个模糊区域吗？", Cancel: "取消", "Confirm delete": "确认删除",
  "Blur drawing surface. Move with arrow keys. Press Enter to draw.": "模糊绘制区域。用方向键移动，按 Enter 绘制。",
  "Drag to draw. Right-click outside a region or press Esc to browse.": "拖拽绘制。右键点击空白处或按 Esc 返回浏览。",
  "Wait for the panorama to be ready.": "等待全景加载完成。",
} as const;
const tools = { rectangle: "Rectangle", ellipse: "Ellipse", brush: "Brush" } as const;
const strengths = { low: "Low", medium: "Medium", high: "High" } as const;

function AngleField({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  const shown = Number(value.toFixed(3));
  return (
    <label>{label}
      <input type="number" key={value} defaultValue={shown} min={min} max={max} step="any"
        onBlur={(event) => {
          const input = event.currentTarget;
          const next = input.valueAsNumber;
          if (next !== shown && Number.isFinite(next) && next >= min && next <= max) onChange(next);
          input.value = String(shown);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            event.currentTarget.value = String(shown);
            event.currentTarget.blur();
          }
        }} />
    </label>
  );
}

function RangeField({ label, value, min, max, step, format, onChange }: {
  label: string; value: number; min: number; max: number; step: number;
  format: (value: number) => string; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number>();
  const dragging = useRef(false);
  const pending = useRef(value);
  const displayed = draft ?? value;
  function end(commit: boolean) {
    if (!dragging.current) return;
    dragging.current = false;
    setDraft(undefined);
    if (commit && pending.current !== value) onChange(pending.current);
  }
  return (
    <label className="pano-blur-slider">
      <span>{label}<output>{format(displayed)}</output></span>
      <input type="range" aria-label={label} aria-valuetext={format(displayed)}
        value={displayed} min={min} max={max} step={step}
        onPointerDown={() => { dragging.current = true; pending.current = value; }}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
        onLostPointerCapture={() => end(true)}
        onBlur={() => end(true)}
        onChange={(event) => {
          const next = event.currentTarget.valueAsNumber;
          if (dragging.current) {
            pending.current = next;
            setDraft(next);
          } else {
            onChange(next);
          }
        }} />
    </label>
  );
}

/** A controlled editor. Mount it in PanoOverlay and give the active panorama the same regions. */
export function PanoBlurEditor(props: PanoBlurEditorProps) {
  return <BlurEditorScene key={props.sceneId} {...props} />;
}

function BlurEditorScene({ sceneId, value, onChange, viewerRef, levelCorrection, yawOffset = 0, locale, onClose }: PanoBlurEditorProps) {
  const { host, blocked, progress } = usePanoDrawingSurface();
  const { size } = usePanoOverlay();
  const status = useSyncExternalStore(progress.subscribe, progress.getSnapshot, progress.getSnapshot);
  const cameraReady = useSyncExternalStore(host.subscribe, () => host.getCamera() !== null, () => false);
  const ready = cameraReady && !blocked && status.status === "ready" && (!status.sceneId || status.sceneId === sceneId);
  const [tool, setTool] = useState<BlurTool>();
  const [strength, setStrength] = useState<PanoBlurStrength>("high");
  const [radius, setRadius] = useState(2);
  const [circle, setCircle] = useState(false);
  const [selection, setSelection] = useState<{ id: string }>();
  const [actions, setActions] = useState<{ id: string; x: number; y: number; confirm: boolean }>();
  const actionPanel = useRef<HTMLDivElement>(null);
  const actionFocus = useRef<HTMLButtonElement>(null);
  const selectedRow = useRef<HTMLLIElement>(null);
  const selectedId = selection?.id;
  const selected = value.find((item) => item.id === selectedId);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<BlurGesture | null>(null);
  const keyboardPoint = useRef<Point | null>(null);
  const pointer = useRef<number | null>(null);
  const drawing = ready && !!tool;
  const t = (key: keyof typeof labels) => locale === "zh-CN" ? labels[key] : key;

  function sourcePoint(point: Point) {
    return makeBlurGesture(point, size, host.getCamera()!, levelCorrection, yawOffset);
  }
  function preview() {
    return gesture.current && blurGestureRegion(gesture.current, strength, radius, sourcePoint);
  }
  function paint() {
    const element = canvas.current;
    const camera = host.getCamera();
    const ctx = element?.getContext("2d");
    if (!element || !ctx || size.width < 1 || size.height < 1) return;
    const ratio = element.ownerDocument.defaultView?.devicePixelRatio ?? 1;
    const w = Math.round(size.width * ratio), h = Math.round(size.height * ratio);
    if (element.width !== w) element.width = w;
    if (element.height !== h) element.height = h;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);
    if (!camera || !ready) return;
    const region = preview() ?? selected;
    if (region) {
      const worldPaths = blurOutline(region).map((path) => path.map((ray) =>
        direction(leveledBlurPosition(blurPosition(ray), levelCorrection, yawOffset)).multiplyScalar(DEFAULT_PANORAMA_RADIUS)));
      const paths = projectPaths(worldPaths, camera, size);
      ctx.beginPath();
      for (const path of paths) path.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
      ctx.strokeStyle = "#2e2020";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (drawing && keyboardPoint.current) {
      const { x, y } = keyboardPoint.current;
      ctx.beginPath();
      ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y);
      ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  const paintRef = useRef(paint);
  paintRef.current = paint;
  useLayoutEffect(() => host.subscribe(() => paintRef.current()), [host]);
  useLayoutEffect(paint);
  useLayoutEffect(() => {
    if (!drawing) return;
    const release = host.interaction.acquire();
    const element = canvas.current;
    element?.focus({ preventScroll: true });
    const cancel = () => {
      gesture.current = null;
      keyboardPoint.current = null;
      if (pointer.current !== null && element?.hasPointerCapture(pointer.current))
        element.releasePointerCapture(pointer.current);
      pointer.current = null;
      paintRef.current();
    };
    const win = element?.ownerDocument.defaultView;
    win?.addEventListener("blur", cancel);
    return () => {
      win?.removeEventListener("blur", cancel);
      cancel();
      release();
    };
  }, [drawing, host, tool]);

  useLayoutEffect(() => {
    if (!ready) return;
    const element = canvas.current;
    const surface = host.getInputSurface();
    const viewer = surface?.closest("[data-pano-viewer]");
    if (!element || !viewer) return;
    function open(event: Event) {
      const mouse = event as MouseEvent;
      if (mouse.target !== surface && mouse.target !== element) return;
      const bounds = element!.getBoundingClientRect();
      const point = { x: mouse.clientX - bounds.left, y: mouse.clientY - bounds.top };
      const region = host.getCamera() && blurRegionAt(value, sourcePoint(point));
      if (!region && !drawing) {
        setActions(undefined);
        return;
      }
      mouse.preventDefault();
      mouse.stopPropagation();
      setTool(undefined);
      if (region) setSelection({ id: region.id });
      setActions(region ? { ...point, id: region.id, confirm: false } : undefined);
    }
    viewer.addEventListener("contextmenu", open, true);
    return () => viewer.removeEventListener("contextmenu", open, true);
  });

  useLayoutEffect(() => {
    const row = selectedRow.current;
    const list = row?.parentElement;
    if (!selection || !row || !list) return;
    const rowBounds = row.getBoundingClientRect();
    const top = list.getBoundingClientRect().top + list.clientTop;
    const bottom = top + list.clientHeight;
    if (rowBounds.top < top) list.scrollTop += Math.floor(rowBounds.top - top);
    else if (rowBounds.bottom > bottom) list.scrollTop += Math.ceil(rowBounds.bottom - bottom);
  }, [selection]);

  useLayoutEffect(() => {
    if (!actions) return;
    actionFocus.current?.focus({ preventScroll: true });
    const doc = actionPanel.current?.ownerDocument;
    function outside(event: Event) {
      if (!actionPanel.current?.contains(event.target as Node)) setActions(undefined);
    }
    doc?.addEventListener("pointerdown", outside, true);
    return () => doc?.removeEventListener("pointerdown", outside, true);
  }, [actions]);

  function askDelete(region: PanoBlurRegion, button: HTMLButtonElement) {
    const bounds = canvas.current?.getBoundingClientRect();
    if (!bounds) return;
    const origin = button.getBoundingClientRect();
    setTool(undefined);
    setSelection({ id: region.id });
    setActions({ id: region.id, x: origin.right - bounds.left, y: origin.top - bounds.top, confirm: true });
  }

  function start(point: Point, restrict: boolean) {
    if (!tool) return;
    gesture.current = {
      id: crypto.randomUUID(), tool, start: point, current: point,
      circle: restrict || circle, path: tool === "brush" ? [sourcePoint(point)] : [],
    };
    paint();
  }
  function move(point: Point) {
    const draft = gesture.current;
    if (!draft) return;
    draft.current = point;
    if (draft.tool === "brush") {
      const position = sourcePoint(point);
      const last = draft.path[draft.path.length - 1]!;
      if (direction(last).angleTo(direction(position)) >= Math.min(radius / 3, 0.6) * Math.PI / 180)
        draft.path.push(position);
    }
    paint();
  }
  function finish(point: Point) {
    const draft = gesture.current;
    if (!draft) return;
    move(point);
    const region = preview();
    gesture.current = null;
    if (region) onChange([...value, region]);
    paint();
  }
  function pointerPoint(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return clampPoint({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }, size);
  }
  function handleKey(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setTool(undefined);
      return;
    }
    const point = keyboardPoint.current ?? { x: size.width / 2, y: size.height / 2 };
    if (event.key === "Enter" && !event.repeat && pointer.current === null) {
      event.preventDefault();
      keyboardPoint.current = point;
      if (gesture.current) finish(point);
      else start(point, event.shiftKey);
      return;
    }
    const deltas: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 16 : 4;
    keyboardPoint.current = clampPoint({ x: point.x + delta.x * step, y: point.y + delta.y * step }, size);
    move(keyboardPoint.current);
    paint();
  }
  function update(region: PanoBlurRegion) {
    onChange(value.map((item) => item.id === region.id ? region : item));
  }
  function locate(region: PanoBlurRegion) {
    setTool(undefined);
    const point = region.type === "brush" ? region.path[Math.floor(region.path.length / 2)]! : region.center;
    void viewerRef.current?.lookTo(leveledBlurPosition(point, levelCorrection, yawOffset));
  }
  function choose(next: BlurTool | undefined) {
    setSelection(undefined);
    setTool(next);
  }

  return (
    <>
      <canvas ref={canvas} className="pano-blur-surface" data-drawing={drawing || undefined}
        data-pano-screenshot-exclude="" tabIndex={drawing ? 0 : -1} aria-hidden={!drawing}
        aria-label={t("Blur drawing surface. Move with arrow keys. Press Enter to draw.")}
        onPointerDown={(event) => {
          if (!drawing || event.button !== 0 || pointer.current !== null) return;
          event.preventDefault();
          keyboardPoint.current = null;
          pointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          start(pointerPoint(event), event.shiftKey);
        }}
        onPointerMove={(event) => { if (pointer.current === event.pointerId && ready) move(pointerPoint(event)); }}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return;
          pointer.current = null;
          if (ready) finish(pointerPoint(event));
        }}
        onLostPointerCapture={(event) => {
          if (pointer.current !== event.pointerId) return;
          pointer.current = null;
          gesture.current = null;
          paint();
        }}
        onKeyDown={handleKey}
      />
      <section className="pano-blur-panel" aria-label={t("Blur regions")} data-pano-screenshot-exclude="">
        <div className="pano-blur-row">
          <strong>{t("Blur regions")}</strong>
          {onClose ? <button type="button" onClick={onClose}>{t("Close")}</button> : null}
        </div>
        <div className="pano-blur-tools">
          <button type="button" aria-pressed={!tool} onClick={() => choose(undefined)}>{t("Browse")}</button>
          {(Object.keys(tools) as BlurTool[]).map((item) => (
            <button type="button" key={item} disabled={!ready} aria-pressed={item === tool} onClick={() => choose(item)}>{t(tools[item])}</button>
          ))}
        </div>
        <div className="pano-blur-settings">
          <RangeField label={t("Strength")}
            value={PANO_BLUR_STRENGTHS.indexOf(selected?.strength ?? strength)} min={0} max={2} step={1}
            format={(index) => t(strengths[PANO_BLUR_STRENGTHS[index]!])}
            onChange={(index) => {
              const next = PANO_BLUR_STRENGTHS[index]!;
              if (selected) update({ ...selected, strength: next });
              else setStrength(next);
            }} />
          {(tool === "brush" || selected?.type === "brush") && <RangeField label={t("Brush diameter")}
            value={2 * (selected?.type === "brush" ? selected.radius : radius)} min={0.1}
            max={Math.max(40, 2 * (selected?.type === "brush" ? selected.radius : radius))} step={0.1}
            format={(diameter) => `${Number(diameter.toFixed(1))}°`}
            onChange={(diameter) => selected?.type === "brush" ? update({ ...selected, radius: diameter / 2 }) : setRadius(diameter / 2)} />}
        </div>
        {(selected && selected.type !== "brush" || tool === "ellipse") && <div className="pano-blur-fields">
          {tool === "ellipse" && <label className="pano-blur-circle"><input type="checkbox" checked={circle} onChange={(event) => setCircle(event.currentTarget.checked)} />{t("Circle")}</label>}
          {selected && selected.type !== "brush" && <>
            <AngleField label={t("Width")} value={selected.width} min={0.001} max={179.999} onChange={(width) => update({ ...selected, width })} />
            <AngleField label={t("Height")} value={selected.height} min={0.001} max={179.999} onChange={(height) => update({ ...selected, height })} />
            <AngleField label={t("Rotation")} value={selected.rotation} min={-180} max={180} onChange={(rotation) => update({ ...selected, rotation: normalizePanoYaw(rotation) })} />
            <AngleField label={t("Yaw")} value={selected.center.yaw} min={-180} max={180} onChange={(yaw) => update({ ...selected, center: { ...selected.center, yaw: normalizePanoYaw(yaw) } })} />
            <AngleField label={t("Pitch")} value={selected.center.pitch} min={-90} max={90} onChange={(pitch) => update({ ...selected, center: { ...selected.center, pitch } })} />
          </>}
        </div>}
        {tool || !ready ? <p className="pano-blur-hint" role="status">{t(ready ? "Drag to draw. Right-click outside a region or press Esc to browse." : "Wait for the panorama to be ready.")}</p> : null}
        {value.length ? <ul className="pano-blur-list" tabIndex={0} aria-label={t("Blur regions")}>
          {value.map((region, index) => {
            const name = `${t(tools[region.type])} ${index + 1}`;
            const isSelected = region.id === selectedId;
            return <li key={region.id} ref={isSelected ? selectedRow : undefined}>
              <button type="button" aria-pressed={isSelected} onClick={() => { setTool(undefined); setSelection({ id: region.id }); }}>{name}</button>
              <button type="button" aria-label={`${t("Locate")} ${name}`} disabled={!ready} onClick={() => { setSelection({ id: region.id }); locate(region); }}>{t("Locate")}</button>
              <button type="button" aria-label={`${t("Delete")} ${name}`} onClick={(event) => askDelete(region, event.currentTarget)}>{t("Delete")}</button>
            </li>;
          })}
        </ul> : <p className="pano-blur-hint">{t("No regions")}</p>}
      </section>
      {actions && value.some((region) => region.id === actions.id) ? (
        <div ref={actionPanel} className="pano-blur-panel pano-blur-actions" role="group" aria-label={t("Blur region actions")}
          data-pano-screenshot-exclude=""
          style={{ left: Math.max(6, Math.min(actions.x, size.width - 216)), top: Math.max(6, Math.min(actions.y, size.height - 104)) }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            setActions(undefined);
          }}>
          {actions.confirm ? <>
            <strong>{t("Delete this blur region?")}</strong>
            <div className="pano-blur-row">
              <button type="button" ref={actionFocus} onClick={() => setActions(undefined)}>{t("Cancel")}</button>
              <button className="pano-blur-delete" type="button" onClick={() => {
                onChange(value.filter((region) => region.id !== actions.id));
                setSelection(undefined);
                setActions(undefined);
              }}>{t("Confirm delete")}</button>
            </div>
          </> : <button type="button" ref={actionFocus}
            onClick={() => setActions({ ...actions, confirm: true })}>{t("Delete blur region")}</button>}
        </div>
      ) : null}
    </>
  );
}
