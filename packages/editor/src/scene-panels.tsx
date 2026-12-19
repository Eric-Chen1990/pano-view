import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type {
  HotspotSizing,
  PanoProjectDefinition,
  PanoProjectSceneDefinition,
  PanoViewerState,
} from "@ericchen1990/pano-view";
import { EditorMenu, openMenuAt, type MenuState } from "./context-menu";
import { Field, setField } from "./fields";
import { HotspotSizingFields } from "./hotspot-sizing-fields";
import { moveScene } from "./document";
import type { Translate } from "./i18n";
import { IconChevron, IconDrag, IconEdit, IconTrash } from "./icons";
import { LibraryRow, LibrarySection } from "./library-list";
import { SCENE_DRAG_TYPE } from "./tour-timeline";

export type SceneBatchControls = {
  mode?: "scenes" | "hotspots";
  sceneIds: readonly string[];
  hotspotIds: readonly string[];
  onMode: (mode: "scenes" | "hotspots" | undefined) => void;
  onSceneIds: (ids: string[]) => void;
  onHotspotIds: (ids: string[]) => void;
  onEditView: () => void;
  onDuplicateScenes: () => void;
  onVisible: (visible: boolean) => void;
  onInteractive: (interactive: boolean) => void;
  onCopyHotspots: () => void;
};

export function SceneSidebar({
  project,
  activeId,
  selectedId,
  preview,
  busy,
  batch,
  onTitle,
  onNavigate,
  onSelectHotspot,
  onEditHotspot,
  onDeleteHotspot,
  onEditScene,
  onAdd,
  onDelete,
  onReorder,
  onBegin,
  onEnd,
  t,
}: {
  project: PanoProjectDefinition;
  activeId?: string;
  selectedId?: string;
  preview: boolean;
  busy: boolean;
  batch?: SceneBatchControls;
  onTitle: (title: string | undefined) => void;
  onNavigate: (id: string) => void;
  onSelectHotspot: (id: string) => void;
  onEditHotspot: (id: string) => void;
  onDeleteHotspot: (id: string) => void;
  onEditScene: (id: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, beforeId?: string) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const [collapsedId, setCollapsedId] = useState<string>();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const groups = [...new Set(project.scenes.flatMap((scene) => scene.zone ? [scene.zone] : []))];
  const groupFilter = groups.includes(group) ? group : "";
  const search = query.trim().toLocaleLowerCase();
  const filtered = Boolean(!preview && (search || groupFilter));
  const visibleScenes = filtered ? project.scenes.filter((scene) =>
    (!groupFilter || scene.zone === groupFilter) &&
    [scene.title, scene.id, scene.zone].some((text) => text?.toLocaleLowerCase().includes(search))
  ) : project.scenes;
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const dragRef = useRef<{
    id: string;
    beforeId?: string;
    pointerId?: number;
    startY?: number;
    started: boolean;
  }>(undefined);
  const [drag, setDrag] = useState<{ id: string; beforeId?: string }>();
  const [announcement, setAnnouncement] = useState("");
  const sceneAnchor = useRef<string | undefined>(undefined);
  const hotspotAnchor = useRef<string | undefined>(undefined);
  const [batchMenu, setBatchMenu] = useState(false);
  const [sceneMenu, setSceneMenu] = useState<MenuState>();
  const activeHotspots = project.scenes.find((scene) => scene.id === activeId)?.hotspots ?? [];
  const selectedHotspots = activeHotspots.filter((hotspot) => batch?.hotspotIds.includes(hotspot.id));
  const flagState = (key: "visible" | "interactive") => {
    const values = selectedHotspots.map((hotspot) => hotspot[key] !== false);
    if (values.every(Boolean)) return "yes";
    if (values.length && values.every((value) => !value)) return "no";
    return "mixed";
  };
  function toggleIds(order: readonly string[], selected: readonly string[], id: string, shift: boolean, anchor: { current?: string }) {
    const next = new Set(selected);
    if (shift && anchor.current && order.includes(anchor.current)) {
      const start = order.indexOf(anchor.current);
      const end = order.indexOf(id);
      const [from, to] = start < end ? [start, end] : [end, start];
      for (const item of order.slice(from, to + 1)) next.add(item);
    } else if (next.has(id)) next.delete(id);
    else next.add(id);
    anchor.current = id;
    return [...next];
  }
  useEffect(() => {
    if (busy || preview) {
      dragRef.current = undefined;
      setDrag(undefined);
    }
  }, [busy, preview]);
  function finishDrag(commit: boolean) {
    const current = dragRef.current;
    dragRef.current = undefined;
    setDrag(undefined);
    if (!current?.started) return;
    if (commit && !busy && !preview) onReorder(current.id, current.beforeId);
    setAnnouncement(t(commit ? "Reordering finished." : "Reordering cancelled."));
  }
  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!current.started && Math.abs(event.clientY - current.startY!) < 5) return;
    const headers = Array.from(listRef.current?.querySelectorAll<HTMLElement>(".pne-scene-header") ?? []);
    const beforeId = headers.find((header) => {
      const rect = header.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2;
    })?.dataset.sceneId;
    if (!current.started || beforeId !== current.beforeId) {
      current.started = true;
      current.beforeId = beforeId;
      setDrag({ id: current.id, beforeId });
    }
  }
  function reorderKey(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    const current = dragRef.current;
    if (event.key === "Escape" && current) {
      event.preventDefault();
      event.stopPropagation();
      finishDrag(false);
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (current?.id === id) finishDrag(true);
      else {
        const index = project.scenes.findIndex((scene) => scene.id === id);
        const next = { id, beforeId: project.scenes[index + 1]?.id, started: true };
        dragRef.current = next;
        setDrag(next);
        setAnnouncement(t("Scene picked up. Use arrow keys to choose a position, then Space or Enter to drop. Escape cancels."));
      }
    } else if (current?.id === id && current.pointerId === undefined && ["ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      const others = project.scenes.filter((scene) => scene.id !== id);
      const index = current.beforeId === undefined ? others.length : others.findIndex((scene) => scene.id === current.beforeId);
      const target = Math.max(0, Math.min(others.length, index + (event.key === "ArrowUp" ? -1 : 1)));
      current.beforeId = others[target]?.id;
      setDrag({ id, beforeId: current.beforeId });
      const position = moveScene(project, id, current.beforeId).scenes.findIndex((scene) => scene.id === id) + 1;
      setAnnouncement(`${t("Position")} ${position} / ${project.scenes.length}`);
    }
  }
  return (
    <aside className="pne-sidebar" aria-label={t("Scenes")}>
      <LibrarySection
        title={t("Scenes")}
        count={project.scenes.length}
        onAdd={preview ? undefined : onAdd}
        addLabel={t("Add scene")}
      />
      <div className="pne-fields">
        <Field
          spec={{ name: "title", label: "Project title" }}
          value={project.title}
          onBegin={onBegin}
          onEnd={onEnd}
          onChange={(value) =>
            onTitle(typeof value === "string" && value ? value : undefined)
          }
          t={t}
        />
        {!preview && project.scenes.length > 1 ? <label>{t("Search scenes")}
          <input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
        </label> : null}
        {!preview && groups.length ? <label>{t("Scene group")}
          <select value={groupFilter} onChange={(event) => setGroup(event.currentTarget.value)}>
            <option value="">{t("All groups")}</option>
            {groups.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label> : null}
      </div>
      {!preview && batch ? (
        <div className="pne-batch-toggle">
          {batch.mode ? (
            <button type="button" onClick={() => batch.onMode(undefined)}>{t("Exit batch")}</button>
          ) : (
            <div className="pne-batch-menu">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={batchMenu}
                onClick={() => setBatchMenu((open) => !open)}
              >
                {t("Batch")}
              </button>
              {batchMenu ? (
                <div className="pne-more-menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => { setBatchMenu(false); batch.onMode("scenes"); }}>{t("Select scenes")}</button>
                  <button type="button" role="menuitem" disabled={!activeId} onClick={() => { setBatchMenu(false); batch.onMode("hotspots"); }}>{t("Select hotspots")}</button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
      {batch?.mode === "scenes" ? (
        <div className="pne-batch" role="region" aria-label={t("Batch edit")}>
          <span>{batch.sceneIds.length} {t("selected")}</span>
          <button type="button" disabled={!batch.sceneIds.length || busy} onClick={batch.onEditView}>{t("Initial view")}</button>
          <button type="button" disabled={!batch.sceneIds.length || busy} onClick={batch.onDuplicateScenes}>{t("Duplicate scenes")}</button>
        </div>
      ) : null}
      {batch?.mode === "hotspots" ? (
        <div className="pne-batch" role="region" aria-label={t("Batch edit")}>
          <span>{batch.hotspotIds.length} {t("selected")}</span>
          <span>{t("Visible")}: {t(flagState("visible") === "mixed" ? "Mixed" : flagState("visible") === "yes" ? "Yes" : "No")}</span>
          <button type="button" disabled={!batch.hotspotIds.length || busy} onClick={() => batch.onVisible(true)}>{t("Show")}</button>
          <button type="button" disabled={!batch.hotspotIds.length || busy} onClick={() => batch.onVisible(false)}>{t("Hide")}</button>
          <span>{t("Interactive")}: {t(flagState("interactive") === "mixed" ? "Mixed" : flagState("interactive") === "yes" ? "Yes" : "No")}</span>
          <button type="button" disabled={!batch.hotspotIds.length || busy} onClick={() => batch.onInteractive(true)}>{t("Enable")}</button>
          <button type="button" disabled={!batch.hotspotIds.length || busy} onClick={() => batch.onInteractive(false)}>{t("Disable")}</button>
          <button type="button" disabled={!batch.hotspotIds.length || busy} onClick={batch.onCopyHotspots}>{t("Copy to scenes")}</button>
        </div>
      ) : null}
      {!preview ? <>
        <p className="pne-reorder-hint">{t(filtered ? "Clear the scene filters to reorder." : "Drag the handle to reorder scenes.")}</p>
        <p className="pne-sr-only" id={`${listId}-reorder-help`}>{t("Press Space or Enter to pick up a scene, arrow keys to move, and Space or Enter to drop. Escape cancels.")}</p>
        <span className="pne-sr-only" role="status">{announcement}</span>
      </> : null}
      <ul ref={listRef} className="pne-scene-list" data-drop-end={Boolean(drag && drag.beforeId === undefined)}>
        {visibleScenes.map((scene, index) => {
          const current = activeId === scene.id;
          const expanded = !preview && current && (collapsedId !== scene.id || Boolean(selectedId));
          const hotspots = scene.hotspots ?? [];
          const title = scene.title ?? scene.id;
          return (
            <li className="pne-scene-group" key={scene.id} data-active={current} data-dragging={drag?.id === scene.id} data-drop-before={Boolean(drag && drag.beforeId === scene.id)}>
              {!preview && !groupFilter && scene.zone && scene.zone !== visibleScenes[index - 1]?.zone
                ? <p className="pne-scene-zone">{scene.zone}</p> : null}
              <div
                className="pne-scene-header"
                data-scene-id={scene.id}
                onContextMenu={(event) => {
                  if (preview) return;
                  onNavigate(scene.id);
                  setSceneMenu(openMenuAt(event, [
                    { id: "edit", label: `${t("Edit scene")}: ${title}`, onSelect: () => onEditScene(scene.id) },
                    { id: "delete", label: `${t("Delete scene")}: ${title}`, onSelect: () => onDelete(scene.id) },
                  ]));
                }}
                onKeyDown={(event) => {
                  if (preview || event.key !== "F10" || !event.shiftKey) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  onNavigate(scene.id);
                  setSceneMenu({
                    x: rect.left,
                    y: rect.bottom,
                    items: [
                      { id: "edit", label: `${t("Edit scene")}: ${title}`, onSelect: () => onEditScene(scene.id) },
                      { id: "delete", label: `${t("Delete scene")}: ${title}`, onSelect: () => onDelete(scene.id) },
                    ],
                  });
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                {batch?.mode === "scenes" ? (
                  <input
                    className="pne-batch-check"
                    type="checkbox"
                    checked={batch.sceneIds.includes(scene.id)}
                    aria-label={`${t("Select scene")}: ${title}`}
                    onChange={(event) => batch.onSceneIds(toggleIds(
                      visibleScenes.map((item) => item.id),
                      batch.sceneIds,
                      scene.id,
                      event.nativeEvent instanceof MouseEvent && event.nativeEvent.shiftKey,
                      sceneAnchor,
                    ))}
                  />
                ) : null}
                {!preview ? (
                  <button
                    type="button"
                    className="pne-scene-drag"
                    disabled={busy || filtered || project.scenes.length < 2}
                    aria-label={`${t("Reorder scene")}: ${title}`}
                    aria-describedby={`${listId}-reorder-help`}
                    aria-pressed={drag?.id === scene.id}
                    title={t("Drag the handle to reorder scenes.")}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.preventDefault();
                      event.currentTarget.focus({ preventScroll: true });
                      event.currentTarget.focus();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      dragRef.current = { id: scene.id, pointerId: event.pointerId, startY: event.clientY, started: false };
                    }}
                    onPointerMove={pointerMove}
                    onPointerUp={(event) => {
                      finishDrag(true);
                      if (event.currentTarget.hasPointerCapture(event.pointerId))
                        event.currentTarget.releasePointerCapture(event.pointerId);
                    }}
                    onPointerCancel={() => finishDrag(false)}
                    onLostPointerCapture={() => finishDrag(false)}
                    onKeyDown={(event) => reorderKey(event, scene.id)}
                  >
                    <IconDrag />
                  </button>
                ) : null}
              <button
                type="button"
                className="pne-scene"
                draggable={!preview && !busy}
                aria-pressed={current}
                aria-expanded={preview ? undefined : expanded}
                aria-controls={expanded ? `${listId}-${index}` : undefined}
                title={title}
                onDragStart={(event) => {
                  event.dataTransfer.setData(SCENE_DRAG_TYPE, scene.id);
                  event.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => {
                  setCollapsedId(expanded && !selectedId ? scene.id : undefined);
                  onNavigate(scene.id);
                }}
              >
                {!preview ? (
                  <IconChevron className="pne-scene-chevron" data-expanded={expanded} />
                ) : null}
                <b>{title}</b>
                <span className="pne-scene-count" aria-label={`${hotspots.length} ${t("Hotspots")}`}>{hotspots.length}</span>
                {project.initialSceneId === scene.id ? <small title={t("Initial scene")}>★</small> : null}
              </button>
                {!preview ? (
                  <div className="pne-row-actions">
                    <button
                      type="button"
                      className="pne-icon-button"
                      disabled={busy}
                      title={t("Edit scene")}
                      aria-label={`${t("Edit scene")}: ${title}`}
                      onClick={() => onEditScene(scene.id)}
                    >
                      <IconEdit />
                    </button>
                    <button
                      type="button"
                      className="pne-icon-button"
                      disabled={busy}
                      title={t("Delete scene")}
                      aria-label={`${t("Delete scene")}: ${title}`}
                      onClick={() => onDelete(scene.id)}
                    >
                      <IconTrash />
                    </button>
                  </div>
                ) : null}
              </div>
              {expanded ? (
                <div className="pne-scene-children" id={`${listId}-${index}`}>
                  <div className="pne-hotspot-heading">
                    {t("Hotspots")} <span>{hotspots.length}</span>
                  </div>
                  {hotspots.length ? (
                    <ul className="pne-row-list" aria-label={`${t("Hotspots")} · ${title}`}>
                      {hotspots.map((hotspot) => {
                        const name = hotspot.label || hotspot.id;
                        return (
                          <LibraryRow
                            key={hotspot.id}
                            selected={selectedId === hotspot.id}
                            label={name}
                            detail={hotspot.locked ? `${t(hotspot.type)} · ${t("Locked")}` : t(hotspot.type)}
                            leading={batch?.mode === "hotspots" ? (
                              <input
                                className="pne-batch-check"
                                type="checkbox"
                                disabled={hotspot.locked}
                                checked={batch.hotspotIds.includes(hotspot.id)}
                                aria-label={`${t("Select hotspot")}: ${name}`}
                                onChange={(event) => batch.onHotspotIds(toggleIds(
                                  hotspots.map((item) => item.id),
                                  batch.hotspotIds,
                                  hotspot.id,
                                  event.nativeEvent instanceof MouseEvent && event.nativeEvent.shiftKey,
                                  hotspotAnchor,
                                ))}
                              />
                            ) : undefined}
                            onSelect={() => onSelectHotspot(hotspot.id)}
                            onEdit={() => onEditHotspot(hotspot.id)}
                            editLabel={`${t("Edit hotspot")}: ${name}`}
                            onDelete={hotspot.locked ? undefined : () => onDeleteHotspot(hotspot.id)}
                            deleteLabel={`${t("Delete hotspot")}: ${name}`}
                          />
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="pne-hotspot-empty">{t("No hotspots yet. Use Add hotspot to place the first one.")}</p>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {filtered && !visibleScenes.length ? <p className="pne-hint">{t("No matching scenes")}</p> : null}
      {sceneMenu ? <EditorMenu {...sceneMenu} label={t("Context menu")} onClose={() => setSceneMenu(undefined)} /> : null}
    </aside>
  );
}

export function SceneSettings({
  scene,
  initialSceneId,
  floors,
  hotspotSizing,
  onHotspotSizingChange,
  onChange,
  onSetInitial,
  showHorizon,
  onShowHorizonChange,
  getView,
  onReplace,
  onImport,
  busy,
  onBegin,
  onEnd,
  t,
}: {
  scene: PanoProjectSceneDefinition;
  initialSceneId?: string;
  floors?: PanoProjectDefinition["floors"];
  hotspotSizing?: HotspotSizing;
  onHotspotSizingChange: (value: HotspotSizing | undefined) => void;
  onChange: (scene: PanoProjectSceneDefinition) => void;
  onSetInitial: () => void;
  showHorizon: boolean;
  onShowHorizonChange: (show: boolean) => void;
  getView: () => PanoViewerState | undefined;
  onReplace: () => void;
  onImport?: () => void;
  busy: boolean;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const [limitsOpen, setLimitsOpen] = useState(false);
  const limitsInvalid = (["pitch", "fov"] as const).some((axis) => {
    const range = scene.viewLimits?.[axis];
    return Boolean(range && range.min > range.max);
  });
  const setCorrection = (axis: "pitch" | "roll", value: number | undefined) => {
    const levelCorrection = { ...scene.levelCorrection, [axis]: value };
    onChange({ ...scene, levelCorrection: levelCorrection.pitch || levelCorrection.roll ? levelCorrection : undefined });
  };
  return (
    <div className="pne-fields">
      <Field
        spec={{ name: "title", label: "Scene title" }}
        value={scene.title}
        onBegin={onBegin}
        onEnd={onEnd}
        onChange={(value) =>
          onChange({
            ...scene,
            title: typeof value === "string" && value ? value : undefined,
          })
        }
        t={t}
      />
      <Field spec={{ name: "zone", label: "Scene group" }} value={scene.zone}
        onBegin={onBegin} onEnd={onEnd}
        onChange={(zone) => onChange({ ...scene, zone: typeof zone === "string" && zone.trim() ? zone : undefined })}
        t={t} />
      {floors?.length ? <label>{t("Floor plan")}
        <select value={scene.floorId ?? ""} onChange={(event) => onChange({ ...scene, floorId: event.currentTarget.value || undefined })}>
          <option value="">{t("Overview")}</option>
          {floors.map((floor) => <option key={floor.id} value={floor.id}
            disabled={floors.some((other) => other.id !== floor.id && other.map?.spots.some((spot) => spot.sceneId === scene.id))}>
            {floor.title || floor.id}
          </option>)}
        </select>
      </label> : null}
      <label className="pne-check">
        <input
          type="radio"
          checked={initialSceneId === scene.id}
          onChange={onSetInitial}
        />
        {t("Initial scene")}
      </label>
      <HotspotSizingFields
        scope="project"
        value={hotspotSizing}
        disabled={busy}
        onBegin={onBegin}
        onEnd={onEnd}
        onChange={onHotspotSizingChange}
        t={t}
      />
      <fieldset>
        <legend>{t("Initial view")}</legend>
        <button
          type="button"
          onClick={() => {
            const view = getView();
            if (view) onChange({ ...scene, initialView: view });
          }}
        >
          {t("Set current view")}
        </button>
        {(["yaw", "pitch", "fov"] as const).map((axis) => (
          <Field
            key={axis}
            spec={{ name: axis, type: "number", defaultValue: axis === "fov" ? 75 : 0,
              number: axis === "pitch" ? { min: -90, max: 90 } : axis === "fov" ? { min: 1, max: 179 } : undefined }}
            value={scene.initialView?.[axis]}
            onBegin={onBegin}
            onEnd={onEnd}
            onChange={(value) =>
              onChange(setField(scene, `initialView.${axis}`, value))
            }
            t={t}
          />
        ))}
      </fieldset>
      <details className="pne-fold">
        <summary>{t("Virtual north")} <span>{t(scene.northYaw === undefined ? "Not configured" : "Configured")}</span></summary>
        <Field
          spec={{ name: "northYaw", label: "North yaw (°)", type: "number", disabled: busy }}
          value={scene.northYaw} onBegin={onBegin} onEnd={onEnd} t={t}
          onChange={(value) => onChange({ ...scene, northYaw: typeof value === "number" ? value : undefined })}
        />
        <div className="pne-button-grid">
          <button type="button" disabled={busy} onClick={() => {
            const view = getView();
            if (view) onChange({ ...scene, northYaw: view.yaw });
          }}>{t("Set current direction as north")}</button>
          <button type="button" disabled={busy || scene.northYaw === undefined}
            onClick={() => onChange({ ...scene, northYaw: undefined })}>{t("Clear north calibration")}</button>
        </div>
      </details>
      <details className="pne-fold">
        <summary>{t("Horizon correction")} <span>{t(scene.levelCorrection?.pitch || scene.levelCorrection?.roll ? "Configured" : "Not configured")}</span></summary>
        <label className="pne-check">
          <input type="checkbox" checked={showHorizon}
            onChange={(event) => onShowHorizonChange(event.currentTarget.checked)} />
          {t("Show horizon guide")}
        </label>
        {([
          { axis: "pitch", limit: 90, label: "Pitch correction (°)" },
          { axis: "roll", limit: 180, label: "Roll correction (°)" },
        ] as const).map(({ axis, limit, label }) => (
          <div key={axis} className="pne-fields">
            <Field
              spec={{ name: axis, label, type: "number", defaultValue: 0, disabled: busy, number: { min: -limit, max: limit } }}
              value={scene.levelCorrection?.[axis]} onBegin={onBegin} onEnd={onEnd} t={t}
              onChange={(value) => setCorrection(axis, typeof value === "number" ? value : undefined)}
            />
            <input type="range" aria-label={t(label)} min={-limit} max={limit} step={0.1} disabled={busy}
              value={scene.levelCorrection?.[axis] ?? 0}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                onBegin();
              }}
              onPointerUp={onEnd} onPointerCancel={onEnd} onLostPointerCapture={onEnd}
              onKeyDown={(event) => {
                if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) onBegin();
              }}
              onKeyUp={onEnd} onBlur={onEnd}
              onChange={(event) => setCorrection(axis, event.currentTarget.valueAsNumber)}
            />
          </div>
        ))}
        <button type="button" disabled={busy || !scene.levelCorrection}
          onClick={() => onChange({ ...scene, levelCorrection: undefined })}>{t("Reset horizon correction")}</button>
      </details>
      <details className="pne-fold" open={limitsOpen || limitsInvalid || undefined} onToggle={(event) => setLimitsOpen(event.currentTarget.open)}>
        <summary>{t("View limits")} <span>{t(scene.viewLimits && Object.keys(scene.viewLimits).length ? "Configured" : "Not configured")}</span></summary>
        <p className="pne-field-help">{t("Limits apply to the center of the view in both editing and preview.")}</p>
        {(["yaw", "pitch", "fov"] as const).map((axis) => {
          const range = scene.viewLimits?.[axis];
          const defaults = axis === "yaw" ? { min: -180, max: 180 }
            : axis === "pitch" ? { min: -90, max: 90 } : { min: 30, max: 100 };
          const label = axis === "yaw" ? "Yaw" : axis === "pitch" ? "Pitch" : "Fov";
          return <fieldset key={axis}>
            <legend>{t(label)}</legend>
            <label className="pne-check">
              <input type="checkbox" checked={Boolean(range)}
                aria-label={`${t(label)} · ${t("Enable limits")}`}
                onChange={(event) => {
                  const viewLimits = { ...scene.viewLimits };
                  if (event.currentTarget.checked) viewLimits[axis] = defaults;
                  else delete viewLimits[axis];
                  onChange({ ...scene, viewLimits: Object.keys(viewLimits).length ? viewLimits : undefined });
                }} />
              {t("Enable limits")}
            </label>
            {range ? <div className="pne-button-grid">
              {(["min", "max"] as const).map((bound) => <Field
                key={bound}
                spec={{ name: `${axis}-${bound}`, label: bound === "min" ? "Minimum" : "Maximum", type: "number",
                  number: { min: axis === "yaw" ? -180 : axis === "pitch" ? -90 : 1,
                    max: axis === "yaw" ? 180 : axis === "pitch" ? 90 : 179, required: true } }}
                value={range[bound]}
                onBegin={onBegin} onEnd={onEnd} t={t}
                onChange={(value) => {
                  if (typeof value !== "number") return;
                  const next = { ...range, [bound]: value };
                  if (axis !== "yaw" && next.min > next.max) {
                    setLimitsOpen(true);
                    throw new Error("Minimum must not exceed maximum.");
                  }
                  onChange({ ...scene, viewLimits: { ...scene.viewLimits, [axis]: next } });
                }} />)}
            </div> : null}
          </fieldset>;
        })}
        <p className="pne-field-help">{t("Yaw minimum greater than maximum crosses ±180° (for example, 170 to -170). Equal values lock an axis.")}</p>
      </details>
      <button type="button" disabled={busy} onClick={onReplace}>
        {t("Replace source")}
      </button>
      {onImport ? (
        <button type="button" disabled={busy} onClick={onImport}>
          {t("Import image")}
        </button>
      ) : null}
      <p className="pne-hint">{t("Select a hotspot to edit its properties")}</p>
    </div>
  );
}
