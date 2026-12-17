import {
  IMAGE_HOTSPOT_ANIMATION_PRESETS,
  resolveImageHotspotAnimation,
  type ImageHotspotAnimationPreset,
  type ImageHotspotDefinition,
} from "@ericchen1990/pano-view";
import { Field } from "./fields";
import { hotspotFieldSpec } from "./hotspot-field-specs";
import type { Translate } from "./i18n";

const PRESET_LABELS: Record<ImageHotspotAnimationPreset | "none", string> = {
  none: "None",
  breathe: "Breathe",
  swing: "Swing",
  pulse: "Double pulse",
  shake: "Shake",
};

export function ImageAnimationFields({
  hotspot,
  disabled = false,
  onChange,
  onBegin,
  onEnd,
  t,
}: {
  hotspot: ImageHotspotDefinition;
  disabled?: boolean;
  onChange: (hotspot: ImageHotspotDefinition) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const resolved = resolveImageHotspotAnimation(hotspot.animation);
  const preset = resolved?.preset ?? "none";
  const periodMs = resolved?.periodMs;
  const intensity = resolved?.intensity ?? 0.5;

  const setAnimation = (
    next: ImageHotspotDefinition["animation"] | undefined,
  ) => {
    const copy = { ...hotspot };
    if (next === undefined) delete copy.animation;
    else copy.animation = next;
    onChange(copy);
  };

  return (
    <fieldset className="pne-fields" disabled={disabled}>
      <legend>{t("Image animation")}</legend>
      <p className="pne-field-help">
        {t(
          disabled
            ? "Corner placement keeps animation settings but does not play them. Restore the rectangle to preview motion."
            : "Optional looped motion around the image anchor. Editing keeps the hotspot still; use Preview to see the loop.",
        )}
      </p>
      <Field
        spec={{
          ...hotspotFieldSpec({
            name: "animation.preset",
            options: ["none", ...IMAGE_HOTSPOT_ANIMATION_PRESETS],
            optionLabels: PRESET_LABELS,
          }),
          label: "Animation preset",
        }}
        value={preset}
        onBegin={onBegin}
        onEnd={onEnd}
        onChange={(value) => {
          if (value === "none" || value === undefined) {
            setAnimation(undefined);
            return;
          }
          setAnimation({
            preset: value as ImageHotspotAnimationPreset,
            ...(hotspot.animation?.periodMs === undefined
              ? {}
              : { periodMs: hotspot.animation.periodMs }),
            ...(hotspot.animation?.intensity === undefined
              ? {}
              : { intensity: hotspot.animation.intensity }),
          });
        }}
        t={t}
      />
      {preset === "none" ? null : (
        <>
          <Field
            spec={{
              ...hotspotFieldSpec({
                name: "animation.periodMs",
                type: "number",
                number: { exclusiveMin: 0 },
              }),
              label: "Animation period (ms)",
            }}
            value={periodMs}
            onBegin={onBegin}
            onEnd={onEnd}
            onChange={(value) => {
              if (typeof value !== "number") {
                setAnimation({
                  preset: hotspot.animation!.preset,
                  ...(hotspot.animation?.intensity === undefined
                    ? {}
                    : { intensity: hotspot.animation.intensity }),
                });
                return;
              }
              setAnimation({
                preset: hotspot.animation!.preset,
                periodMs: value,
                ...(hotspot.animation?.intensity === undefined
                  ? {}
                  : { intensity: hotspot.animation.intensity }),
              });
            }}
            t={t}
          />
          <Field
            spec={{
              ...hotspotFieldSpec({
                name: "animation.intensity",
                type: "number",
                number: { min: 0, max: 1 },
              }),
              label: "Animation intensity (0–1)",
            }}
            value={intensity}
            displayFractionDigits={2}
            onBegin={onBegin}
            onEnd={onEnd}
            onChange={(value) => {
              if (typeof value !== "number") return;
              setAnimation({
                preset: hotspot.animation!.preset,
                ...(hotspot.animation?.periodMs === undefined
                  ? {}
                  : { periodMs: hotspot.animation.periodMs }),
                intensity: value,
              });
            }}
            t={t}
          />
        </>
      )}
    </fieldset>
  );
}
