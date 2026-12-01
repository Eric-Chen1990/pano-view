import { useId, useLayoutEffect, useRef, useState } from "react";
import { usePanoOverlay } from "../overlay/pano-overlay";
import { usePanoUiTranslation } from "../ui-translation";
import type { Point } from "./geometry";

export function AnnotationActions({ anchor, confirm, onAsk, onDismiss, onDelete }: {
  anchor: Point;
  confirm: boolean;
  onAsk: () => void;
  onDismiss: (restoreFocus: boolean) => void;
  onDelete: () => void;
}) {
  const t = usePanoUiTranslation();
  const { visibleRect } = usePanoOverlay();
  const title = useId();
  const panel = useRef<HTMLDivElement>(null);
  const firstButton = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const inset = 6;

  useLayoutEffect(() => {
    firstButton.current?.focus({ preventScroll: true });
  }, [confirm]);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = element;
      setSize((previous) => previous.width === width && previous.height === height
        ? previous : { width, height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const document = element.ownerDocument;
    const dismissOutside = (event: PointerEvent) => {
      if (!element.contains(event.target as Node)) onDismiss(false);
    };
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [onDismiss]);

  function fit(origin: number, offset: number, available: number, panelSize: number) {
    return Math.max(offset + inset, Math.min(origin, offset + available - panelSize - inset));
  }

  return (
    <div
      ref={panel}
      className="pano-annotation-bar pano-annotation-actions"
      role={confirm ? "dialog" : "group"}
      aria-label={confirm ? undefined : t("Annotation actions")}
      aria-labelledby={confirm ? title : undefined}
      style={{
        left: fit(anchor.x, visibleRect.left, visibleRect.width, size.width),
        top: fit(anchor.y, visibleRect.top, visibleRect.height, size.height),
        maxWidth: Math.max(0, visibleRect.width - inset * 2),
        maxHeight: Math.max(0, visibleRect.height - inset * 2),
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onDismiss(true);
      }}
    >
      {confirm ? (
        <>
          <strong id={title}>{t("Delete this annotation?")}</strong>
          <div>
            <button ref={firstButton} type="button" onClick={() => onDismiss(true)}>{t("Cancel")}</button>
            <button type="button" className="pano-annotation-confirm-delete" onClick={onDelete}>{t("Confirm delete")}</button>
          </div>
        </>
      ) : (
        <button ref={firstButton} type="button" onClick={onAsk}>{t("Delete annotation")}</button>
      )}
    </div>
  );
}
