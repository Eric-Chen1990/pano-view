import { AI_DOC_PATHS } from "../links";
import { chineseHome } from "../public-content";
import { guidePages } from "./content";
import { installViewer, installViewerPeers } from "./examples";

function GuideCode({ code, kind, locale }: { code: string; kind: string; locale: "en" | "zh-CN" }) {
  return (
    <div className="my-4 min-w-0 border border-line bg-canvas-2" data-guide-code>
      <div className="flex items-center justify-between border-b border-line px-4 py-2 font-mono text-xs">
        <span>{kind}</span>
        <button className="px-2 py-1 text-accent" type="button" data-copy-code hidden>
          {locale === "en" ? "Copy" : "复制"}
        </button>
      </div>
      <pre className="m-0 overflow-x-auto p-4 text-sm leading-6" tabIndex={0}><code data-language={kind}>{code}</code></pre>
    </div>
  );
}

export function GuidePage({ path, version }: { path: string; version: string }) {
  const guide = guidePages[path];
  const en = guide.locale === "en";
  const home = en ? "/" : chineseHome;
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pt-6 pb-16 sm:px-8">
      <nav aria-label={en ? "Site navigation" : "站点导航"} className="flex items-center justify-between gap-4 border-b border-line pb-4">
        <a href={home} className="font-semibold text-ink-strong no-underline">Pano View</a>
        {guide.alternate && (
          <a href={guide.alternate} hrefLang={en ? "zh-CN" : "en"} lang={en ? "zh-CN" : "en"} className="text-sm text-accent underline">
            {en ? "简体中文" : "English"}
          </a>
        )}
      </nav>
      <article>
        <header className="py-8 sm:py-12">
          <h1 className="m-0 text-3xl leading-tight font-extrabold text-ink-strong sm:text-5xl">{guide.title}</h1>
          <p className="mt-5 text-base leading-7 text-muted-2 sm:text-lg">{guide.description}</p>
          <div className="mt-5 flex flex-wrap gap-4">
            <a href={guide.demo} data-demo-link className="inline-flex min-h-11 items-center bg-brand px-4 font-semibold text-white no-underline">{en ? "Open the live example" : "打开在线示例"}</a>
            {guide.relatedDemo && <a href={guide.relatedDemo} data-demo-link className="inline-flex min-h-11 items-center border border-line-3 px-4">{en ? "Try the tour editor" : "试用导览编辑器"}</a>}
          </div>
        </header>
        <section id="install" className="border-t border-line pt-6">
          <h2 className="text-2xl font-bold">{en ? "Install the React SDK" : "安装 React SDK"}</h2>
          <p className="leading-7">{en ? "Examples checked with:" : "示例验证版本："} <a href={`https://www.npmjs.com/package/@ericchen1990/pano-view/v/${version}`} className="text-accent"><code>@ericchen1990/pano-view@{version}</code></a></p>
          <GuideCode code={installViewer} kind="bash" locale={guide.locale} />
          <p className="leading-7">{en ? "For an existing React app, install these peers only if they are missing. Check compatibility in the package reference." : "在现有 React 应用中，仅补装缺失的依赖。兼容版本见包文档。"}</p>
          <GuideCode code={installViewerPeers} kind="bash" locale={guide.locale} />
        </section>
        {guide.sections.map(({ heading, body, example }) => (
          <section key={heading} className="border-t border-line py-5">
            <h2 className="text-2xl font-bold">{heading}</h2>
            <p className="leading-7 break-words">{body}</p>
            {example && <GuideCode code={example.code} kind={example.language} locale={guide.locale} />}
          </section>
        ))}
      </article>
      <footer className="flex flex-wrap gap-5 border-t border-line pt-6 text-sm text-accent">
        <a href={guide.reference} data-reference-link>{en ? "Read the SDK reference" : "查看 SDK 参考文档"}</a>
        <a href={`${home}#guides`}>{en ? "Browse integration guides" : "浏览接入指南"}</a>
        <a href={AI_DOC_PATHS[guide.locale]}>{en ? "AI documentation" : "AI 文档"}</a>
      </footer>
    </main>
  );
}
