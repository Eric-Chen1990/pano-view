import { isRecord, requiredString } from "../../../../shared/viewer-config";
import { resolveResource } from "./viewer";

export const PROJECT_ASSET_KINDS = ["image", "video", "audio", "document"] as const;
export type ProjectAssetKind = (typeof PROJECT_ASSET_KINDS)[number];

export type ProjectAsset = {
  id: string;
  name: string;
  kind: ProjectAssetKind;
  path: string;
  folder?: string;
};

export function parseProjectAssets(value: unknown): ProjectAsset[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("assetLibrary: expected an array");
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const field = `assetLibrary[${index}]`;
    if (!isRecord(entry)) throw new Error(`${field}: expected an object`);
    const id = requiredString(entry.id, `${field}.id`);
    const name = requiredString(entry.name, `${field}.name`);
    const path = requiredString(entry.path, `${field}.path`);
    const kind = PROJECT_ASSET_KINDS.find((kind) => kind === entry.kind);
    if (!kind) throw new Error(`${field}.kind: unsupported asset type`);
    if (ids.has(id)) throw new Error(`${field}.id: duplicate asset ID`);
    resolveResource("https://project.invalid/", path);
    if (/^(blob:|data:|file:)/i.test(path)) throw new Error(`${field}.path: expected a persistent resource`);
    ids.add(id);
    const folder = entry.folder === undefined ? undefined : requiredString(entry.folder, `${field}.folder`);
    return { id, name, kind, path, ...(folder ? { folder } : {}) };
  });
}
