import { usePanoUiTranslation } from "../ui-translation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  isMobileVRWaitingForLandscape,
  subscribeWebVRHost,
  type WebVRHost,
} from "./host";
import { DEFAULT_WEBVR_CHROME_APPEARANCE } from "./appearance";
import { cycleWebVRProfileId } from "./profiles";
import type { WebVRChromeAppearance, WebVRSettings } from "./types";

import { bindSessionChromeVisibility } from "./session-chrome";

function resolveAppearance(
  value: WebVRHost["snapshot"]["chrome"],
): Required<Omit<WebVRChromeAppearance, "setupTitle" | "fontFamily">> &
  Pick<WebVRChromeAppearance, "setupTitle" | "fontFamily"> {
  return {
    ...DEFAULT_WEBVR_CHROME_APPEARANCE,
    ...(typeof value === "object" ? value : {}),
  };
}

function ChromeButton({
  appearance,
  children,
  onClick,
}: {
  appearance: ReturnType<typeof resolveAppearance>;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className="pano-webvr-button"
      onClick={onClick}
      style={{
        background: appearance.background,
        borderRadius: appearance.borderRadius,
        color: appearance.color,
        fontSize: appearance.fontSize,
        fontFamily: appearance.fontFamily,
      }}
      type="button"
    >
      {children}
    </button>
  );
}

function formatScreensizeLabel(
  settings: WebVRSettings,
  detectedScreensize: number | null,
  autoLabel: string,
): string {
  if (settings.screensize === "auto") {
    return detectedScreensize === null
      ? autoLabel
      : `${autoLabel} · ${detectedScreensize.toFixed(1)}`;
  }
  return settings.screensize.toFixed(1);
}

function SetupPanel({
  appearance,
  detectedScreensize,
  host,
  settings,
}: {
  appearance: ReturnType<typeof resolveAppearance>;
  detectedScreensize: number | null;
  host: WebVRHost;
  settings: WebVRSettings;
}) {
  const t = usePanoUiTranslation();
  const controller = host.controller;
  const { screensizeManaged, profileManaged, profileLabel, screensizeStatus, mode } = host.snapshot;
  const setScreensize = (value: number | "auto") => {
    controller?.updateSettings({ ...settings, screensize: value });
  };
  const cycleProfile = (step: -1 | 1) => {
    controller?.updateSettings({
      ...settings,
      profileId: cycleWebVRProfileId(settings.profileId, step),
    });
  };
  const panelStyle: CSSProperties = {
    background: appearance.background,
    borderRadius: appearance.borderRadius,
    color: appearance.color,
    fontSize: appearance.fontSize,
    fontFamily: appearance.fontFamily,
  };
  return (
    <div
      aria-label={t("VR setup")}
      className="pano-webvr-setup"
      role="dialog"
      style={panelStyle}
    >
      <h2 className="pano-webvr-setup-title">
        {appearance.setupTitle ?? t("VR Setup")}
      </h2>
      <label className="pano-webvr-setup-field">
        {t("Screen size (inch)")}
        <div className="pano-webvr-setup-row">
          <button
            disabled={screensizeManaged}
            aria-label={t("Decrease screen size")}
            className="pano-webvr-setup-stepper"
            onClick={() =>
              setScreensize(
                settings.screensize === "auto"
                  ? 5
                  : Math.max(3, settings.screensize - 0.1),
              )
            }
            type="button"
          >
            ‹
          </button>
          <strong className="pano-webvr-setup-value">
            {formatScreensizeLabel(settings, detectedScreensize, t("Auto"))}
          </strong>
          <button
            disabled={screensizeManaged}
            aria-label={t("Increase screen size")}
            className="pano-webvr-setup-stepper"
            onClick={() =>
              setScreensize(
                settings.screensize === "auto"
                  ? 5
                  : Math.min(20, settings.screensize + 0.1),
              )
            }
            type="button"
          >
            ›
          </button>
        </div>
      </label>
      <p role="status">
        {settings.screensize !== "auto" ? t("Manual screen size") : mode === "fake"
          ? t("Desktop preview · screen size is not automatically detected")
          : screensizeStatus === "loading" ? t("Detecting screen size…")
          : screensizeStatus === "detected" ? t("Estimated screen size · lens preset is selected separately")
          : t("Screen size unknown · set it manually if using a headset")}
      </p>
      <button className="pano-webvr-button" type="button" disabled={screensizeManaged || settings.screensize === "auto"} onClick={() => setScreensize("auto")}>
        {mode === "fake" ? t("Use uncalibrated size") : t("Auto screen size")}
      </button>
      <fieldset className="pano-webvr-setup-fieldset">
        <legend className="pano-webvr-setup-legend">{t("VR headset preset")}</legend>
        <div className="pano-webvr-setup-row">
          <button
            disabled={profileManaged}
            aria-label={t("Previous headset preset")}
            className="pano-webvr-setup-stepper"
            onClick={() => cycleProfile(-1)}
            type="button"
          >
            ‹
          </button>
          <strong className="pano-webvr-setup-value-wide">
            {profileLabel}
          </strong>
          <button
            disabled={profileManaged}
            aria-label={t("Next headset preset")}
            className="pano-webvr-setup-stepper"
            onClick={() => cycleProfile(1)}
            type="button"
          >
            ›
          </button>
        </div>
      </fieldset>
      <div className="pano-webvr-setup-row">
        <ChromeButton
          appearance={appearance}
          onClick={() => controller?.resetSettings()}
        >
          {t("Reset")}
        </ChromeButton>
        <ChromeButton
          appearance={appearance}
          onClick={() => controller?.closeSetup()}
        >
          {t("Close")}
        </ChromeButton>
      </div>
    </div>
  );
}

function SessionActions({
  appearance,
  host,
  mode,
  visible,
}: {
  appearance: ReturnType<typeof resolveAppearance>;
  host: WebVRHost;
  mode: NonNullable<WebVRHost["snapshot"]["mode"]>;
  visible: boolean;
}) {
  const t = usePanoUiTranslation();
  return (
    <div
      aria-hidden={!visible}
      className={
        visible
          ? "pano-webvr-toolbar-actions"
          : "pano-webvr-toolbar-actions pano-webvr-toolbar-actions-hidden"
      }
      inert={!visible ? true : undefined}
    >
      {mode !== "webxr" ? (
        <ChromeButton
          appearance={appearance}
          onClick={() => host.controller?.openSetup()}
        >
          {t("VR Setup")}
        </ChromeButton>
      ) : null}
      <ChromeButton
        appearance={appearance}
        onClick={() => void host.controller?.exitVR()}
      >
        {t("Exit VR")}
      </ChromeButton>
    </div>
  );
}

function RotatePhoneIcon() {
  return (
    <svg
      aria-hidden="true"
      className="pano-webvr-portrait-icon"
      fill="none"
      height="48"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 48 48"
      width="48"
    >
      <rect height="28" rx="3" width="18" x="15" y="6" />
      <path d="M10 34c-3-3-4-7-3-11" />
      <path d="M8 36l2-2 2 2" />
      <path d="M38 14c3 3 4 7 3 11" />
      <path d="M40 12l-2 2-2-2" />
    </svg>
  );
}

export function RotatePhonePrompt({ children }: { children?: ReactNode }) {
  const t = usePanoUiTranslation();
  return (
    <div className="pano-webvr-portrait-prompt">
      <RotatePhoneIcon />
      <p className="pano-webvr-portrait-text" role="status">{t("Rotate your phone to landscape")}</p>
      {children}
    </div>
  );
}

function useSessionChromeVisibility(
  active: boolean,
  keepVisible: boolean,
  viewer: Element | null,
): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (!active) { setVisible(true); return; }
    return bindSessionChromeVisibility(viewer, keepVisible, setVisible);
  }, [active, keepVisible, viewer]);

  return keepVisible || visible;
}

export function WebVRChromeBridge({ host }: { host: WebVRHost }) {
  const t = usePanoUiTranslation();
  useSyncExternalStore(
    (listener) => subscribeWebVRHost(host, listener),
    () => host.revision,
    () => host.revision,
  );
  const {
    chrome,
    detectedScreensize,
    mode,
    mobileOrientation,
    settings,
    setupOpen,
    pointerLocked,
  } = host.snapshot;
  const waitingForLandscape = isMobileVRWaitingForLandscape(host.snapshot);
  const desktopSimulation = mode === "fake" && mobileOrientation === null;
  const [viewer, setViewer] = useState<Element | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node =
      toolbarRef.current?.closest("[data-pano-viewer]") ?? null;
    setViewer(node);
  }, [mode, waitingForLandscape]);

  useEffect(() => { setHovered(false); setFocused(false); }, [mode, waitingForLandscape]);

  const sessionActive = mode !== null;
  const chromeVisible = useSessionChromeVisibility(
    sessionActive,
    setupOpen || hovered || focused || (desktopSimulation && !pointerLocked),
    viewer,
  );

  if (chrome === false || !host.controller) {
    return null;
  }
  const appearance = resolveAppearance(chrome);
  if (waitingForLandscape) {
    return (
      <RotatePhonePrompt>
        <ChromeButton appearance={appearance} onClick={() => void host.controller?.exitVR()}>
          {t("Exit VR")}
        </ChromeButton>
      </RotatePhonePrompt>
    );
  }

  if (!mode) {
    return null;
  }

  return (
    <>
      <div className="pano-webvr-toolbar" ref={toolbarRef}
        onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      >
        <SessionActions
          appearance={appearance}
          host={host}
          mode={mode}
          visible={chromeVisible}
        />
      </div>
      {desktopSimulation && chromeVisible ? (
        <p className="pano-webvr-hint" style={{ color: appearance.color }}>
          {t("Simulated VR Mode · Move the mouse to look around. Right-click to release the mouse; left-click the view to lock it again.")}
        </p>
      ) : null}
      {setupOpen ? (
        <SetupPanel
          appearance={appearance}
          detectedScreensize={detectedScreensize}
          host={host}
          settings={settings}
        />
      ) : null}
    </>
  );
}
