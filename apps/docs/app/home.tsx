import { useEffect, useState } from "react";
import { copy, localPath, tasks, type Language } from "./model";
import { topicEntries } from "../../../shared/pano-site-links.mjs";
import { PageMetadata } from "./seo";
import { SearchIcon, Site } from "./site";

export function Home({ language }: { language: Language }) {
  const message = copy[language];
  const [shortcut, setShortcut] = useState("");
  useEffect(() => {
    setShortcut(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K");
  }, []);
  return <Site language={language}>{(openSearch) => <main id="main">
    <PageMetadata language={language} title={message.home} description={message.description} />
    <section className="hero">
      <h1>{message.home}</h1>
      <p>{message.description}</p>
      <button className="hero-search" type="button" onClick={() => openSearch()}>
        <SearchIcon /><span>{message.search}</span>{shortcut && <kbd>{shortcut}</kbd>}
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
        {topicEntries.map(({ id, slug }) => {
          const entry = message.topics[id];
          return <a key={id} className="entry-card" href={localPath(language, "guides/" + slug)}>
            <span className="entry-label">{entry.label}</span>
            <h3>{entry.title}</h3><p>{entry.description}</p>
            <span className="entry-action">{message.read} →</span>
            {(id === "react" || id === "tour") && <span className={`entry-art ${id === "react" ? "globe" : "route"}`} aria-hidden="true" />}
          </a>;
        })}
      </div>
      <div className="section-heading"><h2>{message.taskIndex}</h2></div>
      <ul className="home-task-list">
        {tasks[language].map((task) => <li key={task.id}>
          <a href={localPath(language, "guides#" + task.id)}>{task.title} <span aria-hidden="true">›</span></a>
        </li>)}
      </ul>
    </div>
  </main>}</Site>;
}
