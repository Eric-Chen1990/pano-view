import type { PanoGeoMapSource, ProjectCustomActionEvent } from "@ericchen1990/pano-view";
import type { PanoCustomActionDefinition } from "./custom-actions";
import type { PanoBlurEditorProps } from "@ericchen1990/pano-view/blur-editor";
import type { ComponentType, CSSProperties } from "react";
import type {
  AssetUrlResolver,
  JsonRequestOptions,
  PopupAssetUrlResolver,
  PanoProjectDefinition,
  PanoProjectSceneDefinition,
} from "@ericchen1990/pano-view/data";

export type PanoImportProgress = {
  stage: "upload" | "convert";
  /** Fraction from 0 to 1; omit for indeterminate progress. */
  progress?: number;
};
export type PanoImportContext = {
  signal: AbortSignal;
  onProgress: (event: PanoImportProgress) => void;
};
export type PanoAssetRequest = {
  kind: "image" | "video" | "audio" | "document";
  sceneId: string;
  hotspotId: string;
  field: string;
  currentUrl?: string;
};

export type PanoPopupAssetRequest = {
  kind: "image" | "video" | "audio";
  popupId: string;
  blockId: string;
  field: "src" | "poster";
  currentUrl?: string;
};

export type PanoEditorProps = {
  /** Inject the optional blur editor after checking the host user’s editing permissions. */
  blurRegionEditor?: ComponentType<PanoBlurEditorProps>;
  geoMapSources?: readonly PanoGeoMapSource[];
  customActions?: readonly PanoCustomActionDefinition[];
  onPreviewCustomAction?: (event: ProjectCustomActionEvent) => void | Promise<void>;
  /** Controlled document. Empty scenes are allowed while authoring, but cannot be exported. */
  value?: PanoProjectDefinition;
  /**
   * Opt-in IndexedDB draft for an uncontrolled editor.
   * Host-managed and controlled documents ignore it. The key isolates workspaces;
   * it is not derived from a folder name.
   */
  draftKey?: string;
  defaultValue?: PanoProjectDefinition;
  onChange?: (project: PanoProjectDefinition) => void;
  onSave?: (project: PanoProjectDefinition) => void | Promise<void>;
  /** HTTP(S) resource root for host-owned projects; local directories use their own root. */
  baseUrl?: string;
  requestInit?: JsonRequestOptions["requestInit"];
  resolveAssetUrl?: AssetUrlResolver;
  resolvePopupAssetUrl?: PopupAssetUrlResolver;
  onImportPanorama?: (
    file: File,
    context: PanoImportContext,
  ) => Promise<PanoProjectSceneDefinition["source"]>;
  onPickAsset?: (request: PanoAssetRequest) => Promise<string | undefined>;
  onPickPopupAsset?: (request: PanoPopupAssetRequest) => Promise<string | undefined>;
  locale?: "en" | "zh-CN";
  /** Viewer backend. `webgl` forces the WebGL path; `auto` uses WebGPU when available. */
  renderer?: "auto" | "webgl";
  className?: string;
  style?: CSSProperties & { [variable: `--pne-${string}`]: string | number };
};
