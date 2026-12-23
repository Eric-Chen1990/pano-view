import { trackDocsCopy } from "./analytics";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { copy, localPath, navigation, otherLanguage, sections, settings,
  type ArticlePage, type Language, type PageSummary, type Section } from "./model";

const LazySearchDialog = lazy(() => import("./search").then(({ SearchDialog }) => ({ default: SearchDialog })));

export function SearchIcon() {
  return <span aria-hidden="true" className="search-icon" />;
}

function ThemeSelect({ language }: { language: Language }) {
  const message = copy[language];
  const [theme, setTheme] = useState("system");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme ?? "system");
  }, []);
  return <select aria-label={message.theme} value={theme} onChange={(event) => {
    const selected = event.currentTarget.value;
    if (selected === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = selected;
    try { localStorage.setItem("pano-docs-theme", selected); } catch { /* apply for this page */ }
    setTheme(selected);
  }}>
    <option value="system">{message.system}</option>
    <option value="light">{message.light}</option>
    <option value="dark">{message.dark}</option>
  </select>;
}

function SiteLinks({ language, slug }: { language: Language; slug: string }) {
  return <>
    {sections.map((section) => <a key={section}
      aria-current={slug.split("/")[0] === section ? "true" : undefined}
      href={localPath(language, section)}>{copy[language].sections[section]}</a>)}
    <a href={settings.playground + (language === "zh-cn" ? "/zh-cn" : "/")}>Playground ↗</a>
  </>;
}

export function Site({ language, slug = "", alternateAnchors, children }: {
  language: Language;
  slug?: string;
  alternateAnchors?: Record<string, string>;
  children: (openSearch: (query?: string) => void) => ReactNode;
}) {
  const message = copy[language];
  const alternate = otherLanguage(language);
  const [query, setQuery] = useState<string>();
  const trigger = useRef<HTMLElement | null>(null);

  function openSearch(value = "") {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery(value);
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const languageLink = <a href={localPath(alternate, slug)}
    hrefLang={alternate === "en" ? "en" : "zh-CN"}
    lang={alternate === "en" ? "en" : "zh-CN"}
    onClick={(event) => {
      const encoded = location.hash.slice(1);
      if (!encoded || !alternateAnchors) return;
      let hash: string;
      try { hash = decodeURIComponent(encoded); } catch { return; }
      const id = Object.hasOwn(alternateAnchors, hash) ? alternateAnchors[hash] : undefined;
      if (!id || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      location.assign(`${event.currentTarget.href}#${encodeURIComponent(id)}`);
    }}>{alternate === "en" ? "English" : "简体中文"}</a>;

  return <>
    <a className="skip" href="#main">{message.skip}</a>
    <header className="site-header">
      <a className="brand" href={localPath(language)} aria-label={message.home}>
        <img
          alt=""
          className="brand-mark"
          width={36}
          height={36}
          src="/art/logo-72.webp"
          srcSet="/art/logo-72.webp 2x, /art/logo-108.webp 3x"
        />
        <span>PANO<span className="brand-slash">/</span>VIEW</span>
        <small>{language === "en" ? "Docs" : "文档"}</small>
      </a>
      <nav className="site-links" aria-label={message.menu}><SiteLinks language={language} slug={slug} /></nav>
      <div className="header-tools">
        <button className="header-search" type="button" onClick={() => openSearch()} aria-label={message.search}><SearchIcon /></button>
        <div className="desktop-preferences">{languageLink}<ThemeSelect language={language} /><a href={settings.repository}>GitHub</a></div>
        <details className="mobile-menu">
          <summary aria-label={message.menu}>☰</summary>
          <div><nav aria-label={message.menu}><SiteLinks language={language} slug={slug} /></nav>
            <div className="mobile-preferences">{languageLink}<ThemeSelect language={language} /><a href={settings.repository}>GitHub</a></div>
          </div>
        </details>
      </div>
    </header>
    {children(openSearch)}
    <footer className="site-footer">
      <a href={localPath(language, "changelog")}>{message.versions}</a>
      {Object.entries(settings.versions).map(([name, version]) => <a key={name} href={localPath(language, `changelog/${name}`)}>{name} {version}</a>)}
      {!settings.published && <span>{message.preview}</span>}
    </footer>
    {query !== undefined && <Suspense fallback={null}>
      <LazySearchDialog language={language} initial={query} onClose={() => {
        setQuery(undefined);
        requestAnimationFrame(() => trigger.current?.focus());
      }} />
    </Suspense>}
  </>;
}

const names: Record<Language, Record<string, string>> = {
  en: { "get-started": "Get started", viewer: "Viewer", editor: "Editor", converter: "Converter", projects: "Projects and deployment", help: "Troubleshooting", ai: "Agent Skills" },
  "zh-cn": { "get-started": "快速开始", viewer: "Viewer", editor: "Editor", converter: "Converter", projects: "工程与部署", help: "故障排查", ai: "Agent Skills" },
};

function getGroups(language: Language, section: Section) {
  const groups = new Map<string, PageSummary[]>();
  for (const page of navigation[language]) {
    const [pageSection, group] = page.slug.split("/");
    if (pageSection !== section) continue;
    const siblings = groups.get(group);
    if (siblings) siblings.push(page);
    else groups.set(group, [page]);
  }
  return groups;
}

const topicGroups = {
  viewer: [
    ["Start here", "入门与集成", "overview install examples exports react-panorama nextjs"],
    ["Sources and projection", "图源与投影", "sphere cube-tiles sphere-tiles partial-panoramas krpano-tiles krpano-migration krpano-quick-start planar-tiles compare"],
    ["Controls and performance", "控制与性能", "pano-viewer controls gyro auto-rotate events coordinates scene-progress performance"],
    ["Scenes and maps", "场景与地图", "static-projects choose-data tour scenes scene-menu online-map"],
    ["Hotspots and overlays", "热点与界面", "hotspot-contract hotspot-sizing dialogs dialog-composition context-menu annotations image-hotspot portal-hotspot graphic-hotspot polygon-hotspot polyline-hotspot sequence-hotspot text-hotspot iframe-hotspot callout-hotspot blur"],
    ["Media and effects", "媒体与效果", "video video-integration video-quick-start video-hotspot audio-hotspot background-audio filters weather sun grid"],
    ["VR and accessibility", "VR 与无障碍", "webvr vr-controls vr-menu vr-scene-menu accessibility"],
    ["Troubleshooting", "故障排查", "troubleshooting"],
  ],
  editor: [
    ["Projects and integration", "工程与集成", "overview two-scene-tour local-editor embed customization converter-service"],
    ["Hotspots and maps", "热点与地图", "hotspot-actions chroma-key online-map floor-plan blur"],
  ],
  converter: [
    ["Install and run", "安装与运行", "overview install cli node"],
    ["Projection and output", "投影、产物与还原", "output static-projects json-examples return-values reconstruction fisheye"],
    ["Host integration", "宿主接入", "viewer upload frontend migration troubleshooting"],
  ],
} as const;

function TopicLinks({ pages, language, active }: { pages: PageSummary[]; language: Language; active?: string }) {
  return <ul>{pages.map((item) => <li key={item.slug}><a
    href={localPath(language, item.slug)} aria-current={active === item.slug ? "page" : undefined}>{item.title}</a></li>)}</ul>;
}

function SectionLinks({ language, section, active }: { language: Language; section: Section; active?: string }) {
  return <>{[...getGroups(language, section)].map(([group, pages]) => {
    const subgroups = section === "guides" ? topicGroups[group as keyof typeof topicGroups] : undefined;
    const assigned = new Set(subgroups?.flatMap(([, , slugs]) => slugs.split(" ")));
    const remaining = pages.filter((page) => !assigned.has(page.slug.split("/").at(-1) ?? ""));
    return <details key={group} open={active ? active.split("/")[1] === group : true}>
      <summary>{names[language][group] ?? pages[0].title}</summary>
      {subgroups?.map(([en, zh, slugs]) => {
        const related = slugs.split(" ").flatMap((slug) => pages.filter((page) => page.slug.endsWith("/" + slug)));
        if (!related.length) return null;
        return <details key={en} open={!active || related.some((page) => page.slug === active)}>
          <summary>{language === "en" ? en : zh}</summary>
          <TopicLinks pages={related} language={language} active={active} />
        </details>;
      })}
      <TopicLinks pages={remaining} language={language} active={active} />
    </details>;
  })}</>;
}

export function Sections({ language, section }: { language: Language; section: Section }) {
  const message = copy[language];
  return <Site language={language} slug={section}>{() => <main id="main" className="section-index">
    <h1>{message.sections[section]}</h1>
    <nav className="section-groups" aria-label={message.sections[section]}>
      <SectionLinks language={language} section={section} />
    </nav>
  </main>}</Site>;
}

function TableOfContents({ page, language }: { page: ArticlePage; language: Language }) {
  return <nav aria-label={copy[language].toc}>
    <ul>{page.anchors.filter((heading) => heading.depth < 4).map((heading) => <li key={heading.id} data-depth={heading.depth}>
      <a href={`#${encodeURIComponent(heading.id)}`}>{heading.title}</a>
    </li>)}</ul>
  </nav>;
}

export function Article({ language, page }: { language: Language; page: ArticlePage }) {
  const section = page.slug.split("/")[0] as Section;
  const message = copy[language];
  const reference = section === "api" || section === "config";
  const [status, setStatus] = useState("");
  const article = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const content = article.current;
    if (!content) return;
    const buttons = Array.from(content.querySelectorAll("pre > code")).map((code) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "copy-code";
      button.setAttribute("aria-label", message.copy);
      button.textContent = message.copy;
      button.onclick = async () => {
        try {
          const value = code.textContent ?? "";
          await navigator.clipboard.writeText(value);
          setStatus(message.copied);
          if (code instanceof HTMLElement) trackDocsCopy(code, value, localPath(language, page.slug));
        } catch {
          setStatus(message.copyError);
        }
      };
      code.after(button);
      return button;
    });
    return () => buttons.forEach((button) => button.remove());
  }, [page.html, page.slug, language, message]);

  return <Site language={language} slug={page.slug} alternateAnchors={page.alternateAnchors}>{() => <>
    <div className={`reading-layout${reference ? " reference" : ""}`}>
      <aside className="reading-sidebar" aria-label={message.menu}>
        <details open>
          <summary><strong>{message.sections[section]}</strong></summary>
          <nav aria-label={message.sections[section]}><SectionLinks language={language} section={section} active={page.slug} /></nav>
        </details>
      </aside>
      <main id="main" className="article-main">
        <div className="breadcrumbs"><a href={localPath(language, section)}>{message.sections[section]}</a></div>
        <h1>{page.title}</h1>
        {page.description && <p className="article-description">{page.description}</p>}
        {page.anchors.length > 0 && <details className="compact-toc">
          <summary>{message.toc}</summary><TableOfContents page={page} language={language} />
        </details>}
        <div className="prose" ref={article} dangerouslySetInnerHTML={{ __html: page.html }} />
        <output className="copy-status" aria-live="polite">{status}</output>
      </main>
      {!reference && page.anchors.length > 0 && <aside className="reading-toc"><strong>{message.toc}</strong>
        <TableOfContents page={page} language={language} />
      </aside>}
    </div>
  </>}</Site>;
}

export function NotFound({ language }: { language: Language }) {
  return <Site language={language}>{() => <main id="main" className="section-index">
    <meta name="robots" content="noindex" />
    <h1>{copy[language].notFound}</h1><a href={localPath(language)}>{copy[language].home}</a>
  </main>}</Site>;
}
