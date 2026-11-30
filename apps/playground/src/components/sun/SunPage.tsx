import { PlaygroundVRViewer } from "../webvr/PlaygroundVRViewer";
import { usePlaygroundLanguage } from "../../i18n/language";
import {
  PanoSun, Scenes, WebVR, usePanoViewer,
  type HotspotPosition,
} from "@ericchen1990/pano-view";
import { useState, useSyncExternalStore } from "react";
import { cubeTileJsx, cubeTileProps } from "../../constants";
import { cn } from "../../cn";
import {
  controlLabelClassName,
  pageControlsClassName,
  pageSectionClassName,
  playgroundViewerHeight,
  segmentedButtonActiveClassName,
  segmentedButtonClassName,
  shellClassName,
  viewerChromeButtonClassName,
} from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { PageHeading } from "../PageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";
import { SunControls, type SunSettings } from "./SunControls";
import { SunGuide } from "./SunGuide";

const DEFAULT_APPEARANCE = {
  lightStyle: "classic", flareStyle: "modern", flareScale: 1,
} as const;

const SCENARIOS = {
  add: {
    label: "Add sun",
    panorama: cubeTileProps(1),
    initialView: { yaw: 120, pitch: 35, fov: 65 },
    settings: {
      ...DEFAULT_APPEARANCE,
      position: { yaw: 140, pitch: 55 },
      angularSize: 0.55, glowAngularSize: 22, raysAngularSize: 14,
      intensity: 1, disc: 1, glow: 0.55, rays: 0.18, flare: 0.22,
    },
  },
  enhance: {
    label: "Enhance existing sun",
    panorama: cubeTileProps(4),
    initialView: { yaw: -100, pitch: 44, fov: 65 },
    settings: {
      ...DEFAULT_APPEARANCE,
      position: { yaw: -81, pitch: 63 },
      angularSize: 1.2, glowAngularSize: 26, raysAngularSize: 16,
      intensity: 1, disc: 0, glow: 0.3, rays: 0.12, flare: 0.14,
    },
  },
} satisfies Record<string, {
  label: string;
  panorama: ReturnType<typeof cubeTileProps>;
  initialView: { yaw: number; pitch: number; fov: number };
  settings: SunSettings;
}>;
type Scenario = keyof typeof SCENARIOS;
type SunEdit = {
  settings: SunSettings;
  placing: boolean;
  original: boolean;
};

const SUN_SCENES = Object.entries(SCENARIOS).map(([id, { panorama }]) => ({
  id,
  type: "tile" as const,
  ...panorama,
}));

function SunExample({ scenario }: { scenario: Scenario }) {
  const { t } = usePlaygroundLanguage();
  const [displayedScenario, setDisplayedScenario] = useState(scenario);
  const { label, panorama, initialView, settings: defaults } = SCENARIOS[displayedScenario];
  const [settings, setSettings] = useState<SunSettings>(defaults);
  const [enabled, setEnabled] = useState(true);
  const [edit, setEdit] = useState<SunEdit | null>(null);
  const viewer = usePanoViewer();
  const vr = useSyncExternalStore(viewer.subscribeVR, viewer.getVRState, viewer.getVRState);
  const draft = vr.enabled ? null : edit;
  const currentSettings = draft?.settings ?? settings;
  const { position, ...layers } = currentSettings;
  const placing = draft?.placing === true;

  function updateSettings(patch: Partial<SunSettings>) {
    setEdit((current) => current && { ...current, settings: { ...current.settings, ...patch } });
  }

  function moveSun(position: HotspotPosition) {
    updateSettings({ position });
  }

  function renderEditActions(draft: SunEdit) {
    return (
      <div className="flex flex-wrap items-center gap-2 [&>button]:focus-visible:outline-2 [&>button]:focus-visible:outline-[#75cbd3]"
        role="group" aria-label={t("Sun editing controls")}>
        <button type="button" className={segmentedButtonClassName} aria-pressed={draft.original}
          onClick={() => setEdit((current) => current && { ...current, original: !current.original, placing: false })}>
          {t("Show original")}
        </button>
        <button type="button" className={segmentedButtonClassName} onClick={() => setEdit(null)}>{t("Cancel")}</button>
        <button type="button" className={cn(segmentedButtonClassName, segmentedButtonActiveClassName)}
          onClick={() => {
            setSettings(draft.settings);
            setEdit(null);
          }}>{t("Done")}</button>
      </div>
    );
  }

  function renderControls(draft: SunEdit, className?: string) {
    return (
      <SunControls settings={draft.settings} placing={draft.placing} onChange={updateSettings}
        onTogglePlacement={() => setEdit((current) => current && { ...current, placing: !current.placing, original: false })}
        onFocusSun={() => void viewer.moveTo(draft.settings.position)} className={className} />
    );
  }

  const layerProps = Object.entries(layers)
    .map(([name, value]) => `        ${name}={${JSON.stringify(value)}}`)
    .join("\n");
  const code = `import { PanoSun, PanoViewer, Tile } from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

export function PanoramaSun() {
  return (
    <PanoViewer style={{ height: ${JSON.stringify(playgroundViewerHeight)} }} initialView={${JSON.stringify(initialView)}}>
      ${cubeTileJsx(panorama)}
      <PanoSun
        position={{ yaw: ${Number(position.yaw.toFixed(4))}, pitch: ${Number(position.pitch.toFixed(4))} }}
${layerProps}${enabled ? "" : "\n        enabled={false}"}
      />
    </PanoViewer>
  );
}`;

  return (
    <>
      <section className={pageControlsClassName} aria-labelledby="sun-controls-heading">
        <div className="grid gap-1.5">
          <h2 id="sun-controls-heading" className={cn(controlLabelClassName, "m-0 font-normal")}>
            {t("Sunlight controls")}
          </h2>
          {draft ? renderEditActions(draft) : (
            <div className="flex flex-wrap gap-2 [&>button]:focus-visible:outline-2 [&>button]:focus-visible:outline-[#75cbd3]">
              <button className={segmentedButtonClassName} type="button" aria-pressed={enabled}
                onClick={() => setEnabled((value) => !value)}>{t("Sun effect")}</button>
              {!vr.enabled && (
                <button className={segmentedButtonClassName} type="button"
                  onClick={() => setEdit({ settings, placing: false, original: false })}>{t("Edit sun")}</button>
              )}
            </div>
          )}
        </div>
      </section>
      <PlaygroundVRViewer
        viewer={viewer} vrMenuEnabled={!draft} aria-label={t(label)} initialView={initialView} minFov={5}
        onPanoramaClick={placing ? (event) => {
          if (event.button === 0) moveSun(event.position);
        } : undefined}
        renderOverlay={({ isFullscreen, size }) => draft ? isFullscreen && (
          <div className={cn(
            "pointer-events-auto absolute grid gap-4 overflow-y-auto overscroll-contain rounded-lg border border-line bg-[#081619]/95 p-3",
            size.width >= 768 ? "right-3 top-3 w-76" : "inset-x-2 bottom-2",
          )} style={{ maxHeight: size.width >= 768 ? Math.max(0, size.height - 24) : size.height * 0.45 }}>
            {renderEditActions(draft)}
            {renderControls(draft)}
          </div>
        ) : vr.available && !vr.enabled && (
          <button type="button"
            className={cn(viewerChromeButtonClassName, "pointer-events-auto absolute right-3 bottom-3 focus-visible:outline-2 focus-visible:outline-[#75cbd3]")}
            onClick={() => void viewer.enterVR()}>{t("Enter VR")}</button>
        )}
        style={{ height: playgroundViewerHeight }}
      >
        <WebVR />
        <Scenes
          scenes={SUN_SCENES}
          activeSceneId={scenario}
          transition="none"
          onSceneReady={(id) => {
            if (id !== scenario || id === displayedScenario) return;
            const next = SCENARIOS[scenario];
            viewer.setView(next.initialView, { immediate: true });
            setDisplayedScenario(scenario);
            setSettings(next.settings);
            setEnabled(true);
            setEdit(null);
          }}
        />
        <PanoSun {...currentSettings} enabled={draft ? !placing && !draft.original : enabled} />
        {draft && !draft.original && (
          <SunGuide position={position} angularSize={layers.angularSize} showOutline={placing} onMove={moveSun} />
        )}
      </PlaygroundVRViewer>
      {draft && renderControls(draft, "border-b border-line p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_20rem]")}
      <ExampleCode
        react={{
          code: code,
          label: "PanoSun",
          blurb: t("Copy the current sun settings and styles."),
        }}
      />
    </>
  );
}

export function SunPage() {
  const { t } = usePlaygroundLanguage();
  const [scenario, setScenario] = useState<Scenario>("add");
  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section aria-labelledby="sun-heading" className={cn(pageSectionClassName, "mt-8")}>
        <PageHeading
          id="sun-heading"
          eyebrow={t("Scenes")}
          title={t("Panorama sunlight")}
          description={t("Add sunlight to a 360° panorama or enhance an existing sun with adjustable glow, rays, and lens flare.")}
        />
        <div className={pageControlsClassName}>
          <div className={controlLabelClassName}>{t("Sun examples")}<div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label={t("Sun examples")}
            >
              {(["add", "enhance"] as const).map((option) => (
                <button key={option} className={segmentedButtonClassName} type="button"
                  aria-pressed={scenario === option} onClick={() => setScenario(option)}>
                  {t(SCENARIOS[option].label)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <SunExample scenario={scenario} />
      </section>
      <SiteFooter label="@ericchen1990/pano-view · Panorama sunlight" />
    </main>
  );
}
