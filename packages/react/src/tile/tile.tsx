import { PanoBlurLayer } from "../blur/layer";
import { cameraInSourceSpace, useLevelRotation } from "../level-rotation";
import { fitImageTexture, getTextureAnisotropy } from "../renderer-capabilities";
import { useFrame, useThree } from "@react-three/fiber";
import { CompareHostContext, CompareSourceSideContext } from "../compare/view";
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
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
import {
  publishSceneDetail,
  useSceneDetailReporter,
  viewTilesAreDrawable,
} from "../scene-detail";
import {
  CUBE_FACES,
  CUBE_RADIUS,
  PREVIEW_FACE_ORDER,
  getFaceTransform,
  getPreferredLevel,
  getTileBoundingBox,
  getTileLocalLayout,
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
import { mipmappedTextureBytes, TileTextureManager } from "./texture-manager";
import { useSharedTileTextureManager } from "./texture-manager-context";
import type { CubeFaceCode, TileAddress, TileProps } from "./types";

import { configureTilePreviewTexture, useManagedTexture } from "./texture-hooks";
import { SceneLoadSourceContext, useStandaloneSceneLoad } from "../scene-load-progress";
import { usePreviewTexture } from "../preview-texture";

const MAX_LOD_UPDATE_INTERVAL_MS = 100;
const FAST_ROTATION_THRESHOLD_RADIANS = Math.PI / 180;
const FAST_FOV_THRESHOLD_DEGREES = 0.5;
const VIEW_CHANGE_EPSILON = 0.0001;

export function decideTileLodUpdate(input: {
  loadMode: "full" | "preview" | "base";
  trackedLoadMode: "full" | "preview" | "base";
  now: number;
  lastUpdateAt: number;
  visibilityDirty: boolean;
  viewportChanged: boolean;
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
    input.viewportChanged ||
    movingQuickly;
  if (
    !immediate &&
    input.now - input.lastUpdateAt < MAX_LOD_UPDATE_INTERVAL_MS
  ) {
    return false;
  }
  return true;
}
const VISIBILITY_FOV_PADDING_DEGREES = 8;
const PREVIEW_RADIUS = CUBE_RADIUS + 0.05;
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
}: {
  face: CubeFaceCode;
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
}: {
  texture: Texture;
  faceOrder: readonly CubeFaceCode[];
}) {
  return CUBE_FACES.map((face) => (
    <PreviewFace
      key={face}
      face={face}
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
  onPaintable,
}: {
  address: TileAddress;
  manager: Pick<TileTextureManager, "acquire" | "getSnapshot">;
  renderOrder: number;
  resolveUrl: (address: TileAddress) => string;
  onPaintable?: (address: TileAddress) => void | (() => void);
}) {
  const url = resolveUrl(address);
  // A viewer-scoped manager serves multiple scenes. The tile coordinate alone
  // is only unique within one cube panorama, so include the resolved resource
  // URL to prevent same-address tiles from different scenes sharing a texture.
  const cacheKey = `${url}\u0000${tileKey(address)}`;
  const snapshot = useManagedTexture(manager, cacheKey, url, address);
  const layout = getTileLocalLayout(address);
  const transform = getFaceTransform(address.face);

  useEffect(() => {
    if (snapshot.texture) return onPaintable?.(address);
  }, [address, onPaintable, snapshot.texture]);

  if (!snapshot.texture) {
    return null;
  }

  return (
    <group position={transform.position} rotation={transform.rotation}>
      <mesh
        geometry={SHARED_TILE_GEOMETRY}
        position={[layout.x, layout.y, 0]}
        renderOrder={renderOrder}
        scale={[layout.width, layout.height, 1]}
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
  onPaintable,
}: {
  layer: TileLayer;
  manager: Pick<TileTextureManager, "acquire" | "getSnapshot">;
  resolveUrl: (address: TileAddress) => string;
  onPaintable?: (address: TileAddress) => void | (() => void);
}) {
  return layer.addresses.map((address) => (
    <TileMesh
      key={tileKey(address)}
      address={address}
      manager={manager}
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

function visibleAddresses(
  candidates: TileCandidate[],
  frustum: Frustum,
): TileAddress[] {
  return candidates
    .filter((candidate) => frustum.intersectsBox(candidate.bounds))
    .map((candidate) => candidate.address);
}

function updateVisibilityFrustum(
  camera: PerspectiveCamera,
  projectionMatrix: Matrix4,
  frustum: Frustum,
) {
  camera.updateProjectionMatrix();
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

function centerFacingAddress(
  candidates: TileCandidate[],
  camera: PerspectiveCamera,
): TileAddress {
  const direction = camera.getWorldDirection(new Vector3());
  const center = new Vector3();
  let bestCandidate = candidates[0]!;
  let bestAlignment = -Infinity;

  for (const candidate of candidates) {
    candidate.bounds.getCenter(center).normalize();
    const alignment = center.dot(direction);
    if (alignment > bestAlignment) {
      bestCandidate = candidate;
      bestAlignment = alignment;
    }
  }

  return bestCandidate.address;
}

function buildLayers(
  targetLevel: number,
  levels: number[],
  tileSize: number,
  frustum: Frustum,
  camera: PerspectiveCamera,
  candidatesByLevel: TileCandidate[][],
): TileLayer[] {
  const addressesByLevel = new Map<number, Map<string, TileAddress>>();
  const targetCandidates = candidatesByLevel[targetLevel - 1]!;
  const targetAddresses = visibleAddresses(targetCandidates, frustum);

  // A stale camera matrix must not schedule an entire face. The center-facing
  // target and its parent chain provide a bounded fallback until the next pass.
  const visibleTargets =
    targetAddresses.length > 0
      ? targetAddresses
      : [centerFacingAddress(targetCandidates, camera)];

  for (const address of visibleTargets) {
    addAddress(addressesByLevel, address);
  }

  let children = visibleTargets;
  for (let parentLevel = targetLevel - 1; parentLevel >= 1; parentLevel -= 1) {
    const parentFaceSize = levels[parentLevel - 1]!;
    const parents = new Map<string, TileAddress>();
    for (const child of children) {
      for (const parent of parentAddresses(
        child,
        parentLevel,
        parentFaceSize,
        tileSize,
      )) {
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

function layerToken(layers: TileLayer[]): string {
  return layers
    .map((layer) => `${layer.level}:${layer.addresses.map(tileKey).join(",")}`)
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
  maxTextureMemoryMb = 128,
  maxConcurrentLoads = 8,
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
  const introDetail = useContext(CompareIntroDetailContext);
  const multiresConfig = useMemo(() => parseMultires(multires), [multires]);
  const { levels, tileSize } = multiresConfig;
  const multiresToken = `${tileSize}:${levels.join(",")}`;
  const candidatesByLevel = useMemo(
    () => buildTileCandidates(levels, tileSize),
    [levels, tileSize],
  );
  const anisotropy = getTextureAnisotropy(gl);
  const effectivePreviewUrl = previewUrl ? resolveAssetUrl(baseUrl, previewUrl) : "";
  const { texture: previewTexture, failure: previewFailure, showDetail } = usePreviewTexture(
    effectivePreviewUrl,
    configureTilePreviewTexture,
    onPreviewError,
    { showPreviewFirst: visible && !compareSide },
  );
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
        maxBytes: Math.max(1, maxTextureMemoryMb) * 1024 * 1024,
        concurrency: Math.max(1, Math.floor(maxConcurrentLoads)),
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
  const loadKey = useMemo(() => ({ manager, effectivePreviewUrl, loadMode }),
    [manager, effectivePreviewUrl, loadMode]);
  const load = useStandaloneSceneLoad(loadKey, visible);
  const sceneLoad = useContext(SceneLoadSourceContext);
  useEffect(() => {
    manager.resume();
    return () => {
      if (manager === ownedManager) {
        manager.dispose();
        return;
      }
      queueMicrotask(() => manager.releaseUnused());
    };
  }, [manager, ownedManager]);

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
    bytes + mipmappedTextureBytes(address.width, address.height), 0) <= manager.memoryBudgetBytes,
  [baseLayer, manager]);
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
  const layerTokenRef = useRef("");
  const currentLevelRef = useRef(1);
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
  const detailTokenRef = useRef("");
  const detailReporter = useSceneDetailReporter();
  const detailReporterRef = useRef(detailReporter);
  detailReporterRef.current = detailReporter;

  useEffect(() => {
    currentLevelRef.current = 1;
    layerTokenRef.current = "";
    visibilityDirtyRef.current = true;
    setLayers([]);
  }, [manager, multiresToken]);

  useEffect(() => {
    if (loadMode !== "preview") {
      return;
    }
    layerTokenRef.current = "";
    setLayers([]);
  }, [loadMode]);

  const commitLayers = (nextLayers: TileLayer[]) => {
    const nextToken = layerToken(nextLayers);
    if (nextToken !== layerTokenRef.current) {
      layerTokenRef.current = nextToken;
      setLayers(nextLayers);
    }
  };

  useEffect(() => () => {
    if (lodCatchUpTimerRef.current !== null) {
      window.clearTimeout(lodCatchUpTimerRef.current);
      lodCatchUpTimerRef.current = null;
    }
  }, []);

  useFrame((state) => {
    const pane = compareSide && compareHost?.getPane(root.camera, root.size, gl.getPixelRatio(), compareSide);
    const worldCamera = pane ? pane.camera : root.camera;
    const size = portalViewport ?? (pane ? pane.rect : root.size);
    if (!(worldCamera instanceof PerspectiveCamera)) {
      return;
    }
    // Preview has no tile LOD. Remember it so the next base/full frame refreshes
    // even when the camera has not moved.
    if (loadMode === "preview") {
      trackedLoadModeRef.current = "preview";
      targetKeysRef.current = [];
      publishSceneDetail(detailReporterRef.current, detailTokenRef, false);
      return;
    }

    const camera = cameraInSourceSpace(worldCamera, inverse, sourceCamera);
    const now = performance.now();
    const pixelRatio = portalViewport ? 1 : gl.getPixelRatio();
    const rotationDelta = lastVisibilityQuaternionRef.current.angleTo(
      camera.quaternion,
    );
    const fovDelta = Number.isFinite(lastVisibilityFovRef.current)
      ? Math.abs(camera.fov - lastVisibilityFovRef.current)
      : Infinity;
    const lastViewport = lastViewportRef.current;
    const viewportChanged =
      lastViewport.width !== size.width ||
      lastViewport.height !== size.height ||
      lastViewport.dpr !== pixelRatio;
    const prepareIntro = baseFits && introDetail?.isPending() === true;
    const initialBaseOnly = prepareIntro || (useFullBase && baseFits && !readyRef.current);
    const updateLod = decideTileLodUpdate({
      loadMode,
      trackedLoadMode: trackedLoadModeRef.current,
      now,
      lastUpdateAt: lastUpdateAtRef.current,
      visibilityDirty: visibilityDirtyRef.current || trackedBaseOnlyRef.current !== initialBaseOnly,
      viewportChanged,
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

      const targetLevel =
        loadMode === "base" || initialBaseOnly
          ? 1
          : getPreferredLevel(
              levels,
              size.height,
              pixelRatio,
              camera.fov,
              currentLevelRef.current,
              size.width,
            );
      if (targetLevel !== currentLevelRef.current) {
        currentLevelRef.current = targetLevel;
        levelChangeRef.current?.(targetLevel);
      }

      const visibilityCamera = visibilityCameraRef.current;
      visibilityCamera.copy(camera, false);
      visibilityCamera.fov = Math.min(
        179,
        camera.fov + VISIBILITY_FOV_PADDING_DEGREES,
      );
      visibilityCamera.aspect = camera.aspect;
      updateVisibilityFrustum(
        visibilityCamera,
        projectionMatrixRef.current,
        frustumRef.current,
      );

      const keepFullBase = initialBaseOnly || (useFullBase && baseFits && loadMode === "base");
      const nextLayers = keepFullBase ? [baseLayer] : buildLayers(
        targetLevel,
        levels,
        tileSize,
        frustumRef.current,
        visibilityCamera,
        candidatesByLevel,
      );
      visibilityDirtyRef.current = false;
      lastVisibilityQuaternionRef.current.copy(camera.quaternion);
      lastVisibilityFovRef.current = camera.fov;
      lastVisibilityProjectionRef.current.copy(camera.projectionMatrix);
      lastViewportRef.current = {
        width: size.width,
        height: size.height,
        dpr: pixelRatio,
      };
      const targetLayer = nextLayers.find((layer) => layer.level === targetLevel);
      targetKeysRef.current =
        loadMode === "full"
          ? (targetLayer?.addresses ?? []).map(
              (address) => `${resolveUrl(address)}\u0000${tileKey(address)}`,
            )
          : [];
      commitLayers(nextLayers);
    }

    const monitorSceneBase = initialBaseOnly && sceneLoad?.isLoading();
    if (showDetail && previewUnavailable && (monitorSceneBase || load.current?.isLoading())) {
      const snapshots = (initialBaseOnly ? [baseLayer] : layers).flatMap((layer) => layer.addresses.map((address) =>
        manager.getSnapshot(`${resolveUrl(address)}\u0000${tileKey(address)}`),
      ));
      if (initialBaseOnly) {
        const failed = snapshots.find(({ status }) => status === "error");
        if (failed) sceneLoad?.fail(failed.error);
      } else if (snapshots[0] && snapshots.every(({ status }) => status === "error")) {
        load.current?.fail(snapshots[0].error);
      }
    }

    publishSceneDetail(
      detailReporterRef.current,
      detailTokenRef,
      showDetail && loadMode === "full" &&
        viewTilesAreDrawable(
          targetKeysRef.current.map((key) => manager.getSnapshot(key).texture),
        ),
    );
  });

  return (
    <group ref={introRoot} quaternion={rotation ?? [0, 0, 0, 1]} visible={visible}>
      {previewTexture ? (
        <PreviewCube texture={previewTexture} faceOrder={previewFaceOrder} />
      ) : null}
      <group visible={showDetail}>
        {layers.map((layer) => (
          <TileLayerMeshes
            key={layer.level}
            layer={layer}
            manager={manager}
            resolveUrl={resolveUrl}
            onPaintable={showDetail ? reportDrawableTile : undefined}
          />
        ))}
      </group>
      {blurRegions?.length ? <PanoBlurLayer regions={blurRegions} preview={previewTexture} cubeFaces={previewFaceOrder} /> : null}
    </group>
  );
}
