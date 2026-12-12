import { fitImageTexture, getMaxTextureSize, getTextureAnisotropy } from "../renderer-capabilities";
import { useThree, type RootState } from "@react-three/fiber";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
} from "react";
import type { ReactNode } from "react";
import { TileTextureManager, type TextureAddress } from "./texture-manager";
import { devicePerformance } from "../performance/device";

const TileTextureManagerContext = createContext<
  TileTextureManager<TextureAddress> | null
>(null);

export type TileTextureManagerProviderProps = {
  children?: ReactNode;
  /** Shared viewer-wide GPU budget. By default the viewer sizes it for the device. */
  maxTextureMemoryMb?: number;
  /** Shared request limit. By default the viewer tunes concurrency. */
  maxConcurrentLoads?: number;
};

export function tileManagerLimits(
  gl: RootState["gl"], memory: number | undefined, concurrency: number | undefined, defaultConcurrency: number,
) {
  const device = devicePerformance();
  const strong = device.strong && getMaxTextureSize(gl) >= 8192;
  const defaultBytes = strong || !device.strong ? device.tileBytes : 128 * 1024 * 1024;
  const initial = device.slowNetwork || device.constrained ? Math.min(defaultConcurrency, 3)
    : strong && device.fastNetwork ? Math.max(defaultConcurrency, 6) : defaultConcurrency;
  return {
    maxBytes: memory === undefined || !Number.isFinite(memory) ? defaultBytes : Math.max(1, memory) * 1024 * 1024,
    autoMemory: memory === undefined,
    concurrency: concurrency === undefined || !Number.isFinite(concurrency) ? initial : Math.max(1, Math.floor(concurrency)),
    autoConcurrency: concurrency === undefined,
  };
}

/**
 * Provides one tile cache for a panorama scene controller. Keeping this scope
 * at the viewer level prevents a leaving and entering scene from each claiming
 * an independent texture-memory budget.
 */
export function TileTextureManagerProvider({
  children,
  maxTextureMemoryMb,
  maxConcurrentLoads,
}: TileTextureManagerProviderProps) {
  const gl = useThree((state) => state.gl);
  const anisotropy = getTextureAnisotropy(gl);
  const manager = useMemo(
    () =>
      new TileTextureManager<TextureAddress>({
        anisotropy,
        fitTexture: (texture) => fitImageTexture(gl, texture),
        ...tileManagerLimits(gl, maxTextureMemoryMb, maxConcurrentLoads, 4),
        retryCount: 1,
      }),
    [anisotropy, gl, maxConcurrentLoads, maxTextureMemoryMb],
  );

  useEffect(() => {
    manager.resume();
    return () => manager.dispose();
  }, [manager]);

  return (
    <TileTextureManagerContext.Provider value={manager}>
      {children}
    </TileTextureManagerContext.Provider>
  );
}

export function useSharedTileTextureManager() {
  return useContext(TileTextureManagerContext);
}
