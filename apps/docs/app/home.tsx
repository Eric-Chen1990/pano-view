import { copy, localPath, navigation, settings, type Language } from "./model";
import { SearchIcon, Site } from "./site";

const guides = [
  ["guides/viewer/install", "guides/viewer/pano-viewer", "guides/viewer/tour"],
  ["guides/editor/local-editor", "guides/editor/hotspot-actions", "guides/editor/two-scene-tour"],
  ["guides/converter/install", "guides/converter/output", "guides/converter/fisheye"],
] as const;

export function Home({ language }: { language: Language }) {
  const message = copy[language];
  const destinations = [
    { label: message.developers, title: message.developerTitle, description: message.developerBody, slug: "guides/viewer/react-panorama", art: "globe" },
    { label: message.creators, title: message.creatorTitle, description: message.creatorBody, slug: "guides/editor/two-scene-tour", art: "route" },
  ];
  return <Site language={language}>{(openSearch) => <main id="main">
    <title>{message.home}</title>
    <meta name="description" content={message.description} />
    {settings.origin && <>
      <link rel="canonical" href={settings.origin + localPath(language)} />
      <link rel="alternate" hrefLang="en" href={settings.origin + "/en"} />
      <link rel="alternate" hrefLang="zh-CN" href={settings.origin + "/zh-cn"} />
    </>}
    <section className="hero">
      <h1>{message.home}</h1>
      <p>{message.description}</p>
      <button className="hero-search" type="button" onClick={() => openSearch()}>
        <SearchIcon /><span>{message.search}</span><kbd>⌘ K</kbd>
      </button>
      <div className="search-examples">
        {message.try}
        {message.keywords.map((word) => <button key={word} type="button" onClick={() => openSearch(word)}>{word}</button>)}
      </div>
    </section>
    <div className="home-content">
      <div className="section-heading"><h2>{message.getStarted}</h2>
        <a href={localPath(language, "guides")}>{message.allGuides} →</a></div>
      <div className="entry-grid">
        {destinations.map((entry) => <a key={entry.slug} className="entry-card" href={localPath(language, entry.slug)}>
          <span className="entry-label">{entry.label}</span>
          <h3>{entry.title}</h3><p>{entry.description}</p>
          <span className="entry-action">{message.read} →</span>
          <span className={`entry-art ${entry.art}`} aria-hidden="true" />
        </a>)}
      </div>
      <div className="section-heading"><h2>{message.browse}</h2>
        <a href={localPath(language, "guides/viewer/troubleshooting")}>{message.help} →</a></div>
      <div className="package-grid">
        {guides.map((group, index) => <section key={group[0]}>
          <h3>{["Viewer", "Editor", "Converter"][index]}</h3>
          <ul>{group.map((slug) => <li key={slug}><a href={localPath(language, slug)}>
            {navigation[language].find((page) => page.slug === slug)?.title ?? slug} <span aria-hidden="true">›</span>
          </a></li>)}</ul>
        </section>)}
      </div>
    </div>
  </main>}</Site>;
}
