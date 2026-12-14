import { PlaygroundVRViewer } from "./PlaygroundVRViewer";
import { usePlaygroundLanguage } from "../../i18n/language";
import { cubeTileProps } from "../../constants";
import { useState, useSyncExternalStore } from "react";
import {
  GraphicHotspot,
  Tile,
  WebVR,
  WebVRMenu,
  WebVRMenuButton,
  WebVRMenuLabel,
  usePanoViewer,
} from "@ericchen1990/pano-view";
import { pageControlsClassName, playgroundViewerHeight, segmentedButtonClassName } from "../../ui";

export const VR_BASICS_MENU = {
  title: "Tour actions",
  marker: "Show marker",
  hide: "Hide marker",
  reset: "Reset marker count",
} as const;

export function VRBasicsExample() {
  const { t } = usePlaygroundLanguage();
  const viewer = usePanoViewer();
  const vr = useSyncExternalStore(
    viewer.subscribeVR,
    viewer.getVRState,
    viewer.getVRState,
  );
  const [showMarker, setShowMarker] = useState(true);
  const [count, setCount] = useState(0);
  return (
    <>
      <div className={pageControlsClassName}>
        <button
          type="button"
          className={segmentedButtonClassName}
          disabled={!vr.available}
          onClick={() => {
            void viewer.enterVR();
          }}
        >
          {t("Enter VR")}
        </button>
      </div>
      <PlaygroundVRViewer
        viewer={viewer}
        aria-label={t("VR basics viewer")}
        style={{ height: playgroundViewerHeight }}
      >
        <WebVR />
        <Tile {...cubeTileProps()} />
        <WebVRMenu aria-label={t(VR_BASICS_MENU.title)}>
          <WebVRMenuLabel>{t(VR_BASICS_MENU.title)}</WebVRMenuLabel>
          <WebVRMenuLabel>{t("Marker activations:") + " " + String(count)}</WebVRMenuLabel>
          <WebVRMenuButton pressed={showMarker} onClick={() => setShowMarker((visible) => !visible)}>
            {t(showMarker ? VR_BASICS_MENU.hide : VR_BASICS_MENU.marker)}
          </WebVRMenuButton>
          <WebVRMenuButton disabled={count === 0} onClick={() => setCount(0)}>
            {t(VR_BASICS_MENU.reset)}
          </WebVRMenuButton>
        </WebVRMenu>
        {showMarker && (
          <GraphicHotspot
            id="gaze-target"
            ariaLabel={t("Activate marker")}
            position={{ yaw: 0, pitch: 0 }}
            graphic={{ kind: "circle", fill: "#df6b42" }}
            width={8}
            height={8}
            tooltip={`${t("Look here until the reticle fills")} (${count})`}
            onClick={() => setCount((value) => value + 1)}
          />
        )}
      </PlaygroundVRViewer>
    </>
  );
}
