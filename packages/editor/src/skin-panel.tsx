import {
  PANO_PLAYER_MENU_EDGES,
  PANO_PLAYER_DEVICES,
  type PanoPlayerDevice,
  type PanoPlayerMenuSettings,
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
  return { ...skin, overrides: patch && Object.keys(patch).length ? patch : undefined };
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
            onChange(template === "classic-dark" || template === "simple-light" ? { ...skin, template } : undefined);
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
              onFocus={onBegin}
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
          <button type="button" onClick={() => setOverride({ accent: undefined, radius: undefined })}>{t("Restore template defaults")}</button>
        </>
      ) : null}
    </div>
  );
}

const DEVICE_LABELS: Record<PanoPlayerDevice, string> = { desktop: "General layout", tablet: "Tablet", phone: "Phone" };

export function SceneMenuSettings({ skin, device, onDevice, onChange, onBegin, onEnd, t }: {
  skin?: PanoPlayerSkin;
  device: PanoPlayerDevice;
  onDevice: (device: PanoPlayerDevice) => void;
  onChange: (skin: PanoPlayerSkin) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const general = skin?.overrides;
  const local = device === "desktop" ? general : skin?.devices?.[device];
  function change<K extends keyof PanoPlayerMenuSettings>(key: K, value: PanoPlayerMenuSettings[K]) {
    const current: PanoPlayerSkin = skin ?? { template: "classic-dark" };
    if (device === "desktop") {
      const overrides = { ...general };
      if (value === undefined) delete overrides[key];
      else overrides[key] = value;
      onChange(withOverride(current, overrides));
      return;
    }
    const overrides = { ...local };
    if (value === undefined) delete overrides[key];
    else overrides[key] = value;
    const devices = { ...current.devices };
    if (Object.keys(overrides).length) devices[device] = overrides;
    else delete devices[device];
    onChange({ ...current, devices: Object.keys(devices).length ? devices : undefined });
  }
  function value<K extends keyof PanoPlayerMenuSettings>(key: K, fallback: NonNullable<PanoPlayerMenuSettings[K]>) {
    return local?.[key] ?? general?.[key] ?? fallback;
  }
  function reset(key: keyof PanoPlayerMenuSettings, label: string) {
    return local?.[key] === undefined
      ? <small className="pne-field-help">{t(device === "desktop" ? "Default value" : "Inherited from General")}</small>
      : <button type="button" aria-label={`${t("Reset")} · ${t(label)}`} onClick={() => change(key, undefined)}>{t("Reset")}</button>;
  }

  return (
    <div className="pne-fields pne-skin-panel">
      <div className="pne-segmented" role="group" aria-label={t("Player layout size")}>
        {PANO_PLAYER_DEVICES.map((id) => (
          <button key={id} type="button" aria-pressed={device === id} onClick={() => { onEnd(); onDevice(id); }}>
            {t(DEVICE_LABELS[id])}
          </button>
        ))}
      </div>
      <fieldset>
        <legend>{t("Layout")}</legend>
        <label>
          {t("Scene menu position")}
          <select value={value("menuEdge", "bottom")} onChange={(event) => {
            const edge = PANO_PLAYER_MENU_EDGES.find((edge) => edge === event.currentTarget.value);
            if (edge) change("menuEdge", edge);
          }}>
            {PANO_PLAYER_MENU_EDGES.map((edge) => <option key={edge} value={edge}>{t(EDGE_LABELS[edge])}</option>)}
          </select>
        </label>
        {reset("menuEdge", "Scene menu position")}
        {([["menuItemWidth", "Thumbnail width (px)", 128], ["menuItemHeight", "Thumbnail height (px)", 80]] as const).map(([key, label, fallback]) => (
          <div key={key}>
            <label>{t(label)}
              <input type="number" min={32} max={320} value={value(key, fallback)} onFocus={onBegin} onBlur={onEnd}
                onChange={(event) => {
                  const next = event.currentTarget.valueAsNumber;
                  if (Number.isFinite(next)) change(key, Math.max(32, Math.min(320, next)));
                }} />
            </label>
            {reset(key, label)}
          </div>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t("Appearance")}</legend>
        <label>
          {t("Thumbnail title alignment")}
          <select value={value("menuLabelAlign", "start")} onChange={(event) => {
            const align = event.currentTarget.value;
            if (align === "start" || align === "center" || align === "end") change("menuLabelAlign", align);
          }}>
            <option value="start">{t("Start")}</option>
            <option value="center">{t("Center")}</option>
            <option value="end">{t("End")}</option>
          </select>
        </label>
        {reset("menuLabelAlign", "Thumbnail title alignment")}
      </fieldset>
      <fieldset>
        <legend>{t("Interaction")}</legend>
        {([["menuExpanded", "Scene menu starts open", true], ["menuShowArrows", "Show scene menu arrows", true], ["menuShowVisited", "Mark visited scenes", false]] as const).map(([key, label, fallback]) => (
          <div key={key}>
            <label className="pne-check">
              <input type="checkbox" checked={value(key, fallback)} onChange={(event) => change(key, event.currentTarget.checked)} />
              {t(label)}
            </label>
            {reset(key, label)}
          </div>
        ))}
      </fieldset>
    </div>
  );
}
