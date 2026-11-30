import {
  PANO_SUN_FLARE_STYLES,
  PANO_SUN_LIGHT_STYLES,
  type PanoSunFlareStyle,
  type PanoSunLightStyle,
  type PanoSunProps,
} from "@ericchen1990/pano-view";
import { cn } from "../../cn";
import { usePlaygroundLanguage } from "../../i18n/language";
import { controlInputClassName, controlLabelClassName, segmentedButtonClassName } from "../../ui";

export type SunSettings = Required<Omit<PanoSunProps, "enabled" | "color">>;

const FOCUS_CLASS = "focus-visible:outline-2 focus-visible:outline-[#75cbd3]";
const DIAMETERS = [
  ["glowAngularSize", "Glow width", 1, 60],
  ["raysAngularSize", "Ray span", 1, 50],
] as const;
const STRENGTHS = [
  ["intensity", "Intensity"], ["disc", "Disc"], ["glow", "Glow"], ["rays", "Rays"], ["flare", "Lens flare"],
] as const;
const LIGHT_LABELS: Record<PanoSunLightStyle, string> = {
  classic: "Classic light", soft: "Soft glow", starburst: "Six-point starburst",
};
const FLARE_LABELS: Record<PanoSunFlareStyle, string> = {
  modern: "Modern lens", vintage: "Vintage lens", cinema: "Cinema lens", anamorphic: "Anamorphic lens",
};

function SunSlider({ label, value, min, max, step, suffix = "", onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  const valueText = `${value.toFixed(step < 0.1 ? 2 : 1)}${suffix}`;
  return (
    <label className={controlLabelClassName}>
      <span className="flex justify-between gap-2">
        <span>{label}</span><span aria-hidden="true" className="tabular-nums">{valueText}</span>
      </span>
      <input
        className={cn("h-5 w-full min-w-0 accent-brand", FOCUS_CLASS)}
        type="range" min={min} max={max} step={step} value={value} aria-valuetext={valueText}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

function SunStyleSelect<Style extends string>({ label, options, labels, value, onChange }: {
  label: string;
  options: readonly Style[];
  labels: Record<Style, string>;
  value: Style;
  onChange: (style: Style) => void;
}) {
  const { t } = usePlaygroundLanguage();
  return (
    <label className={controlLabelClassName}>
      {label}
      <select className={cn(controlInputClassName, "w-full", FOCUS_CLASS)} value={value}
        onChange={(event) => {
          const style = options.find((option) => option === event.currentTarget.value);
          if (style) onChange(style);
        }}>
        {options.map((style) => <option key={style} value={style}>{t(labels[style])}</option>)}
      </select>
    </label>
  );
}

export function SunControls({ settings, placing, onChange, onTogglePlacement, onFocusSun, className }: {
  settings: SunSettings;
  placing: boolean;
  onChange: (patch: Partial<SunSettings>) => void;
  onTogglePlacement: () => void;
  onFocusSun: () => void;
  className?: string;
}) {
  const { t } = usePlaygroundLanguage();
  return (
    <div className={cn("grid gap-5", className)}>
      <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0">
        <legend className="mb-3 text-sm font-semibold text-ink">{t("Light appearance")}</legend>
        <div className="grid gap-3 min-[400px]:grid-cols-2">
          <SunStyleSelect label={t("Sun light style")} options={PANO_SUN_LIGHT_STYLES}
            labels={LIGHT_LABELS} value={settings.lightStyle} onChange={(lightStyle) => onChange({ lightStyle })} />
          <SunStyleSelect label={t("Lens flare preset")} options={PANO_SUN_FLARE_STYLES}
            labels={FLARE_LABELS} value={settings.flareStyle} onChange={(flareStyle) => onChange({ flareStyle })} />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          {STRENGTHS.map(([key, label]) => (
            <SunSlider key={key} label={t(label)} value={settings[key]} min={0} max={1} step={0.01}
              onChange={(value) => onChange({ [key]: value })} />
          ))}
          <SunSlider label={t("Lens flare size")} value={settings.flareScale} min={0.5} max={2} step={0.01} suffix="×"
            onChange={(flareScale) => onChange({ flareScale })} />
          {DIAMETERS.map(([key, label, min, max]) => (
            <SunSlider key={key} label={t(label)} value={settings[key]} min={min} max={max} step={0.01} suffix="°"
              onChange={(value) => onChange({ [key]: value })} />
          ))}
        </div>
      </fieldset>
      <fieldset className="m-0 grid min-w-0 content-start gap-2 border-0 p-0">
        <legend className="mb-3 text-sm font-semibold text-ink">{t("Sun placement and size")}</legend>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-2">
          <label className="inline-flex min-h-9 items-center gap-2 text-xs text-ink">
            <input className={cn("size-4 accent-brand", FOCUS_CLASS)} type="checkbox" checked={placing}
              onChange={onTogglePlacement} />
            {t("Click panorama to place sun")}
          </label>
          <button type="button" className={cn(segmentedButtonClassName, FOCUS_CLASS)} onClick={onFocusSun}>
            {t("Focus sun")}
          </button>
        </div>
        {(["yaw", "pitch"] as const).map((axis) => {
          const limit = axis === "yaw" ? 180 : 90;
          return (
            <SunSlider key={axis} label={axis === "yaw" ? t("Yaw") : t("Pitch")}
              value={settings.position[axis]} min={-limit} max={limit} step={0.1} suffix="°"
              onChange={(value) => onChange({ position: { ...settings.position, [axis]: value } })} />
          );
        })}
        <SunSlider label={t("Disc size")} value={settings.angularSize} min={0.2} max={6} step={0.01} suffix="°"
          onChange={(angularSize) => onChange({ angularSize })} />
      </fieldset>
    </div>
  );
}
