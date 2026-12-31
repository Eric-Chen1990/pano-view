import { StartupPresentationContext } from "../performance/startup-presentation";
import { PanoBlurLayer } from "../blur/layer";
import { cameraInSourceSpace, useLevelRotation } from "../level-rotation";
import { detailPixelRatio, PanoramaDetailDpr } from "../performance/adaptive-dpr";
import { fitImageTexture, getTextureAnisotropy } from "../renderer-capabilities";
import { useFrame, useThree } from "@react-three/fiber";
import { CompareHostContext, CompareSourceSideContext } from "../compare/view";
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Box3,
  Frustum,
  Matrix4,
  PlaneGeometry,
  PerspectiveCamera,
  Texture,
  Vector3,
  type Group,
} from "three";
import { resolveAssetUrl } from "../asset-url";
import { CompareIntroDetailContext, useLittlePlanetSource } from "../little-planet/host";
import { PanoBasicMaterial } from "../pano-filter/pano-basic-material";
import { PortalTileViewportContext } from "../hotspot/portal-host";
import { PanoQualityContext, PanoQualitySceneContext } from "../performance/quality-context";
import { useSceneDetailReporter } from "../scene-detail";
import {
  CUBE_FACES,
  CUBE_RADIUS,
  PREVIEW_FACE_ORDER,
  getFaceTransform,
  getPreferredLevel,
  preferredCubeLevel,
  getTileBoundingBox,
  getTileLocalLayout,
  tileEdgeBleed,
  makeTileAddress,
  previewAtlasVRange,
  tileKey,
} from "./face-layout";
import {
  buildDefaultTileUrlTemplate,
  parseMultires,
  resolveRelativeTileUrl,
  resolveTemplateUrl,
} from "./multires";
import { mipmappedTextureBytes, tileTextureKey, TileTextureManager } from "./texture-manager";
import { tileManagerLimits, useSharedTileTextureManager } from "./texture-manager-context";
import { getWebVRHotspotView, WebVRRuntimeContext } from "../webvr/host";
import { createStereoTileView, stereoTileSignature, type TileFrustum } from "./stereo-view";
import { hasTileCoverage, rankVisibleTiles, tileBytes, tileReservation } from "./selection";
import type { CubeFaceCode, TileAddress, TileProps } from "./types";

import { configureTilePreviewTexture, useManagedTexture, useStartupTileRequests, useTileDisplay } from "./texture-hooks";
import { SceneLoadSourceContext, useStandaloneSceneLoad } from "../scene-load-progress";
import { STARTUP_PREVIEW_HEAD_START_MS, usePreviewTexture } from "../preview-texture";

const MAX_LOD_UPDATE_INTERVAL_MS = 100;
const FAST_ROTATION_THRESHOLD_RADIANS = Math.PI / 180;
const FAST_FOV_THRESHOLD_DEGREES = 0.5;
const VIEW_CHANGE_EPSILON = 0.0001;
const LARGE_VIEWPORT_DELTA = 0.2;

/** First layout, orientation flips, and large jumps still refresh cube LOD immediately. */
export function cubeViewportLodIsImmediate(
  previous: { width: number; height: number },
  next: { width: number; height: number },
): boolean {
  if (!(previous.width > 0 && previous.height > 0 && next.width > 0 && next.height > 0)) {
    return true;
  }
  if ((previous.width >= previous.height) !== (next.width >= next.height)) {
    return true;
  }
  const widthDelta = Math.abs(next.width - previous.width) / previous.width;
  const heightDelta = Math.abs(next.height - previous.height) / previous.height;
  return widthDelta >= LARGE_VIEWPORT_DELTA || heightDelta >= LARGE_VIEWPORT_DELTA;
}

export function decideTileLodUpdate(input: {
  loadMode: "full" | "preview" | "base";
  trackedLoadMode: "full" | "preview" | "base";
  now: number;
  lastUpdateAt: number;
  visibilityDirty: boolean;
  viewportChanged: boolean;
  viewportImmediate?: boolean;
  projectionChanged?: boolean;
  rotationDelta: number;
  fovDelta: number;
}): boolean {
  if (input.loadMode === "preview") {
    return false;
  }
  const loadModeChanged = input.loadMode !== input.trackedLoadMode;
  const viewChanged =
    input.visibilityDirty ||
    loadModeChanged ||
    input.viewportChanged ||
    input.projectionChanged ||
    input.rotationDelta > VIEW_CHANGE_EPSILON ||
    input.fovDelta > VIEW_CHANGE_EPSILON;
  if (!viewChanged) {
    return false;
  }
  const movingQuickly =
    input.rotationDelta >= FAST_ROTATION_THRESHOLD_RADIANS ||
    input.fovDelta >= FAST_FOV_THRESHOLD_DEGREES;
  const immediate =
    input.visibilityDirty ||
    loadModeChanged ||
    (input.viewportChanged && input.viewportImmediate !== false) ||
    movingQuickly;
  if (
    !immediate &&
    input.now - input.lastUpdateAt < MAX_LOD_UPDATE_INTERVAL_MS
  ) {
    return false;
  }
  return true;
}
const PREVIEW_RADIUS = CUBE_RADIUS + 0.05;
const EMPTY_HIDDEN: ReadonlySet<string> = new Set();
const SHARED_TILE_GEOMETRY = new PlaneGeometry(1, 1);

type TileLayer = {
  level: number;
  addresses: TileAddress[];
  renderOrder: number;
};

type TileCandidate = {
  address: TileAddress;
  bounds: Box3;
};

function PreviewFace({
  face,
  texture,
  faceOrder,
  visible,
}: {
  face: CubeFaceCode;
  visible: boolean;
  texture: Texture;
  faceOrder: readonly CubeFaceCode[];
}) {
  const geometry = useMemo(() => {
    const nextGeometry = new PlaneGeometry(
      PREVIEW_RADIUS * 2,
      PREVIEW_RADIUS * 2,
    );
    const uv = nextGeometry.getAttribute("uv");
    const { offset, scale } = previewAtlasVRange(face, faceOrder);
    const inset = scale / 512;
    for (let index = 0; index < uv.count; index += 1) {
      const sourceV = uv.getY(index);
      uv.setY(index, offset + inset + sourceV * Math.max(0, scale - inset * 2));
    }
    uv.needsUpdate = true;
    return nextGeometry;
  }, [face, faceOrder]);

  useEffect(
    () => () => {
      geometry.dispose();
    },
    [geometry],
  );

  const transform = getFaceTransform(face, PREVIEW_RADIUS);
  return (
    <mesh
      geometry={geometry}
      position={transform.position}
      renderOrder={-100}
      visible={visible}
      rotation={transform.rotation}
    >
      <PanoBasicMaterial
        depthTest={false}
        depthWrite={false}
        map={texture}
        toneMapped={false}
      />
    </mesh>
  );
}

function PreviewCube({
  texture,
  faceOrder,
  hidden,
}: {
  texture: Texture;
  hidden: ReadonlySet<string>;
  faceOrder: readonly CubeFaceCode[];
}) {
  return CUBE_FACES.map((face) => (
    <PreviewFace
      key={face}
      face={face}
      visible={!hidden.has(face)}
      texture={texture}
      faceOrder={faceOrder}
    />
  ));
}

const TileMesh = memo(function TileMesh({
  address,
  manager,
  renderOrder,
  resolveUrl,
  hidden,
  rank,
  onPaintable,
}: {
  address: TileAddress;
  manager: Pick<TileTextureManager, "acquire" | "getSnapshot">;
  renderOrder: number;
  hidden: boolean;
  rank: (key: string) => number;
  resolveUrl: (address: TileAddress) => string;
  onPaintable?: (address: TileAddress) => void | (() => void);
}) {
  const url = resolveUrl(address);
  const cacheKey = tileTextureKey(url, address);
  const snapshot = useManagedTexture(manager, cacheKey, url, address, rank);
  const layout = getTileLocalLayout(address);
  const transform = getFaceTransform(address.face);

  useEffect(() => {
    if (snapshot.texture) return onPaintable?.(address);
  }, [address, onPaintable, snapshot.texture]);

  if (!snapshot.texture) {
    return null;
  }

  return (
    <group position={transform.position} rotation={transform.rotation} visible={!hidden}>
      <mesh
        geometry={SHARED_TILE_GEOMETRY}
        position={[layout.x, layout.y, 0]}
        renderOrder={renderOrder}
        scale={[layout.width * tileEdgeBleed(address.faceSize), layout.height * tileEdgeBleed(address.faceSize), 1]}
      >
        <PanoBasicMaterial
          depthTest={false}
          depthWrite={false}
          map={snapshot.texture}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
});

const TileLayerMeshes = memo(function TileLayerMeshes({
  layer,
  manager,
  resolveUrl,
  hidden,
  rank,
  onPaintable,
}: {
  layer: TileLayer;
  manager: Pick<TileTextureManager, "acquire" | "getSnapshot">;
  resolveUrl: (address: TileAddress) => string;
  hidden: ReadonlySet<string>;
  rank: (key: string) => number;
  onPaintable?: (address: TileAddress) => void | (() => void);
}) {
  return layer.addresses.map((address) => (
    <TileMesh
      key={tileKey(address)}
      address={address}
      manager={manager}
      hidden={hidden.has(tileKey(address))}
      rank={rank}
      renderOrder={layer.renderOrder}
      resolveUrl={resolveUrl}
      onPaintable={onPaintable}
    />
  ));
});

function buildTileCandidates(
  levels: number[],
  tileSize: number,
): TileCandidate[][] {
  return levels.map((faceSize, index) => {
    const level = index + 1;
    const cols = Math.ceil(faceSize / tileSize);
    const rows = Math.ceil(faceSize / tileSize);
    const candidates: TileCandidate[] = [];

    for (const face of CUBE_FACES) {
      for (let row = 1; row <= rows; row += 1) {
        for (let col = 1; col <= cols; col += 1) {
          const address = makeTileAddress(
            face,
            level,
            faceSize,
            tileSize,
            col,
            row,
          );
          candidates.push({
            address,
            bounds: getTileBoundingBox(address),
          });
        }
      }
    }

    return candidates;
  });
}

function updateVisibilityFrustum(
  camera: PerspectiveCamera,
  projectionMatrix: Matrix4,
  frustum: Frustum,
  updateProjection = true,
) {
  if (updateProjection) camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  projectionMatrix.multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
  frustum.setFromProjectionMatrix(projectionMatrix, camera.coordinateSystem, camera.reversedDepth);
}

function addAddress(
  addressesByLevel: Map<number, Map<string, TileAddress>>,
  address: TileAddress,
) {
  let levelAddresses = addressesByLevel.get(address.level);
  if (!levelAddresses) {
    levelAddresses = new Map();
    addressesByLevel.set(address.level, levelAddresses);
  }
  levelAddresses.set(tileKey(address), address);
}

function parentAddresses(
  child: TileAddress,
  parentLevel: number,
  parentFaceSize: number,
  tileSize: number,
): TileAddress[] {
  const childLeft = ((child.col - 1) * child.tileSize) / child.faceSize;
  const childTop = ((child.row - 1) * child.tileSize) / child.faceSize;
  const childRight = childLeft + child.width / child.faceSize;
  const childBottom = childTop + child.height / child.faceSize;
  const cols = Math.ceil(parentFaceSize / tileSize);
  const rows = Math.ceil(parentFaceSize / tileSize);
  const firstCol = Math.max(
    1,
    Math.floor((childLeft * parentFaceSize) / tileSize) + 1,
  );
  const lastCol = Math.min(
    cols,
    Math.ceil((childRight * parentFaceSize) / tileSize),
  );
  const firstRow = Math.max(
    1,
    Math.floor((childTop * parentFaceSize) / tileSize) + 1,
  );
  const lastRow = Math.min(
    rows,
    Math.ceil((childBottom * parentFaceSize) / tileSize),
  );
  const addresses: TileAddress[] = [];

  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let col = firstCol; col <= lastCol; col += 1) {
      addresses.push(
        makeTileAddress(
          child.face,
          parentLevel,
          parentFaceSize,
          tileSize,
          col,
          row,
        ),
      );
    }
  }
  return addresses;
}

function buildLayers(
  targetLevel: number,
  levels: number[],
  tileSize: number,
  targetAddresses: TileAddress[],
  baseOnlyFallback: boolean,
): TileLayer[] {
  const addressesByLevel = new Map<number, Map<string, TileAddress>>();
  for (const address of targetAddresses) addAddress(addressesByLevel, address);

  let children = targetAddresses;
  for (let parentLevel = targetLevel - 1; parentLevel >= 1; parentLevel -= 1) {
    if (baseOnlyFallback && parentLevel !== 1) continue;
    const parentFaceSize = levels[parentLevel - 1]!;
    const parents = new Map<string, TileAddress>();
    for (const child of children) {
      for (const parent of parentAddresses(child, parentLevel, parentFaceSize, tileSize)) {
        parents.set(tileKey(parent), parent);
        addAddress(addressesByLevel, parent);
      }
    }
    children = Array.from(parents.values());
  }

  return Array.from(addressesByLevel.entries())
    .sort(([firstLevel], [secondLevel]) => firstLevel - secondLevel)
    .map(([level, addresses]) => ({
      level,
      addresses: Array.from(addresses.values()),
      renderOrder: -100 + level * 10,
    }));
}

export function selectCubeTileLayers({
  preferred, levels, tileSize, candidates, visible, padded, alignment, budget, priorBudgetLevel,
}: {
  preferred: number;
  levels: number[];
  tileSize: number;
  candidates: TileCandidate[][];
  visible: TileFrustum;
  padded: TileFrustum;
  alignment: (center: Vector3) => number;
  budget: number;
  priorBudgetLevel?: number;
}) {
  for (let level = preferred; level >= 1; level--) {
    const limit = priorBudgetLevel !== undefined && level > priorBudgetLevel ? budget * 0.95 : budget;
    const fits = (layers: TileLayer[]) => layers.reduce((bytes, layer) => bytes + tileBytes(layer.addresses), 0) <= limit;
    const inView: TileCandidate[] = [];
    const aroundView: TileCandidate[] = [];
    for (const candidate of candidates[level - 1]!) {
      if (visible.intersectsBox(candidate.bounds)) inView.push(candidate);
      else if (padded.intersectsBox(candidate.bounds)) aroundView.push(candidate);
    }
    const ranked = rankVisibleTiles(inView.length ? inView.concat(aroundView) : candidates[level - 1]!,
      visible, alignment, tileKey, 200);
    const detail = inView.length ? ranked.addresses.slice(0, inView.length) : ranked.addresses.slice(0, 1);
    const expanded = inView.length ? ranked.addresses : detail;
    const paddedChain = buildLayers(level, levels, tileSize, expanded, false);
    if (fits(paddedChain)) return { layers: paddedChain, detail };
    const visibleChain = buildLayers(level, levels, tileSize, detail, false);
    if (fits(visibleChain)) return { layers: visibleChain, detail };
    if (level > 2) {
      const baseAndDetail = buildLayers(level, levels, tileSize, detail, true);
      if (fits(baseAndDetail)) return { layers: baseAndDetail, detail };
    }
  }
  return { layers: [], detail: [] };
}

export function coveredCubeTiles(
  layers: TileLayer[], levels: number[], tileSize: number, isLoaded: (address: TileAddress) => boolean,
) {
  const hidden = new Set<string>();
  const loadedByLevel = layers.map(({ addresses, level }) => ({
    level, size: levels[level - 1]!, keys: new Set(addresses.filter(isLoaded).map(tileKey)),
  }));
  const covered = (face: CubeFaceCode, level: number, left: number, top: number, right: number, bottom: number) =>
    loadedByLevel.some(({ level: higher, size, keys }) => higher > level && keys.size &&
      hasTileCoverage(left, top, right, bottom, size, size, tileSize,
        (col, row) => keys.has(`${higher}/${face}/${row + 1}/${col + 1}`)));
  for (const face of CUBE_FACES) if (covered(face, 0, 0, 0, 1, 1)) hidden.add(face);
  for (const { addresses } of layers) {
    for (const address of addresses) {
      const { face, level, col, row, width, height, faceSize } = address;
      const left = (col - 1) * tileSize;
      const top = (row - 1) * tileSize;
      if (covered(face, level, left / faceSize, top / faceSize,
        (left + width) / faceSize, (top + height) / faceSize)) hidden.add(tileKey(address));
    }
  }
  return hidden;
}

function layerToken(layers: TileLayer[]): string {
  return layers
    .map((layer) => `${layer.level}:${layer.addresses.map(tileKey).sort().join(",")}`)
    .join("|");
}

export function Tile({
  baseUrl,
  multires,
  levelCorrection,
  blurRegions,
  previewUrl,
  previewFaceOrder = PREVIEW_FACE_ORDER,
  urlTemplate,
  resolveTileUrl,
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
}: TileProps) {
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
  const multiresConfig = useMemo(() => parseMultires(multires), [multires]);
  const { levels, tileSize } = multiresConfig;
  const multiresToken = `${tileSize}:${levels.join(",")}`;
  const candidatesByLevel = useMemo(
    () => buildTileCandidates(levels, tileSize),
    [levels, tileSize],
  );
  const candidateByKey = useMemo(() => new Map(candidatesByLevel.flatMap((candidates) =>
    candidates.map((candidate) => [tileKey(candidate.address), candidate] as const))), [candidatesByLevel]);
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
  const { texture: previewTexture, failure: previewFailure } = previewState;
  const sharedManager = useSharedTileTextureManager();
  const progressRef = useRef(onLoadProgress);
  const errorRef = useRef(onTileError);
  const levelChangeRef = useRef(onLevelChange);
  progressRef.current = onLoadProgress;
  errorRef.current = onTileError;
  levelChangeRef.current = onLevelChange;

  const ownedManager = useMemo(
    () =>
      new TileTextureManager({
        anisotropy,
        fitTexture: (texture) => fitImageTexture(gl, texture),
        ...tileManagerLimits(gl, maxTextureMemoryMb, maxConcurrentLoads, 8),
        retryCount: Math.max(0, Math.floor(retryCount)),
        onProgress: (progress) => progressRef.current?.(progress),
        onError: (event) => errorRef.current?.(event),
      }),
    [
      anisotropy, gl,
      baseUrl,
      maxConcurrentLoads,
      maxTextureMemoryMb,
      multiresToken,
      retryCount,
      resolveTileUrl,
      urlTemplate,
    ],
  );
  const manager = sharedManager ?? ownedManager;
  const owner = useMemo(() => ({}), [manager]);
  const budgetShare = compareSide ? 2 : 1;
  const loadKey = useMemo(() => ({ manager, effectivePreviewUrl, loadMode }),
    [manager, effectivePreviewUrl, loadMode]);
  const load = useStandaloneSceneLoad(loadKey, visible);
  const sceneLoad = useContext(SceneLoadSourceContext);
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

  useEffect(() => () => startup?.detach(loadKey), [startup, loadKey]);
  const readyRef = useRef(false);
  const paintedBase = useRef(new Set<string>());
  const previewUnavailable = !effectivePreviewUrl || !!previewFailure;
  const useFullBase = sceneLoad != null && previewUnavailable && loadMode !== "preview";
  const baseLayer = useMemo<TileLayer>(() => ({
    level: 1,
    addresses: candidatesByLevel[0]!.map(({ address }) => address),
    renderOrder: -90,
  }), [candidatesByLevel]);
  const baseFits = useMemo(() => baseLayer.addresses.reduce((bytes, address) =>
    bytes + mipmappedTextureBytes(address.width, address.height), 0) <= manager.memoryBudgetBytes / budgetShare,
  [baseLayer, budgetShare, manager]);
  const introRoot = useRef<Group>(null);
  useLittlePlanetSource(visible && loadMode === "full" && !compareSide && sceneLoad !== null, loadKey, () =>
    previewTexture || (useFullBase && paintedBase.current.size === baseLayer.addresses.length)
      ? introRoot.current
      : null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const ready = useCallback(() => {
    if (readyRef.current) return;
    readyRef.current = true;
    onReadyRef.current?.();
  }, []);
  useEffect(() => {
    readyRef.current = false;
  }, [effectivePreviewUrl, manager]);
  useEffect(() => {
    if (previewTexture) {
      load.current?.ready();
      ready();
    } else if (previewUnavailable && loadMode === "preview") {
      load.current?.fail(previewFailure?.error ?? new Error("Cube panorama preview is missing"));
    } else if (useFullBase && !baseFits) {
      sceneLoad?.fail(new Error("The lowest-resolution panorama layer exceeds the tile texture budget"));
    } else if (useFullBase) {
      sceneLoad?.measure(0, baseLayer.addresses.length);
    }
    if (!baseFits) introDetail?.settle();
  }, [baseFits, baseLayer, introDetail, load, loadMode, previewFailure, previewTexture, previewUnavailable, ready, sceneLoad, useFullBase]);
  const reportDrawableTile = useCallback((address: TileAddress) => {
    load.current?.ready();
    const prepareIntro = introDetail?.isPending();
    if (!baseFits || address.level !== 1 || (!prepareIntro && (!useFullBase || readyRef.current))) return;
    const key = tileKey(address);
    const painted = paintedBase.current;
    painted.add(key);
    const total = baseLayer.addresses.length;
    sceneLoad?.measure(painted.size, total);
    if (painted.size === total) {
      ready();
      introDetail?.settle();
    }
    return () => { painted.delete(key); };
  }, [baseFits, baseLayer, introDetail, load, ready, sceneLoad, useFullBase]);

  const template = urlTemplate ?? buildDefaultTileUrlTemplate();
  const resolveUrl = useMemo(
    () => (address: TileAddress) => {
      const relativePath = resolveTileUrl
        ? resolveTileUrl(address)
        : resolveTemplateUrl(template, address);
      return resolveRelativeTileUrl(baseUrl, relativePath);
    },
    [baseUrl, resolveTileUrl, template],
  );

  const [layers, setLayers] = useState<TileLayer[]>([]);
  const { loadTiles, showDetail, checkCoverage } = useTileDisplay(previewState, layers, manager, resolveUrl);
  useStartupTileRequests(
    startupEligible && startup !== null && !startup.isFinished() && !sceneLoad && !loadTiles && previewState.pending,
    layers, manager, resolveUrl,
  );
  const layerTokenRef = useRef("");
  const [hidden, setHidden] = useState(EMPTY_HIDDEN);
  const hiddenToken = useRef("");
  const selectedLayers = useRef<TileLayer[]>([]);
  const ranks = useRef(new Map<string, number>());
  const getRank = useCallback((key: string) => ranks.current.get(key) ?? 0, []);
  const coverageRevision = useRef(-1);
  const viewState = useMemo(() => ({
    visible: new Frustum(),
    stereo: createStereoTileView(),
    stereoSignature: "",
    direction: new Vector3(),
    budget: NaN,
    priority: -1,
    padding: 0,
  }), []);
  const currentLevelRef = useRef(1);
  const preferredLevelRef = useRef(1);
  const lastBudgetLevel = useRef<number | undefined>(undefined);
  const lastUpdateAtRef = useRef(-Infinity);
  const lodCatchUpTimerRef = useRef<number | null>(null);
  const visibilityDirtyRef = useRef(true);
  const lastVisibilityQuaternionRef = useRef(camera.quaternion.clone());
  const lastVisibilityFovRef = useRef(Number.NaN);
  const lastVisibilityProjectionRef = useRef(new Matrix4());
  const lastViewportRef = useRef({ width: 0, height: 0, dpr: 0 });
  const frustumRef = useRef(new Frustum());
  const projectionMatrixRef = useRef(new Matrix4());
  const visibilityCameraRef = useRef(new PerspectiveCamera());
  const trackedLoadModeRef = useRef(loadMode);
  const trackedBaseOnlyRef = useRef(false);
  const targetKeysRef = useRef<string[]>([]);
  const detailReporter = useSceneDetailReporter();
  const detailReporterRef = useRef(detailReporter);
  detailReporterRef.current = detailReporter;

  useEffect(() => {
    currentLevelRef.current = preferredLevelRef.current = 1;
    lastBudgetLevel.current = undefined;
    layerTokenRef.current = "";
    visibilityDirtyRef.current = true;
    setLayers([]);
    selectedLayers.current = [];
    setHidden(EMPTY_HIDDEN);
    hiddenToken.current = "";
  }, [manager, multiresToken]);

  useEffect(() => {
    if (loadMode !== "preview") {
      return;
    }
    layerTokenRef.current = "";
    setLayers([]);
    selectedLayers.current = [];
    setHidden(EMPTY_HIDDEN);
    hiddenToken.current = "";
  }, [loadMode]);

  useLayoutEffect(() => {
    // Old coverage cannot hide the preview while replacement URLs load.
    visibilityDirtyRef.current = true;
    coverageRevision.current = -1;
    hiddenToken.current = "";
    targetKeysRef.current = [];
    setHidden(EMPTY_HIDDEN);
  }, [resolveUrl]);

  const commitLayers = (nextLayers: TileLayer[]) => {
    const nextToken = layerToken(nextLayers);
    if (nextToken !== layerTokenRef.current) {
      layerTokenRef.current = nextToken;
      selectedLayers.current = nextLayers;
      setLayers(nextLayers);
      coverageRevision.current = -1;
    }
  };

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
    if (!(worldCamera instanceof PerspectiveCamera)) {
      return;
    }
    // Preview has no tile LOD. Remember it so the next base/full frame refreshes
    // even when the camera has not moved.
    if (loadMode === "preview") {
      trackedLoadModeRef.current = "preview";
      targetKeysRef.current = [];
      manager.unreserve(owner);
      return;
    }

    const camera = cameraInSourceSpace(worldCamera, inverse, sourceCamera);
    const now = performance.now();
    manager.sampleFrame(state.clock.elapsedTime * 1000, frame?.session.frameRate);
    const renderDpr = gl.getPixelRatio();
    const pixelRatio = portalViewport ? 1 : detailPixelRatio(renderDpr, compareSide ? null : detailTarget);
    const priority = portalViewport ? portalViewport.priority() : visible ? 3 : 2;
    const budget = manager.selectionBudget(owner, priority, budgetShare);
    const padding = manager.prefetchPadding;
    const selectionChanged = budget !== viewState.budget || priority !== viewState.priority ||
      padding !== viewState.padding || stereoSignature !== viewState.stereoSignature;
    const rotationDelta = lastVisibilityQuaternionRef.current.angleTo(
      camera.quaternion,
    );
    const fovDelta = Number.isFinite(lastVisibilityFovRef.current)
      ? Math.abs(camera.fov - lastVisibilityFovRef.current)
      : Infinity;
    const lastViewport = lastViewportRef.current;
    const sizeChanged =
      lastViewport.width !== size.width ||
      lastViewport.height !== size.height;
    const dprChanged = lastViewport.dpr !== pixelRatio;
    const viewportChanged = sizeChanged || dprChanged;
    const viewportImmediate = dprChanged || cubeViewportLodIsImmediate(lastViewport, size);
    const prepareIntro = baseFits && introDetail?.isPending() === true;
    const initialBaseOnly = prepareIntro || (useFullBase && baseFits && !readyRef.current);
    const updateLod = decideTileLodUpdate({
      loadMode,
      trackedLoadMode: trackedLoadModeRef.current,
      now,
      lastUpdateAt: lastUpdateAtRef.current,
      visibilityDirty: visibilityDirtyRef.current || selectionChanged || trackedBaseOnlyRef.current !== initialBaseOnly,
      viewportChanged,
      viewportImmediate,
      projectionChanged: !lastVisibilityProjectionRef.current.equals(camera.projectionMatrix),
      rotationDelta,
      fovDelta,
    });

    if (!updateLod) {
      // Demand mode may stop before the 100ms throttle allows a final LOD pass.
      const wantsUpdate =
        visibilityDirtyRef.current ||
        trackedBaseOnlyRef.current !== initialBaseOnly ||
        viewportChanged ||
        !lastVisibilityProjectionRef.current.equals(camera.projectionMatrix) ||
        rotationDelta > VIEW_CHANGE_EPSILON ||
        fovDelta > VIEW_CHANGE_EPSILON ||
        loadMode !== trackedLoadModeRef.current;
      if (wantsUpdate && lodCatchUpTimerRef.current === null) {
        const delay = Math.max(
          0,
          MAX_LOD_UPDATE_INTERVAL_MS - (now - lastUpdateAtRef.current),
        );
        lodCatchUpTimerRef.current = window.setTimeout(() => {
          lodCatchUpTimerRef.current = null;
          state.invalidate();
        }, delay);
      }
    } else if (lodCatchUpTimerRef.current !== null) {
      window.clearTimeout(lodCatchUpTimerRef.current);
      lodCatchUpTimerRef.current = null;
    }

    if (updateLod) {
      trackedLoadModeRef.current = loadMode;
      trackedBaseOnlyRef.current = initialBaseOnly;
      lastUpdateAtRef.current = now;

      viewState.stereoSignature = stereoSignature;
      viewState.budget = budget;
      viewState.priority = priority;
      viewState.padding = padding;
      if (stereoSignature && head) viewState.stereo.update(head, inverse, padding);

      const preferredLevel =
        loadMode === "base" || initialBaseOnly
          ? 1
          : stereoSignature
            ? preferredCubeLevel(levels, viewState.stereo.cubeRequired, preferredLevelRef.current)
            : getPreferredLevel(
              levels,
              size.height,
              pixelRatio,
              camera.fov,
              preferredLevelRef.current,
              size.width,
            );
      preferredLevelRef.current = preferredLevel;
      const visibilityCamera = visibilityCameraRef.current;
      visibilityCamera.copy(camera, false);
      updateVisibilityFrustum(visibilityCamera, projectionMatrixRef.current, viewState.visible, false);
      visibilityCamera.fov = Math.min(179, camera.fov + padding);
      updateVisibilityFrustum(visibilityCamera, projectionMatrixRef.current, frustumRef.current);
      camera.getWorldDirection(viewState.direction);
      const visibleFrustum = stereoSignature ? viewState.stereo.visible : viewState.visible;
      const paddedFrustum = stereoSignature ? viewState.stereo.padded : frustumRef.current;
      const alignment = (center: Vector3) => stereoSignature ? viewState.stereo.alignment(center) : viewState.direction.dot(center);
      const keepFullBase = initialBaseOnly || (useFullBase && baseFits && loadMode === "base");
      const { layers: nextLayers, detail } = keepFullBase
        ? { layers: [baseLayer], detail: [] }
        : selectCubeTileLayers({
            preferred: preferredLevel, levels, tileSize, candidates: candidatesByLevel,
            visible: visibleFrustum, padded: paddedFrustum, alignment, budget, priorBudgetLevel: lastBudgetLevel.current,
          });
      const targetLevel = nextLayers[nextLayers.length - 1]?.level ?? 1;
      lastBudgetLevel.current = keepFullBase || targetLevel === preferredLevel ? undefined : targetLevel;
      if (targetLevel !== currentLevelRef.current) {
        currentLevelRef.current = targetLevel;
        levelChangeRef.current?.(targetLevel);
      }
      const currentRanks = new Map<string, number>();
      const detailKeys = new Set(detail.map(tileKey));
      const cacheKey = (address: TileAddress) => tileTextureKey(resolveUrl(address), address);
      const center = new Vector3();
      for (const layer of nextLayers) {
        for (const address of layer.addresses) {
          const bounds = candidateByKey.get(tileKey(address))!.bounds;
          const band = keepFullBase ? 500 : !visibleFrustum.intersectsBox(bounds) ? 0
            : layer.level === 1 ? 400 : detailKeys.has(tileKey(address)) ? 300 : 200;
          const key = cacheKey(address);
          const rank = band + alignment(bounds.getCenter(center).normalize()) * 49 + 50;
          currentRanks.set(key, Math.max(rank, currentRanks.get(key) ?? 0));
        }
      }
      ranks.current = currentRanks;
      manager.reserve(owner, priority, tileReservation(nextLayers, cacheKey));
      visibilityDirtyRef.current = false;
      lastVisibilityQuaternionRef.current.copy(camera.quaternion);
      lastVisibilityFovRef.current = camera.fov;
      lastVisibilityProjectionRef.current.copy(camera.projectionMatrix);
      lastViewportRef.current = {
        width: size.width,
        height: size.height,
        dpr: pixelRatio,
      };
      targetKeysRef.current = loadMode === "full" ? [...new Set(detail.map(cacheKey))] : [];
      commitLayers(nextLayers);
    }

    if (coverageRevision.current !== manager.revision || (!showDetail && hiddenToken.current)) {
      coverageRevision.current = manager.revision;
      const nextHidden = showDetail ? coveredCubeTiles(selectedLayers.current, levels, tileSize, (address) =>
        Boolean(manager.getSnapshot(tileTextureKey(resolveUrl(address), address)).texture)) : new Set<string>();
      const nextToken = Array.from(nextHidden).sort().join(",");
      if (nextToken !== hiddenToken.current) {
        hiddenToken.current = nextToken;
        setHidden(nextHidden);
      }
    }
    const monitorSceneBase = initialBaseOnly && sceneLoad?.isLoading();
    if (showDetail && previewUnavailable && (monitorSceneBase || load.current?.isLoading())) {
      const snapshots = (initialBaseOnly ? [baseLayer] : layers).flatMap((layer) => layer.addresses.map((address) =>
        manager.getSnapshot(tileTextureKey(resolveUrl(address), address)),
      ));
      if (initialBaseOnly) {
        const failed = snapshots.find(({ status }) => status === "error");
        if (failed) sceneLoad?.fail(failed.error);
      } else if (snapshots[0] && snapshots.every(({ status }) => status === "error")) {
        load.current?.fail(snapshots[0].error);
      }
    }

    const reporter = detailReporterRef.current;
    const targetKeys = targetKeysRef.current;
    const targetLoaded = showDetail && loadMode === "full" && targetKeys.length > 0 &&
      manager.areTexturesLoaded(targetKeys);
    if (targetLoaded && reporter?.isWaiting()) reporter.reportReady();
    if (startupEligible && startup && !startup.isFinished()) {
      startup.stage(loadKey, {
        drawable: previewTexture !== null || (showDetail && (readyRef.current || targetLoaded)),
        detail: !initialBaseOnly && targetLoaded &&
          (detailTarget === null || gl.getPixelRatio() + 0.05 >= detailTarget),
        detailStarted: !initialBaseOnly && targetKeys.some((key) => manager.getSnapshot(key).texture !== null),
        failed: targetKeys.some((key) => manager.getSnapshot(key).status === "error"),
      });
    }
    if (qualityTrace?.recording && !portalViewport && !compareSide) {
      const expectedLevel = preferredLevelRef.current;
      const level = currentLevelRef.current;
      let failed = false;
      if (!targetLoaded && targetKeys.length > 0 && previewUnavailable) {
        failed = targetKeys.every((key) => manager.getSnapshot(key).status === "error");
      }
      qualityTrace.stage({
        source: "tile",
        sceneId: qualitySceneId,
        visible,
        drawable: visible && (previewTexture !== null || readyRef.current || targetLoaded),
        targetReady: visible && targetLoaded && level >= expectedLevel,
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
      {previewTexture ? (
        <PreviewCube texture={previewTexture} faceOrder={previewFaceOrder} hidden={showDetail ? hidden : EMPTY_HIDDEN} />
      ) : null}
      <group visible={showDetail}>
        {loadTiles && layers.map((layer) => (
          <TileLayerMeshes
            key={layer.level}
            layer={layer}
            manager={manager}
            hidden={showDetail ? hidden : EMPTY_HIDDEN}
            rank={getRank}
            resolveUrl={resolveUrl}
            onPaintable={showDetail ? reportDrawableTile : checkCoverage}
          />
        ))}
      </group>
      {blurRegions?.length ? <PanoBlurLayer regions={blurRegions} preview={previewTexture} cubeFaces={previewFaceOrder} /> : null}
    </group>
  );
}
