import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PanoGeoCoordinateSystem, PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import type { Translate } from "./i18n";
import { suggestSceneLinks, type SceneLinkProposal, type SceneLinkSkip } from "./scene-links";

export function SceneLinkDialog({ source, project, image, coordinateSystem, onApply, onClose, t }: {
  source: "map" | "geo";
  project: PanoProjectDefinition;
  image?: { width: number; height: number } | { error: string };
  coordinateSystem?: PanoGeoCoordinateSystem;
  onApply: (links: { fromSceneId: string; toSceneId: string; yaw: number; pitch: number }[]) => void;
  onClose: () => void;
  t: Translate;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [neighbors, setNeighbors] = useState("2");
  const [distance, setDistance] = useState(source === "map" ? "40" : "100");
  const maxNeighbors = Number(neighbors);
  const maxDistance = Number(distance);
  const imageReady = source !== "map" || (image !== undefined && "width" in image);
  const report = useMemo(() => imageReady ? suggestSceneLinks(project, {
    source,
    maxNeighbors,
    maxDistance,
    ...(source === "map" && image && "width" in image ? { image } : {}),
    ...(coordinateSystem ? { coordinateSystem } : {}),
  }) : undefined, [project, source, maxNeighbors, maxDistance, image, coordinateSystem, imageReady]);
  const [checked, setChecked] = useState<string[]>([]);
  useEffect(() => {
    setChecked(report?.proposals.filter((item) => item.status === "ready").map((item) => item.id) ?? []);
  }, [report]);
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, []);
  const sceneName = (id: string) => project.scenes.find((scene) => scene.id === id)?.title ?? id;
  const selected = report?.proposals.filter((item) => checked.includes(item.id) && item.status === "ready" && item.yaw !== undefined && item.pitch !== undefined) ?? [];
  const skipText = (reason: SceneLinkSkip["reason"]) => {
    switch (reason) {
      case "ambiguous-spot": return "A scene has more than one point, so it was left out.";
      case "missing-position": return "A scene has no usable point in this coordinate space.";
      case "cross-floor": return "Scenes on different floors were not linked.";
      case "mixed-floor": return "A scene with a floor was not linked to a scene without one.";
      case "coincident": return "Points occupy the same position and were not linked.";
      case "image-size": return "The floor plan size is required before distances can be measured.";
      case "coordinate-system": return "At least two points must share one coordinate system.";
      default: {
        const unhandled: never = reason;
        return unhandled;
      }
    }
  };
  const statusText = (proposal: SceneLinkProposal) => proposal.status === "existing"
    ? "Already linked"
    : proposal.status === "orientation"
      ? "Calibrate the direction before creating this link."
      : proposal.unit === "percent"
        ? `${proposal.distance.toFixed(1)}%`
        : `${proposal.distance.toFixed(1)} m`;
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
        <h2 id={titleId}>{t("Suggest scene links")}</h2>
        <div className="pne-modal-body">
          <p className="pne-source-help">
            {source === "map"
              ? t("Distances are a percentage of the floor-plan diagonal. Each direction can be removed before creating arrow hotspots.")
              : t("Distances are meters in one coordinate system. Each direction can be removed before creating arrow hotspots.")}
            {report?.coordinateSystem ? ` ${report.coordinateSystem.toUpperCase()}` : ""}
          </p>
          <div className="pne-fields">
            <label>
              {t("Maximum neighbors")}
              <input type="number" min={1} step={1} value={neighbors} onChange={(event) => setNeighbors(event.target.value)} />
            </label>
            <label>
              {t(source === "map" ? "Maximum distance (% of diagonal)" : "Maximum distance (meters)")}
              <input type="number" min={0} step="any" value={distance} onChange={(event) => setDistance(event.target.value)} />
            </label>
          </div>
          {source === "map" && !image ? <p className="pne-source-help">{t("Reading the floor plan size…")}</p> : null}
          {image && "error" in image ? <p className="pne-source-help" role="alert">{image.error}</p> : null}
          {report?.skipped.length ? <ul className="pne-export-site-impacts">
            {report.skipped.map((skip, index) => (
              <li key={`${skip.reason}:${skip.sceneId ?? ""}:${skip.otherSceneId ?? index}`}>
                {skip.sceneId ? `${sceneName(skip.sceneId)}${skip.otherSceneId ? ` → ${sceneName(skip.otherSceneId)}` : ""}: ` : ""}
                {t(skipText(skip.reason))}
              </li>
            ))}
          </ul> : null}
          {report?.proposals.length ? <div className="pne-file-list">
            {report.proposals.map((proposal) => (
              <label className="pne-choice" key={proposal.id}>
                <input
                  type="checkbox"
                  checked={checked.includes(proposal.id)}
                  disabled={proposal.status !== "ready"}
                  onChange={(event) => setChecked((current) => event.target.checked
                    ? [...current, proposal.id]
                    : current.filter((id) => id !== proposal.id))}
                />
                <span>{sceneName(proposal.fromSceneId)} → {sceneName(proposal.toSceneId)}</span>
                <small>{proposal.status === "ready" && proposal.yaw !== undefined ? `${statusText(proposal)} · ${proposal.yaw.toFixed(1)}°` : t(statusText(proposal))}</small>
              </label>
            ))}
          </div> : report ? <p className="pne-source-help">{t("No scene links matched these limits.")}</p> : null}
        </div>
        <div className="pne-modal-actions">
          <button
            type="button"
            className="pne-primary"
            disabled={!selected.length}
            onClick={() => onApply(selected.map((item) => ({
              fromSceneId: item.fromSceneId,
              toSceneId: item.toSceneId,
              yaw: item.yaw!,
              pitch: item.pitch!,
            })))}
          >
            {t("Create links")}
          </button>
          <button type="button" onClick={onClose}>{t("Cancel")}</button>
        </div>
      </div>
    </div>
  );
}
