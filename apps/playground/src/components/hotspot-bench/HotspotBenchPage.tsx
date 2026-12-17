import { usePlaygroundLanguage } from "../../i18n/language";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { pageSectionClassName, shellClassName } from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";
import { buildHotspotBenchSnippet } from "./build-hotspot-snippet";
import { CanvasPanel } from "./CanvasPanel";
import { Inspector } from "./Inspector";
import { useHotspotBenchStore } from "./store";
import { ToolRail } from "./ToolRail";
import { useHotspotBenchKeyboard } from "./use-hotspot-bench-keyboard";
import "./layout.css";

export function HotspotBenchPage() {
  const { t } = usePlaygroundLanguage();
  useHotspotBenchKeyboard();
  const { selectedId, hotspots, polygons, polylines } = useHotspotBenchStore(
    useShallow((state) => ({
      selectedId: state.selectedId,
      hotspots: state.hotspots,
      polygons: state.polygons,
      polylines: state.polylines,
    })),
  );
  const snippet = useMemo(
    () =>
      buildHotspotBenchSnippet({
        selectedId,
        hotspots,
        polygons,
        polylines,
      }),
    [hotspots, polygons, polylines, selectedId],
  );

  return (
    <main className={shellClassName}>
      <SiteHeader />

      <section
        aria-labelledby="page-title"
        className={`${pageSectionClassName} hotspot-workspace-section mt-8`}
      >
        <ExamplePageHeading
          id="page-title"
          title={t("Place hotspots on the panorama")}
          description={
            <>
              <span className="hotspot-compact">{t("Try a preset or add a hotspot to the panorama.")}</span>
              <span className="hotspot-desktop">{t("Choose a ready-made preset for any of the nine hotspot types, then place media, draw regions or paths and edit their properties. Preset selection preserves your edits.")}</span>
            </>
          }
        />

        <section
          id="workspace"
          aria-label={t("Hotspot authoring workspace")}
          className="hotspot-workspace grid grid-cols-[132px_minmax(0,1fr)_340px] bg-canvas/80 max-[1180px]:grid-cols-[132px_minmax(0,1fr)]"
        >
          <ToolRail />
          <CanvasPanel />
          <Inspector />
        </section>
      </section>

      <ExampleCode
        react={snippet}
        json={{ format: "project", files: [{
          label: `${snippet.label} definition`,
          blurb: `${snippet.blurb} Add the object to the scene’s hotspots array in project.json.`,
          value: snippet.value,
        }] }}
      />

      <SiteFooter label="@ericchen1990/pano-view · point, polygon + polyline hotspots" />
    </main>
  );
}
