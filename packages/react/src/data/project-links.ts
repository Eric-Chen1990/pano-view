import { isRecord } from "../../../../shared/viewer-config";
import type { PanoMapDefinition } from "./map";
import type {
  LazyPanoProject,
  LazyPanoProjectSceneIndex,
  LoadedPanoProject,
  LoadedProjectScene,
  PanoFloorDefinition,
  ProjectSceneQuery,
} from "./project";

const SCENE_QUERY_LIMIT = 50;
const PREFETCH_LIMIT = 2;

function isLazy(project: LoadedPanoProject | LazyPanoProject): project is LazyPanoProject {
  return "sceneIndex" in project && typeof project.loadScene === "function";
}

function sceneTargets(action: unknown): string[] {
  if (!isRecord(action)) return [];
  if (action.type === "scene" && typeof action.sceneId === "string") return [action.sceneId];
  if (action.type !== "branch") return [];
  return [...sceneTargets(action.then), ...sceneTargets(action.else)];
}

/** Interactive click edges stored on a scene object. Invalid targets are skipped. */
export function clickSceneTargets(
  raw: { hotspots?: unknown },
  selfId: string,
  sceneIds: ReadonlySet<string>,
): string[] {
  if (!Array.isArray(raw.hotspots)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const hotspot of raw.hotspots) {
    if (!isRecord(hotspot) || hotspot.interactive === false) continue;
    const events = isRecord(hotspot.events) ? hotspot.events : undefined;
    const click = events && "click" in events ? events.click : hotspot.action;
    for (const target of sceneTargets(click)) {
      if (target === selfId || !sceneIds.has(target) || seen.has(target)) continue;
      seen.add(target);
      result.push(target);
    }
  }
  return result;
}

export function selectPrefetchSceneIds(
  sceneId: string,
  preferredIds: readonly string[],
  linkedIds: readonly string[],
  sequentialIds: readonly string[],
): string[] {
  const seen = new Set<string>([sceneId]);
  const result: string[] = [];
  const push = (id: string) => {
    if (seen.has(id) || result.length >= PREFETCH_LIMIT) return;
    seen.add(id);
    result.push(id);
  };
  for (const id of preferredIds) push(id);
  const fallback = linkedIds.length > 0 ? linkedIds : sequentialIds;
  for (const id of fallback) push(id);
  return result;
}

export function projectSceneCatalog(
  project: LoadedPanoProject | LazyPanoProject,
): readonly LazyPanoProjectSceneIndex[] {
  if (isLazy(project)) return project.sceneIndex;
  return project.scenes.map((entry) => sceneCatalogEntry(entry));
}

function sceneCatalogEntry(entry: LoadedProjectScene): LazyPanoProjectSceneIndex {
  return {
    id: entry.scene.id,
    ...(entry.title === undefined ? {} : { title: entry.title }),
    ...(entry.floorId === undefined ? {} : { floorId: entry.floorId }),
    ...(entry.zone === undefined ? {} : { zone: entry.zone }),
  };
}

export function projectSceneLinkMap(
  project: LoadedPanoProject | LazyPanoProject,
): ReadonlyMap<string, readonly string[]> {
  if (isLazy(project)) {
    return new Map(project.sceneIndex.map((scene) => [scene.id, project.sceneLinks(scene.id)]));
  }
  const ids = new Set(project.scenes.map((entry) => entry.scene.id));
  return new Map(project.scenes.map((entry) => [
    entry.scene.id,
    clickSceneTargets({ hotspots: entry.hotspots }, entry.scene.id, ids),
  ]));
}

/** Fewest click-hops. The result includes `from` and `to`. Missing scenes and unreachable targets return null. */
export function findProjectScenePath(
  project: LoadedPanoProject | LazyPanoProject,
  from: string,
  to: string,
  options: { avoid?: readonly string[] } = {},
): readonly string[] | null {
  const links = projectSceneLinkMap(project);
  if (!links.has(from) || !links.has(to)) return null;
  if (from === to) return [from];
  const blocked = new Set(options.avoid ?? []);
  blocked.delete(from);
  blocked.delete(to);
  const previous = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index]!;
    for (const next of links.get(id) ?? []) {
      if (previous.has(next) || blocked.has(next)) continue;
      previous.set(next, id);
      if (next === to) {
        const path = [to];
        let cursor: string | null = id;
        while (cursor) {
          path.push(cursor);
          cursor = previous.get(cursor) ?? null;
        }
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

/** Search the lightweight catalog. This does not fetch scene descriptions. */
export function queryProjectScenes(
  project: LoadedPanoProject | LazyPanoProject,
  query: ProjectSceneQuery = {},
): readonly LazyPanoProjectSceneIndex[] {
  const limit = query.limit === undefined ? SCENE_QUERY_LIMIT : query.limit;
  if (!Number.isFinite(limit) || limit <= 0) return [];
  const text = query.text?.trim().toLocaleLowerCase();
  const result: LazyPanoProjectSceneIndex[] = [];
  for (const scene of projectSceneCatalog(project)) {
    if (query.floorId !== undefined && scene.floorId !== query.floorId) continue;
    if (query.zone !== undefined && scene.zone !== query.zone) continue;
    if (text) {
      const title = scene.title?.toLocaleLowerCase() ?? "";
      if (!scene.id.toLocaleLowerCase().includes(text) && !title.includes(text)) continue;
    }
    result.push(scene);
    if (result.length >= limit) break;
  }
  return result;
}

/** Floor map when that floor has one; otherwise the legacy project map. */
export function projectFloorMap(
  project: { floors?: readonly PanoFloorDefinition[]; map?: PanoMapDefinition },
  floorId?: string,
): PanoMapDefinition | undefined {
  if (floorId !== undefined) {
    const floor = project.floors?.find((entry) => entry.id === floorId);
    if (floor?.map) return floor.map;
  }
  return project.map;
}
