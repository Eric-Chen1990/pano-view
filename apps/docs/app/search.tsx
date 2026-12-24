import { useStaticSearch, type SearchResultRecord } from "fumadocs-core/search/client";
import { useEffect, useRef, useState } from "react";
import { copy, localPath, navigation, tasks, taskLocation, type Language } from "./model";
import exactTargets from "../.generated/exact-targets.json";

type Result = Pick<SearchResultRecord, "id" | "url" | "type" | "content" | "breadcrumbs">;

function selectResults(records: SearchResultRecord[], query: string, language: Language) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const matches = new Map<string, { item: Result; rank: number }>();
  // Exact headings should survive the full-text engine's per-page result limit.
  for (const target of exactTargets[language]) {
    if (target.title.toLowerCase() !== normalized) continue;
    const section = target.url.includes("/config/") ? "config" : target.url.includes("/api/") ? "api" : "guides";
    const item: Result = { id: target.url, url: target.url, type: "heading",
      content: target.title, breadcrumbs: [copy[language].sections[section], target.page] };
    matches.set(section === "guides" ? target.url.split("#")[0] : target.url, { item, rank: 5 });
  }
  for (const task of tasks[language]) {
    if (normalized.length < 2 || !task.title.toLowerCase().includes(normalized)) continue;
    const url = localPath(language, "guides#" + task.id);
    const item: Result = { id: url, url, type: "page", content: task.title, breadcrumbs: [copy[language].sections.guides] };
    matches.set(url, { item, rank: task.title.toLowerCase() === normalized ? 5 : 1 });
  }
  for (const item of records) {
    const [path, anchor] = item.url.split("#");
    const reference = /\/(api|config)\//.test(path);
    const key = reference ? item.url : path;
    const content = item.content.toLowerCase();
    const label = item.breadcrumbs?.at(-1)?.toLowerCase();
    const rank = content === normalized && (item.type === "heading" || item.type === "page") ? 4
      : !reference && label?.startsWith(normalized) ? 3
      : anchor && item.type === "heading" ? 2 : anchor ? 1 : 0;
    const previous = matches.get(key);
    if (!previous || rank > previous.rank) matches.set(key, { item, rank });
  }
  return [...matches.values()].sort((a, b) => b.rank - a.rank).slice(0, 16).map(({ item }) => item);
}

export function SearchDialog({ language, initial, onClose }: {
  language: Language;
  initial: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [attempt, setAttempt] = useState<number>();
  const message = copy[language];
  const { search, onSearchChange, data, error, isLoading } = useStaticSearch({
    // The static client caches rejected loads by URL, so a retry needs a fresh key.
    from: `/search/${language}.json${attempt ? "?retry=" + attempt : ""}`,
    delayMs: 120,
  });
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  useEffect(() => {
    if (initial) onSearchChange(initial);
  }, [initial, onSearchChange]);

  const results = !isLoading && !error && data?.query === search
    ? selectResults(data.items.flatMap((item) => item.type === "table" ? item.rows : [item]), search, language)
    : [];
  const status = isLoading ? message.loading : error ? message.searchError
    : search.trim() && data?.query === search && !results.length ? message.noResults : "";
  return <dialog ref={dialog} className="search-dialog" onCancel={onClose} aria-label={message.search}
    onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      const links = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>(".search-results a"));
      if (!links.length || event.nativeEvent.isComposing) return;
      if (event.key === "Enter" && event.target === input.current) {
        event.preventDefault();
        links[0].click();
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const current = links.findIndex((link) => link === event.target);
      if (current < 0 && event.target !== input.current) return;
      event.preventDefault();
      const next = current < 0 ? (event.key === "ArrowDown" ? 0 : links.length - 1)
        : current + (event.key === "ArrowDown" ? 1 : -1);
      (links[next] ?? input.current)?.focus();
    }}>
    <div className="search-body">
      <div className="search-line">
        <input ref={input} autoFocus type="search" aria-label={message.search} placeholder={message.search}
          value={search} onChange={(event) => onSearchChange(event.currentTarget.value)} />
        <button type="button" onClick={onClose} aria-label={message.close}>×</button>
      </div>
      <div className="search-status" role="status">{status}</div>
      {error && !isLoading && <button className="search-retry" type="button" onClick={() => {
        setAttempt(Date.now());
        input.current?.focus();
      }}>{message.retry}</button>}
      {results.length > 0 && <ul className="search-results">
        {results.map((item) => {
          const slug = item.url.split("#")[0].slice(language.length + 2);
          const page = navigation[language].find((entry) => entry.slug === slug);
          const location = taskLocation(language, slug);
          const label = page?.label ?? item.content;
          const path = location ? [location.task.title, location.group.title].join(" › ")
            : item.breadcrumbs?.filter((entry) => entry !== label).join(" › ") || label;
          const title = !location && item.type === "heading" ? item.content : label;
          return <li key={item.id}><a href={item.url} onClick={onClose}>
            <small>{path}</small>
            <strong>{title}</strong>
            {item.content !== title && <span>{item.content}</span>}
          </a></li>;
        })}
      </ul>}
    </div>
  </dialog>;
}
