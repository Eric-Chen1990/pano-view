import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { ImageHotspotDefinition } from "@ericchen1990/pano-view";
import { Field } from "./fields";
import { hotspotFieldSpec } from "./hotspot-field-specs";
import type { Translate } from "./i18n";

const GRID: ReadonlyArray<{ label: string; x: number; y: number }> = [
  { label: "Top left", x: 0, y: 0 },
  { label: "Top center", x: 0.5, y: 0 },
  { label: "Top right", x: 1, y: 0 },
  { label: "Middle left", x: 0, y: 0.5 },
  { label: "Center", x: 0.5, y: 0.5 },
  { label: "Middle right", x: 1, y: 0.5 },
  { label: "Bottom left", x: 0, y: 1 },
  { label: "Bottom center", x: 0.5, y: 1 },
  { label: "Bottom right", x: 1, y: 1 },
];

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function resolveAnchor(
  hotspot: ImageHotspotDefinition,
): { x: number; y: number } {
  return {
    x: Number.isFinite(hotspot.anchor?.x) ? clampUnit(hotspot.anchor!.x!) : 0.5,
    y: Number.isFinite(hotspot.anchor?.y) ? clampUnit(hotspot.anchor!.y!) : 0.5,
  };
}

/** Content-box of an `object-fit: contain` image inside its element. */
export function containedImageRect(image: HTMLImageElement): {
  left: number;
  top: number;
  width: number;
  height: number;
} | null {
  const { naturalWidth, naturalHeight, clientWidth, clientHeight } = image;
  if (!(naturalWidth > 0 && naturalHeight > 0 && clientWidth > 0 && clientHeight > 0)) {
    return null;
  }
  const scale = Math.min(clientWidth / naturalWidth, clientHeight / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    left: (clientWidth - width) / 2,
    top: (clientHeight - height) / 2,
    width,
    height,
  };
}

function pointerToAnchor(
  image: HTMLImageElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  const rect = image.getBoundingClientRect();
  const fitted = containedImageRect(image);
  if (!fitted || !(fitted.width > 0 && fitted.height > 0)) {
    return null;
  }
  const localX = clientX - rect.left - fitted.left;
  const localY = clientY - rect.top - fitted.top;
  if (localX < 0 || localY < 0 || localX > fitted.width || localY > fitted.height) {
    return null;
  }
  return {
    x: clampUnit(localX / fitted.width),
    y: clampUnit(localY / fitted.height),
  };
}

export function ImageAnchorFields({
  hotspot,
  previewUrl,
  disabled = false,
  onChange,
  onBegin,
  onEnd,
  t,
}: {
  hotspot: ImageHotspotDefinition;
  previewUrl?: string;
  disabled?: boolean;
  onChange: (hotspot: ImageHotspotDefinition) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  const dragging = useRef(false);
  const [imageError, setImageError] = useState(false);
  const [markerStyle, setMarkerStyle] = useState<CSSProperties>({
    left: "50%",
    top: "50%",
  });
  const anchor = resolveAnchor(hotspot);
  const previewId = useId();
  const src = previewUrl ?? hotspot.src;

  useLayoutEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const sync = () => {
      const fitted = containedImageRect(image);
      if (!fitted || !(image.clientWidth > 0 && image.clientHeight > 0)) {
        return;
      }
      setMarkerStyle({
        left: `${((fitted.left + anchor.x * fitted.width) / image.clientWidth) * 100}%`,
        top: `${((fitted.top + anchor.y * fitted.height) / image.clientHeight) * 100}%`,
      });
    };
    sync();
    image.addEventListener("load", sync);
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(sync);
    observer?.observe(image);
    return () => {
      image.removeEventListener("load", sync);
      observer?.disconnect();
    };
  }, [anchor.x, anchor.y, src]);

  const commit = useCallback(
    (next: { x: number; y: number }, end = false) => {
      const x = clampUnit(next.x);
      const y = clampUnit(next.y);
      onChange({
        ...hotspot,
        anchor: { x, y },
      });
      if (end) onEnd();
    },
    [hotspot, onChange, onEnd],
  );

  const pickFromPointer = (event: ReactPointerEvent<HTMLImageElement>) => {
    if (disabled) return;
    const next = pointerToAnchor(event.currentTarget, event.clientX, event.clientY);
    if (!next) return;
    commit(next);
  };

  return (
    <fieldset className="pne-fields" disabled={disabled}>
      <legend>{t("Image anchor")}</legend>
      <p className="pne-field-help">
        {t(
          disabled
            ? "Corner placement uses the four panorama anchors. Restore the rectangle to edit the image anchor."
            : "Click or drag on the image to choose the point that stays fixed at the hotspot position. The selected point can be anywhere on the image, not only corners or the center.",
        )}
      </p>
      {src && !imageError ? (
        <div className="pne-image-anchor-preview" aria-labelledby={previewId}>
          <span id={previewId} className="pne-sr-only">
            {t("Image anchor preview")}
          </span>
          <img
            ref={imageRef}
            src={src}
            alt=""
            draggable={false}
            className="pne-image-anchor-preview-image"
            onError={() => setImageError(true)}
            onPointerDown={(event) => {
              if (disabled) return;
              const next = pointerToAnchor(event.currentTarget, event.clientX, event.clientY);
              if (!next) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              dragging.current = true;
              onBegin();
              commit(next);
            }}
            onPointerMove={(event) => {
              if (!dragging.current) return;
              pickFromPointer(event);
            }}
            onPointerUp={(event) => {
              if (!dragging.current) return;
              dragging.current = false;
              pickFromPointer(event);
              onEnd();
            }}
            onPointerCancel={() => {
              if (!dragging.current) return;
              dragging.current = false;
              onEnd();
            }}
          />
          <span className="pne-image-anchor-marker" style={markerStyle} aria-hidden />
        </div>
      ) : (
        <p className="pne-field-help">{t("Add an image source to pick the anchor visually.")}</p>
      )}
      <div className="pne-image-anchor-grid" role="group" aria-label={t("Anchor shortcuts")}>
        {GRID.map((cell) => (
          <button
            key={cell.label}
            type="button"
            className="pne-icon-button"
            aria-label={t(cell.label)}
            disabled={disabled}
            onClick={() => {
              onBegin();
              commit({ x: cell.x, y: cell.y }, true);
            }}
          >
            {t(cell.label)}
          </button>
        ))}
      </div>
      <Field
        spec={{
          ...hotspotFieldSpec({ name: "anchor.x", type: "number", number: { min: 0, max: 1 } }),
          label: "Anchor X (0–1)",
        }}
        value={anchor.x}
        displayFractionDigits={4}
        onBegin={onBegin}
        onEnd={onEnd}
        onChange={(value) => {
          if (typeof value !== "number") return;
          commit({ x: value, y: anchor.y });
        }}
        t={t}
      />
      <Field
        spec={{
          ...hotspotFieldSpec({ name: "anchor.y", type: "number", number: { min: 0, max: 1 } }),
          label: "Anchor Y (0–1)",
        }}
        value={anchor.y}
        displayFractionDigits={4}
        onBegin={onBegin}
        onEnd={onEnd}
        onChange={(value) => {
          if (typeof value !== "number") return;
          commit({ x: anchor.x, y: value });
        }}
        t={t}
      />
    </fieldset>
  );
}
