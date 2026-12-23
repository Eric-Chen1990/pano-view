import { trackDocsCopy } from "./analytics";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { copy, localPath, navigation, otherLanguage, sections, settings, tasks, taskLocation, articleLinks,
  type ArticlePage, type Language, type PageSummary, type Section } from "./model";

const LazySearchDialog = lazy(() => import("./search").then(({ SearchDialog }) => ({ default: SearchDialog })));

export function SearchIcon() {
  return <span aria-hidden="true" className="search-icon" />;
}

function ThemeSelect({ language, theme, setTheme }: {
  language: Language; theme: string; setTheme: (theme: string) => void;
}) {
  const message = copy[language];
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

const sectionEntries: Record<Section, string> = {
  guides: "guides/viewer/react-panorama",
  api: "api/viewer/index",
  config: "config/project",
  changelog: "changelog/viewer",
};

function SiteLinks({ language, slug }: { language: Language; slug: string }) {
  return <>
    {sections.map((section) => <a key={section}
      aria-current={slug.split("/")[0] === section ? "true" : undefined}
      href={localPath(language, sectionEntries[section])}>{copy[language].sections[section]}</a>)}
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
  const [theme, setTheme] = useState("system");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme ?? "system");
  }, []);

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
    if (window.location.hash === "#search") openSearch();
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
        <div className="desktop-preferences">{languageLink}<ThemeSelect language={language} theme={theme} setTheme={setTheme} /><a href={settings.repository}>GitHub</a></div>
        <details className="mobile-menu" onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary aria-label={message.menu}>☰</summary>
          <div><nav aria-label={message.menu}><SiteLinks language={language} slug={slug} /></nav>
            <div className="mobile-preferences">{languageLink}<ThemeSelect language={language} theme={theme} setTheme={setTheme} /><a href={settings.repository}>GitHub</a></div>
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
    {query !== undefined && <Suspense fallback={<div className="search-loading" role="status">{message.loading}</div>}>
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

function TopicLinks({ pages, language, active }: { pages: PageSummary[]; language: Language; active?: string }) {
  return <ul>{pages.map((item) => <li key={item.slug}><a
    href={localPath(language, item.slug)} aria-current={active === item.slug ? "page" : undefined}>{item.label}</a></li>)}</ul>;
}

function TaskLinks({ language, active, index = false }: { language: Language; active?: string; index?: boolean }) {
  const pages = new Map(navigation[language].map((page) => [page.slug, page]));
  const location = active ? taskLocation(language, active) : undefined;
  return <ul className="task-list">{tasks[language].map((task) => {
    const groups = <ul>{task.groups.map((group) => <li key={group.id} id={index ? task.id + "-" + group.id : undefined}>
      <details open={location?.group === group || undefined}>
        <summary>{group.title}</summary>
        <TopicLinks language={language} active={active} pages={group.articles.map((slug) => pages.get(slug)!)} />
      </details>
    </li>)}</ul>;
    return <li key={task.id} id={index ? task.id : undefined}>
      {index ? <section className="task-card"><h2>{task.title}</h2>{groups}</section>
        : <details open={location?.task === task || undefined}><summary>{task.title}</summary>{groups}</details>}
    </li>;
  })}</ul>;
}

function SectionLinks({ language, section, active }: { language: Language; section: Section; active?: string }) {
  if (section === "guides") return <TaskLinks language={language} active={active} index={!active} />;
  return <ul className="section-list">{[...getGroups(language, section)].map(([group, pages]) =>
    <li key={group}>{pages.length === 1 ? <TopicLinks pages={pages} language={language} active={active} />
      : <details open={active ? active.split("/")[1] === group : true}>
        <summary>{names[language][group] ?? pages[0].title}</summary>
        <TopicLinks pages={pages} language={language} active={active} />
      </details>}
    </li>)}</ul>;
}

export function Sections({ language, section }: { language: Language; section: Section }) {
  const message = copy[language];
  return <Site language={language} slug={section}>{() => <main id="main" className="section-index">
    <h1>{message.sections[section]}</h1>
    <p className="section-description">{message.sectionDescriptions[section]}</p>
    <nav className={section === "guides" ? "task-index" : "section-groups"} aria-label={message.sections[section]}>
      <SectionLinks language={language} section={section} />
    </nav>
  </main>}</Site>;
}

function ReadingSidebar({ language, section, slug }: { language: Language; section: Section; slug: string }) {
  const message = copy[language];
  const details = useRef<HTMLDetailsElement>(null);
  const nav = useRef<HTMLElement>(null);
  const location = taskLocation(language, slug);

  function revealCurrent() {
    const panel = nav.current;
    const current = panel?.querySelector('[aria-current="page"]');
    if (!panel || !current || !panel.clientHeight) return;
    const bounds = panel.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.bottom > bounds.bottom || row.top < bounds.top) panel.scrollTop += row.top - bounds.top - 32;
  }

  useEffect(() => {
    const media = matchMedia("(max-width: 700px)");
    function update() {
      if (details.current) details.current.open = !media.matches;
      revealCurrent();
    }
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [slug]);

  function closeOnEscape(event: ReactKeyboardEvent<HTMLDetailsElement>) {
    if (event.key !== "Escape" || !matchMedia("(max-width: 700px)").matches || !event.currentTarget.open) return;
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary")?.focus();
  }

  return <aside className="reading-sidebar" aria-label={message.contents}>
    <details ref={details} onToggle={revealCurrent} onKeyDown={closeOnEscape}>
      <summary>
        <strong>{message.sections[section]}</strong>
        <span>{location?.task.title ?? message.sections[section]} · {message.expandContents}</span>
      </summary>
      <nav ref={nav} aria-label={message.contents}><SectionLinks language={language} section={section} active={slug} /></nav>
    </details>
  </aside>;
}

function TableOfContents({ page, language, mode }: {
  page: ArticlePage; language: Language; mode?: "symbols" | "fields" | "versionsIndex";
}) {
  const message = copy[language];
  const [filter, setFilter] = useState("");
  const [current, setCurrent] = useState("");
  const headings = page.anchors.filter((heading) => heading.depth < (mode === "versionsIndex" ? 3 : 4));

  useEffect(() => {
    if (mode) return;
    const elements = page.anchors.filter((heading) => heading.depth < 4)
      .map(({ id }) => document.getElementById(id)).filter((element) => element !== null);
    function update() {
      let active = "";
      for (const element of elements) {
        if (element.getBoundingClientRect().top > 120) break;
        active = element.id;
      }
      setCurrent(active);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [page.anchors, mode]);

  const query = filter.trim().toLowerCase();
  const results = headings.filter(({ title }) => title.toLowerCase().includes(query));
  return <nav aria-label={message.toc} className={mode ? "filter-toc" : undefined}>
    {mode && <input type="search" aria-label={message[mode]} placeholder={message[mode]} value={filter}
      onChange={(event) => setFilter(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "Enter") return;
        const first = event.currentTarget.parentElement?.querySelector<HTMLAnchorElement>("a");
        if (!first) return;
        event.preventDefault();
        if (event.key === "Enter") first.click();
        else first.focus();
      }} />}
    {results.length ? <ul>{results.map((heading) => <li key={heading.id} data-depth={heading.depth}>
      <a href={`#${encodeURIComponent(heading.id)}`} aria-current={current === heading.id ? "location" : undefined}>
        {heading.title}
      </a>
    </li>)}</ul> : <p role="status">{message.noResults}</p>}
  </nav>;
}

function ArticleLinks({ language, slug }: { language: Language; slug: string }) {
  const links = articleLinks[language][slug];
  if (!links) return null;
  const message = copy[language];
  return <div className="article-links">{([["next", message.next], ["reference", message.related]] as const)
    .map(([kind, title]) => links[kind] && <nav key={kind} aria-label={title}>
      <h2>{title}</h2>
      <ul>{links[kind]?.map(({ target, label }) => <li key={target}>
        <a href={localPath(language, target)}>{label}</a>
      </li>)}</ul>
    </nav>)}</div>;
}

export function Article({ language, page }: { language: Language; page: ArticlePage }) {
  const section = page.slug.split("/")[0] as Section;
  const message = copy[language];
  const mode = section === "api" ? "symbols" : section === "config" ? "fields"
    : section === "changelog" ? "versionsIndex" : undefined;
  const hasToc = page.anchors.some((heading) => heading.depth < (mode === "versionsIndex" ? 3 : 4));
  const location = taskLocation(language, page.slug);
  const article = useRef<HTMLDivElement>(null);
  // Keep the inline code controls when the site shell updates theme or search state.
  const html = useMemo(() => ({ __html: page.html }), [page.html]);

  useEffect(() => {
    const content = article.current;
    if (!content) return;
    const controls = Array.from(content.querySelectorAll<HTMLElement>(".code-frame > pre > code")).map((code) => {
      const frame = code.closest<HTMLElement>(".code-frame")!;
      const toolbar = document.createElement("div");
      toolbar.className = "code-tools";
      const hint = document.createElement("span");
      hint.className = "code-language";
      hint.textContent = Array.from(code.classList).find((name) => name.startsWith("language-"))?.slice(9) ?? "";
      const feedback = document.createElement("span");
      feedback.className = "code-feedback";
      feedback.setAttribute("role", "status");
      const wrap = document.createElement("button");
      wrap.type = "button";
      wrap.textContent = message.wrap;
      wrap.setAttribute("aria-pressed", "false");
      wrap.onclick = () => wrap.setAttribute("aria-pressed", String(frame.classList.toggle("wrap-code")));
      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.textContent = message.copy;
      let timer: ReturnType<typeof setTimeout> | undefined;
      copyButton.onclick = async () => {
        const value = code.textContent ?? "";
        try {
          await navigator.clipboard.writeText(value);
          feedback.textContent = message.copied;
          trackDocsCopy(code, value, localPath(language, page.slug));
        } catch {
          feedback.textContent = message.copyError;
        }
        clearTimeout(timer);
        timer = setTimeout(() => { feedback.textContent = ""; }, 2500);
      };
      toolbar.append(hint, feedback, wrap, copyButton);
      frame.prepend(toolbar);
      return () => {
        clearTimeout(timer);
        toolbar.remove();
        frame.classList.remove("wrap-code");
      };
    });
    return () => controls.forEach((dispose) => dispose());
  }, [page.html, page.slug, language, message]);

  const toc = <TableOfContents page={page} language={language} mode={mode} />;
  return <Site language={language} slug={page.slug} alternateAnchors={page.alternateAnchors}>{() =>
    <div className={`reading-layout${!hasToc ? " no-toc" : ""}`}>
      <ReadingSidebar key={page.slug} language={language} section={section} slug={page.slug} />
      <main id="main" className={`article-main${section === "api" ? " api-article" : ""}`}>
        <nav className="breadcrumbs" aria-label={message.contents}><ol>
          <li><a href={localPath(language, section)}>{message.sections[section]}</a></li>
          {location && <>
            <li><a href={localPath(language, `guides#${location.task.id}`)}>{location.task.title}</a></li>
            <li><a href={localPath(language, `guides#${location.task.id}-${location.group.id}`)}>{location.group.title}</a></li>
          </>}
        </ol></nav>
        <h1>{page.title}</h1>
        {hasToc && <details className="compact-toc">
          <summary>{mode ? message[mode] : message.toc}</summary>{toc}
        </details>}
        <div className="prose" ref={article} dangerouslySetInnerHTML={html} />
        <ArticleLinks language={language} slug={page.slug} />
      </main>
      {hasToc && <aside className="reading-toc"><strong>{message.toc}</strong>{toc}</aside>}
    </div>
  }</Site>;
}

export function NotFound({ language }: { language: Language }) {
  const message = copy[language];
  return <Site language={language}>{() => <main id="main" className="section-index not-found">
    <meta name="robots" content="noindex" />
    <h1>{message.notFound}</h1>
    <a href={localPath(language)}>{message.home}</a>
    <a href={localPath(language, "guides")}>{message.sections.guides}</a>
    <a href={localPath(language) + "#search"}><SearchIcon /> {message.search}</a>
    <a href={localPath(otherLanguage(language))} hrefLang={otherLanguage(language)}>
      {language === "en" ? "简体中文" : "English"}
    </a>
  </main>}</Site>;
}
