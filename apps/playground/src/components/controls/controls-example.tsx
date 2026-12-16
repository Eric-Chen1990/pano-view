import { message, type LocalizedMessage } from "../../i18n/locale";
import { usePlaygroundLanguage } from "../../i18n/language";
import { cubeTileProps } from "../../constants";
import { useRef, useState } from "react";
import {
  AutoRotate,
  GraphicHotspot,
  Gyro,
  PanoOverlay,
  PanoViewer,
  Tile,
  usePanoOverlay,
  usePanoViewer,
  type GyroHandle,
  type GyroProps,
} from "@ericchen1990/pano-view";
import { cn } from "../../cn";
import {
  controlInputClassName,
  controlLabelClassName,
  pageControlsClassName,
  playgroundViewerHeight,
  segmentedButtonActiveClassName,
  segmentedButtonClassName,
  viewerChromeButtonClassName,
} from "../../ui";

/** Degrees per second. Negative values rotate left. */
export const autoRotateSpeedLimits = {
  min: -90,
  max: 90,
  step: 1,
  initial: 18,
} as const;

/** Degrees per second squared. Zero snaps to the target speed. */
export const autoRotateAccelerationLimits = {
  min: 0,
  max: 90,
  step: 1,
  initial: 18,
} as const;

export const navigationSpeedPresets = [
  {
    id: "slow",
    label: "Slow",
    speed: 0.4,
    acceleration: 0.5,
    deceleration: 0.32,
    maxDuration: 8000,
  },
  { id: "default", label: "Default", speed: 0.8 },
  { id: "fast", label: "Fast", speed: 3, acceleration: 6, deceleration: 4 },
] as const;

export type NavigationSpeedPresetId = (typeof navigationSpeedPresets)[number]["id"];
export type NavigationSpeedPreset = (typeof navigationSpeedPresets)[number];

function FullscreenButton({ toggle }: { toggle: () => void }) {
  const { t } = usePlaygroundLanguage();
  const { isFullscreen } = usePanoOverlay();
  return (
    <button
      type="button"
      className={`${viewerChromeButtonClassName} absolute right-4 bottom-4 pointer-events-auto`}
      onClick={toggle}
    >
      {isFullscreen ? t("Exit fullscreen") : t("Enter fullscreen")}
    </button>
  );
}

export type ControlExampleKind = "navigation" | "automatic" | "gyro";
export type GyroSettings = Required<Pick<GyroProps, "mode" | "absolute" | "exitMode" | "softstop">>;

const inputChannels = [
  ["mouse", "Mouse and wheel"],
  ["keyboard", "Keyboard"],
  ["touch", "Touch"],
] as const;

export type UserInputSettings = Record<(typeof inputChannels)[number][0], boolean>;

/** Idle wait after interaction or navigation before AutoRotate resumes. */
export type AutoRotateResumeDelay = 0 | 3000 | false;

export const autoRotateResumeDelayOptions = [
  { id: "immediate", label: "Immediate", value: 0 as const },
  { id: "default", label: "3 seconds", value: 3000 as const },
  { id: "stop", label: "Do not resume", value: false as const },
] as const;

export function ControlsExample({
  example,
  onExampleChange,
  userInput,
  onUserInputChange,
  rotateSpeed,
  onRotateSpeedChange,
  rotateAcceleration,
  onRotateAccelerationChange,
  restoreFov,
  onRestoreFovChange,
  resumeDelay,
  onResumeDelayChange,
  navigationPreset,
  onNavigationPresetChange,
  flyOut,
  onFlyOutChange,
  gyroSettings,
  onGyroSettingsChange,
}: {
  example: ControlExampleKind;
  onExampleChange: (example: ControlExampleKind) => void;
  gyroSettings: GyroSettings;
  onGyroSettingsChange: (settings: GyroSettings) => void;
  userInput: UserInputSettings;
  onUserInputChange: (channel: keyof UserInputSettings, enabled: boolean) => void;
  rotateSpeed: number;
  onRotateSpeedChange: (speed: number) => void;
  rotateAcceleration: number;
  onRotateAccelerationChange: (acceleration: number) => void;
  restoreFov: boolean;
  onRestoreFovChange: (restore: boolean) => void;
  resumeDelay: AutoRotateResumeDelay;
  onResumeDelayChange: (delay: AutoRotateResumeDelay) => void;
  navigationPreset: NavigationSpeedPreset;
  onNavigationPresetChange: (preset: NavigationSpeedPreset) => void;
  flyOut: boolean;
  onFlyOutChange: (flyOut: boolean) => void;
}) {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const gyro = useRef<GyroHandle>(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [gyroStatus, setGyroStatus] = useState("Detecting sensor support…");
  const [status, setStatus] = useState<LocalizedMessage | null>(null);
  const inputHint = Object.values(userInput).every(Boolean)
    ? "Drag to look around. Focus the canvas to use arrow keys; scroll or pinch to zoom."
    : "The navigation buttons and automatic rotation still work with input disabled.";

  const reportNavigation = (
    label: "Look north" | "Look to hotspot",
    startedAt: number,
  ) =>
    (result: { status: string }) => {
      const elapsedMs = Math.round(performance.now() - startedAt);
      setStatus(
        message("{label}: {status} ({duration} ms)", {
          label: t(label),
          status: result.status,
          duration: elapsedMs,
        }),
      );
    };

  return (
    <>
      <div className={pageControlsClassName}>
        <div className={controlLabelClassName}>{t("Control example")}<div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label={t("Control example")}
          >
            {(["navigation", "automatic", "gyro"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={example === value}
                className={cn(
                  segmentedButtonClassName,
                  example === value && segmentedButtonActiveClassName,
                )}
                onClick={() => {
                  onExampleChange(value);
                  setAutoRotate(false);
                  setGyroEnabled(false);
                }}
              >
                {
                  {
                    navigation: t("Navigation"),
                    automatic: t("Auto rotate"),
                    gyro: t("Gyro"),
                  }[value]
                }
              </button>
            ))}
          </div>
        </div>
        <div className={controlLabelClassName}>
          {t("User input")}
          <div className="flex flex-wrap gap-x-4" role="group" aria-label={t("User input")}>
            {inputChannels.map(([channel, label]) => (
              <label key={channel} className="inline-flex min-h-9 items-center gap-2 text-sm tracking-normal text-[#e7f2f5] normal-case">
                <input
                  type="checkbox"
                  className="size-4 accent-brand focus-visible:outline-2 focus-visible:outline-offset-2"
                  checked={userInput[channel]}
                  onChange={(event) => onUserInputChange(channel, event.currentTarget.checked)}
                />
                {t(label)}
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className={pageControlsClassName}>
        {example === "navigation" ? (
          <>
            <div className={controlLabelClassName}>
              {t("View")}
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={t("View")}
              >
                <button
                  type="button"
                  className={segmentedButtonClassName}
                  onClick={() => {
                    viewer.reset();
                    setStatus("View reset");
                  }}
                >
                  {t("Reset view")}
                </button>
                <button
                  type="button"
                  className={segmentedButtonClassName}
                  onClick={() => {
                    const startedAt = performance.now();
                    void viewer
                      .lookTo({ yaw: 90, pitch: 8 }, { fov: 60 })
                      .then(reportNavigation("Look north", startedAt));
                  }}
                >
                  {t("Look north")}
                </button>
                <button
                  type="button"
                  className={segmentedButtonClassName}
                  onClick={() => {
                    const startedAt = performance.now();
                    void viewer
                      .lookToHotspot("target", { fov: 55 })
                      .then(reportNavigation("Look to hotspot", startedAt));
                  }}
                >
                  {t("Look to hotspot")}
                </button>
              </div>
            </div>
            <div className={controlLabelClassName}>
              {t("Navigation speed")}
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={t("Navigation speed")}
              >
                {navigationSpeedPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={navigationPreset.id === preset.id}
                    className={cn(
                      segmentedButtonClassName,
                      navigationPreset.id === preset.id &&
                        segmentedButtonActiveClassName,
                    )}
                    onClick={() => onNavigationPresetChange(preset)}
                  >
                    {t(preset.label)}
                  </button>
                ))}
              </div>
            </div>
            <div className={controlLabelClassName}>
              {t("Long turns")}
              <button
                type="button"
                className={cn(
                  segmentedButtonClassName,
                  flyOut && segmentedButtonActiveClassName,
                )}
                aria-pressed={flyOut}
                onClick={() => onFlyOutChange(!flyOut)}
              >
                {t("Fly out on long turns")}
              </button>
            </div>
          </>
        ) : null}
        {example === "automatic" ? (
          <>
            <div className={controlLabelClassName}>
              {t("Rotation")}
              <button
                type="button"
                className={segmentedButtonClassName}
                aria-pressed={autoRotate}
                onClick={() => setAutoRotate((value) => !value)}
              >
                {autoRotate ? t("Stop rotation") : t("Start rotation")}
              </button>
            </div>
            <label className={controlLabelClassName}>
              <span>
                {t("Rotation speed")}{" "}
                <span aria-hidden="true" className="font-mono tracking-normal normal-case">
                  {rotateSpeed}°/s
                </span>
              </span>
              <input
                type="range"
                min={autoRotateSpeedLimits.min}
                max={autoRotateSpeedLimits.max}
                step={autoRotateSpeedLimits.step}
                value={rotateSpeed}
                className={cn(
                  controlInputClassName,
                  "w-44 p-0 focus-visible:outline-2 focus-visible:outline-[#75cbd3]",
                )}
                onChange={(event) => {
                  const speed = event.currentTarget.valueAsNumber;
                  if (Number.isFinite(speed)) onRotateSpeedChange(speed);
                }}
              />
            </label>
            <label className={controlLabelClassName}>
              <span>
                {t("Acceleration")}{" "}
                <span aria-hidden="true" className="font-mono tracking-normal normal-case">
                  {rotateAcceleration}°/s²
                </span>
              </span>
              <input
                type="range"
                min={autoRotateAccelerationLimits.min}
                max={autoRotateAccelerationLimits.max}
                step={autoRotateAccelerationLimits.step}
                value={rotateAcceleration}
                className={cn(
                  controlInputClassName,
                  "w-44 p-0 focus-visible:outline-2 focus-visible:outline-[#75cbd3]",
                )}
                onChange={(event) => {
                  const next = event.currentTarget.valueAsNumber;
                  if (Number.isFinite(next)) onRotateAccelerationChange(next);
                }}
              />
            </label>
            <div className={controlLabelClassName}>
              {t("Field of view")}
              <button
                type="button"
                className={cn(
                  segmentedButtonClassName,
                  restoreFov && segmentedButtonActiveClassName,
                )}
                aria-pressed={restoreFov}
                onClick={() => onRestoreFovChange(!restoreFov)}
              >
                {t("Return to initial FOV")}
              </button>
            </div>
            <div className={controlLabelClassName}>
              {t("Resume delay")}
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={t("Resume delay")}
              >
                {autoRotateResumeDelayOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={resumeDelay === option.value}
                    className={cn(
                      segmentedButtonClassName,
                      resumeDelay === option.value &&
                        segmentedButtonActiveClassName,
                    )}
                    onClick={() => onResumeDelayChange(option.value)}
                  >
                    {t(option.label)}
                  </button>
                ))}
              </div>
            </div>
            <div className={controlLabelClassName}>
              {t("Interrupt while rotating")}
              <button
                type="button"
                className={segmentedButtonClassName}
                onClick={() => {
                  const startedAt = performance.now();
                  void viewer
                    .lookToHotspot("target", { fov: 55 })
                    .then(reportNavigation("Look to hotspot", startedAt));
                }}
              >
                {t("Run lookTo")}
              </button>
            </div>
          </>
        ) : null}
        {example === "gyro" ? (
          <>
            <label className={controlLabelClassName}>
              {t("Gyro mode")}
              <select
                className={controlInputClassName}
                value={gyroSettings.mode}
                onChange={(event) => onGyroSettingsChange({
                  ...gyroSettings,
                  mode: event.currentTarget.value === "relative" ? "relative" : "gravity",
                })}
              >
                <option value="gravity">{t("Gravity")}</option>
                <option value="relative">{t("Relative to opening view")}</option>
              </select>
            </label>
            <label className={controlLabelClassName}>
              {t("Follow compass")}
              <input
                type="checkbox"
                checked={gyroSettings.absolute}
                onChange={(event) => onGyroSettingsChange({ ...gyroSettings, absolute: event.currentTarget.checked })}
              />
            </label>
            <label className={controlLabelClassName}>
              {t("When gyro stops")}
              <select
                className={controlInputClassName}
                value={gyroSettings.exitMode}
                onChange={(event) => {
                  const mode = event.currentTarget.value;
                  onGyroSettingsChange({
                    ...gyroSettings,
                    exitMode: mode === "keep" || mode === "restore" ? mode : "level",
                  });
                }}
              >
                <option value="level">{t("Level the view")}</option>
                <option value="keep">{t("Keep current view")}</option>
                <option value="restore">{t("Restore opening view")}</option>
              </select>
            </label>
            <label className={controlLabelClassName}>
              <span>{t("Return duration")} {gyroSettings.softstop.toFixed(1)} s</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                className={cn(controlInputClassName, "w-44 p-0")}
                value={gyroSettings.softstop}
                onChange={(event) => onGyroSettingsChange({ ...gyroSettings, softstop: event.currentTarget.valueAsNumber })}
              />
            </label>
            <div className={controlLabelClassName}>
              {t("Gyro")}
              <button
                type="button"
                className={segmentedButtonClassName}
                aria-pressed={gyroEnabled}
                onClick={() => {
                  if (gyroEnabled) {
                    setGyroEnabled(false);
                    return;
                  }
                  if (!window.isSecureContext) {
                    setGyroStatus("Gyro requires HTTPS");
                    return;
                  }
                  void gyro.current?.requestPermission().then((granted) => {
                    setGyroEnabled(granted);
                    setGyroStatus(
                      granted
                        ? "Permission granted; move your device"
                        : "Sensor unavailable or permission denied",
                    );
                  });
                }}
              >
                {gyroEnabled ? t("Disable gyro") : t("Enable gyro")}
              </button>
            </div>
            <div className={controlLabelClassName}>
              {t("Status")}
              <span
                role="status"
                className="flex min-h-9 items-center text-sm tracking-normal text-[#e7f2f5] normal-case"
              >
                {t(gyroStatus)}
              </span>
            </div>
          </>
        ) : null}
      </div>
      <p role="status" className="px-6 text-sm">
        {t(status ?? inputHint)}
      </p>
      <PanoViewer
        ref={viewer.ref}
        aria-label={t("View controls viewer")}
        controls={userInput}
        contextMenu={userInput.mouse}
        navigation={{
          speed: navigationPreset.speed,
          ...("acceleration" in navigationPreset
            ? { acceleration: navigationPreset.acceleration }
            : {}),
          ...("deceleration" in navigationPreset
            ? { deceleration: navigationPreset.deceleration }
            : {}),
          ...("maxDuration" in navigationPreset
            ? { maxDuration: navigationPreset.maxDuration }
            : {}),
          flyOut,
        }}
        style={{ height: playgroundViewerHeight }}
      >
        <Tile {...cubeTileProps()} />
        <GraphicHotspot
          id="target"
          ariaLabel={t("Navigation target")}
          position={{ yaw: -62, pitch: 4 }}
          width={8}
          height={8}
          graphic={{ kind: "circle", fill: "#df6b42" }}
          tooltip={t("Navigation target")}
        />
        <AutoRotate
          enabled={autoRotate}
          speed={rotateSpeed}
          acceleration={rotateAcceleration}
          startDelay={1000}
          resumeDelay={resumeDelay}
          fov={restoreFov ? undefined : false}
        />
        <Gyro
          ref={gyro}
          enabled={gyroEnabled}
          {...gyroSettings}
          onAvailable={() =>
            setGyroStatus("Sensor available; enable to request permission")
          }
          onUnavailable={() =>
            setGyroStatus("Sensor unavailable on this browser or device")
          }
          onDenied={() => {
            setGyroEnabled(false);
            setGyroStatus("Sensor permission denied");
          }}
        />
        <PanoOverlay>
          <FullscreenButton toggle={() => void viewer.toggleFullscreen()} />
        </PanoOverlay>
      </PanoViewer>
    </>
  );
}
