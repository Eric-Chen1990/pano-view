import {
  PANO_PLAYER_MENU_EDGES,
  PANO_PLAYER_SKIN_TEMPLATES,
  type PanoPlayerMenuEdge,
  type PanoPlayerSkin,
  type PanoPlayerSkinTemplateId,
} from "@ericchen1990/pano-view/data";
import type { Translate } from "./i18n";

const TEMPLATE_LABELS: Record<PanoPlayerSkinTemplateId, string> = {
  "classic-dark": "Classic dark",
  "simple-light": "Simple light",
};

const EDGE_LABELS: Record<PanoPlayerMenuEdge, string> = {
  top: "Top",
  bottom: "Bottom",
  left: "Left",
  right: "Right",
};

function withOverride(skin: PanoPlayerSkin, patch: PanoPlayerSkin["overrides"] | undefined): PanoPlayerSkin {
  if (!patch || !Object.keys(patch).length) return { template: skin.template };
  return { template: skin.template, overrides: patch };
}

export function PlayerSkinPanel({
  skin,
  onChange,
  onBegin,
  onEnd,
  t,
}: {
  skin?: PanoPlayerSkin;
  onChange: (skin: PanoPlayerSkin | undefined) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const overrides = skin?.overrides;
  const setOverride = (patch: Partial<NonNullable<PanoPlayerSkin["overrides"]>> | undefined) => {
    if (!skin) return;
    if (!patch) {
      onChange({ template: skin.template });
      return;
    }
    const next = { ...overrides, ...patch };
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined) delete next[key as keyof typeof next];
    }
    onChange(withOverride(skin, next));
  };
  return (
    <div className="pne-fields pne-skin-panel">
      <p className="pne-hint">
        {t("These settings change the player shown to visitors. They do not change the editor theme or hotspot styles. Use Preview to try visitor actions.")}
      </p>
      <label>
        {t("Template")}
        <select
          value={skin?.template ?? ""}
          onChange={(event) => {
            const template = event.currentTarget.value;
            onChange(template === "classic-dark" || template === "simple-light" ? { template } : undefined);
          }}
        >
          <option value="">{t("Default appearance")}</option>
          {PANO_PLAYER_SKIN_TEMPLATES.map((template) => (
            <option key={template} value={template}>{t(TEMPLATE_LABELS[template])}</option>
          ))}
        </select>
      </label>
      {skin ? (
        <>
          <label>
            {t("Accent color")}
            <input
              type="color"
              value={overrides?.accent && overrides.accent.length === 7 ? overrides.accent : skin.template === "simple-light" ? "#1d6fbf" : "#df6b42"}
              onPointerDown={onBegin}
              onBlur={onEnd}
              onChange={(event) => setOverride({ accent: event.currentTarget.value })}
            />
          </label>
          <label>
            {t("Corner radius (px)")}
            <input
              type="number"
              min={0}
              max={32}
              step={1}
              value={overrides?.radius ?? (skin.template === "simple-light" ? 16 : 8)}
              onFocus={onBegin}
              onBlur={onEnd}
              onChange={(event) => {
                const radius = event.currentTarget.valueAsNumber;
                if (Number.isFinite(radius)) setOverride({ radius: Math.min(32, Math.max(0, radius)) });
              }}
            />
          </label>
          <label>
            {t("Scene menu position")}
            <select
              value={overrides?.menuEdge ?? "bottom"}
              onChange={(event) => {
                const menuEdge = event.currentTarget.value;
                if (menuEdge === "top" || menuEdge === "bottom" || menuEdge === "left" || menuEdge === "right") {
                  setOverride(menuEdge === "bottom" ? { menuEdge: undefined } : { menuEdge });
                }
              }}
            >
              {PANO_PLAYER_MENU_EDGES.map((edge) => (
                <option key={edge} value={edge}>{t(EDGE_LABELS[edge])}</option>
              ))}
            </select>
          </label>
          <label className="pne-check">
            <input
              type="checkbox"
              checked={overrides?.menuExpanded ?? true}
              onChange={(event) => setOverride({ menuExpanded: event.currentTarget.checked ? undefined : false })}
            />
            {t("Scene menu starts open")}
          </label>
          <button type="button" onClick={() => onChange({ template: skin.template })}>{t("Restore template defaults")}</button>
        </>
      ) : null}
    </div>
  );
}
