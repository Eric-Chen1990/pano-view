import { useState, type ChangeEvent } from "react";
import { Field } from "./fields";
import { PROJECT_ASSET_KINDS, type ProjectAsset, type ProjectAssetKind } from "@ericchen1990/pano-view/data";
import type { Translate } from "./i18n";

export const PROJECT_ASSET_DRAG_TYPE = "application/x-pano-editor-project-asset";

export function AssetLibraryList({ assets, selectedId, onSelect, onImport, onAddUrl, t }: {
  assets: readonly ProjectAsset[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onImport?: (files: readonly File[]) => void;
  onAddUrl: (path: string, kind: ProjectAssetKind) => void;
  t: Translate;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<ProjectAssetKind | "">("");
  const [url, setUrl] = useState("");
  const [urlKind, setUrlKind] = useState<ProjectAssetKind>("image");
  const filtered = assets.filter((asset) => (!kind || asset.kind === kind) &&
    `${asset.name} ${asset.folder ?? ""}`.toLowerCase().includes(query.toLowerCase().trim()));
  function importFiles(event: ChangeEvent<HTMLInputElement>) {
    onImport?.(Array.from(event.currentTarget.files ?? []));
    event.currentTarget.value = "";
  }
  return (
    <div className="pne-fields">
      {onImport ? <label>{t("Import project assets")}
        <input type="file" accept="image/*,video/*,audio/*" multiple onChange={importFiles}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); onImport(Array.from(event.dataTransfer.files)); }} />
      </label> : null}
      <form onSubmit={(event) => { event.preventDefault(); onAddUrl(url.trim(), urlKind); setUrl(""); }}>
        <label>{t("Asset URL")}<input type="url" value={url} onChange={(event) => setUrl(event.currentTarget.value)} required /></label>
        <label>{t("Asset type")}<select value={urlKind} onChange={(event) => {
          const next = PROJECT_ASSET_KINDS.find((entry) => entry === event.currentTarget.value);
          if (next) setUrlKind(next);
        }}>{PROJECT_ASSET_KINDS.map((entry) => <option key={entry} value={entry}>{t(entry)}</option>)}</select></label>
        <button type="submit">{t("Add asset")}</button>
      </form>
      <label>{t("Search assets")}<input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
      <label>{t("Asset type")}<select value={kind} onChange={(event) => {
        setKind(PROJECT_ASSET_KINDS.find((entry) => entry === event.currentTarget.value) ?? "");
      }}><option value="">{t("All assets")}</option>{PROJECT_ASSET_KINDS.map((entry) => <option key={entry} value={entry}>{t(entry)}</option>)}</select></label>
      <ul className="pne-row-list">{filtered.map((asset) => (
        <li key={asset.id}>
          <button type="button" aria-pressed={asset.id === selectedId} onClick={() => onSelect(asset.id)}
            draggable={asset.kind !== "document"}
            onDragStart={(event) => {
              if (asset.kind === "document") return;
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData(PROJECT_ASSET_DRAG_TYPE, asset.id);
            }}>
            {asset.folder ? `${asset.folder} / ` : ""}{asset.name}
          </button>
        </li>
      ))}</ul>
      {!filtered.length ? <p className="pne-hint">{t("No matching assets")}</p> : null}
    </div>
  );
}

export function AssetInspector({ asset, url, references, replacements, onChange, onPlace, onRemove, onReplace, onReplaceOne, onReconnect, onPickHost, onLocate, onBegin, onEnd, t }: {
  asset: ProjectAsset;
  url?: string;
  references: readonly { label: string; sceneId?: string; hotspotId?: string }[];
  replacements: readonly ProjectAsset[];
  onChange: (patch: Partial<Pick<ProjectAsset, "name" | "folder">>) => void;
  onPlace?: () => void;
  onRemove: () => void;
  onReplace: (id: string) => void;
  onReplaceOne: (id: string, index: number) => void;
  onReconnect: (path: string) => void;
  onPickHost?: () => void;
  onLocate: (sceneId: string, hotspotId?: string) => void;
  onBegin: () => void;
  onEnd: () => void;
  t: Translate;
}) {
  const [failed, setFailed] = useState(false);
  const [replacement, setReplacement] = useState("");
  return (
    <div className="pne-fields">
      <Field spec={{ name: "name", label: "Name" }} value={asset.name} onBegin={onBegin} onEnd={onEnd} t={t}
        onChange={(name) => { if (typeof name === "string" && name.trim()) onChange({ name }); }} />
      <Field spec={{ name: "folder", label: "Asset folder" }} value={asset.folder} onBegin={onBegin} onEnd={onEnd} t={t}
        onChange={(folder) => onChange({ folder: typeof folder === "string" && folder.trim() ? folder : undefined })} />
      <p className="pne-hint">{references.length ? `${t("References")}: ${references.length}` : t("Unused asset")}</p>
      {references.length ? <ul className="pne-row-list">{references.map((ref, index) => (
        <li key={index}>
          {ref.sceneId ? <button type="button" onClick={() => onLocate(ref.sceneId!, ref.hotspotId)}>{ref.label}</button> : <button type="button" onClick={() => onLocate("", undefined)}>{t(ref.label)}</button>}
          {replacement ? <button type="button" onClick={() => onReplaceOne(replacement, index)}>{t("Replace this reference")}</button> : null}
        </li>
      ))}</ul> : null}
      {!url || failed ? <label>{t("Reconnect asset path")}<input defaultValue={asset.path} onBlur={(event) => {
        const path = event.currentTarget.value.trim();
        if (path && path !== asset.path) onReconnect(path);
      }} /></label> : null}
      {onPickHost ? <button type="button" onClick={onPickHost}>{t("Choose a host asset")}</button> : null}
      {!url || failed ? <p role="status">{t("Could not load asset preview")}</p>
        : asset.kind === "image" ? <img className="pne-asset-preview" src={url} alt={asset.name} onError={() => setFailed(true)} />
        : asset.kind === "video" ? <video className="pne-asset-preview" src={url} controls playsInline preload="metadata" onError={() => setFailed(true)} />
        : asset.kind === "audio" ? <audio className="pne-asset-preview" src={url} controls preload="metadata" onError={() => setFailed(true)} />
        : <p className="pne-hint">{asset.path}</p>}
      {onPlace ? <button type="button" onClick={onPlace}>{t("Place as hotspot")}</button> : null}
      {references.length ? (
        <>
          <label>{t("Replacement asset")}<select value={replacement} onChange={(event) => setReplacement(event.currentTarget.value)}>
            <option value="">{t("Choose a compatible asset")}</option>
            {replacements.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
          </select></label>
          <button type="button" disabled={!replacements.some((asset) => asset.id === replacement)}
            onClick={() => onReplace(replacement)}>{t("Replace all references and remove asset")}</button>
        </>
      ) : <button type="button" onClick={onRemove}>{t("Remove asset")}</button>}
    </div>
  );
}
