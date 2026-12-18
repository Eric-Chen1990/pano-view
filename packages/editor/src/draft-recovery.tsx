import { useEffect, useId, useRef, useState } from "react";
import type { PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import {
  browserDraftStore,
  captureDraft,
  createDraftWriter,
  matchDraftDirectory,
  normalizeDraft,
  restoreDraftMedia,
  type DraftDirectory,
  type DraftSnapshot,
  type DraftStore,
} from "./draft-storage";
import type { Translate } from "./i18n";
import { LocalFiles } from "./local-files";

export type DraftError = "quota" | "failed" | "unavailable" | "unreadable";

function draftFailure(error: unknown): DraftError {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") return "quota";
  if (error instanceof Error && /unavailable/i.test(error.message)) return "unavailable";
  return "failed";
}

export function useEditorDraft(options: {
  enabled: boolean;
  draftKey?: string;
  project: PanoProjectDefinition;
  activeSceneId?: string;
  root?: LocalFiles;
  directories: readonly LocalFiles[];
  media: readonly LocalFiles[];
  onRestore: (snapshot: DraftSnapshot, media: LocalFiles[]) => void;
  onBind: (files: LocalFiles, directory: DraftDirectory) => void;
  store?: DraftStore;
}) {
  const store = useRef<DraftStore>(options.store ?? browserDraftStore());
  const [prompt, setPrompt] = useState<DraftSnapshot>();
  const [unbound, setUnbound] = useState<DraftDirectory[]>([]);
  const [ambiguous, setAmbiguous] = useState<{ files: File[]; directories: DraftDirectory[] }>();
  const [savedAt, setSavedAt] = useState<number>();
  const [error, setError] = useState<DraftError>();
  const [armed, setArmed] = useState(false);
  const [settled, setSettled] = useState(!options.enabled);
  const baseline = useRef<string | undefined>(undefined);
  const generation = useRef(0);
  const writer = useRef<ReturnType<typeof createDraftWriter> | undefined>(undefined);
  const writerKey = useRef<string | undefined>(undefined);
  const latest = useRef(options);
  latest.current = options;
  const onRestore = useRef(options.onRestore);
  const onBind = useRef(options.onBind);
  onRestore.current = options.onRestore;
  onBind.current = options.onBind;
  if (options.enabled && baseline.current === undefined) baseline.current = JSON.stringify(options.project);
  if (options.draftKey !== writerKey.current) {
    writerKey.current = options.draftKey;
    writer.current = options.draftKey ? createDraftWriter(store.current, options.draftKey, {
      onSaved: setSavedAt,
      onError: (cause) => setError(draftFailure(cause)),
    }) : undefined;
  }

  useEffect(() => {
    if (!options.enabled || !options.draftKey) return;
    let cancel = false;
    setSettled(false);
    void store.current.read(options.draftKey).then((value) => {
      if (cancel) return;
      if (value !== undefined) {
        const snapshot = normalizeDraft(value);
        if (snapshot) setPrompt(snapshot);
        else setError("unreadable");
      }
      setSettled(true);
    }).catch(() => {
      if (!cancel) {
        setError("unavailable");
        setSettled(true);
      }
    });
    return () => { cancel = true; };
  }, [options.enabled, options.draftKey]);

  useEffect(() => {
    if (!options.enabled || !settled || prompt) return;
    if (JSON.stringify(options.project) !== baseline.current) setArmed(true);
  }, [options.enabled, options.project, prompt, settled]);

  useEffect(() => {
    if (!options.enabled || !options.draftKey || !settled || !armed || prompt) return;
    const write = () => {
      const token = ++generation.current;
      const current = latest.current;
      void captureDraft({
        document: current.project,
        activeSceneId: current.activeSceneId,
        root: current.root,
        directories: current.directories,
        media: current.media,
        unbound,
      }).then((snapshot) => {
        if (token !== generation.current) return;
        return writer.current?.write(snapshot);
      }).catch((cause) => {
        if (token === generation.current) setError(draftFailure(cause));
      });
    };
    const timer = window.setTimeout(write, 800);
    const flush = () => {
      if (document.visibilityState !== "hidden") return;
      window.clearTimeout(timer);
      write();
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [
    options.enabled,
    options.draftKey,
    options.project,
    options.activeSceneId,
    options.root,
    options.directories,
    options.media,
    armed,
    prompt,
    settled,
    unbound,
  ]);

  return {
    prompt,
    unbound,
    ambiguous,
    savedAt,
    error,
    accept() {
      if (!prompt) return;
      try {
        const media = restoreDraftMedia(prompt);
        onRestore.current(prompt, media);
        setUnbound(prompt.directories);
        setSavedAt(prompt.savedAt);
        setPrompt(undefined);
        setError(undefined);
        setArmed(true);
      } catch {
        setError("failed");
      }
    },
    decline() {
      setPrompt(undefined);
    },
    discard() {
      setPrompt(undefined);
      setAmbiguous(undefined);
      setUnbound([]);
      setError(undefined);
      setSavedAt(undefined);
      if (options.draftKey) void store.current.delete(options.draftKey).catch(() => setError("failed"));
    },
    async rebind(files: readonly File[]) {
      try {
        const match = await matchDraftDirectory(files, unbound);
        if (match.status === "matched") {
          onBind.current(new LocalFiles(files, match.directory.prefix), match.directory);
          setUnbound((current) => current.filter((item) => item.prefix !== match.directory.prefix));
          setArmed(true);
        } else if (match.status === "ambiguous") {
          setAmbiguous({ files: [...files], directories: match.directories });
        }
        return match.status;
      } catch {
        return "none" as const;
      }
    },
    chooseAmbiguous(prefix: string) {
      const directory = ambiguous?.directories.find((item) => item.prefix === prefix);
      if (!ambiguous || !directory) return;
      onBind.current(new LocalFiles(ambiguous.files, directory.prefix), directory);
      setUnbound((current) => current.filter((item) => item.prefix !== directory.prefix));
      setAmbiguous(undefined);
      setArmed(true);
    },
    cancelAmbiguous() {
      setAmbiguous(undefined);
    },
  };
}

export function DraftStatus({ savedAt, error, locale, t }: {
  savedAt?: number;
  error?: DraftError;
  locale: string;
  t: Translate;
}) {
  if (error) {
    const message = error === "quota"
      ? "Draft storage is full. The last saved draft was kept. Export the project to keep this version."
      : error === "unavailable"
        ? "Draft storage is unavailable in this browser. Export the project to keep this version."
        : error === "unreadable"
          ? "The saved draft could not be read."
          : "The draft could not be saved. The last saved draft was kept. Export the project to keep this version.";
    return <span className="pne-draft-status" role="status">{t(message)}</span>;
  }
  if (!savedAt) return null;
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(savedAt);
  return <span className="pne-draft-status" role="status">{t("Draft saved")} {time}</span>;
}

export function DraftRecoveryDialog({ prompt, error, onAccept, onDecline, onDiscard, t }: {
  prompt?: DraftSnapshot;
  error?: DraftError;
  onAccept: () => void;
  onDecline: () => void;
  onDiscard: () => void;
  t: Translate;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, [prompt, error]);
  if (!prompt && error !== "unreadable") return null;
  const saved = prompt ? new Date(prompt.savedAt) : undefined;
  return (
    <div className="pne-modal-backdrop" data-pano-dialog="">
      <div
        ref={dialogRef}
        className="pne-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (prompt) onDecline();
          }
        }}
      >
        <h2 id={titleId}>{t(prompt ? "Restore unsaved draft?" : "The saved draft could not be read.")}</h2>
        <div className="pne-modal-body">
          {prompt ? <p className="pne-source-help">
            {t("A local draft is available. Panorama folders are not restored automatically; relink them to show tiles again. Loose media in the draft can be previewed immediately.")}
            {saved ? ` ${saved.toLocaleString()}` : ""}
          </p> : <p className="pne-source-help">{t("The saved draft could not be read. You can delete it and continue with the current project.")}</p>}
        </div>
        <div className="pne-modal-actions">
          {prompt ? <button type="button" className="pne-primary" onClick={onAccept}>{t("Restore draft")}</button> : null}
          {prompt ? <button type="button" onClick={onDecline}>{t("Not now")}</button> : null}
          <button type="button" onClick={onDiscard}>{t("Delete draft")}</button>
        </div>
      </div>
    </div>
  );
}

export function DraftDirectoryBanner({ directories, onRelink, t }: {
  directories: readonly DraftDirectory[];
  onRelink: () => void;
  t: Translate;
}) {
  if (!directories.length) return null;
  const names = directories.map((directory) => directory.name || directory.prefix || t("Project directory")).join(", ");
  return (
    <div className="pne-draft-banner" role="status">
      <span>{t("Panorama folders from this draft are not linked, so tiles stay unavailable.")} {names}</span>
      <button type="button" onClick={onRelink}>{t("Relink panorama folder")}</button>
    </div>
  );
}

export function DraftAmbiguousDialog({ directories, onChoose, onClose, t }: {
  directories: readonly DraftDirectory[];
  onChoose: (prefix: string) => void;
  onClose: () => void;
  t: Translate;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, []);
  return (
    <div className="pne-modal-backdrop" data-pano-dialog="">
      <div
        ref={dialogRef}
        className="pne-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <h2 id={titleId}>{t("Choose the draft folder to relink")}</h2>
        <div className="pne-modal-body">
          <div className="pne-file-list">
            {directories.map((directory) => (
              <button key={directory.prefix || "root"} type="button" onClick={() => onChoose(directory.prefix)}>
                {directory.name || t("Project directory")}
              </button>
            ))}
          </div>
        </div>
        <div className="pne-modal-actions">
          <button type="button" onClick={onClose}>{t("Cancel")}</button>
        </div>
      </div>
    </div>
  );
}
