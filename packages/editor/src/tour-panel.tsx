import type { PanoViewerState } from "@ericchen1990/pano-view";
import {
  DEFAULT_HOTSPOT_TRANSITION_DURATION,
  HOTSPOT_TRANSITION_EFFECTS,
  SCENE_KEYFRAME_EASINGS,
  TOUR_STEP_TRANSITIONS,
  hotspotAllowsScaleTransition,
  resolvedHotspotTransitions,
  tourHotspotRange,
  type PanoHotspotTimeRange,
  type PanoHotspotTransition,
  type PanoHotspotTransitionEffect,
  type PanoTourStep,
  type PanoProjectSceneDefinition,
  type PanoProjectDefinition,
  type PanoSceneKeyframe,
  type PanoSceneKeyframeEasing,
} from "@ericchen1990/pano-view/data";
import { ConceptHelp } from "./field-help";
import type { Translate } from "./i18n";
import {
  duplicateTourStep,
  isVideoScene,
  removeTourKeyframe,
  removeTourStep,
  resetTourStep,
  hotspotTimingScope,
  resolvedStepCamera,
  resolvedStepHotspotRange,
  setTourHotspotTimeRange,
  setTourKeyframe,
  setTourStepDuration,
} from "./tour-document";
import type { TimelineSelection } from "./tour-timeline";

function roundTime(value: number): number {
  return Math.round(value * 10) / 10;
}

function easingOption(easing: PanoSceneKeyframeEasing): string {
  switch (easing) {
    case "linear": return "Linear";
    case "easeIn": return "Ease in";
    case "easeOut": return "Ease out";
    case "easeInOut": return "Ease in out";
    case "hold": return "Hold then switch";
    default: {
      const exhaustive: never = easing;
      return exhaustive;
    }
  }
}

/** Precise values for the timeline selection. Dragging the tracks commits the same fields. */
export function TimelineInspector({
  project,
  selection,
  onChange,
  onBegin,
  onEnd,
  getView,
  onSelect,
  onAddTiming,
  t,
}: {
  project: PanoProjectDefinition;
  selection: TimelineSelection;
  onChange: (project: PanoProjectDefinition) => void;
  onBegin: () => void;
  onEnd: () => void;
  getView: () => PanoViewerState | undefined;
  onSelect?: (selection: TimelineSelection) => void;
  onAddTiming?: (sceneId: string, hotspotId: string) => void;
  t: Translate;
}) {
  const step = selection.kind === "step" ? project.tour?.steps[selection.index] : undefined;
  const stepScene = project.scenes.find((scene) => scene.id === (step?.sceneId ?? (selection.kind === "step" ? undefined : selection.sceneId)));
  const shared = step ? (project.tour?.steps.filter((item) => item.sceneId === step.sceneId).length ?? 0) > 1 : false;
  const keyframe = selection.kind === "keyframe" || selection.kind === "segment"
    ? resolvedStepCamera(project, selection.stepIndex, selection.sceneId).find((frame) => frame.time === selection.time)
    : undefined;
  const hotspot = selection.kind === "hotspot"
    ? stepScene?.hotspots?.find((item) => item.id === selection.hotspotId)
    : undefined;
  const hotspotRange = selection.kind === "hotspot" && stepScene
    ? resolvedStepHotspotRange(project, selection.stepIndex, stepScene.id, selection.hotspotId)
    : undefined;
  if (selection.kind === "step" && step && stepScene) {
    const video = isVideoScene(stepScene);
    return (
      <section className="pne-timeline-fields" aria-label={t("Tour step")}>
        <h3>{stepScene.title ?? stepScene.id}</h3>
        {shared ? <p className="pne-hint">{t("This scene appears in multiple steps. Choose a setting below to override the scene for this step.")} <ConceptHelp label={t("Shared")} help={t("Shared scenes use one camera and one hotspot timeline. Each step keeps its own stay.")} action={t("Field help")} /></p> : null}
        <label>
          {t("Stay (seconds)")}
          <input
            type="number"
            min={video ? undefined : 0.1}
            step={0.1}
            value={step.duration ?? ""}
            placeholder={video ? t("Play to the end") : undefined}
            onFocus={onBegin}
            onBlur={onEnd}
            onChange={(event) => {
              const duration = event.currentTarget.value === "" ? undefined : event.currentTarget.valueAsNumber;
              if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0)) return;
              if (!video && duration === undefined) return;
              onChange(setTourStepDuration(project, selection.index, duration));
            }}
          />
        </label>
        <TourStepOverrides step={step} scene={stepScene} t={t} getView={getView}
          onBegin={onBegin} onEnd={onEnd} onChange={(next) => {
            if (!project.tour) return;
            onChange({ ...project, tour: { ...project.tour, steps: project.tour.steps.map((item, index) => index === selection.index ? next : item) } });
          }} />
        <button type="button" onClick={() => onChange(duplicateTourStep(project, selection.index))}>{t("Duplicate step")}</button>
        <button type="button" onClick={() => onChange(resetTourStep(project, selection.index))}>{t("Reset step")}</button>
        <button type="button" onClick={() => onChange(removeTourStep(project, selection.index))}>{t("Remove from tour")}</button>
        <p className="pne-hint">{t("Remove from tour keeps the scene.")}</p>
      </section>
    );
  }
  if ((selection.kind === "keyframe" || selection.kind === "segment") && keyframe && stepScene) {
    const frames = resolvedStepCamera(project, selection.stepIndex, stepScene.id);
    const nextFrame = frames.find((frame) => frame.time > keyframe.time);
    return (
      <section className="pne-timeline-fields" aria-label={t("Camera keyframes")}>
        <h3>{t("Camera keyframes")} <ConceptHelp label={t("Camera keyframes")} help={t("Camera keyframes move the view while this scene plays.")} action={t("Field help")} /></h3>
        {(["time", "yaw", "pitch", "fov"] as const).map((key) => (
          <label key={key}>
            {t(key === "time" ? "Time (seconds)" : key === "yaw" ? "Horizontal angle (°)" : key === "pitch" ? "Vertical angle (°)" : "Field of view (°)")}
            <input
              type="number"
              step={0.1}
              value={key === "fov" ? keyframe.fov ?? "" : keyframe[key]}
              onFocus={onBegin}
              onBlur={onEnd}
              onChange={(event) => {
                const value = event.currentTarget.value === "" ? undefined : event.currentTarget.valueAsNumber;
                if (key !== "fov" && (value === undefined || !Number.isFinite(value))) return;
                if (key === "fov" && value !== undefined && (!Number.isFinite(value) || value <= 0 || value >= 180)) return;
                if (key === "pitch" && (value! < -90 || value! > 90)) return;
                if (key === "time" && (value! < 0 || frames.some((frame) => frame.time === value && frame.time !== keyframe.time))) return;
                const next: PanoSceneKeyframe = { ...keyframe, ...(key === "fov" && value === undefined ? {} : { [key]: value }) };
                if (key === "fov" && value === undefined) delete next.fov;
                onChange(setTourKeyframe(project, selection.stepIndex, stepScene.id, next, key === "time" ? keyframe.time : undefined));
                if (key === "time" && value !== undefined) onSelect?.({ kind: selection.kind, sceneId: stepScene.id, time: value, stepIndex: selection.stepIndex });
              }}
            />
          </label>
        ))}
        {nextFrame ? (
          <label>
            {t("Easing")}
            <select
              value={keyframe.easing ?? "linear"}
              onFocus={onBegin}
              onBlur={onEnd}
              onChange={(event) => {
                const easing = SCENE_KEYFRAME_EASINGS.find((item) => item === event.currentTarget.value);
                const next = { ...keyframe };
                if (!easing || easing === "linear") delete next.easing;
                else next.easing = easing;
                onChange(setTourKeyframe(project, selection.stepIndex, stepScene.id, next, keyframe.time));
              }}
            >
              {SCENE_KEYFRAME_EASINGS.map((item) => <option key={item} value={item}>{t(easingOption(item))}</option>)}
            </select>
          </label>
        ) : null}
        <button type="button" onClick={() => {
          const view = getView();
          if (!view) return;
          onChange(setTourKeyframe(project, selection.stepIndex, stepScene.id, {
            time: keyframe.time,
            yaw: view.yaw,
            pitch: view.pitch,
            ...(view.fov === undefined ? {} : { fov: view.fov }),
            ...(keyframe.easing ? { easing: keyframe.easing } : {}),
          }, keyframe.time));
        }}>{t("Use current view")}</button>
        <button type="button" onClick={() => onChange(removeTourKeyframe(project, selection.stepIndex, stepScene.id, keyframe.time))}>{t("Remove keyframe")}</button>
      </section>
    );
  }
  if (selection.kind === "hotspot" && hotspot && stepScene) {
    return (
      <section className="pne-timeline-fields" aria-label={t("Hotspot timing")}>
        <h3>{hotspot.label || hotspot.id}</h3>
        <p className="pne-hint">{t("A hotspot without times stays available. The end time is not included.")} <ConceptHelp label={t("Hotspot timing")} help={t("A hotspot range includes the start and excludes the end.")} action={t("Field help")} /></p>
        <p className="pne-hint">{t(hotspotTimingScope(project, selection.stepIndex, hotspot.id) === "step" ? "This step only" : "Scene default")}</p>
        {hotspot.locked ? <p className="pne-hint">{t("Unlock this hotspot to edit it.")}</p> : !hotspotRange ? (
          <button type="button" onClick={() => onAddTiming?.(stepScene.id, hotspot.id)}>{t("Add timing")}</button>
        ) : <>
        <label>
          {t("Start (seconds)")}
          <input
            type="number"
            min={0}
            step={0.1}
            value={hotspotRange.start}
            onFocus={onBegin}
            onBlur={onEnd}
            onChange={(event) => {
              const start = event.currentTarget.valueAsNumber;
              if (!Number.isFinite(start) || start < 0) return;
              const end = hotspotRange.end;
              if (end <= start) return;
              onChange(setTourHotspotTimeRange(project, selection.stepIndex, stepScene.id, hotspot.id, { ...hotspotRange, start: roundTime(start), end: roundTime(end) }));
            }}
          />
        </label>
        <label>
          {t("End (seconds)")}
          <input
            type="number"
            min={0}
            step={0.1}
            value={hotspotRange.end}
            onFocus={onBegin}
            onBlur={onEnd}
            onChange={(event) => {
              const end = event.currentTarget.valueAsNumber;
              const start = hotspotRange.start;
              if (!Number.isFinite(end) || end <= start || start < 0) return;
              onChange(setTourHotspotTimeRange(project, selection.stepIndex, stepScene.id, hotspot.id, { ...hotspotRange, start, end: roundTime(end) }));
            }}
          />
        </label>
        <HotspotTransitionFields
          range={hotspotRange}
          allowScale={hotspotAllowsScaleTransition(hotspot.type)}
          t={t}
          onBegin={onBegin}
          onEnd={onEnd}
          onChange={(next) => onChange(setTourHotspotTimeRange(project, selection.stepIndex, stepScene.id, hotspot.id, next))}
        />
        <button type="button" onClick={() => onChange(setTourHotspotTimeRange(project, selection.stepIndex, stepScene.id, hotspot.id, undefined))}>{t("Clear timing")}</button>
        <p className="pne-hint">{t("Clear timing keeps the hotspot available for the whole scene.")}</p>
        </>}
      </section>
    );
  }
  return null;
}

function TourStepOverrides({ step, scene, onChange, onBegin, onEnd, getView, t }: {
  step: PanoTourStep;
  scene: PanoProjectSceneDefinition;
  onChange: (step: PanoTourStep) => void;
  onBegin: () => void;
  onEnd: () => void;
  getView: () => PanoViewerState | undefined;
  t: Translate;
}) {
  function changeFrame(index: number, patch: Partial<PanoSceneKeyframe>) {
    const frames = step.camera;
    if (!frames) return;
    const camera = frames.map((frame, i) => {
      if (i !== index) return frame;
      const next = { ...frame, ...patch };
      if ("easing" in patch && patch.easing === undefined) delete next.easing;
      return next;
    })
      .sort((a, b) => a.time - b.time);
    if (new Set(camera.map(({ time }) => time)).size === camera.length) onChange({ ...step, camera });
  }
  return (
    <fieldset>
      <legend>{t("This step only")}</legend>
      <label>{t("Transition")}
        <select value={step.transition ?? ""} onChange={(event) => onChange({
          ...step, transition: TOUR_STEP_TRANSITIONS.find((preset) => preset === event.currentTarget.value),
        })}>
          <option value="">{t("Follow project")}</option>
          {TOUR_STEP_TRANSITIONS.map((preset) => <option key={preset} value={preset}>{t(preset)}</option>)}
        </select>
      </label>
      <label className="pne-check">
        <input type="checkbox" checked={step.camera !== undefined} onChange={(event) => onChange({
          ...step, camera: event.currentTarget.checked ? scene.timeline?.keyframes ?? [] : undefined,
        })} />
        {t("Override camera keyframes")}
      </label>
      {step.camera?.map((frame, index) => (
        <fieldset key={index}>
          <legend>{t("Camera keyframes")} {index + 1}</legend>
          {(["time", "yaw", "pitch", "fov"] as const).map((key) => (
            <label key={key}>
              {t(key === "time" ? "Time (seconds)" : key === "yaw" ? "Horizontal angle (°)" : key === "pitch" ? "Vertical angle (°)" : "Field of view (°)")}
              <input type="number" step={0.1} value={frame[key] ?? ""} onFocus={onBegin} onBlur={onEnd}
                onChange={(event) => {
                  const value = event.currentTarget.valueAsNumber;
                  if (key === "fov" && event.currentTarget.value === "") { changeFrame(index, { fov: undefined }); return; }
                  if (!Number.isFinite(value) || key === "time" && value < 0 ||
                      key === "pitch" && Math.abs(value) > 90 || key === "fov" && (value <= 0 || value >= 180)) return;
                  changeFrame(index, { [key]: value });
                }} />
            </label>
          ))}
          {step.camera && index < step.camera.length - 1 ? (
            <label>{t("Easing")}
              <select value={frame.easing ?? "linear"} onFocus={onBegin} onBlur={onEnd} onChange={(event) => {
                const easing = SCENE_KEYFRAME_EASINGS.find((item) => item === event.currentTarget.value);
                changeFrame(index, { easing: !easing || easing === "linear" ? undefined : easing });
              }}>
                {SCENE_KEYFRAME_EASINGS.map((item) => <option key={item} value={item}>{t(easingOption(item))}</option>)}
              </select>
            </label>
          ) : null}
          <button type="button" onClick={() => onChange({ ...step, camera: step.camera?.filter((_, i) => i !== index) })}>{t("Remove keyframe")}</button>
        </fieldset>
      ))}
      {step.camera ? <button type="button" onClick={() => {
        const view = getView();
        if (!view) return;
        const time = step.camera?.length ? roundTime(step.camera.at(-1)!.time + 1) : 0;
        onChange({ ...step, camera: [...(step.camera ?? []), { ...view, time }] });
      }}>{t("Add keyframe from current view")}</button> : null}
      {(scene.hotspots ?? []).map((hotspot) => {
        const override = step.hotspotTimes?.find(({ hotspotId }) => hotspotId === hotspot.id);
        const range = tourHotspotRange(step, hotspot.id, hotspot.timeRange);
        const setRange = (next: PanoHotspotTimeRange | null | undefined) => {
          const hotspotTimes = (step.hotspotTimes ?? []).filter(({ hotspotId }) => hotspotId !== hotspot.id);
          if (next !== undefined) hotspotTimes.push({ hotspotId: hotspot.id, range: next });
          onChange({ ...step, hotspotTimes });
        };
        return (
          <details key={hotspot.id}>
            <summary>{hotspot.label || hotspot.id}</summary>
            <label>{t("Hotspot timing")}<select value={override ? override.range ? "range" : "whole" : ""} onChange={(event) => {
              const mode = event.currentTarget.value;
              setRange(mode === "range" ? range ?? { start: 0, end: Math.min(step.duration ?? 3, 3) } : mode === "whole" ? null : undefined);
            }}>
              <option value="">{t("Follow scene")}</option>
              <option value="whole">{t("Whole step")}</option>
              <option value="range">{t("Time range")}</option>
            </select></label>
            {override?.range && (["start", "end"] as const).map((key) => <label key={key}>
              {t(key === "start" ? "Start (seconds)" : "End (seconds)")}
              <input type="number" min={0} step={0.1} value={override.range?.[key]} onFocus={onBegin} onBlur={onEnd}
                onChange={(event) => {
                  const value = event.currentTarget.valueAsNumber;
                  if (!override.range || !Number.isFinite(value)) return;
                  const next = { ...override.range, [key]: value };
                  if (next.start < 0 || next.end <= next.start) return;
                  setRange(next);
                }} />
            </label>)}
            {override?.range ? (
              <HotspotTransitionFields
                range={override.range}
                allowScale={hotspotAllowsScaleTransition(hotspot.type)}
                t={t}
                onBegin={onBegin}
                onEnd={onEnd}
                onChange={setRange}
              />
            ) : null}
          </details>
        );
      })}
    </fieldset>
  );
}

function transitionValue(effect: PanoHotspotTransitionEffect, duration: number): PanoHotspotTransition | undefined {
  if (effect === "none") return undefined;
  return { effect, duration: duration > 0 ? duration : DEFAULT_HOTSPOT_TRANSITION_DURATION };
}

function HotspotTransitionFields({ range, allowScale, t, onBegin, onEnd, onChange }: {
  range: PanoHotspotTimeRange;
  allowScale: boolean;
  t: Translate;
  onBegin: () => void;
  onEnd: () => void;
  onChange: (range: PanoHotspotTimeRange) => void;
}) {
  const resolved = resolvedHotspotTransitions(range);
  const effects = HOTSPOT_TRANSITION_EFFECTS.filter((effect) => allowScale || effect !== "scale");
  const write = (edge: "enter" | "exit", effect: PanoHotspotTransitionEffect, duration: number) => {
    const next = { ...range };
    const transition = transitionValue(effect, duration);
    if (transition) next[edge] = transition;
    else delete next[edge];
    onChange(next);
  };
  return (
    <>
      {(["enter", "exit"] as const).map((edge) => {
        const current = range[edge];
        const effect = current?.effect ?? "none";
        return (
          <fieldset key={edge}>
            <legend>{t(edge === "enter" ? "Enter" : "Exit")}</legend>
            <label>
              {t("Effect")}
              <select
                value={effect}
                onChange={(event) => {
                  const next = HOTSPOT_TRANSITION_EFFECTS.find((item) => item === event.currentTarget.value) ?? "none";
                  write(edge, next, current?.duration ?? DEFAULT_HOTSPOT_TRANSITION_DURATION);
                }}
              >
                {effects.map((item) => (
                  <option key={item} value={item}>
                    {t(item === "none" ? "None" : item === "fade" ? (edge === "enter" ? "Fade in" : "Fade out") : (edge === "enter" ? "Scale and fade in" : "Scale and fade out"))}
                  </option>
                ))}
              </select>
            </label>
            {effect !== "none" ? (
              <label>
                {t("Duration (seconds)")}
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={current?.duration ?? DEFAULT_HOTSPOT_TRANSITION_DURATION}
                  onFocus={onBegin}
                  onBlur={onEnd}
                  onChange={(event) => {
                    const duration = event.currentTarget.valueAsNumber;
                    if (!Number.isFinite(duration) || duration < 0) return;
                    write(edge, effect, roundTime(duration));
                  }}
                />
              </label>
            ) : null}
          </fieldset>
        );
      })}
      {resolved.shortened ? <p className="pne-hint">{t("Enter and exit are longer than this range. Playback shortens them until the range is longer.")}</p> : null}
    </>
  );
}
