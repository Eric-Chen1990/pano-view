import { demoContent } from "../../public-content";
import { usePlaygroundLanguage } from "../../i18n/language";
import { GEO_MAP_SOURCES, OPEN_STREET_MAP } from "../geo-map/geo-map-example";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { PanoEditor } from "@ericchen1990/pano-editor";
import {
  PanoDataError,
  parsePanoProject,
  type PanoProjectDefinition,
} from "@ericchen1990/pano-view/data";
import "@ericchen1990/pano-editor/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";
import { ExampleCode } from "../ExampleCode";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";
import { pageSectionClassName, shellClassName } from "../../ui";
import { ExamplePageHeading } from "../ExamplePageHeading";
import { playgroundRenderMode } from "../../viewer-mode";

const sampleProjectUrl = "/fixtures/projects/editor/v4/project.json";

/** Short-viewport friendly height for the tour editor demo only. */
const editorWorkspaceHeight = "clamp(420px, 85dvh, 900px)";

function buildEditorSnippet(locale: "en" | "zh-CN"): string {
  return `import { useEffect, useState } from "react";
import { PanoEditor } from "@ericchen1990/pano-editor";
import {
  parsePanoProject,
  type PanoProjectDefinition,
} from "@ericchen1990/pano-view/data";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-editor/styles.css";
import "@ericchen1990/pano-view/ui/styles.css";

const projectUrl = ${JSON.stringify(sampleProjectUrl)};

export function TourEditor() {
  const [project, setProject] = useState<PanoProjectDefinition>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(projectUrl, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load project.json");
        return response.json();
      })
      .then((value: unknown) => {
        if (!controller.signal.aborted) setProject(parsePanoProject(value));
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!project) return <p role="status">Loading tour…</p>;

  return (
    <PanoEditor
      defaultValue={project}
      geoMapSources={[${JSON.stringify(OPEN_STREET_MAP)}]}
      baseUrl={new URL(".", new URL(projectUrl, window.location.href)).href}
      draftKey="tour-editor"
      locale="${locale}"
      style={{ height: "${editorWorkspaceHeight}" }}
    />
  );
}`;
}

export function EditorPage() {
  const { locale, t } = usePlaygroundLanguage();
  const [project, setProject] = useState<PanoProjectDefinition>();
  const [editedProject, setEditedProject] = useState<PanoProjectDefinition>();
  const [error, setError] = useState<string>();
  const [settled, setSettled] = useState(false);
  const snippet = useMemo(() => buildEditorSnippet(locale), [locale]);
  const exampleProject = useDeferredValue(editedProject ?? project);
  useEffect(() => {
    const controller = new AbortController();
    fetch(sampleProjectUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((value) => {
        if (controller.signal.aborted) return;
        setProject(parsePanoProject(value));
        setSettled(true);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setSettled(true);
        setError(
          cause instanceof PanoDataError
            ? `${cause.code}: ${cause.message}`
            : cause instanceof Error
              ? cause.message
              : String(cause),
        );
      });
    return () => controller.abort();
  }, []);
  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section className={`${pageSectionClassName} mt-8`} aria-labelledby="editor-title">
        <ExamplePageHeading
          id="editor-title"
          title={t(demoContent["/editor"].title)}
          description={t(demoContent["/editor"].description)}
        />
      </section>
      <div className="mt-4">
        <p className="mb-4 text-sm text-muted-2">
          {locale === "en"
            ? "On a phone, use the bottom bar for scenes, popups, map, and properties. Choose Add hotspot, then pick a media file when prompted—or on desktop, drop an image, video, or audio onto the panorama. Select an image or video hotspot to drag its corners or rotate it."
            : "手机上用底部栏切换场景、弹窗、地图和属性。点击“添加热点”后按提示选择媒体；桌面也可将图片、视频或音频拖到全景上放置。选中图片或视频热点后，可以拖动四角或旋转。"}
        </p>
        {error ? (
          <p role="alert" className="mb-4 text-sm text-muted-2">
            {t("Could not load the sample project.")} {t(error)}
          </p>
        ) : null}
        {settled ? (
          <PanoEditor
            defaultValue={project ?? { schemaVersion: 1, scenes: [] }}
            onChange={setEditedProject}
            draftKey="playground:/editor"
            geoMapSources={GEO_MAP_SOURCES}
            baseUrl={new URL(".", new URL(sampleProjectUrl, window.location.href)).href}
            locale={locale}
            renderer={playgroundRenderMode().renderer}
            style={{ height: editorWorkspaceHeight }}
          />
        ) : (
          <p role="status" className="m-0 text-sm text-muted-2">
            {locale === "en" ? "Loading sample…" : "正在加载示例…"}
          </p>
        )}
        <p className="mt-4 text-xs leading-6 text-muted-2">
          {locale === "en"
            ? "The sample is ready to edit. To add your own converted panorama, choose Add scene and open its folder, including viewer.json, previews and tiles. Files are read locally; nothing is uploaded. Export a project package or a static site before leaving. A static site ZIP includes a built-in player you can upload to any HTTP(S) host; project packages still need your own player. Export JSON for configuration only. Unzip a package before reopening its directory. Edits are kept in a local draft; refresh can restore the project and loose media, then relink the panorama folders."
            : "示例已准备好，可直接编辑。添加自己的切片场景时，点击“添加场景”并选择包含 viewer.json、预览图和瓦片的文件夹。文件仅在本机读取，不会上传。离开前请导出项目包或静态网站。静态网站 ZIP 含内置播放器，可上传到任意 HTTP(S) 主机；项目包仍需自备播放器。也可仅导出配置 JSON。重新打开项目包前请先解压，再选择其目录。编辑会写入本地草稿；刷新后可恢复项目和散落媒体，再重新关联全景目录。"}
        </p>
        <a
          className="mt-2 inline-block text-xs text-accent underline"
          href="/fixtures/editor-demo-v4.zip"
          download
        >
          {locale === "en"
            ? "Download sample files (.zip) · unzip, then open the folder or drag it into Add scene"
            : "下载示例文件（.zip）· 解压后打开目录，或拖入“添加场景”"}
        </a>
        <div className="mt-6">
          <ExampleCode
            json={{ format: "project", files: [{
              label: "project.json",
              blurb: t("This is the current editor document. Parse it with parsePanoProject and use the sample project directory as the base URL for relative assets."),
              ...(exampleProject ? { value: exampleProject } : { url: sampleProjectUrl }),
            }] }}
            react={{
              blurb: t("Embed PanoEditor with a parsed project document and a base URL for panorama and hotspot assets. locale switches the built-in UI strings. draftKey keeps a local recovery draft for an uncontrolled editor."),
              code: snippet,
              label: "PanoEditor",
            }}
          />
        </div>
      </div>
      <SiteFooter label={`@ericchen1990/pano-view · ${t("Tour editor")}`} />
    </main>
  );
}
