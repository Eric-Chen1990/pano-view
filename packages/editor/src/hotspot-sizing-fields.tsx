import {
  DEFAULT_HOTSPOT_SIZING,
  resolveHotspotSizing,
  type HotspotSizing,
} from "@ericchen1990/pano-view";
import type { Translate } from "./i18n";

type SizingMode = "inherit" | "off" | "custom";

function sizingMode(value: HotspotSizing | undefined): SizingMode {
  if (value === undefined) return "inherit";
  if (value === false) return "off";
  return "custom";
}

function customOptions(value: HotspotSizing | undefined): {
  targetSizePx: number;
  maxScale: number;
} {
  if (typeof value === "object" && value !== null) {
    return {
      targetSizePx:
        typeof value.targetSizePx === "number" && value.targetSizePx > 0
          ? value.targetSizePx
          : DEFAULT_HOTSPOT_SIZING.targetSizePx,
      maxScale:
        typeof value.maxScale === "number" && value.maxScale >= 1
          ? value.maxScale
          : DEFAULT_HOTSPOT_SIZING.maxScale,
    };
  }
  return {
    targetSizePx: DEFAULT_HOTSPOT_SIZING.targetSizePx,
    maxScale: DEFAULT_HOTSPOT_SIZING.maxScale,
  };
}

export function HotspotSizingFields({
  value,
  parent,
  disabled = false,
  scope,
  onBegin,
  onEnd,
  onChange,
  t,
}: {
  value: HotspotSizing | undefined;
  /** Parent layer used when this value inherits. */
  parent?: HotspotSizing;
  disabled?: boolean;
  /** `"project"` labels the control as applying to every scene. */
  scope: "project" | "hotspot";
  onBegin: () => void;
  onEnd: () => void;
  onChange: (next: HotspotSizing | undefined) => void;
  t: Translate;
}) {
  const mode = sizingMode(value);
  const options = customOptions(value);
  const inherited = resolveHotspotSizing(parent);
  const inheritedLabel =
    inherited === false
      ? t("Off")
      : `${inherited.targetSizePx}px / ×${inherited.maxScale}`;

  return (
    <fieldset className="pne-fields" disabled={disabled}>
      <legend>
        {scope === "project"
          ? t("Hotspot sizing (all scenes)")
          : t("Hotspot sizing")}
      </legend>
      <p className="pne-hint">
        {scope === "project"
          ? t("Enlarges small floating hotspots on phones, tablets, and narrow viewers. Does not change surface, portal, polygon, or VR hotspots.")
          : t("Overrides the project sizing for this floating hotspot. Surface placement ignores sizing.")}
      </p>
      <label>
        <span>{t("Sizing mode")}</span>
        <select
          value={mode}
          onFocus={onBegin}
          onBlur={onEnd}
          onChange={(event) => {
            const next = event.currentTarget.value as SizingMode;
            switch (next) {
              case "inherit":
                onChange(undefined);
                return;
              case "off":
                onChange(false);
                return;
              case "custom":
                onChange(customOptions(value === false ? undefined : value));
                return;
              default: {
                const exhaustive: never = next;
                return exhaustive;
              }
            }
          }}
        >
          <option value="inherit">
            {scope === "project"
              ? t("Built-in default")
              : `${t("Inherit")} (${inheritedLabel})`}
          </option>
          <option value="off">{t("Off")}</option>
          <option value="custom">{t("Custom")}</option>
        </select>
      </label>
      {mode === "custom" ? (
        <>
          <label>
            <span>{t("Target size (px)")}</span>
            <input
              type="number"
              min={1}
              step={1}
              value={options.targetSizePx}
              onFocus={onBegin}
              onBlur={onEnd}
              onChange={(event) => {
                const next = Number(event.currentTarget.value);
                onChange({
                  ...options,
                  targetSizePx:
                    Number.isFinite(next) && next > 0
                      ? next
                      : DEFAULT_HOTSPOT_SIZING.targetSizePx,
                });
              }}
            />
          </label>
          <label>
            <span>{t("Max scale")}</span>
            <input
              type="number"
              min={1}
              step={0.1}
              value={options.maxScale}
              onFocus={onBegin}
              onBlur={onEnd}
              onChange={(event) => {
                const next = Number(event.currentTarget.value);
                onChange({
                  ...options,
                  maxScale:
                    Number.isFinite(next) && next >= 1
                      ? next
                      : DEFAULT_HOTSPOT_SIZING.maxScale,
                });
              }}
            />
          </label>
        </>
      ) : null}
    </fieldset>
  );
}
