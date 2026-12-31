import { StartupPresentationContext } from "../performance/startup-presentation";
import { PanoBlurLayer } from "../blur/layer";
import { SceneLoadSourceContext, useStandaloneSceneLoad } from "../scene-load-progress";
import { detailPixelRatio, PanoramaDetailDpr } from "../performance/adaptive-dpr";
import { fitImageTexture, getTextureAnisotropy } from "../renderer-capabilities";
import { cameraInSourceSpace, useLevelRotation } from "../level-rotation";
import { useFrame, useThree } from "@react-three/fiber";
import { CompareHostContext, CompareSourceSideContext } from "../compare/view";
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BackSide, Frustum, Matrix4, PerspectiveCamera, Texture, Vector3, type Box3, type Group, type WebGLRenderer } from "three";
import type { EquirectCoverage } from "../../../../shared/equirect-coverage";
import type { StereoFrame } from "../../../../shared/stereo-frame";
import { resolveAssetUrl } from "../asset-url";
import { CompareIntroDetailContext, useLittlePlanetSource } from "../little-planet/host";
import { PanoBasicMaterial } from "../pano-filter/pano-basic-material";
import { PortalTileViewportContext } from "../hotspot/portal-host";
import { PanoQualityContext, PanoQualitySceneContext } from "../performance/quality-context";
import { useSceneDetailReporter } from "../scene-detail";
import {
  mipmappedTextureBytes,
  TileTextureManager,
  tileTextureKey,
} from "../tile/texture-manager";
import { tileManagerLimits, useSharedTileTextureManager } from "../tile/texture-manager-context";
import { getWebVRHotspotView, WebVRRuntimeContext } from "../webvr/host";
import { createStereoTileView, stereoTileSignature, type TileFrustum } from "../tile/stereo-view";
import { rankVisibleTiles, tileReservation } from "../tile/selection";
import { configureTilePreviewTexture, useManagedTexture, useStartupTileRequests, useTileDisplay } from "../tile/texture-hooks";
import { STARTUP_PREVIEW_HEAD_START_MS, usePreviewTexture } from "../preview-texture";
import { useRegisterCoverage, useRegisterSurface } from "../projection/host";
import { applySphereTileStereo, stereoEyeFromRender } from "../projection/stereo-texture";
import { DEFAULT_PANORAMA_RADIUS } from "../panorama-radius";
import {
  coveredSphereTiles,
  parseSphereMultires,
  preferredSphereLevel,
  preferredSphereLevelForHeight,
  resolveSphereTemplateUrl,
  sphereTileAddresses,
  sphereTileBounds,
  sphereTileGeometry,
  sphereTileKey,
} from "./layout";
import type {
  SphereTileAddress,
  SphereTileMultiresConfig,
  SphereTileProps,
} from "./types";

type Layer = { level: number; addresses: SphereTileAddress[] };
type Candidate = { address: SphereTileAddress; bounds: Box3 };

function collectLayerAddresses(
  candidates: Candidate[],
  budget: number,
  includes: (bounds: Box3) => boolean,
) {
  const addresses: SphereTileAddress[] = [];
  let bytes = 0;
  for (const { address, bounds } of candidates) {
    if (!includes(bounds)) continue;
    bytes += mipmappedTextureBytes(address.width, address.height);
    if (bytes > budget) return null;
    addresses.push(address);
  }
  return { addresses, bytes };
}

export function selectSphereTileLayers({
  candidates,
  preferredLevel,
  budget,
  visibleFrustum,
  paddedFrustum,
  keepBase,
}: {
  candidates: Candidate[][];
  preferredLevel: number;
  budget: number;
  visibleFrustum: TileFrustum;
  paddedFrustum: TileFrustum;
  keepBase: boolean;
}): Layer[] {
  const layers: Layer[] = [];
  let residentBytes = 0;
  let baseBytes = 0;
  for (let level = 0; level <= preferredLevel; level++) {
    const layer = collectLayerAddresses(
      candidates[level]!,
      budget - residentBytes,
      (bounds) => (level === 0 && keepBase) || paddedFrustum.intersectsBox(bounds),
    );
    if (!layer) break;
    if (level === 0) baseBytes = layer.bytes;
    residentBytes += layer.bytes;
    layers.push({ level, addresses: layer.addresses });
  }

  const base = layers[0];
  if (!base) return layers;

  // Intermediate layers can consume the budget even when the base and every
  // visible tile at a sharper level fit together.
  const detailBudget = budget - baseBytes;
  for (let level = preferredLevel; level >= layers.length; level--) {
    const target = collectLayerAddresses(
      candidates[level]!,
      detailBudget,
      (bounds) => visibleFrustum.intersectsBox(bounds),
    );
    if (!target?.addresses.length) continue;
    const padding = collectLayerAddresses(
      candidates[level]!,
      detailBudget - target.bytes,
      (bounds) => paddedFrustum.intersectsBox(bounds) && !visibleFrustum.intersectsBox(bounds),
    );
    const addresses = padding
      ? target.addresses.concat(padding.addresses)
      : target.addresses;
    return [base, { level, addresses }];
  }
  return layers;
}

export function sphereTileViewShouldRefresh(input: {
  loadModeChanged: boolean;
  managerChanged: boolean;
  elapsedMs: number;
  viewUnchanged: boolean;
}): boolean {
  if (input.loadModeChanged || input.managerChanged) {
    return true;
  }
  if (input.elapsedMs < 100 || input.viewUnchanged) {
    return false;
  }
  return true;
}

function SpherePatch({
  address,
  texture,
  yawOffset,
  coverage,
  stereo,
  stereoPreview = "left",
  preview = false,
  hidden = false,
}: {
  address: SphereTileAddress;
  texture: Texture;
  yawOffset: number;
  coverage?: EquirectCoverage;
  stereo?: StereoFrame;
  stereoPreview?: "left" | "right";
  preview?: boolean;
  hidden?: boolean;
}) {
  const geometry = useMemo(
    () =>
      sphereTileGeometry(
        address,
        yawOffset,
        DEFAULT_PANORAMA_RADIUS + (preview ? 0.05 : 0),
        coverage,
      ),
    [address, coverage, yawOffset, preview],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  const previewEye = stereoPreview === "right" ? 1 : 0;
  useLayoutEffect(() => {
    applySphereTileStereo(texture, stereo, previewEye);
  }, [previewEye, stereo, texture]);
  return (
    <mesh
      geometry={geometry}
      visible={!hidden}
      renderOrder={preview ? -1000 : -900 + address.level}
      onBeforeRender={(renderer, _scene, camera) => {
        applySphereTileStereo(texture, stereo, stereoEyeFromRender(renderer as WebGLRenderer, camera, previewEye));
      }}
    >
      <PanoBasicMaterial
        map={texture}
        side={BackSide}
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

const ManagedPatch = memo(function ManagedPatch({
  address,
  manager,
  resolveUrl,
  rank,
  yawOffset,
  coverage,
  stereo,
  stereoPreview,
  hidden,
  onPaintable,
}: {
  address: SphereTileAddress;
  manager: Pick<TileTextureManager<SphereTileAddress>, "acquire" | "getSnapshot">;
  resolveUrl: (address: SphereTileAddress) => string;
  rank: (key: string) => number;
  yawOffset: number;
  coverage?: EquirectCoverage;
  stereo?: StereoFrame;
  stereoPreview?: "left" | "right";
  hidden: boolean;
  onPaintable: (address: SphereTileAddress) => (() => void) | undefined;
}) {
  const url = resolveUrl(address);
  const snapshot = useManagedTexture(
    manager,
    tileTextureKey(url, address),
    url,
    address,
    rank,
  );
  useEffect(() => {
    if (snapshot.texture) return onPaintable(address);
  }, [address, snapshot.texture, onPaintable]);
  return snapshot.texture ? (
    <SpherePatch
      address={address}
      texture={snapshot.texture}
      yawOffset={yawOffset}
      coverage={coverage}
      stereo={stereo}
      stereoPreview={stereoPreview}
      hidden={hidden}
    />
  ) : null;
});

function SphereTileSource({
  config,
  baseUrl,
  previewUrl,
  urlTemplate = "tiles/%l/%h_%v.webp",
  indexBase = 1,
  resolveTileUrl,
  yawOffset = 0,
  coverage,
  stereo,
  stereoPreview = "left",
  levelCorrection,
  blurRegions,
  maxTextureMemoryMb,
  maxConcurrentLoads,
  retryCount = 1,
  loadMode = "full",
  visible = true,
  onReady,
  onPreviewError,
  onLoadProgress,
  onTileError,
  onLevelChange,
}: Omit<SphereTileProps, "multires"> & { config: SphereTileMultiresConfig }) {
  const root = useThree();
  const { camera, gl } = root;
  const rotation = useLevelRotation(levelCorrection);
  const inverse = useMemo(() => rotation?.clone().invert() ?? null, [rotation]);
  const sourceCamera = useMemo(() => new PerspectiveCamera(), []);
  const compareHost = useContext(CompareHostContext);
  const compareSide = useContext(CompareSourceSideContext);
  const portalViewport = useContext(PortalTileViewportContext);
  const startup = useContext(StartupPresentationContext);
  const startupEligible = visible && !portalViewport && !compareSide && loadMode === "full";
  const qualityTrace = useContext(PanoQualityContext);
  const detailTarget = useContext(PanoramaDetailDpr);
  const qualitySceneId = useContext(PanoQualitySceneContext);
  const vr = useContext(WebVRRuntimeContext);
  const introDetail = useContext(CompareIntroDetailContext);
  const anisotropy = getTextureAnisotropy(gl);
  const effectivePreviewUrl = previewUrl ? resolveAssetUrl(baseUrl, previewUrl) : "";
  const previewState = usePreviewTexture(
    effectivePreviewUrl,
    configureTilePreviewTexture,
    onPreviewError,
    {
      showPreviewFirst: visible && !compareSide,
      detailHeadStartMs: startupEligible && startup && !startup.isFinished() ? STARTUP_PREVIEW_HEAD_START_MS : undefined,
    },
  );
  const { texture: preview, failure: previewFailure } = previewState;
  const callbacks = useRef({
    onReady,
    onLoadProgress,
    onTileError,
    onLevelChange,
  });
  callbacks.current = { onReady, onLoadProgress, onTileError, onLevelChange };
  const sharedManager = useSharedTileTextureManager();
  const ownedManager = useMemo(
    () =>
      new TileTextureManager<SphereTileAddress>({
        anisotropy,
        fitTexture: (texture) => fitImageTexture(gl, texture),
        ...tileManagerLimits(gl, maxTextureMemoryMb, maxConcurrentLoads, 4),
        retryCount: Math.max(
          0,
          Math.floor(Number.isFinite(retryCount) ? retryCount : 1),
        ),
        onProgress: (progress) => callbacks.current.onLoadProgress?.(progress),
        onError: (error) => callbacks.current.onTileError?.(error),
      }),
    [anisotropy, gl, maxTextureMemoryMb, maxConcurrentLoads, retryCount],
  );
  const manager = sharedManager ?? ownedManager;
  const owner = useMemo(() => ({}), [manager]);
  const budgetShare = compareSide ? 2 : 1;
  const baseBudget = manager.memoryBudgetBytes / budgetShare;
  const ranks = useRef(new Map<string, number>());
  const getRank = useCallback((key: string) => ranks.current.get(key) ?? 0, []);
  const loadKey = useMemo(() => ({ manager, loadMode }), [manager, loadMode]);
  const load = useStandaloneSceneLoad(loadKey, visible);
  const sceneLoad = useContext(SceneLoadSourceContext);
  useEffect(() => () => startup?.detach(loadKey), [startup, loadKey]);
  const readyRef = useRef(false);
  const ready = useCallback(() => {
    if (!readyRef.current) {
      readyRef.current = true;
      callbacks.current.onReady?.();
    }
  }, []);
  useEffect(() => {
    if (preview) {
      load.current?.ready();
      ready();
    }
  }, [load, preview, ready]);
  useEffect(() => {
    manager.resume();
    return () => {
      manager.unreserve(owner);
      if (manager === ownedManager) {
        manager.dispose();
        return;
      }
      queueMicrotask(() => manager.releaseUnused());
    };
  }, [manager, ownedManager, owner]);
  const resolveUrl = useMemo(
    () => (address: SphereTileAddress) =>
      resolveAssetUrl(
        baseUrl,
        resolveTileUrl
          ? resolveTileUrl(address)
          : resolveSphereTemplateUrl(urlTemplate, address, indexBase),
      ),
    [baseUrl, resolveTileUrl, urlTemplate, indexBase],
  );
  const candidates = useMemo(
    () =>
      config.levels.map((level, index) =>
        sphereTileAddresses(level, index, config.tileSize).map((address) => ({
          address,
          bounds: sphereTileBounds(address, yawOffset, coverage),
        })),
      ),
    [config, coverage, yawOffset],
  );
  const boundsByAddress = useMemo(() => new Map(candidates.flatMap((level) =>
    level.map(({ address, bounds }) => [address, bounds] as const))), [candidates]);
  const [layers, setLayers] = useState<Layer[]>([]);
  const { loadTiles, showDetail, checkCoverage } = useTileDisplay(previewState, layers, manager, resolveUrl);
  useStartupTileRequests(
    startupEligible && startup !== null && !startup.isFinished() && !sceneLoad && !loadTiles && previewState.pending,
    layers, manager, resolveUrl,
  );
  const paintedBase = useRef(new Set<string>());
  const handedOffWithBase = useRef(false);
  const baseTileCount = candidates[0]!.length;
  const detailReporter = useSceneDetailReporter();
  // Scenes uses this readiness signal to replace an entire outgoing panorama.
  const requireFullCoverage = detailReporter !== null;
  const previewUnavailable = !effectivePreviewUrl || !!previewFailure;
  const useFullBase = requireFullCoverage && previewUnavailable && loadMode !== "preview";
  const introRoot = useRef<Group>(null);
  useRegisterCoverage(coverage, visible);
  useRegisterSurface(introRoot, visible);
  useLittlePlanetSource(visible && loadMode === "full" && !compareSide && sceneLoad !== null, loadKey, () =>
    preview || (useFullBase && paintedBase.current.size === baseTileCount)
      ? introRoot.current
      : null);
  const baseFits = useMemo(() => candidates[0]!.reduce((bytes, { address }) =>
    bytes + mipmappedTextureBytes(address.width, address.height), 0) <= baseBudget, [baseBudget, candidates]);
  useEffect(() => {
    if (!baseFits) introDetail?.settle();
  }, [baseFits, introDetail]);
  useEffect(() => {
    if (!previewUnavailable) return;
    if (loadMode === "preview") {
      load.current?.fail(previewFailure?.error ?? new Error("Tiled panorama preview is missing"));
    } else if (useFullBase && !baseFits) {
      sceneLoad?.fail(new Error("The lowest-resolution panorama layer exceeds the tile texture budget"));
    } else if (useFullBase) {
      sceneLoad?.measure(0, baseTileCount);
    }
  }, [baseFits, baseTileCount, load, loadMode, previewFailure, previewUnavailable, sceneLoad, useFullBase]);
  const onPaintable = useCallback((address: SphereTileAddress) => {
    if (!showDetail) return checkCoverage?.();
    const prepareIntro = baseFits && introDetail?.isPending() === true;
    if (!requireFullCoverage && !prepareIntro) {
      load.current?.ready();
      ready();
      return;
    }
    if (address.level !== 0 || (!prepareIntro && readyRef.current)) return;
    const key = sphereTileKey(address);
    const painted = paintedBase.current;
    painted.add(key);
    if (useFullBase) sceneLoad?.measure(painted.size, baseTileCount);
    if (painted.size === baseTileCount) {
      if (requireFullCoverage) handedOffWithBase.current = true;
      ready();
      introDetail?.settle();
    }
    return () => { painted.delete(key); };
  }, [baseFits, baseTileCount, checkCoverage, introDetail, load, ready, requireFullCoverage, sceneLoad, showDetail, useFullBase]);
  const previewAddress = useMemo(
    () => sphereTileAddresses({ width: 2, height: 1 }, 0, 2)[0]!,
    [],
  );
  const detailReporterRef = useRef(detailReporter);
  detailReporterRef.current = detailReporter;
  const targetKeysRef = useRef<string[]>([]);
  // Undefined until the first full LOD pick so cold starts are not held on level 0.
  const preferredLevelRef = useRef<number | undefined>(undefined);
  const [hiddenKeys, setHiddenKeys] = useState(() => new Set<string>());
  const selectedLayersRef = useRef<Layer[]>([]);
  const coverageRevision = useRef(-1);
  const hiddenToken = useRef("");
  const scratch = useMemo(
    () => ({
      camera: new PerspectiveCamera(),
      visibleFrustum: new Frustum(),
      paddedFrustum: new Frustum(),
      stereo: createStereoTileView(),
      stereoSignature: "",
      direction: new Vector3(),
      budget: NaN,
      priority: -1,
      padding: 0,
      matrix: new Matrix4(),
      projection: new Matrix4(),
      quaternion: camera.quaternion.clone(),
      fov: NaN,
      width: 0,
      height: 0,
      dpr: 0,
      time: -Infinity,
      token: "",
      level: -1,
      loadMode: "",
      initialBaseOnly: false,
      resolveUrl: null as typeof resolveUrl | null,
      manager: null as Pick<
        TileTextureManager<SphereTileAddress>,
        "acquire" | "getSnapshot" | "revision"
      > | null,
    }),
    [camera, candidates],
  );
  useEffect(() => {
    preferredLevelRef.current = undefined;
    selectedLayersRef.current = [];
    coverageRevision.current = -1;
    hiddenToken.current = "";
    setHiddenKeys(new Set());
  }, [candidates]);
  const lodCatchUpTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (lodCatchUpTimerRef.current !== null) {
      window.clearTimeout(lodCatchUpTimerRef.current);
      lodCatchUpTimerRef.current = null;
    }
  }, []);

  useFrame((state, _delta, frame) => {
    const pane = compareSide && compareHost?.getPane(root.camera, root.size, gl.getPixelRatio(), compareSide);
    const head = vr && !pane && !compareSide && !portalViewport ? getWebVRHotspotView(vr, gl.xr.isPresenting) : null;
    const stereoSignature = stereoTileSignature(head);
    const worldCamera = stereoSignature && head ? head.camera : pane ? pane.camera : root.camera;
    const size = portalViewport ?? (pane ? pane.rect : root.size);
    if (!(worldCamera instanceof PerspectiveCamera)) return;
    const camera = cameraInSourceSpace(worldCamera, inverse, sourceCamera);
    const now = performance.now(),
      dpr = portalViewport ? 1 : detailPixelRatio(gl.getPixelRatio(), compareSide ? null : detailTarget);
    manager.sampleFrame(state.clock.elapsedTime * 1000, frame?.session.frameRate);
    const priority = portalViewport ? portalViewport.priority() : visible ? 3 : 2;
    const budget = manager.selectionBudget(owner, priority, budgetShare);
    const padding = manager.prefetchPadding;
    const managerChanged = scratch.manager !== manager || scratch.resolveUrl !== resolveUrl ||
      scratch.budget !== budget || scratch.priority !== priority || scratch.padding !== padding ||
      scratch.stereoSignature !== stereoSignature;
    const prepareIntro = baseFits && introDetail?.isPending() === true;
    const initialBaseOnly = prepareIntro || (useFullBase && baseFits && !readyRef.current);
    const loadModeChanged = scratch.loadMode !== loadMode || scratch.initialBaseOnly !== initialBaseOnly;
    const viewUnchanged =
      scratch.fov === camera.fov &&
      scratch.projection.equals(camera.projectionMatrix) &&
      scratch.width === size.width &&
      scratch.height === size.height &&
      scratch.dpr === dpr &&
      scratch.quaternion.angleTo(camera.quaternion) < 0.0001;
    const shouldRefresh = sphereTileViewShouldRefresh({
      loadModeChanged,
      managerChanged,
      elapsedMs: now - scratch.time,
      viewUnchanged,
    });
    if (!shouldRefresh && !viewUnchanged && lodCatchUpTimerRef.current === null) {
      const delay = Math.max(0, 100 - (now - scratch.time));
      lodCatchUpTimerRef.current = window.setTimeout(() => {
        lodCatchUpTimerRef.current = null;
        state.invalidate();
      }, delay);
    } else if (shouldRefresh && lodCatchUpTimerRef.current !== null) {
      window.clearTimeout(lodCatchUpTimerRef.current);
      lodCatchUpTimerRef.current = null;
    }
    if (shouldRefresh) {
      const reset = managerChanged || loadModeChanged;
      scratch.time = now;
      scratch.fov = camera.fov;
      scratch.projection.copy(camera.projectionMatrix);
      scratch.width = size.width;
      scratch.height = size.height;
      scratch.dpr = dpr;
      scratch.quaternion.copy(camera.quaternion);
      scratch.manager = manager;
      scratch.resolveUrl = resolveUrl;
      scratch.loadMode = loadMode;
      scratch.initialBaseOnly = initialBaseOnly;
      scratch.stereoSignature = stereoSignature;
      scratch.budget = budget;
      scratch.priority = priority;
      scratch.padding = padding;
      if (stereoSignature && head) scratch.stereo.update(head, inverse, padding);
      scratch.camera.copy(camera, false);
      scratch.camera.updateMatrixWorld();
      scratch.matrix.multiplyMatrices(
        scratch.camera.projectionMatrix,
        scratch.camera.matrixWorldInverse,
      );
      scratch.visibleFrustum.setFromProjectionMatrix(
        scratch.matrix, scratch.camera.coordinateSystem, scratch.camera.reversedDepth,
      );
      scratch.camera.fov = Math.min(179, camera.fov + padding);
      scratch.camera.updateProjectionMatrix();
      scratch.matrix.multiplyMatrices(
        scratch.camera.projectionMatrix,
        scratch.camera.matrixWorldInverse,
      );
      scratch.paddedFrustum.setFromProjectionMatrix(
        scratch.matrix, scratch.camera.coordinateSystem, scratch.camera.reversedDepth,
      );
      const selectingFullLod = loadMode === "full" && !initialBaseOnly;
      const preferredLevel =
        loadMode === "preview"
          ? -1
          : loadMode === "base" || initialBaseOnly
            ? 0
            : stereoSignature
              ? preferredSphereLevelForHeight(
                config.levels,
                scratch.stereo.sphereRequired * (coverage ? coverage.height / coverage.fullHeight : 1),
                preferredLevelRef.current,
              )
              : preferredSphereLevel(
                config.levels,
                size.height,
                dpr,
                camera.fov,
                size.width,
                preferredLevelRef.current,
                coverage,
              );
      // Preview / base-only picks must not seed hysteresis for the next full pass.
      if (selectingFullLod && preferredLevel >= 0) preferredLevelRef.current = preferredLevel;
      else if (loadMode === "preview") preferredLevelRef.current = undefined;
      const visibleFrustum = stereoSignature ? scratch.stereo.visible : scratch.visibleFrustum;
      const paddedFrustum = stereoSignature ? scratch.stereo.padded : scratch.paddedFrustum;
      const next = selectSphereTileLayers({
        candidates,
        preferredLevel,
        budget: initialBaseOnly ? baseBudget : budget,
        visibleFrustum,
        paddedFrustum,
        // Keep complete coverage after a preview-free scene handoff.
        keepBase: initialBaseOnly || (handedOffWithBase.current && !preview),
      });
      const selectedLayer = next[next.length - 1];
      const level = selectedLayer?.level ?? -1;
      const cacheKey = (address: SphereTileAddress) => tileTextureKey(resolveUrl(address), address);
      const alignment = (center: Vector3) => stereoSignature ? scratch.stereo.alignment(center) : scratch.direction.dot(center);
      camera.getWorldDirection(scratch.direction);
      const currentRanks = new Map<string, number>();
      const detail = [];
      for (const layer of next) {
        const band = initialBaseOnly ? 500 : layer.level === 0 ? 400 : layer.level === level ? 300 : 200;
        const ranked = rankVisibleTiles(layer.addresses.map((address) => ({
          address, bounds: boundsByAddress.get(address)!,
        })), visibleFrustum, alignment, cacheKey, band);
        layer.addresses = ranked.addresses;
        for (const [key, rank] of ranked.ranks) {
          currentRanks.set(key, Math.max(rank, currentRanks.get(key) ?? 0));
          if (layer === selectedLayer && rank >= band && loadMode === "full") detail.push(key);
        }
      }
      ranks.current = currentRanks;
      targetKeysRef.current = detail;
      if (loadMode === "preview") manager.unreserve(owner);
      else manager.reserve(owner, priority, tileReservation(next, cacheKey));
      if (level !== scratch.level) {
        scratch.level = level;
        if (level >= 0) callbacks.current.onLevelChange?.(level);
      }
      const token = next
        .map((layer) => layer.addresses.map(sphereTileKey).sort().join(","))
        .join(";");
      if (token !== scratch.token || reset) {
        scratch.token = token;
        selectedLayersRef.current = next;
        // Force a coverage pass for the new selection on the next revision check.
        coverageRevision.current = -1;
        setLayers(next);
      }
    }
    if (coverageRevision.current !== manager.revision || (!showDetail && hiddenToken.current)) {
      coverageRevision.current = manager.revision;
      const nextHidden = showDetail
        ? coveredSphereTiles(selectedLayersRef.current, (address) =>
          manager.getSnapshot(tileTextureKey(resolveUrl(address), address)).texture !== null)
        : new Set<string>();
      const nextToken = Array.from(nextHidden).sort().join(",");
      if (nextToken !== hiddenToken.current) {
        hiddenToken.current = nextToken;
        setHiddenKeys(nextHidden);
      }
    }
    if (previewUnavailable && showDetail && !readyRef.current) {
      const monitorSceneBase = initialBaseOnly && sceneLoad?.isLoading();
      if (monitorSceneBase || load.current?.isLoading()) {
        const addresses = monitorSceneBase
          ? candidates[0]!.map(({ address }) => address)
          : layers.flatMap((layer) => layer.addresses);
        const snapshots = addresses.map((address) =>
          manager.getSnapshot(tileTextureKey(resolveUrl(address), address)),
        );
        if (monitorSceneBase) {
          const failure = snapshots.find(({ status }) => status === "error");
          if (failure) sceneLoad?.fail(failure.error);
        } else if (snapshots[0] && snapshots.every(({ status }) => status === "error")) {
          load.current?.fail(snapshots[0].error);
        }
      }
    }
    const reporter = detailReporterRef.current;
    const targetKeys = targetKeysRef.current;
    const targetLoaded = showDetail && loadMode === "full" && targetKeys.length > 0 &&
      manager.areTexturesLoaded(targetKeys);
    if (targetLoaded && reporter?.isWaiting()) reporter.reportReady();
    if (startupEligible && startup && !startup.isFinished()) {
      startup.stage(loadKey, {
        drawable: preview !== null || (showDetail && (readyRef.current || targetLoaded)),
        detail: !initialBaseOnly && targetLoaded &&
          (detailTarget === null || gl.getPixelRatio() + 0.05 >= detailTarget),
        detailStarted: !initialBaseOnly && targetKeys.some((key) => manager.getSnapshot(key).texture !== null),
        failed: targetKeys.some((key) => manager.getSnapshot(key).status === "error"),
      });
    }
    if (qualityTrace?.recording && !portalViewport && !compareSide && loadMode !== "preview") {
      const expectedLevel = preferredLevelRef.current ?? null;
      const level = scratch.level >= 0 ? scratch.level : null;
      let failed = false;
      if (!targetLoaded && targetKeys.length > 0 && previewUnavailable) {
        failed = targetKeys.every((key) => manager.getSnapshot(key).status === "error");
      }
      qualityTrace.stage({
        source: "sphereTile",
        sceneId: qualitySceneId,
        visible,
        drawable: visible && (preview !== null || readyRef.current || targetLoaded),
        targetReady: visible && targetLoaded && expectedLevel !== null && level !== null && level >= expectedLevel,
        settledReady: visible && targetLoaded,
        failed: visible && failed,
        dpr: gl.getPixelRatio(),
        level,
        expectedLevel,
        residentBytes: manager.residentBytes,
      });
    }
  });
  return (
    <group ref={introRoot} quaternion={rotation ?? [0, 0, 0, 1]} visible={visible}>
      {preview ? (
        <SpherePatch
          address={previewAddress}
          texture={preview}
          yawOffset={yawOffset}
          coverage={coverage}
          stereo={stereo}
          stereoPreview={stereoPreview}
          preview
        />
      ) : null}
      <group visible={showDetail}>
        {loadTiles && loadMode !== "preview" && layers.flatMap((layer) =>
          layer.addresses.map((address) => (
            <ManagedPatch
              key={sphereTileKey(address)}
              address={address}
              manager={manager}
              resolveUrl={resolveUrl}
              rank={getRank}
              yawOffset={yawOffset}
              coverage={coverage}
              stereo={stereo}
              stereoPreview={stereoPreview}
              hidden={hiddenKeys.has(sphereTileKey(address))}
              onPaintable={onPaintable}
            />
          )),
        )}
      </group>
      {blurRegions?.length ? <PanoBlurLayer regions={blurRegions} preview={preview} yawOffset={yawOffset} coverage={coverage} /> : null}
    </group>
  );
}

export function SphereTile({ multires, ...props }: SphereTileProps) {
  const token =
    typeof multires === "string" ? multires : JSON.stringify(multires);
  const config = useMemo(() => parseSphereMultires(multires), [token]);
  // A new source owns its readiness. Shared caches key textures by resource URL.
  const sourceKey = `${props.baseUrl}\u0000${token}\u0000${props.previewUrl}\u0000${props.urlTemplate ?? ""}\u0000${props.indexBase ?? 1}`;
  return <SphereTileSource key={sourceKey} {...props} config={config} />;
}
