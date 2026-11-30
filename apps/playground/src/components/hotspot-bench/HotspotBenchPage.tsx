import { usePlaygroundLanguage } from "../../i18n/language";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { sectionHeadingTitleClassName, shellClassName } from "../../ui";
import { ExampleCode } from "../ExampleCode";
import { ExampleCategory } from "../ExamplePageHeading";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";
import { buildHotspotBenchSnippet } from "./build-hotspot-snippet";
import { CanvasPanel } from "./CanvasPanel";
import { Inspector } from "./Inspector";
import { useHotspotBenchStore } from "./store";
import { ToolRail } from "./ToolRail";
import { useHotspotBenchKeyboard } from "./use-hotspot-bench-keyboard";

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
        className="grid items-end gap-[clamp(24px,5vw,64px)] py-[clamp(28px,4vw,48px)] pr-0 pb-[31px] grid-cols-[minmax(0,1.2fr)_minmax(300px,0.64fr)] max-[760px]:grid-cols-1 max-[760px]:gap-[22px] max-[760px]:py-7 max-[760px]:pb-[27px]"
      >
        <div>
          <ExampleCategory />
          <h1
            className={`${sectionHeadingTitleClassName} mt-2`}
            id="page-title"
          >{t("Place hotspots")}<br />{t("on the panorama")}</h1>
        </div>
        <p className="m-0 max-w-[36rem] text-[0.95rem] leading-7 text-[#9ab1b7]">{t("Choose a ready-made preset for any of the nine hotspot types, then place media, draw regions or paths and edit their properties. Preset selection preserves your edits.")}</p>
      </section>

      <section
        id="workspace"
        aria-label={t("Hotspot authoring workspace")}
        className="grid grid-cols-[132px_minmax(0,1fr)_340px] border border-[#244047] bg-[#071316]/80 max-[1180px]:grid-cols-[132px_minmax(0,1fr)] max-[760px]:block"
      >
        <ToolRail />
        <CanvasPanel />
        <Inspector />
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
