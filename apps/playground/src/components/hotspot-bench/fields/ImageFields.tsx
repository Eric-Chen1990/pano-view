import {
  IMAGE_HOTSPOT_ANIMATION_PRESETS,
  resolveImageHotspotAnimation,
  type ImageHotspotAnimationPreset,
} from "@ericchen1990/pano-view";
import { usePlaygroundLanguage } from "../../../i18n/language";
import type { EditorHotspot } from "../../../types";
import { numberValue } from "../../../utils";
import {
  fieldClassName,
  fieldGridClassName,
  fieldInputClassName,
  fieldLabelClassName,
  fieldWideClassName,
} from "../../../ui";
import type { HotspotPatch } from "../store";

const PRESET_LABELS: Record<ImageHotspotAnimationPreset | "none", string> = {
  none: "None",
  breathe: "Breathe",
  swing: "Swing",
  pulse: "Double pulse",
  shake: "Shake",
};

type ImageHotspot = Extract<EditorHotspot, { type: "image" }>;

export function ImageFields({
  hotspot,
  onChangeSource,
  onChange,
}: {
  hotspot: ImageHotspot;
  onChangeSource: (src: string) => void;
  onChange: (patch: HotspotPatch) => void;
}) {
  const { t } = usePlaygroundLanguage();
  const resolved = resolveImageHotspotAnimation(hotspot.animation);
  const preset = resolved?.preset ?? "none";
  const anchorX = hotspot.anchor?.x ?? 0.5;
  const anchorY = hotspot.anchor?.y ?? 0.5;

  return (
    <>
      <label className={fieldWideClassName}>
        <span className={fieldLabelClassName}>{t("Image URL")}</span>
        <input
          className={fieldInputClassName}
          onChange={(event) => onChangeSource(event.currentTarget.value)}
          value={hotspot.src}
        />
      </label>

      <div className={`hotspot-field-grid ${fieldGridClassName}`}>
        <label className={fieldClassName}>
          <span className={fieldLabelClassName}>{t("Anchor X")}</span>
          <input
            className={fieldInputClassName}
            max={1}
            min={0}
            onChange={(event) =>
              onChange({
                anchor: {
                  x: numberValue(event.currentTarget.value, anchorX),
                  y: anchorY,
                },
              })
            }
            step="0.01"
            type="number"
            value={anchorX}
          />
        </label>
        <label className={fieldClassName}>
          <span className={fieldLabelClassName}>{t("Anchor Y")}</span>
          <input
            className={fieldInputClassName}
            max={1}
            min={0}
            onChange={(event) =>
              onChange({
                anchor: {
                  x: anchorX,
                  y: numberValue(event.currentTarget.value, anchorY),
                },
              })
            }
            step="0.01"
            type="number"
            value={anchorY}
          />
        </label>
        <label className={fieldWideClassName}>
          <span className={fieldLabelClassName}>{t("Animation preset")}</span>
          <select
            className={fieldInputClassName}
            onChange={(event) => {
              const value = event.currentTarget.value;
              if (value === "none") {
                onChange({ animation: undefined });
                return;
              }
              onChange({
                animation: {
                  preset: value as ImageHotspotAnimationPreset,
                  ...(hotspot.animation?.periodMs === undefined
                    ? {}
                    : { periodMs: hotspot.animation.periodMs }),
                  ...(hotspot.animation?.intensity === undefined
                    ? {}
                    : { intensity: hotspot.animation.intensity }),
                },
              });
            }}
            value={preset}
          >
            {(["none", ...IMAGE_HOTSPOT_ANIMATION_PRESETS] as const).map((option) => (
              <option key={option} value={option}>
                {t(PRESET_LABELS[option])}
              </option>
            ))}
          </select>
        </label>
        {preset === "none" ? null : (
          <>
            <label className={fieldClassName}>
              <span className={fieldLabelClassName}>{t("Period (ms)")}</span>
              <input
                className={fieldInputClassName}
                min={1}
                onChange={(event) =>
                  onChange({
                    animation: {
                      preset: hotspot.animation!.preset,
                      periodMs: numberValue(
                        event.currentTarget.value,
                        resolved?.periodMs ?? 2400,
                      ),
                      ...(hotspot.animation?.intensity === undefined
                        ? {}
                        : { intensity: hotspot.animation.intensity }),
                    },
                  })
                }
                step="100"
                type="number"
                value={resolved?.periodMs ?? ""}
              />
            </label>
            <label className={fieldClassName}>
              <span className={fieldLabelClassName}>{t("Intensity")}</span>
              <input
                className={fieldInputClassName}
                max={1}
                min={0}
                onChange={(event) =>
                  onChange({
                    animation: {
                      preset: hotspot.animation!.preset,
                      ...(hotspot.animation?.periodMs === undefined
                        ? {}
                        : { periodMs: hotspot.animation.periodMs }),
                      intensity: numberValue(
                        event.currentTarget.value,
                        resolved?.intensity ?? 0.5,
                      ),
                    },
                  })
                }
                step="0.05"
                type="number"
                value={resolved?.intensity ?? 0.5}
              />
            </label>
          </>
        )}
      </div>
    </>
  );
}
