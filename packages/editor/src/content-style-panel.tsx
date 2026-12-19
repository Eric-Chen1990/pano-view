import { useState } from "react";
import {
  CONTENT_STYLE_FIELDS, CONTENT_STYLE_TARGETS, POPUP_LAYOUTS, POPUP_PRESENTATIONS, contentStyleRange,
  type ContentStyleTarget, type ContentStyleValues, type ProjectContentStyle,
} from "@ericchen1990/pano-view/data";
import { appliedStyleFields } from "./content-style-document";
import { Field } from "./fields";
import type { Translate } from "./i18n";

type StyleField = keyof ContentStyleValues;
const labels: Record<StyleField, string> = {
  width: "Width", height: "Height", opacity: "Opacity", color: "Color", background: "Background color",
  fontSize: "Font size", borderRadius: "Corner radius (px)", stroke: "Stroke color", strokeWidth: "Stroke width",
  fill: "Fill color", fillOpacity: "Fill opacity", padding: "Padding", radius: "Corner radius (px)",
  backdropOpacity: "Backdrop opacity", layout: "Layout template", presentation: "Popup presentation",
  backdropColor: "Backdrop color", backdropBlur: "Backdrop blur (px)", maxHeight: "Maximum height (px)", openFadeMs: "Opening fade (ms)",
  iconSize: "Icon size",
};

export function StyleValuesEditor({ target, values, inherited, onChange, onBegin, onEnd, t }: {
  target: ContentStyleTarget;
  values: ContentStyleValues;
  inherited?: ContentStyleValues;
  onChange: (values: ContentStyleValues) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const change = (key: StyleField, value: ContentStyleValues[StyleField]) => {
    const next = { ...values, [key]: value };
    if (value === undefined) delete next[key];
    onChange(next);
  };
  return <div className="pne-fields">
    {CONTENT_STYLE_FIELDS[target].map((key) => {
      const range = contentStyleRange(target, key);
      const value = values[key];
      const selectOptions = key === "layout" ? POPUP_LAYOUTS : key === "presentation" ? POPUP_PRESENTATIONS : undefined;
      const hint = inherited?.[key] !== undefined ? String(inherited[key]) : t("Inherit");
      return (
        <label key={key}>{t(labels[key])}
          {selectOptions ? <select value={String(value ?? "")} onChange={(event) => {
            const option = selectOptions.find((item) => item === event.currentTarget.value);
            change(key, option);
          }}>
            <option value="">{hint}</option>
            {selectOptions.map((item) => <option value={item} key={item}>{t(item)}</option>)}
          </select> : range ? (
            <input type="number" min={range[0]} max={range[1]} step={range[1] <= 1 ? 0.01 : "any"}
              value={value ?? ""} placeholder={hint} onFocus={onBegin} onBlur={onEnd}
              onChange={(event) => {
                const number = event.currentTarget.valueAsNumber;
                if (event.currentTarget.value === "") change(key, undefined);
                else if (Number.isFinite(number) && number >= range[0] && number <= range[1]) change(key, number);
              }} />
          ) : (
            <div className="pne-style-color">
              <input type="color" value={colorToInput(value ?? inherited?.[key])} onFocus={onBegin} onBlur={onEnd}
                onChange={(event) => change(key, event.currentTarget.value)} />
              <span>{value ?? hint}</span>
              {value !== undefined ? <button type="button" onClick={() => { onEnd(); change(key, undefined); }}>{t("Reset")}</button> : null}
            </div>
          )}
        </label>
      );
    })}
  </div>;
}

function colorToInput(value: unknown): string {
  if (typeof value !== "string") return "#ffffff";
  if (/^#[\da-f]{6}$/i.test(value)) return value;
  return /^#[\da-f]{3}$/i.test(value) ? "#" + value.slice(1).split("").map((digit) => digit.repeat(2)).join("") : "#ffffff";
}

export function ContentStylePicker({ styles, target, styleId, local, onApply, onClear, t }: {
  styles?: readonly ProjectContentStyle[];
  target: ContentStyleTarget;
  styleId?: string;
  local: ContentStyleValues;
  onApply: (style: ProjectContentStyle, keep: readonly StyleField[]) => void;
  onClear: () => void;
  t: Translate;
}) {
  const choices = styles?.filter((style) => style.target === target) ?? [];
  const [candidate, setCandidate] = useState("");
  const [keep, setKeep] = useState<StyleField[]>([]);
  const style = choices.find((item) => item.id === candidate);
  const current = choices.find((item) => item.id === styleId);
  return <fieldset className="pne-content-style">
    <legend>{t("Content style")}</legend>
    <div className="pne-fields">
      <p className="pne-hint">{current?.name ?? choices.find((style) => style.default)?.name ?? t("Project default")}</p>
      <label>{t("Apply style")}
        <select value={candidate} onChange={(event) => { setCandidate(event.currentTarget.value); setKeep([]); }}>
          <option value="">{t("Choose a style")}</option>
          {choices.map((style) => <option key={style.id} value={style.id}>{style.name}</option>)}
        </select>
      </label>
      {style ? <>
        {appliedStyleFields(style).filter((key) => local[key] !== undefined).map((key) => (
          <label key={key} className="pne-check">
            <input type="checkbox" checked={keep.includes(key)} onChange={(event) => {
              const checked = event.currentTarget.checked;
              setKeep((fields) => checked ? [...fields, key] : fields.filter((value) => value !== key));
            }} />
            {t("Keep local property")} · {t(labels[key])}
          </label>
        ))}
        <button type="button" onClick={() => { onApply(style, keep); setCandidate(""); setKeep([]); }}>{t("Apply style")}</button>
      </> : null}
      {styleId ? <button type="button" onClick={onClear}>{t("Detach and keep appearance")}</button> : null}
    </div>
  </fieldset>;
}

export function StyleLibraryList({ styles, selectedId, onSelect, onAdd, t }: {
  styles: readonly ProjectContentStyle[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onAdd: (target: ContentStyleTarget) => void;
  t: Translate;
}) {
  const [target, setTarget] = useState<ContentStyleTarget>("text");
  return <div className="pne-fields">
    <label>{t("Style type")}
      <select value={target} onChange={(event) => {
        const value = CONTENT_STYLE_TARGETS.find((type) => type === event.currentTarget.value);
        if (value) setTarget(value);
      }}>
        {CONTENT_STYLE_TARGETS.map((type) => <option value={type} key={type}>{t(type === "mapMarker" ? "Map marker" : type)}</option>)}
      </select>
    </label>
    <button type="button" onClick={() => onAdd(target)}>{t("Add style")}</button>
    <ul className="pne-row-list">
      {styles.map((style) => <li key={style.id}>
        <button type="button" aria-pressed={selectedId === style.id} onClick={() => onSelect(style.id)}>
          {style.name} · {t(style.target === "mapMarker" ? "Map marker" : style.target)}{style.default ? ` · ${t("Project default")}` : ""}
        </button>
      </li>)}
    </ul>
  </div>;
}

export function StyleLibraryInspector({ style, styles, references, onChange, onCopy, onRemove, onBegin, onEnd, t }: {
  style: ProjectContentStyle;
  styles: readonly ProjectContentStyle[];
  references: readonly string[];
  onChange: (style: ProjectContentStyle) => void;
  onCopy: () => void;
  onRemove: (replacement?: ProjectContentStyle) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const [device, setDevice] = useState<"general" | "tablet" | "phone">("general");
  const [removing, setRemoving] = useState(false);
  const [replacement, setReplacement] = useState("");
  const compatible = styles.filter((item) => item.id !== style.id && item.target === style.target);
  return <div className="pne-fields">
    <Field spec={{ name: "name", label: "Name" }} value={style.name} onBegin={onBegin} onEnd={onEnd} t={t}
      onChange={(value) => { if (typeof value === "string" && value.trim()) onChange({ ...style, name: value }); }} />
    <label className="pne-check"><input type="checkbox" checked={style.default ?? false}
      onChange={(event) => onChange({ ...style, default: event.currentTarget.checked })} />{t("Project default")}</label>
    <label>{t("Player layout size")}
      <select value={device} onChange={(event) => {
        onEnd();
        const mode = event.currentTarget.value;
        if (mode === "general" || mode === "tablet" || mode === "phone") setDevice(mode);
      }}>
        <option value="general">{t("General layout")}</option><option value="tablet">{t("Tablet")}</option><option value="phone">{t("Phone")}</option>
      </select>
    </label>
    <StyleValuesEditor target={style.target} values={device === "general" ? style.values : style.devices?.[device] ?? {}}
      inherited={device === "general" ? undefined : style.values} onBegin={onBegin} onEnd={onEnd} t={t}
      onChange={(values) => onChange(device === "general" ? { ...style, values } : { ...style, devices: { ...style.devices, [device]: values } })} />
    <p className="pne-hint">{t("References")} · {references.length}</p>
    {references.length ? <details>
      <summary>{t("Show references")}</summary>
      <ul>{references.map((name, index) => <li key={index}>{name}</li>)}</ul>
    </details> : null}
    <button type="button" onClick={onCopy}>{t("Duplicate style")}</button>
    {removing ? <>
      <label>{t("Remove style")}
        <select value={replacement} onChange={(event) => setReplacement(event.currentTarget.value)}>
          <option value="">{t("Keep current appearance")}</option>
          {compatible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => onRemove(compatible.find((item) => item.id === replacement))}>{t("Confirm removal")}</button>
      <button type="button" onClick={() => setRemoving(false)}>{t("Cancel")}</button>
    </> : <button type="button" onClick={() => setRemoving(true)}>{t("Remove style")}</button>}
  </div>;
}

export function ObjectDeviceStyles({ target, devices, inherited, device, onDevice, onChange, onBegin, onEnd, t }: {
  target: ContentStyleTarget;
  devices?: Partial<Record<"tablet" | "phone", ContentStyleValues>>;
  inherited: (device: "tablet" | "phone") => ContentStyleValues;
  device?: "tablet" | "phone";
  onDevice?: (device: "tablet" | "phone") => void;
  onChange: (device: "tablet" | "phone", value: ContentStyleValues) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const [localDevice, setLocalDevice] = useState<"tablet" | "phone">("phone");
  const current = device ?? localDevice;
  return <details className="pne-content-style">
    <summary>{t("Local device styles")}</summary>
    <div className="pne-segmented" role="group" aria-label={t("Player layout size")}>
      {(["tablet", "phone"] as const).map((mode) => <button key={mode} type="button" aria-pressed={mode === current}
        onClick={() => { onEnd(); setLocalDevice(mode); onDevice?.(mode); }}>{t(mode === "tablet" ? "Tablet" : "Phone")}</button>)}
    </div>
    <p className="pne-field-help">{t("Inherited from General")}</p>
    <StyleValuesEditor target={target} values={devices?.[current] ?? {}} inherited={inherited(current)}
      onBegin={onBegin} onEnd={onEnd} onChange={(values) => onChange(current, values)} t={t} />
  </details>;
}
