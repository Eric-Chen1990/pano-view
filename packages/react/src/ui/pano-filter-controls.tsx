import { useRef, useState } from "react";
import { resolvePanoColorAdjustments } from "../pano-filter/adjustments";
import {
  FILTER_CATEGORIES, FILTER_LABELS, getFilterStyleParameters, resolveFilterStyleValues,
  type PanoFilterStyleParams,
} from "../pano-filter/catalog";
import type { PanoFilterProps } from "../pano-filter/pano-filter";
import { clampPanoFilterIntensity, type PanoFilterPreset } from "../pano-filter/presets";

const ADJUSTMENTS = [
  { key: "exposure", label: "Exposure", limit: 2, unit: " EV" },
  { key: "saturation", label: "Saturation", limit: 1, unit: "" },
  { key: "contrast", label: "Contrast", limit: 1, unit: "" },
  { key: "clarity", label: "Clarity", limit: 1, unit: "" },
] as const;

const CREATIVE_PRESETS = FILTER_CATEGORIES.filter(({ id }) => id !== "tone").flatMap(({ presets }) => [...presets]);
const getCategory = (preset: PanoFilterPreset) =>
  FILTER_CATEGORIES.find(({ presets }) => presets.some((id) => id === preset))?.id;
type FilterCategory = (typeof FILTER_CATEGORIES)[number]["id"];

export type PanoFilterControlsProps = {
  value: PanoFilterProps;
  onChange: (value: PanoFilterProps) => void;
  /** Optional still image URLs showing each look at its defaults. */
  thumbnails?: Readonly<Partial<Record<PanoFilterPreset, string>>>;
  /** Defaults to the built-in English labels. */
  translate?: (message: string) => string;
  /** Hide the preview mode group when it is rendered next to the viewer. */
  showPreviewModes?: boolean;
  className?: string;
};

function Thumbnail({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <img src={src} alt="" loading="lazy" decoding="async" width={240} height={135}
    onError={() => setFailed(true)} />;
}

function Slider({ label, value, min, max, step = 0.01, display, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string | number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="pano-filter-slider">
      <span>{label}</span>
      <span className="pano-filter-slider-value" aria-hidden="true">{display}</span>
      <input type="range" aria-label={label} value={value} min={min} max={max} step={step}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
    </label>
  );
}

const english = (label: string) => label;

export type PanoFilterPreviewModesProps = Pick<PanoFilterControlsProps, "value" | "onChange" | "translate" | "className">;

export function PanoFilterPreviewModes({ value, onChange, translate: t = english, className }: PanoFilterPreviewModesProps) {
  const original = value.enabled === false;
  return (
    <div className={["pano-filter-preview-modes", className].filter(Boolean).join(" ")}
      role="group" aria-label={t("Filter preview")}>
      <button type="button" aria-pressed={!original && !value.compare}
        onClick={() => onChange({ ...value, enabled: true, compare: false })}>{t("Effect preview")}</button>
      <button type="button" aria-pressed={!original && value.compare === true}
        onClick={() => onChange({ ...value, enabled: true, compare: true })}>{t("Split view preview")}</button>
      <button type="button" aria-pressed={original}
        onClick={() => onChange({ ...value, enabled: original })}>{t("Original preview")}</button>
    </div>
  );
}

export function PanoFilterControls({
  value, onChange, thumbnails, translate: t = english, showPreviewModes = true, className,
}: PanoFilterControlsProps) {
  const preset = value.preset ?? "none";
  const [browsed, setBrowsed] = useState<{ category: FilterCategory; atPreset: PanoFilterPreset }>();
  const category = (browsed?.atPreset === preset ? browsed.category : getCategory(preset)) ?? "painting";
  const previousParams = useRef(new Map<PanoFilterPreset, PanoFilterStyleParams>());
  const adjustments = resolvePanoColorAdjustments(value.adjustments);
  const intensity = clampPanoFilterIntensity(value.intensity);
  const parameters = getFilterStyleParameters(preset);
  const styleValues = resolveFilterStyleValues(preset, value.styleParams);
  const original = value.enabled === false;

  function select(next: PanoFilterPreset) {
    if (next === preset) {
      if (original) onChange({ ...value, enabled: true });
      return;
    }
    if (value.styleParams) previousParams.current.set(preset, value.styleParams);
    else previousParams.current.delete(preset);
    setBrowsed({ category: getCategory(next) ?? category, atPreset: next });
    onChange({ ...value, preset: next, styleParams: previousParams.current.get(next), enabled: true });
  }

  function randomize() {
    const candidates = CREATIVE_PRESETS.filter((candidate) => candidate !== preset);
    select(candidates[Math.floor(Math.random() * candidates.length)]!);
  }

  function reset() {
    previousParams.current.clear();
    setBrowsed(undefined);
    onChange({ preset: "none", intensity: 1 });
  }

  const choices = FILTER_CATEGORIES.find(({ id }) => id === category)?.presets ?? [];
  return (
    <div className={["pano-filter-controls", className].filter(Boolean).join(" ")}>
      <div className="pano-filter-gallery-heading">
        <label>
          <span>{t("Filter category")}</span>
          <select value={category} onChange={({ currentTarget }) => {
            const next = FILTER_CATEGORIES.find(({ id }) => id === currentTarget.value);
            if (next) setBrowsed({ category: next.id, atPreset: preset });
          }}>
            {FILTER_CATEGORIES.map(({ id, label }) => <option key={id} value={id}>{t(label)}</option>)}
          </select>
        </label>
        <button type="button" onClick={randomize}>{t("Random style")}</button>
      </div>
      <div className="pano-filter-choices" role="group" aria-label={t("Filter styles")}>
        {(["none", ...choices] as const).map((choice) => {
          const src = thumbnails?.[choice];
          return (
            <button key={choice} type="button" aria-pressed={preset === choice} onClick={() => select(choice)}>
              <span className="pano-filter-choice-content">
                {src && <Thumbnail key={src} src={src} />}
                <span>{t(FILTER_LABELS[choice])}</span>
              </span>
            </button>
          );
        })}
      </div>
      {showPreviewModes && <PanoFilterPreviewModes value={value} onChange={onChange} translate={t} />}
      <div className="pano-filter-parameters">
        {(preset !== "none" || value.colorMatrix) && (
          <fieldset>
            <legend>{t(FILTER_LABELS[preset])}</legend>
            <Slider label={t("Filter intensity")} value={intensity} display={`${Math.round(intensity * 100)}%`}
              min={0} max={1} onChange={(next) => onChange({ ...value, intensity: next })} />
            {parameters.map(({ key, label, min, max, step }, index) => (
              <Slider key={key} label={t(label)} value={styleValues[index]!}
                display={step === 1 ? styleValues[index]! : `${Math.round(styleValues[index]! * 100)}%`}
                min={min} max={max} step={step}
                onChange={(next) => onChange({ ...value, styleParams: { ...value.styleParams, [key]: next } })} />
            ))}
            {parameters.length > 0 && (
              <button type="button" className="pano-filter-secondary-action" onClick={() => {
                previousParams.current.delete(preset);
                onChange({ ...value, styleParams: undefined });
              }}>{t("Reset style")}</button>
            )}
          </fieldset>
        )}
        <details>
          <summary>{t("Color adjustments")}</summary>
          {ADJUSTMENTS.map(({ key, label, limit, unit }) => (
            <Slider key={key} label={t(label)} value={adjustments[key]} display={adjustments[key].toFixed(2) + unit}
              min={-limit} max={limit} onChange={(next) => onChange({ ...value, adjustments: { ...value.adjustments, [key]: next } })} />
          ))}
        </details>
        <button type="button" className="pano-filter-secondary-action pano-filter-reset" onClick={reset}>{t("Reset filters")}</button>
      </div>
    </div>
  );
}
