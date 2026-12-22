import { useStaticSearch } from "fumadocs-core/search/client";
import { useEffect, useRef } from "react";
import { copy, type Language } from "./model";

export function SearchDialog({ language, initial, onClose }: {
  language: Language;
  initial: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const message = copy[language];
  const { search, onSearchChange, data, error, isLoading } = useStaticSearch({
    from: `/search/${language}.json`,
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

  const results = data?.query === search
    ? data.items.flatMap((item) => item.type === "table" ? item.rows : [item]).slice(0, 16)
    : [];
  const status = error ? message.searchError : isLoading ? message.loading
    : search.trim() && data?.query === search && !results.length ? message.noResults : "";
  return <dialog ref={dialog} className="search-dialog" onCancel={onClose} aria-label={message.search}
    onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }}>
    <div className="search-line">
      <input autoFocus type="search" aria-label={message.search} placeholder={message.search}
        value={search} onChange={(event) => onSearchChange(event.currentTarget.value)} />
      <button type="button" onClick={onClose} aria-label={message.close}>Esc</button>
    </div>
    <div className="search-status" role="status">{status}</div>
    {results.length > 0 && <ul className="search-results">
      {results.map((item) => <li key={item.id}>
        <a href={item.url} onClick={onClose}>
          {item.breadcrumbs?.length ? <small>{item.breadcrumbs.join(" › ")}</small> : null}
          <span>{item.content}</span>
        </a>
      </li>)}
    </ul>}
  </dialog>;
}
