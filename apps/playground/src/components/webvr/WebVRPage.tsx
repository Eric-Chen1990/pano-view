import { usePlaygroundLanguage } from "../../i18n/language";
import { cubeTileJsx } from "../../constants";
import { playgroundViewerHeight } from "../../ui";
import { ExamplePage } from "../ExamplePage";
import { CodeSnippet } from "../CodeSnippet";
import { ExampleCode } from "../ExampleCode";
import { VRBasicsExample, VR_BASICS_MENU } from "./vr-basics-example";
import source from "./vr-basics-example.tsx?raw";

function minimalCode(menu: { title: string; marker: string; hide: string; reset: string; tooltip: string }) {
  return `import { useState } from "react";
import { PanoViewer, Tile, GraphicHotspot, WebVR, WebVRMenu, WebVRMenuLabel, WebVRMenuButton, usePanoViewer } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function VRPanorama() {
  const viewer = usePanoViewer();
  const [showMarker, setShowMarker] = useState(true);
  const [count, setCount] = useState(0);
  return <>
    <button onClick={() => void viewer.enterVR()}>Enter VR</button>
    <PanoViewer ref={viewer.ref} style={{ height: ${JSON.stringify(playgroundViewerHeight)} }}>
      <WebVR />
${cubeTileJsx()}
      <WebVRMenu aria-label={${JSON.stringify(menu.title)}}>
        <WebVRMenuLabel>{${JSON.stringify(menu.title)}}</WebVRMenuLabel>
        <WebVRMenuLabel>{\`Marker activations: \${count}\`}</WebVRMenuLabel>
        <WebVRMenuButton pressed={showMarker} onClick={() => setShowMarker(visible => !visible)}>
          {showMarker ? ${JSON.stringify(menu.hide)} : ${JSON.stringify(menu.marker)}}
        </WebVRMenuButton>
        <WebVRMenuButton disabled={count === 0} onClick={() => setCount(0)}>
          {${JSON.stringify(menu.reset)}}
        </WebVRMenuButton>
      </WebVRMenu>
      {showMarker && <GraphicHotspot id="gaze-target" ariaLabel="Activate marker" position={{ yaw: 0, pitch: 0 }} width={8} height={8} graphic={{ kind: "circle", fill: "#df6b42" }} tooltip={\`${menu.tooltip.replaceAll("`", "")} (\${count})\`} onClick={() => setCount(value => value + 1)} />}
    </PanoViewer>
  </>;
}`;
}

export function WebVRPage() {
  const { t } = usePlaygroundLanguage();
  return (
    <ExamplePage
      title={t("VR basics")}
      description={
        t("Enter VR, then look at the orange marker until the reticle fills. Supported headsets use WebXR; phones use stereoscopic gyro viewing; desktop browsers provide a simulated preview. Exit and Setup controls appear within the session.")
        + " "
        + t("Press a controller grip to open or close the menu. In gaze mode, quickly look down to open it and look up to close it.")
      }
    >
      <VRBasicsExample />
      <ExampleCode
        react={{
          label: t("VR basics: minimal setup"),
          blurb: t("WebVR supplies immersive presentation and gaze activation. The complete example adds a host Enter VR button and a marker counter in the session menu."),
          code: minimalCode({
            title: t(VR_BASICS_MENU.title),
            marker: t(VR_BASICS_MENU.marker),
            hide: t(VR_BASICS_MENU.hide),
            reset: t(VR_BASICS_MENU.reset),
            tooltip: t("Look here until the reticle fills"),
          }),
        }}
      />
      <details className="border-t border-line p-5">
        <summary>{t("Complete VR example")}</summary>
        <CodeSnippet
          label={t("VR basics: complete example")}
          blurb={t("Mount WebVR beside a source and hotspots. usePanoViewer starts the session; Exit and Setup stay inside VR.")}
          code={source}
        />
      </details>
    </ExamplePage>
  );
}
