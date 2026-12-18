import { useState } from "react";
import type { PanoViewerState } from "@ericchen1990/pano-view";
import type {
  PanoProjectDefinition,
  PanoSceneKeyframe,
} from "@ericchen1990/pano-view/data";
import type { Translate } from "./i18n";
import {
  addTourStep,
  moveTourStep,
  removeSceneKeyframe,
  removeTourStep,
  sceneStepLimit,
  setHotspotTimeRange,
  setSceneKeyframe,
  setTourStepDuration,
} from "./tour-document";

function videoScene(scene: PanoProjectDefinition["scenes"][number] | undefined): boolean {
  return Boolean(scene && "type" in scene.source && scene.source.type === "video");
}

function roundTime(value: number): number {
  return Math.round(value * 10) / 10;
}

export function TourPanel({
  project,
  activeSceneId,
  onChange,
  onBegin,
  onEnd,
  getView,
  onPreviewTime,
  t,
}: {
  project: PanoProjectDefinition;
  activeSceneId?: string;
  onChange: (project: PanoProjectDefinition) => void;
  onBegin: () => void;
  onEnd: () => void;
  getView: () => PanoViewerState | undefined;
  onPreviewTime: (time: number) => void;
  t: Translate;
}) {
  const scene = project.scenes.find((item) => item.id === activeSceneId);
  const steps = project.tour?.steps ?? [];
  const keyframes = scene?.timeline?.keyframes ?? [];
  const [scrub, setScrub] = useState(0);
  const [selectedTime, setSelectedTime] = useState<number>();
  const selected = keyframes.find((frame) => frame.time === selectedTime) ?? keyframes[0];
  const limit = scene ? sceneStepLimit(project, scene.id) : undefined;
  const video = videoScene(scene);
  const overrun = Boolean(
    limit !== undefined && (
      keyframes.some((frame) => frame.time >= limit) ||
      scene?.hotspots?.some((hotspot) => hotspot.timeRange && (hotspot.timeRange.start >= limit || hotspot.timeRange.end > limit))
    ),
  );
  const rulerEnd = Math.max(8, limit ?? 0, ...keyframes.map((frame) => frame.time), ...scene?.hotspots?.flatMap((hotspot) => hotspot.timeRange ? [hotspot.timeRange.end] : []) ?? []);
  const preview = (time: number) => {
    setScrub(time);
    if (!video) onPreviewTime(time);
  };
  const capture = (time: number, previousTime?: number) => {
    const view = getView();
    if (!scene || !view) return;
    const frame: PanoSceneKeyframe = {
      time,
      yaw: view.yaw,
      pitch: view.pitch,
      ...(view.fov === undefined ? {} : { fov: view.fov }),
    };
    onChange(setSceneKeyframe(project, scene.id, frame, previousTime));
    setSelectedTime(time);
  };
  return (
    <section className="pne-sidebar" aria-label={t("Tour")}>
      <div className="pne-fields">
        <p className="pne-hint">{t("Steps share a scene's camera. Each step keeps its own duration.")}</p>
        <button type="button" disabled={!scene} onClick={() => scene && onChange(addTourStep(project, scene.id))}>{t("Add current scene")}</button>
        <ol className="pne-fields">
          {steps.map((step, index) => {
            const title = project.scenes.find((item) => item.id === step.sceneId)?.title ?? step.sceneId;
            const stepVideo = videoScene(project.scenes.find((item) => item.id === step.sceneId));
            return (
              <li key={`${step.sceneId}:${index}`}>
                <span>{index + 1}. {title}</span>
                <label>
                  {t("Stay (seconds)")}
                  <input
                    type="number"
                    min={stepVideo ? undefined : 0.1}
                    step="0.1"
                    value={step.duration ?? ""}
                    placeholder={stepVideo ? t("Play to the end") : undefined}
                    onFocus={onBegin}
                    onBlur={onEnd}
                    onChange={(event) => {
                      const duration = event.currentTarget.value === "" ? undefined : event.currentTarget.valueAsNumber;
                      if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0)) return;
                      if (!stepVideo && duration === undefined) return;
                      onChange(setTourStepDuration(project, index, duration));
                    }}
                  />
                </label>
                <button type="button" disabled={index === 0} onClick={() => onChange(moveTourStep(project, index, -1))}>{t("Move earlier")}</button>
                <button type="button" disabled={index === steps.length - 1} onClick={() => onChange(moveTourStep(project, index, 1))}>{t("Move later")}</button>
                <button type="button" onClick={() => onChange(removeTourStep(project, index))}>{t("Remove step")}</button>
              </li>
            );
          })}
        </ol>
        {!scene ? <p className="pne-hint">{t("Select a scene to edit its camera and hotspot timing.")}</p> : (
          <>
            <h3>{t("Camera keyframes")}</h3>
            {video ? <p className="pne-hint">{t("Video steps follow the media clock. Enter keyframe times numerically.")}</p> : (
              <label>
                {t("Preview time (seconds)")}
                <input
                  className="pne-tour-ruler"
                  type="range"
                  min={0}
                  max={rulerEnd}
                  step={0.1}
                  value={Math.min(scrub, rulerEnd)}
                  aria-valuetext={`${scrub} ${t("seconds")}`}
                  onChange={(event) => preview(event.currentTarget.valueAsNumber)}
                />
              </label>
            )}
            <button type="button" onClick={() => capture(roundTime(video ? (selected?.time ?? 0) : scrub))}>{t("Add keyframe from current view")}</button>
            {keyframes.map((frame) => (
              <button key={frame.time} type="button" aria-pressed={selected?.time === frame.time} onClick={() => { setSelectedTime(frame.time); preview(frame.time); }}>
                {frame.time}s
              </button>
            ))}
            {selected ? (
              <div className="pne-fields">
                {(["time", "yaw", "pitch", "fov"] as const).map((key) => (
                  <label key={key}>
                    {t(key === "time" ? "Time (seconds)" : key === "yaw" ? "Horizontal angle (°)" : key === "pitch" ? "Vertical angle (°)" : "Field of view (°)")}
                    <input
                      type="number"
                      step={0.1}
                      value={key === "fov" ? selected.fov ?? "" : selected[key]}
                      onFocus={onBegin}
                      onBlur={onEnd}
                      onChange={(event) => {
                        const value = event.currentTarget.value === "" ? undefined : event.currentTarget.valueAsNumber;
                        if (key !== "fov" && (value === undefined || !Number.isFinite(value))) return;
                        if (key === "fov" && value !== undefined && (!Number.isFinite(value) || value <= 0 || value >= 180)) return;
                        if (key === "pitch" && (value! < -90 || value! > 90)) return;
                        if (key === "time" && (value! < 0 || keyframes.some((frame) => frame.time === value && frame.time !== selected.time))) return;
                        const next = { ...selected, ...(key === "fov" && value === undefined ? {} : { [key]: value }) };
                        if (key === "fov" && value === undefined) delete next.fov;
                        onChange(setSceneKeyframe(project, scene.id, next, key === "time" ? selected.time : undefined));
                        if (key === "time" && value !== undefined) setSelectedTime(value);
                      }}
                    />
                  </label>
                ))}
                <button type="button" onClick={() => capture(selected.time, selected.time)}>{t("Use current view")}</button>
                <button type="button" onClick={() => onChange(removeSceneKeyframe(project, scene.id, selected.time))}>{t("Remove keyframe")}</button>
              </div>
            ) : null}
            <h3>{t("Hotspot timing")}</h3>
            <p className="pne-hint">{t("A hotspot without times stays available. The end time is not included.")}</p>
            {(scene.hotspots ?? []).map((hotspot) => (
              <fieldset key={hotspot.id}>
                <legend>{hotspot.label || hotspot.id}</legend>
                <label>
                  {t("Start (seconds)")}
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={hotspot.timeRange?.start ?? ""}
                    onFocus={onBegin}
                    onBlur={onEnd}
                    onChange={(event) => {
                      const start = event.currentTarget.valueAsNumber;
                      if (!Number.isFinite(start) || start < 0) return;
                      const end = hotspot.timeRange?.end ?? start + 1;
                      if (end <= start) return;
                      onChange(setHotspotTimeRange(project, scene.id, hotspot.id, { start, end }));
                    }}
                  />
                </label>
                <label>
                  {t("End (seconds)")}
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={hotspot.timeRange?.end ?? ""}
                    onFocus={onBegin}
                    onBlur={onEnd}
                    onChange={(event) => {
                      const end = event.currentTarget.valueAsNumber;
                      const start = hotspot.timeRange?.start ?? 0;
                      if (!Number.isFinite(end) || end <= start || start < 0) return;
                      onChange(setHotspotTimeRange(project, scene.id, hotspot.id, { start, end }));
                    }}
                  />
                </label>
                <button type="button" onClick={() => onChange(setHotspotTimeRange(project, scene.id, hotspot.id, undefined))}>{t("Clear timing")}</button>
              </fieldset>
            ))}
            {overrun ? <p className="pne-hint" role="status">{t("Some camera or hotspot times extend past a step on this scene.")}</p> : null}
          </>
        )}
      </div>
    </section>
  );
}
