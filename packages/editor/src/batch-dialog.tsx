import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import { reviewHotspotCopies } from "./document";
import type { Translate } from "./i18n";

const axes = ["yaw", "pitch", "fov"] as const;

export function BatchViewDialog({ project, ids, onApply, onClose, t }: {
  project: PanoProjectDefinition;
  ids: readonly string[];
  onApply: (patch: Partial<Record<(typeof axes)[number], number>>) => void;
  onClose: () => void;
  t: Translate;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const scenes = project.scenes.filter((scene) => ids.includes(scene.id));
  const [enabled, setEnabled] = useState<Record<(typeof axes)[number], boolean>>({ yaw: false, pitch: false, fov: false });
  const [values, setValues] = useState<Record<(typeof axes)[number], string>>({ yaw: "", pitch: "", fov: "" });
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, []);
  const mixed = Object.fromEntries(axes.map((axis) => {
    const distinct = new Set(scenes.map((scene) => scene.initialView?.[axis]));
    return [axis, distinct.size > 1];
  })) as Record<(typeof axes)[number], boolean>;
  const patch: Partial<Record<(typeof axes)[number], number>> = {};
  let invalid = false;
  for (const axis of axes) {
    if (!enabled[axis]) continue;
    const value = Number(values[axis]);
    const valid = Number.isFinite(value) && (axis === "pitch" ? value >= -90 && value <= 90 : axis === "fov" ? value > 0 && value < 180 : true);
    if (!valid) invalid = true;
    else patch[axis] = value;
  }
  const ready = Object.keys(patch).length > 0 && !invalid;
  return (
    <div className="pne-modal-backdrop" data-pano-dialog="">
      <div
        ref={dialogRef}
        className="pne-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <h2 id={titleId}>{t("Initial view")}</h2>
        <div className="pne-modal-body">
          <p className="pne-source-help">{scenes.length} {t("selected")}. {t("Only checked fields change. Mixed values stay as they are until you enter a new value.")}</p>
          <div className="pne-fields">
            {axes.map((axis) => {
              const label = t(axis === "fov" ? "Field of view (°)" : axis === "pitch" ? "Pitch" : "Yaw");
              return (
                <div className="pne-batch-field" key={axis}>
                  <label className="pne-check">
                    <input
                      type="checkbox"
                      checked={enabled[axis]}
                      onChange={(event) => setEnabled((current) => ({ ...current, [axis]: event.target.checked }))}
                    />
                    <span>{label}</span>
                    {mixed[axis] ? <small>{t("Mixed")}</small> : null}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    disabled={!enabled[axis]}
                    aria-label={label}
                    placeholder={mixed[axis] ? t("Mixed") : undefined}
                    min={axis === "pitch" ? -90 : axis === "fov" ? 1 : undefined}
                    max={axis === "pitch" ? 90 : axis === "fov" ? 179 : undefined}
                    value={values[axis]}
                    onChange={(event) => setValues((current) => ({ ...current, [axis]: event.target.value }))}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="pne-modal-actions">
          <button type="button" className="pne-primary" disabled={!ready} onClick={() => onApply(patch)}>{t("Apply")}</button>
          <button type="button" onClick={onClose}>{t("Cancel")}</button>
        </div>
      </div>
    </div>
  );
}

export function CopyHotspotsDialog({ project, sceneId, hotspotIds, onApply, onClose, t }: {
  project: PanoProjectDefinition;
  sceneId: string;
  hotspotIds: readonly string[];
  onApply: (targetSceneIds: string[]) => void;
  onClose: () => void;
  t: Translate;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [targets, setTargets] = useState<string[]>(() => project.scenes.map((scene) => scene.id).filter((id) => id !== sceneId));
  const review = useMemo(
    () => reviewHotspotCopies(project, sceneId, hotspotIds, targets),
    [project, sceneId, hotspotIds, targets],
  );
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, []);
  const name = (id: string) => project.scenes.find((scene) => scene.id === id)?.title ?? id;
  const hotspotName = (id: string) => project.scenes.find((scene) => scene.id === sceneId)?.hotspots?.find((hotspot) => hotspot.id === id)?.label || id;
  const reason = {
    "self-link": "This hotspot would link to the target scene itself and will be skipped.",
    "missing-scene": "This hotspot links to a scene that does not exist and will be skipped.",
    "missing-popup": "This hotspot opens a popup that does not exist and will be skipped.",
  } as const;
  return (
    <div className="pne-modal-backdrop" data-pano-dialog="">
      <div
        ref={dialogRef}
        className="pne-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <h2 id={titleId}>{t("Copy hotspots to scenes")}</h2>
        <div className="pne-modal-body">
          <p className="pne-source-help">{hotspotIds.length} {t("selected")}. {t("Choose one or more target scenes. Geometry, style, actions, and media references stay attached to new hotspot IDs.")}</p>
          <div className="pne-file-list">
            {project.scenes.map((scene) => (
              <label className="pne-choice" key={scene.id}>
                <input
                  type="checkbox"
                  checked={targets.includes(scene.id)}
                  onChange={(event) => setTargets((current) => event.target.checked ? [...current, scene.id] : current.filter((id) => id !== scene.id))}
                />
                {scene.title ?? scene.id}
              </label>
            ))}
          </div>
          {review.skipped.length ? <ul className="pne-export-site-impacts">
            {review.skipped.map((skip) => (
              <li key={`${skip.hotspotId}:${skip.targetSceneId}:${skip.reason}`}>
                {hotspotName(skip.hotspotId)} → {name(skip.targetSceneId)}: {t(reason[skip.reason])}
              </li>
            ))}
          </ul> : null}
        </div>
        <div className="pne-modal-actions">
          <button type="button" className="pne-primary" disabled={!review.applicable.length} onClick={() => onApply(targets)}>{t("Copy")}</button>
          <button type="button" onClick={onClose}>{t("Cancel")}</button>
        </div>
      </div>
    </div>
  );
}
