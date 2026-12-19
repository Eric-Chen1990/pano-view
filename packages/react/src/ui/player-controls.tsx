import { useEffect, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import {
  playerDeviceForSize, resolvePlayerAppearance, useGuidedTourController, usePanoModal, usePanoOverlay, usePanoUiTranslation,
  type GyroHandle, type PanoPlayerDevice, type PanoPlayerSettings, type PlayerAppearance,
  type PlayerButton, type UsePanoViewerResult,
} from "../index";
import { sceneNavigationDisabled } from "./player-session";

export function usePlayerAppearance(settings: PanoPlayerSettings | undefined, device?: PanoPlayerDevice): PlayerAppearance {
  const { size } = usePanoOverlay();
  const current = device ?? playerDeviceForSize(size.width, size.height);
  return resolvePlayerAppearance(settings, current);
}

export function playerThemeStyle(appearance: PlayerAppearance): CSSProperties {
  const style: CSSProperties & Record<`--pano-${string}`, string> = {};
  if (appearance.font) style.fontFamily = appearance.font === "system" ? "system-ui, sans-serif" : appearance.font;
  if (appearance.panelColor || appearance.panelOpacity !== undefined) {
    const color = appearance.panelColor ?? "#18202a";
    const background = `color-mix(in srgb, ${color} ${(appearance.panelOpacity ?? 1) * 100}%, transparent)`;
    style["--pano-player-panel"] = background;
    style["--pano-dialog-background"] = background;
    style["--pano-tour-background"] = background;
  }
  if (appearance.panelRadius !== undefined) {
    style["--pano-player-panel-radius"] = `${appearance.panelRadius}px`;
    style["--pano-dialog-radius"] = `${appearance.panelRadius}px`;
    style["--pano-tour-radius"] = `${appearance.panelRadius}px`;
  }
  if (appearance.panelBlur !== undefined) style["--pano-player-blur"] = `blur(${appearance.panelBlur}px)`;
  if (appearance.panelShadow !== undefined) style["--pano-player-shadow"] = appearance.panelShadow ? "0 8px 28px #0006" : "none";
  return style;
}

const DEFAULT_BUTTONS = ["zoomOut", "zoomIn", "reset", "fullscreen"] as const;
const BUTTON_LABELS: Record<PlayerButton, string> = {
  previous: "Previous scene", next: "Next scene", zoomOut: "Zoom out", zoomIn: "Zoom in",
  left: "Look left", right: "Look right", up: "Look up", down: "Look down",
  reset: "Reset view", rotate: "Auto rotate", audio: "Background audio", gyro: "Gyroscope", vr: "VR", fullscreen: "Fullscreen",
};
const BUTTON_GROUP: Record<PlayerButton, "navigation" | "viewing" | "audio"> = {
  previous: "navigation", next: "navigation", reset: "navigation", zoomIn: "navigation", zoomOut: "navigation",
  left: "navigation", right: "navigation", up: "navigation", down: "navigation",
  fullscreen: "viewing", rotate: "viewing", gyro: "viewing", vr: "viewing",
  audio: "audio",
};

export function PlayerToolbar({ appearance, settings, viewer, gyro, gyroAvailable, gyroEnabled, onGyro, rotating, onRotate, audio, sceneId, sceneIds, onScene, sample }: {
  appearance: PlayerAppearance;
  settings?: PanoPlayerSettings;
  viewer: UsePanoViewerResult;
  gyro: RefObject<GyroHandle | null>;
  gyroAvailable: boolean;
  gyroEnabled: boolean;
  onGyro: (enabled: boolean) => void;
  rotating: boolean;
  onRotate: () => void;
  audio?: string;
  sceneId: string;
  sceneIds: readonly string[];
  onScene: (id: string) => void;
  sample?: boolean;
}) {
  const t = usePanoUiTranslation();
  const tour = useGuidedTourController();
  const [notice, setNotice] = useState("");
  const [inactive, setInactive] = useState(false);
  const vr = useSyncExternalStore(viewer.subscribeVR, viewer.isVRAvailable, viewer.isVRAvailable);
  const audioPlaying = useSyncExternalStore(viewer.subscribeBackgroundAudio,
    () => viewer.getBackgroundAudio()?.getSnapshot().playing ?? false, () => false);
  const { isFullscreen, portalContainer } = usePanoOverlay();
  const autoHide = sample ? 0 : appearance.toolbarAutoHideMs ?? 0;
  useEffect(() => {
    const root = portalContainer?.closest("[data-pano-viewer]");
    if (!autoHide || !root) return;
    let timer: ReturnType<typeof setTimeout>;
    const show = () => {
      setInactive(false);
      clearTimeout(timer);
      timer = setTimeout(() => setInactive(true), autoHide);
    };
    show();
    root.addEventListener("pointermove", show, { passive: true });
    root.addEventListener("pointerdown", show, { passive: true });
    return () => {
      clearTimeout(timer);
      root.removeEventListener("pointermove", show);
      root.removeEventListener("pointerdown", show);
    };
  }, [autoHide, portalContainer]);
  if (!appearance.toolbar && !appearance.buttons) return null;
  if (appearance.toolbar === false) return null;
  const supported = (button: PlayerButton) => {
    if (appearance[`${BUTTON_GROUP[button]}Controls`] === false) return false;
    if (sample) return true;
    if (button === "gyro") return Boolean(settings?.gyro && gyroAvailable);
    if (button === "vr") return Boolean(settings?.vr && vr);
    if (button === "audio") return Boolean(audio);
    if (button === "previous" || button === "next") return sceneIds.length > 1;
    return true;
  };
  const buttons = (appearance.buttons ?? DEFAULT_BUTTONS).filter(supported);
  if (!buttons.length) return null;
  const sceneIndex = sceneIds.indexOf(sceneId);
  const nextScene = (delta: number) => {
    const next = sceneIndex + delta;
    const id = sceneIds[settings?.loopNavigation ? (next + sceneIds.length) % sceneIds.length : next];
    if (id) onScene(id);
  };
  async function execute(button: PlayerButton) {
    setNotice("");
    if (BUTTON_GROUP[button] === "navigation" || button === "gyro" || button === "vr") tour.pause();
    try {
      switch (button) {
        case "previous": nextScene(-1); break;
        case "next": nextScene(1); break;
        case "zoomIn": await viewer.zoomTo(viewer.getView().fov - (settings?.zoomStep ?? 12)); break;
        case "zoomOut": await viewer.zoomTo(viewer.getView().fov + (settings?.zoomStep ?? 12)); break;
        case "reset": viewer.reset(); break;
        case "left": case "right": case "up": case "down": {
          const { yaw, pitch } = viewer.getView();
          const delta = settings?.directionStep ?? 20;
          await viewer.moveTo({
            yaw: yaw + (button === "left" ? -delta : button === "right" ? delta : 0),
            pitch: Math.min(90, Math.max(-90, pitch + (button === "down" ? -delta : button === "up" ? delta : 0))),
          });
          break;
        }
        case "rotate": onRotate(); break;
        case "audio":
          if (audioPlaying) viewer.pauseBackgroundAudio();
          else { await viewer.activateMedia(); await viewer.playBackgroundAudio(); }
          break;
        case "gyro":
          if (gyroEnabled) onGyro(false);
          else if (await gyro.current?.requestPermission()) onGyro(true);
          else setNotice(t("Gyroscope permission unavailable"));
          break;
        case "vr":
          if (!await viewer.toggleVR() && !viewer.isVREnabled()) setNotice(t("VR unavailable"));
          break;
        case "fullscreen": await viewer.toggleFullscreen(); break;
      }
    } catch {
      setNotice(t("Could not use this control"));
    }
  }
  const pressed = (button: PlayerButton) => button === "rotate" ? rotating : button === "gyro" ? gyroEnabled
    : button === "audio" ? audioPlaying : button === "fullscreen" ? isFullscreen : undefined;
  const style: CSSProperties & Record<`--pano-toolbar-${string}`, string> = {
    "--pano-toolbar-button-size": `${appearance.buttonSize ?? 40}px`,
    "--pano-toolbar-gap": `${appearance.buttonGap ?? 6}px`,
    "--pano-toolbar-radius": `${appearance.toolbarRadius ?? 8}px`,
    ...(appearance.toolbarBackground ? { "--pano-toolbar-background": appearance.toolbarBackground } : {}),
  };
  return (
    <div className="pano-player-toolbar-wrap" data-edge={appearance.toolbarEdge ?? "right"}
      data-inactive={autoHide > 0 && inactive && !notice ? "" : undefined} style={style}>
      <div className="pano-player-toolbar" role="group" aria-label={t("Toolbar")}>
        {buttons.map((button, buttonIndex) => <button type="button" key={button} aria-pressed={pressed(button)}
          data-group-start={appearance.groupToolbar && buttonIndex > 0 && BUTTON_GROUP[buttons[buttonIndex - 1]!] !== BUTTON_GROUP[button] ? "" : undefined}
          disabled={(button === "previous" || button === "next") && sceneNavigationDisabled(button, sceneIndex, sceneIds.length, settings?.loopNavigation)}
          onClick={() => void execute(button)}>{t(BUTTON_LABELS[button])}</button>)}
      </div>
      {notice ? <p role="status" className="pano-player-control-notice">{notice}</p> : null}
    </div>
  );
}

export function PlayerBrand({ settings, appearance }: { settings: PanoPlayerSettings; appearance: PlayerAppearance }) {
  if (appearance.brandVisible === false || !settings.logo && !settings.brandTitle && !settings.brandSubtitle && !settings.copyright) return null;
  const contents = <>
    {settings.logo ? <img src={settings.logo} width={appearance.logoWidth ?? 112} alt={settings.brandTitle ?? ""} /> : null}
    {settings.brandTitle ? <strong>{settings.brandTitle}</strong> : null}
    {settings.brandSubtitle ? <span>{settings.brandSubtitle}</span> : null}
    {settings.copyright ? <small>{settings.copyright}</small> : null}
  </>;
  const href = /^https?:\/\//i.test(settings.brandUrl ?? "") ? settings.brandUrl : undefined;
  return <div className="pano-player-brand" data-anchor={appearance.brandAnchor ?? "top-left"}>
    {href ? <a href={href} target="_blank" rel="noopener noreferrer">{contents}</a> : contents}
  </div>;
}

export function PlayerIntro({ title, settings, appearance, onStart, sample }: {
  title?: string;
  settings: PanoPlayerSettings;
  appearance: PlayerAppearance;
  onStart: () => void;
  sample?: boolean;
}) {
  const t = usePanoUiTranslation();
  usePanoModal(!sample);
  return (
    <div className="pano-player-intro" data-position={appearance.introPosition}>
      {settings.cover ? <img className="pano-player-cover" src={settings.cover} alt="" style={{ opacity: appearance.coverOpacity }} /> : null}
      <div className="pano-player-intro-content">
        <h2>{settings.introTitle ?? title ?? t("Panorama tour")}</h2>
        <button type="button" onClick={onStart}>{settings.introButton ?? t("Start tour")}</button>
      </div>
    </div>
  );
}
