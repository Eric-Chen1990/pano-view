import type { ViewerConfig } from "../../../../shared/viewer-config";
import { isLazyPanoProject, loadPanoProject, type PanoProjectDefinition } from "./project";

export type ProjectCatalogSource = "viewerUrl" | "viewerConfig";

export type ProjectCatalogMeasurement = {
  sceneCount: number;
  source: ProjectCatalogSource;
  /** UTF-8 size of the project document before parsing. */
  manifestBytes: number;
  /** Time to index the document in lazy mode. Scene descriptions are not fetched. */
  parseMs: number;
  /** Loader LRU size after indexing. Indexing does not retain scene descriptions. */
  cachedSceneCount: number;
};

const arrow = {
  id: "next",
  type: "graphic" as const,
  position: { yaw: 0, pitch: 0 },
  graphic: { kind: "arrow" as const },
};

/** Synthetic catalog used by the scale measurement. Scenes 0 and 1 point at each other. */
export function buildScaleProject(input: {
  sceneCount: number;
  source: ProjectCatalogSource;
  viewerConfig: ViewerConfig;
}): PanoProjectDefinition {
  return {
    schemaVersion: 1,
    initialSceneId: "0",
    scenes: Array.from({ length: input.sceneCount }, (_, index) => ({
      id: String(index),
      title: `Scene ${index}`,
      source: input.source === "viewerUrl"
        ? { viewerUrl: `${index}/viewer.json` }
        : { viewerConfig: input.viewerConfig },
      ...(index === 0 && input.sceneCount > 1
        ? { hotspots: [{ ...arrow, action: { type: "scene" as const, sceneId: "1" } }] }
        : index === 1
          ? { hotspots: [{ ...arrow, id: "back", action: { type: "scene" as const, sceneId: "0" } }] }
          : {}),
    })),
  };
}

/**
 * Measure manifest weight and lazy index time.
 * This does not download panoramas, decode previews, or upload textures.
 */
export async function measureProjectCatalog(input: {
  sceneCount: number;
  source: ProjectCatalogSource;
  viewerConfig: ViewerConfig;
}): Promise<ProjectCatalogMeasurement> {
  const definition = buildScaleProject(input);
  const manifestBytes = new TextEncoder().encode(JSON.stringify(definition)).length;
  const started = performance.now();
  const project = await loadPanoProject(definition, {
    baseUrl: "https://scale.local/",
    mode: "lazy",
  });
  const parseMs = performance.now() - started;
  if (!isLazyPanoProject(project)) throw new Error("Expected a lazy project");
  return {
    sceneCount: input.sceneCount,
    source: input.source,
    manifestBytes,
    parseMs,
    cachedSceneCount: project.cachedSceneCount(),
  };
}
