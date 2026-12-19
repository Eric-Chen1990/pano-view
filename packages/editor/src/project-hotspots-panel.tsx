import { useState } from "react";
import type { PanoProjectDefinition, ProjectHotspotDefinition, ProjectContentStyle } from "@ericchen1990/pano-view/data";
import type { Translate } from "./i18n";

type HotspotPatch = Pick<ProjectHotspotDefinition, "visible" | "interactive">;

export function ProjectHotspotsPanel({ project, onLocate, onPatch, onApplyStyle, t }: {
  project: PanoProjectDefinition;
  onLocate: (sceneId: string, hotspotId: string) => void;
  onApplyStyle: (targets: ReadonlyMap<string, readonly string[]>, preset: ProjectContentStyle, keep: readonly string[]) => void;
  onPatch: (targets: ReadonlyMap<string, readonly string[]>, patch: Partial<HotspotPatch>) => void;
  t: Translate;
}) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [styleFilter, setStyleFilter] = useState("");
  const [styleToApply, setStyleToApply] = useState("");
  const [keep, setKeep] = useState<string[]>([]);
  const [confirmStyle, setConfirmStyle] = useState(false);
  const [zone, setZone] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const all = project.scenes.flatMap((scene) => (scene.hotspots ?? []).map((hotspot) => ({
    scene,
    hotspot,
    key: JSON.stringify([scene.id, hotspot.id]),
  })));
  const types = [...new Set(all.map(({ hotspot }) => hotspot.type))];
  const zones = [...new Set(project.scenes.flatMap((scene) => scene.zone ? [scene.zone] : []))];
  const search = query.toLocaleLowerCase().trim();
  const rows = all.filter(({ scene, hotspot }) => (
    (!type || hotspot.type === type) && (!zone || scene.zone === zone) && (!styleFilter || hotspot.styleId === styleFilter) &&
    [scene.title, scene.id, scene.zone, hotspot.label, hotspot.id].some((text) => text?.toLocaleLowerCase().includes(search))
  ));
  const visibleSelected = rows.filter(({ key, hotspot }) => selected.has(key) && !hotspot.locked);
  const preset = project.contentStyles?.find((style) => style.id === styleToApply);
  const compatible = preset ? visibleSelected.filter(({ hotspot }) => hotspot.type === preset.target) : [];

  function selectionTargets(items: typeof visibleSelected) {
    const targets = new Map<string, string[]>();
    for (const { scene, hotspot } of items) {
      const ids = targets.get(scene.id) ?? [];
      ids.push(hotspot.id);
      targets.set(scene.id, ids);
    }
    return targets;
  }
  function apply(patch: Partial<HotspotPatch>) {
    const targets = selectionTargets(visibleSelected);
    if (targets.size) onPatch(targets, patch);
  }

  return (
    <div className="pne-fields">
      <label>{t("Search project hotspots")}<input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
      <label>{t("Hotspot type")}<select value={type} onChange={(event) => setType(event.currentTarget.value)}>
        <option value="">{t("All types")}</option>
        {types.map((kind) => <option key={kind} value={kind}>{t(kind)}</option>)}
      </select></label>
      {zones.length ? <label>{t("Scene group")}<select value={zone} onChange={(event) => setZone(event.currentTarget.value)}>
        <option value="">{t("All groups")}</option>
        {zones.map((name) => <option key={name} value={name}>{name}</option>)}
      </select></label> : null}
      {project.contentStyles?.length ? <label>{t("Content style")}
        <select value={styleFilter} onChange={(event) => setStyleFilter(event.currentTarget.value)}>
          <option value="">{t("All styles")}</option>
          {project.contentStyles.map((style) => <option key={style.id} value={style.id}>{style.name}</option>)}
        </select>
      </label> : null}
      <div className="pne-batch" role="group" aria-label={t("Batch edit")}>
        <button type="button" disabled={!rows.length} onClick={() => setSelected(new Set(rows.map(({ key }) => key)))}>{t("Select results")}</button>
        <button type="button" disabled={!selected.size} onClick={() => setSelected(new Set())}>{t("Clear selection")}</button>
        <span aria-live="polite">{visibleSelected.length} {t("selected")}</span>
        <button type="button" disabled={!visibleSelected.length} onClick={() => apply({ visible: true })}>{t("Show")}</button>
        <button type="button" disabled={!visibleSelected.length} onClick={() => apply({ visible: false })}>{t("Hide")}</button>
        <button type="button" disabled={!visibleSelected.length} onClick={() => apply({ interactive: true })}>{t("Enable interaction")}</button>
        <button type="button" disabled={!visibleSelected.length} onClick={() => apply({ interactive: false })}>{t("Disable interaction")}</button>
      </div>
      {project.contentStyles?.length && visibleSelected.length ? <>
        <label>{t("Batch apply style")}
          <select value={styleToApply} onChange={(event) => setStyleToApply(event.currentTarget.value)}>
            <option value="">{t("Choose a style")}</option>
            {project.contentStyles.filter((style) => visibleSelected.some(({ hotspot }) => hotspot.type === style.target))
              .map((style) => <option key={style.id} value={style.id}>{style.name}</option>)}
          </select>
        </label>
        {preset ? <>
          <p className="pne-hint">{t("Apply style")} · {compatible.length} / {visibleSelected.length}</p>
          {visibleSelected.filter(({ hotspot }) => hotspot.locked || hotspot.type !== preset.target).map(({ key, scene, hotspot }) => (
            <p key={key} className="pne-hint">{scene.title || scene.id} / {hotspot.label || hotspot.id}: {t(hotspot.locked ? "Locked" : "Incompatible type")}</p>
          ))}
          {confirmStyle ? <>
            {(["color", "fontSize", "opacity"] as const).map((field) => (
              <label key={field} className="pne-check"><input type="checkbox" checked={keep.includes(field)}
                onChange={(event) => setKeep((fields) => event.currentTarget.checked ? [...fields, field] : fields.filter((item) => item !== field))} />
                {t("Keep local property")} · {field}</label>
            ))}
            <button type="button" disabled={!compatible.length} onClick={() => {
              onApplyStyle(selectionTargets(compatible), preset, keep);
              setConfirmStyle(false); setKeep([]);
            }}>{t("Apply style")}</button>
          </> : <button type="button" disabled={!compatible.length} onClick={() => setConfirmStyle(true)}>{t("Review style changes")}</button>}
        </> : null}
      </> : null}
      <ul className="pne-row-list">
        {rows.map(({ key, scene, hotspot }) => {
          const name = hotspot.label || hotspot.id;
          const sceneName = scene.title || scene.id;
          return (
            <li key={key} className="pne-project-hotspot">
              <input type="checkbox" disabled={hotspot.locked} checked={selected.has(key)} aria-label={`${t("Select")} ${sceneName} / ${name}`}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.currentTarget.checked) next.add(key);
                  else next.delete(key);
                  setSelected(next);
                }} />
              <button type="button" onClick={() => onLocate(scene.id, hotspot.id)}>{sceneName} / {name}{hotspot.locked ? ` · ${t("Locked")}` : ""}</button>
            </li>
          );
        })}
      </ul>
      {!rows.length ? <p className="pne-hint">{t("No matching hotspots")}</p> : null}
    </div>
  );
}
