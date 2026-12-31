import {
  PLAYER_BUTTONS, PLAYER_CORNERS, PLAYER_EDGES, PLAYER_FONTS, PLAYER_LOAD_STYLES, PLAYER_TRANSITIONS,
  type PanoPlaybackSettings, type PanoPlayerDevice, type PanoPlayerSettings, type PlayerAppearance, type ProjectAsset,
} from "@ericchen1990/pano-view/data";
import { PanoColorAdjustmentSliders } from "@ericchen1990/pano-view/ui";
import { Field, type FieldSpec } from "./fields";
import type { Translate } from "./i18n";

export const PLAYER_PANELS = [
  { id: "theme", label: "Theme" }, { id: "brand", label: "Brand" },
  { id: "toolbar", label: "Toolbar" }, { id: "menu", label: "Scene menu" },
  { id: "navigation", label: "Navigation controls" }, { id: "mapControls", label: "Map controls" },
  { id: "tourControls", label: "Tour controls" }, { id: "viewing", label: "Viewing features" },
  { id: "audio", label: "Audio controls" }, { id: "intro", label: "Opening screen" },
  { id: "loading", label: "Loading and transitions" }, { id: "hints", label: "Visitor hints" },
] as const;
export type PlayerPanel = (typeof PLAYER_PANELS)[number]["id"];

const checkbox = (name: string, label: string, defaultValue = false): FieldSpec => ({ name, label, type: "boolean", defaultValue });
const num = (name: string, label: string, min: number, max: number, defaultValue?: number): FieldSpec =>
  ({ name, label, type: "number", number: { min, max }, defaultValue });
const select = (name: string, label: string, options: readonly string[], defaultValue?: string): FieldSpec =>
  ({ name, label, options: [...options], defaultValue });
type AppearanceField = FieldSpec & { color?: true };

const playbackGroups = {
  viewing: [
    checkbox("autoRotate", "Auto rotate"), num("rotationSpeed", "Rotation speed (degrees/s)", -90, 90, 18),
    num("rotationStartMs", "Rotation start delay (ms)", 0, 30000, 0),
    num("rotationResumeMs", "Rotation resume delay (ms)", 0, 30000, 3000),
  ],
  audio: [
    { name: "audio", label: "Background audio", asset: true },
    num("audioVolume", "Volume", 0, 1, 1), checkbox("audioLoop", "Loop audio", true),
    num("audioFadeMs", "Audio fade (ms)", 0, 10000, 400),
    num("audioDuckVolume", "Background volume during video (0–1)", 0, 1, 0.3),
  ],
  loading: [
    select("transition", "Default transition", PLAYER_TRANSITIONS, "dissolve"),
    num("transitionDuration", "Transition duration (seconds)", 0, 10),
  ],
  navigation: [
    num("defaultFov", "Default field of view (°)", 5, 175, 75),
    num("dragSpeed", "Drag sensitivity", 0.1, 3, 1),
  ],
} satisfies Record<string, FieldSpec[]>;

const projectFields: Partial<Record<PlayerPanel, FieldSpec[]>> = {
  brand: [
    { name: "brandTitle", label: "Brand title" }, { name: "brandSubtitle", label: "Brand subtitle" },
    { name: "logo", label: "Logo", asset: true }, { name: "brandUrl", label: "Brand link" },
    { name: "copyright", label: "Copyright" },
  ],
  navigation: [...playbackGroups.navigation, num("zoomStep", "Zoom step (°)", 1, 40, 12),
    num("directionStep", "Direction step (°)", 1, 90, 20), checkbox("loopNavigation", "Wrap scene navigation")],
  tourControls: [checkbox("pauseTourWithPopup", "Pause tour while open", true)],
  viewing: [...playbackGroups.viewing, checkbox("gyro", "Enable gyroscope"), checkbox("vr", "Enable VR")],
  audio: [...playbackGroups.audio, checkbox("audioAutoplay", "Start background audio after interaction")],
  intro: [
    checkbox("startScreen", "Show opening screen"), { name: "cover", label: "Opening cover", asset: true },
    { name: "introTitle", label: "Opening title" }, { name: "introButton", label: "Start button text" },
    checkbox("introAnimation", "Little planet opening"), checkbox("startTour", "Start guided tour after entering"),
  ],
  loading: [...playbackGroups.loading, num("loadDelay", "Loading indicator delay (ms)", 0, 10000, 300), { name: "loadLabel", label: "Loading label" }],
  hints: [{ name: "hint", label: "Visitor hint", type: "textarea" }],
};
const appearanceFields: Partial<Record<PlayerPanel, AppearanceField[]>> = {
  theme: [
    select("font", "Typeface", PLAYER_FONTS, "system"),
    { name: "panelColor", label: "Panel color", color: true },
    num("panelOpacity", "Panel opacity", 0, 1, 1), num("panelRadius", "Panel radius (px)", 0, 40, 8),
    num("panelBlur", "Background blur (px)", 0, 32, 0), checkbox("panelShadow", "Panel shadow"),
  ],
  brand: [checkbox("brandVisible", "Show brand", true), select("brandAnchor", "Brand position", PLAYER_CORNERS, "top-left"), num("logoWidth", "Logo width (px)", 24, 320, 112)],
  toolbar: [
    checkbox("toolbar", "Show toolbar"), select("toolbarEdge", "Toolbar position", PLAYER_EDGES, "right"),
    num("buttonSize", "Button size (px)", 28, 80, 40), num("buttonGap", "Button gap (px)", 0, 32, 6),
    num("toolbarRadius", "Corner radius (px)", 0, 40, 8),
    checkbox("groupToolbar", "Visually group related buttons"),
    num("toolbarAutoHideMs", "Auto-hide after inactivity (ms)", 0, 30000, 0),
  ],
  mapControls: [
    checkbox("mapVisible", "Show map", true), select("mapAnchor", "Map position", PLAYER_CORNERS),
    select("mapPresentation", "Map presentation", ["panel", "dialog"]),
    num("mapWidth", "Width", 40, 640), num("mapHeight", "Height", 40, 560), checkbox("mapExpanded", "Map starts open", true),
  ],
  tourControls: [
    checkbox("tourVisible", "Show tour controls", true), select("tourEdge", "Tour controls position", ["top", "bottom"]),
    checkbox("tourProgress", "Show step number", true),
    checkbox("tourStepNavigation", "Show step navigation"),
    checkbox("tourProgressBar", "Show tour progress bar"),
  ],
  loading: [
    checkbox("loader", "Show loading indicator", true), select("loaderStyle", "Loading indicator style", PLAYER_LOAD_STYLES, "bar"),
    checkbox("loaderPercent", "Show loading percentage", true), num("loaderWidth", "Indicator width (px)", 120, 640),
    { name: "loaderBackground", label: "Indicator background", color: true },
  ],
  navigation: [checkbox("navigationControls", "Show navigation buttons", true)],
  viewing: [checkbox("viewingControls", "Show viewing buttons", true)],
  audio: [checkbox("audioControls", "Show audio button", true)],
  intro: [
    select("introPosition", "Opening content position", ["top", "center", "bottom"], "center"),
    num("coverOpacity", "Cover opacity", 0, 1, 0.65),
  ],
  hints: [
    checkbox("hintsVisible", "Show visitor hint", true),
    select("hintPosition", "Hint position", ["top", "center", "bottom"], "center"),
  ],
};
const buttonLabels: Record<(typeof PLAYER_BUTTONS)[number], string> = {
  previous: "Previous scene", next: "Next scene", reset: "Reset view", zoomOut: "Zoom out", zoomIn: "Zoom in",
  left: "Look left", right: "Look right", up: "Look up", down: "Look down",
  gyro: "Gyroscope", vr: "VR", rotate: "Auto rotate", audio: "Background audio", fullscreen: "Fullscreen",
};

function ConfigFields<T extends object>({ fields, value, inherited, assets, onChange, onBegin, onEnd, t }: {
  fields: readonly AppearanceField[];
  value: T | undefined;
  inherited?: Record<string, unknown>;
  assets?: readonly ProjectAsset[];
  onChange: (value: T) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  return <div className="pne-fields">{fields.map((field) => {
    const key = field.name as keyof T;
    const own = value?.[key];
    const fallback = inherited?.[field.name] ?? field.defaultValue;
    const change = (next: unknown) => {
      const updated = { ...value, [key]: next } as T;
      if (next === undefined || next === "") delete updated[key];
      onChange(updated);
    };
    if (field.type === "boolean") return <label key={field.name}>{t(field.label ?? field.name)}
      <select value={own === undefined ? "" : String(own)}
        onChange={(event) => { onEnd(); change(event.currentTarget.value ? event.currentTarget.value === "true" : undefined); }}>
        <option value="">{t("Inherit")} · {t(fallback === true ? "Enable" : "Disable")}</option>
        <option value="true">{t("Enable")}</option><option value="false">{t("Disable")}</option>
      </select>
    </label>;
    const candidates = field.asset ? (assets ?? []).filter((item) => item.kind === (field.name === "audio" ? "audio" : "image")) : [];
    const inheritedSpec = { ...field, asset: false, defaultValue: fallback };
    return <div key={field.name}>
      {field.color ? <label>{t(field.label ?? field.name)}
        <input type="color" value={String(own ?? fallback ?? "#18202a")} onFocus={onBegin} onBlur={onEnd}
          onChange={(event) => change(event.currentTarget.value)} />
      </label> : <Field spec={inheritedSpec} value={own} onChange={change} onBegin={onBegin} onEnd={onEnd} t={t} />}
      {own !== undefined && (field.color || field.type === "number") ? <button type="button" className="pne-field-reset"
        aria-label={`${t("Inherit")} · ${t(field.label ?? field.name)}`} onClick={() => { onEnd(); change(undefined); }}>{t("Inherit")}</button> : null}
      {candidates.length ? <label>{t("Choose a project asset")}
        <select value="" onChange={(event) => { onEnd(); change(event.currentTarget.value); }}>
          <option value="" disabled>{t("Choose a project asset")}</option>
          {candidates.map((item) => <option key={item.id} value={item.path}>{item.name}</option>)}
        </select>
      </label> : null}
    </div>;
  })}</div>;
}

export function PlayerSettingsPanel({
  panel, settings, assets, device, onDevice, onChange, onBegin, onEnd, showOriginalPicture, onShowOriginalPicture, t,
}: {
  panel: PlayerPanel;
  settings?: PanoPlayerSettings;
  assets?: readonly ProjectAsset[];
  device: PanoPlayerDevice;
  onDevice: (device: PanoPlayerDevice) => void;
  onChange: (value: PanoPlayerSettings) => void;
  onBegin: () => void;
  onEnd: () => void;
  showOriginalPicture?: boolean;
  onShowOriginalPicture?: (show: boolean) => void;
  t: Translate;
}) {
  const layout = device === "desktop" ? settings?.appearance : settings?.devices?.[device];
  const changeLayout = (value: PlayerAppearance) => onChange(device === "desktop"
    ? { ...settings, appearance: value }
    : { ...settings, devices: { ...settings?.devices, [device]: value } });
  const layoutFields = appearanceFields[panel];
  const fields = projectFields[panel];
  const buttons = layout?.buttons ?? settings?.appearance?.buttons ?? ["zoomOut", "zoomIn", "reset", "fullscreen"];
  const patchButtons = (next: PlayerAppearance["buttons"]) => { onEnd(); changeLayout({ ...layout, buttons: next }); };
  const move = (index: number, direction: number) => {
    const next = [...buttons];
    const other = index + direction;
    if (other < 0 || other >= next.length) return;
    [next[index], next[other]] = [next[other]!, next[index]!];
    patchButtons(next);
  };
  return <>
    {fields ? <ConfigFields fields={fields} value={settings} assets={assets} onChange={onChange} onBegin={onBegin} onEnd={onEnd} t={t} /> : null}
    {panel === "viewing" ? <fieldset className="pne-content-style">
      <legend>{t("Picture adjustments")}</legend>
      <div className="pne-fields">
        <PanoColorAdjustmentSliders value={settings?.adjustments} translate={t} onFocus={onBegin} onBlur={onEnd}
          onChange={(adjustments) => {
            onShowOriginalPicture?.(false);
            onChange({ ...settings, adjustments });
          }} />
        <div className="pne-segmented" role="group" aria-label={t("Picture preview")}>
          <button type="button" aria-pressed={Boolean(showOriginalPicture)} disabled={!settings?.adjustments}
            onClick={() => onShowOriginalPicture?.(!showOriginalPicture)}>{t("Original preview")}</button>
          <button type="button" disabled={!settings?.adjustments} onClick={() => {
            onEnd();
            onShowOriginalPicture?.(false);
            onChange({ ...settings, adjustments: undefined });
          }}>{t("Reset adjustments")}</button>
        </div>
      </div>
    </fieldset> : null}
    {layoutFields ? <fieldset className="pne-content-style">
      <legend>{t("Device appearance")}</legend>
      <div className="pne-fields">
        <div className="pne-segmented" role="group" aria-label={t("Player layout size")}>
          {(["desktop", "tablet", "phone"] as const).map((mode) => (
            <button type="button" key={mode} aria-pressed={mode === device} onClick={() => { onEnd(); onDevice(mode); }}>
              {t(mode === "desktop" ? "General layout" : mode === "tablet" ? "Tablet" : "Phone")}
            </button>
          ))}
        </div>
        <ConfigFields fields={layoutFields} value={layout} inherited={device === "desktop" ? undefined : settings?.appearance}
          onChange={changeLayout} onBegin={onBegin} onEnd={onEnd} t={t} />
        {panel === "toolbar" ? <>
          <label>{t("Toolbar background")}
            <input type="color" value={layout?.toolbarBackground ?? settings?.appearance?.toolbarBackground ?? "#18202a"}
              onFocus={onBegin} onBlur={onEnd}
              onChange={(event) => changeLayout({ ...layout, toolbarBackground: event.currentTarget.value })} />
          </label>
          {layout?.toolbarBackground ? <button type="button" onClick={() => changeLayout({ ...layout, toolbarBackground: undefined })}>{t("Reset")}</button> : null}
          <ul className="pne-row-list">{buttons.map((button, index) => <li className="pne-toolbar-config-row" key={button}>
            <span>{t(buttonLabels[button])}</span>
            <button type="button" aria-label={`${t("Move up")} · ${t(buttonLabels[button])}`} disabled={!index} onClick={() => move(index, -1)}>↑</button>
            <button type="button" aria-label={`${t("Move down")} · ${t(buttonLabels[button])}`} disabled={index === buttons.length - 1} onClick={() => move(index, 1)}>↓</button>
            <button type="button" aria-label={`${t("Remove")} · ${t(buttonLabels[button])}`} onClick={() => patchButtons(buttons.filter((item) => item !== button))}>×</button>
          </li>)}</ul>
          <label>{t("Add toolbar button")}
            <select value="" onChange={(event) => {
              const button = PLAYER_BUTTONS.find((item) => item === event.currentTarget.value);
              if (button) patchButtons([...buttons, button]);
            }}>
              <option value="">{t("Choose a control")}</option>
              {PLAYER_BUTTONS.filter((item) => !buttons.some((button) => button === item))
                .map((item) => <option value={item} key={item}>{t(buttonLabels[item])}</option>)}
            </select>
          </label>
          {layout?.buttons ? <button type="button" onClick={() => patchButtons(undefined)}>{t("Reset toolbar order")}</button> : null}
        </> : null}
      </div>
    </fieldset> : null}
  </>;
}

export function ScenePlaybackFields({ playback, defaults, assets, onChange, onBegin, onEnd, t }: {
  playback?: PanoPlaybackSettings;
  defaults?: PanoPlaybackSettings;
  assets?: readonly ProjectAsset[];
  onChange: (value: PanoPlaybackSettings) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  return (
    <details className="pne-content-style">
      <summary>{t("Scene playback overrides")}</summary>
      <ConfigFields fields={Object.values(playbackGroups).flat()} value={playback} inherited={defaults}
        assets={assets} onChange={onChange} onBegin={onBegin} onEnd={onEnd} t={t} />
    </details>
  );
}
