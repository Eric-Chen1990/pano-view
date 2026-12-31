import type { RootState } from "@react-three/fiber";
import { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { Texture } from "three";
import { getTextureAnisotropy } from "../renderer-capabilities";
import { PortalTileViewportContext } from "../hotspot/portal-host";
import type { TextureEntrySnapshot } from "./types";
import { devicePerformance } from "../performance/device";
import { configureMipmappedTexture, tileTextureKey, type TextureAddress, type TileTextureManager } from "./texture-manager";

export function configureTilePreviewTexture(texture: Texture, gl: RootState["gl"]) {
  configureMipmappedTexture(texture, getTextureAnisotropy(gl));
}

type PreviewState = { pending: boolean; showDetail: boolean };
type CoverageManager = Pick<TileTextureManager, "areTexturesLoaded">;

export function tileDisplayState(
  preview: PreviewState,
  layers: string[][],
  manager: CoverageManager,
) {
  // Give the preview first use of the connection. A timeout allows downloads,
  // but partial tiles still need a preview or a complete layer behind them.
  if (!preview.showDetail) return preview.pending ? "wait" : "load";
  if (preview.pending && !layers.some((keys) => manager.areTexturesLoaded(keys))) return "load";
  return "show";
}

export function useTileDisplay<A extends TextureAddress>(
  preview: PreviewState,
  layers: { addresses: A[] }[],
  manager: CoverageManager,
  resolveUrl: (address: A) => string,
) {
  const checkLayers = preview.pending && preview.showDetail;
  const keys = useMemo(() => checkLayers
    ? layers.map(({ addresses }) => addresses.map((address) => tileTextureKey(resolveUrl(address), address)))
    : [], [checkLayers, layers, resolveUrl]);
  const display = tileDisplayState(preview, keys, manager);
  // Texture updates normally render just the affected mesh. Notify the parent
  // once a whole layer can stand in for the delayed preview, even in demand mode.
  const [, refresh] = useReducer((revision: number) => revision + 1, 0);
  const checkCoverage = useCallback(() => {
    if (keys.some((layer) => manager.areTexturesLoaded(layer))) refresh();
    return undefined;
  }, [keys, manager]);
  return {
    loadTiles: display !== "wait",
    showDetail: display === "show",
    checkCoverage: checkLayers && display === "load" ? checkCoverage : undefined,
  };
}

/** Let the preview keep priority while reserving at most two requests for the center. */
export function useStartupTileRequests<A extends TextureAddress>(
  enabled: boolean,
  layers: { addresses: A[] }[],
  manager: Pick<TileTextureManager<A>, "acquire">,
  resolveUrl: (address: A) => string,
) {
  const started = useRef(false);
  const layer = layers.at(-1);
  useEffect(() => {
    if (!enabled || started.current || !layer?.addresses.length || devicePerformance().slowNetwork) return;
    started.current = true;
    const releases = layer.addresses.slice(0, 2).map((address) => {
      const url = resolveUrl(address);
      return manager.acquire(tileTextureKey(url, address), url, address, () => {});
    });
    return () => {
      for (const release of releases) release();
    };
  }, [enabled, layer, manager, resolveUrl]);
}

export function useManagedTexture<
  TAddress extends { width: number; height: number },
>(
  manager: Pick<TileTextureManager<TAddress>, "acquire" | "getSnapshot">,
  key: string,
  url: string,
  address: TAddress,
  rank?: (key: string) => number,
): TextureEntrySnapshot {
  const priority = useContext(PortalTileViewportContext)?.priority;
  const rankRef = useRef(rank);
  rankRef.current = rank;
  const [managedState, setManagedState] = useState(() => ({
    manager,
    key,
    url,
    snapshot: manager.getSnapshot(key),
  }));

  const snapshot =
    managedState.manager === manager &&
    managedState.key === key &&
    managedState.url === url
      ? managedState.snapshot
      : manager.getSnapshot(key);

  useEffect(
    () =>
      manager.acquire(key, url, address, (nextSnapshot) => {
        setManagedState({
          manager,
          key,
          url,
          snapshot: nextSnapshot,
        });
      }, priority, () => rankRef.current?.(key) ?? 0),
    [key, manager, priority, url],
  );

  return snapshot;
}
