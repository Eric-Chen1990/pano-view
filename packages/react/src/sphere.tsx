import { StartupPresentationContext } from "./performance/startup-presentation";
import { PanoBlurLayer } from "./blur/layer";
import type { PanoBlurRegion } from "./blur/regions";
import type { PanoLevelCorrection } from "./level-correction";
import { useLevelRotation } from "./level-rotation";
import { getTextureAnisotropy, fitImageTexture } from "./renderer-capabilities";
import { useFrame, useThree, type RootState } from "@react-three/fiber";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  applyPanoramaCalibration,
  calibrationFromGPano,
  parseGPanoXmp,
  readJpegContainer,
  type EquirectCoverage,
  type PanoramaCalibration,
} from "../../../shared/equirect-coverage";
import type { StereoEye, StereoFrame } from "../../../shared/stereo-frame";
import {
  BackSide,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Quaternion,
  Vector3,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  type WebGLRenderer,
} from "three";
import { sphereTileGeometry } from "./sphere-tile/layout";
import type { SphereTileAddress } from "./sphere-tile/types";
import { useRegisterCoverage, useRegisterSurface } from "./projection/host";
import { applyEquirectStereo, applySphereTileStereo, stereoEyeFromRender } from "./projection/stereo-texture";
import { resolveUrlAgainstFile } from "./asset-url";
import { PanoBasicMaterial } from "./pano-filter/pano-basic-material";
import { DEFAULT_PANORAMA_RADIUS } from "./panorama-radius";
import { devicePerformance } from "./performance/device";
import { PanoQualityContext, PanoQualitySceneContext } from "./performance/quality-context";
import { mipmappedTextureBytes } from "./tile/texture-manager";
import { useSceneDetailReporter } from "./scene-detail";
import { SceneLoadSourceContext, useStandaloneSceneLoad } from "./scene-load-progress";
import { usePreviewTexture } from "./preview-texture";
import { CompareSourceSideContext } from "./compare/view";
import { CompareIntroDetailContext, useLittlePlanetSource } from "./little-planet/host";
import type { Group } from "three";

export type SphereProps = {
  src: string;
  /**
   * Low-resolution 2:1 equirectangular image shown while `src` loads.
   * Relative paths resolve against the directory of `src`. Root-absolute and
   * `http(s)` / `blob:` / `data:` URLs are used as-is. For krpano sphere
   * scenes, copy `<preview url>`.
   */
  previewUrl: string;
  /** Horizontal image offset in degrees. */
  yawOffset?: number;
  /** Cropped placement. Takes precedence over JPEG GPano discovery. */
  coverage?: EquirectCoverage;
  /** Read GPano XMP from a JPEG, reusing that download for the texture. Defaults to off. */
  gpano?: false | "jpeg";
  /** Called when JPEG discovery finds panorama metadata. It does not replace an explicit view. */
  onGPano?: (metadata: { coverage?: EquirectCoverage; calibration: PanoramaCalibration }) => void;
  stereo?: StereoFrame;
  stereoPreview?: "left" | "right";
  levelCorrection?: PanoLevelCorrection;
  blurRegions?: readonly PanoBlurRegion[];
  /** Called once the first paintable texture (preview or `src`) is ready. */
  onReady?: () => void;
  onLoad?: (texture: Texture) => void;
  onError?: (error: unknown) => void;
  /** Called when `previewUrl` cannot be loaded; `src` still continues. */
  onPreviewError?: (error: unknown) => void;
  /** Keeps the source mounted for preloading without drawing it. */
  visible?: boolean;
};

function configureEquirectTexture(
  texture: Texture,
  gl: RootState["gl"],
  generateMipmaps: boolean,
  partial = false,
) {
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = partial ? ClampToEdgeWrapping : RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  // Cropped meshes already run UVs left to right. Full spheres still mirror
  // Three.js sphere UVs so image right follows positive yaw.
  texture.repeat.x = partial ? 1 : -1;
  texture.offset.x = partial ? 0 : 1;
  texture.anisotropy = getTextureAnisotropy(gl);
  texture.magFilter = LinearFilter;
  texture.minFilter = generateMipmaps ? LinearMipmapLinearFilter : LinearFilter;
  texture.generateMipmaps = generateMipmaps;
  texture.needsUpdate = true;
}

const UP = new Vector3(0, 1, 0);

function imageAddress(coverage: EquirectCoverage): SphereTileAddress {
  return {
    level: 0,
    col: 0,
    row: 0,
    imageWidth: coverage.width,
    imageHeight: coverage.height,
    tileSize: Math.max(coverage.width, coverage.height),
    width: coverage.width,
    height: coverage.height,
  };
}

function SphereSurface({ texture, preview, yawOffset, levelCorrection, coverage, stereo, stereoPreview = "left", visible = true, root, blurRegions }: {
  texture: Texture; yawOffset: number; visible?: boolean;
  root: RefObject<Group | null>;
  preview: Texture | null;
  blurRegions?: readonly PanoBlurRegion[];
  levelCorrection?: PanoLevelCorrection;
  coverage?: EquirectCoverage;
  stereo?: StereoFrame;
  stereoPreview?: "left" | "right";
}) {
  const levelRotation = useLevelRotation(levelCorrection);
  const partial = Boolean(coverage);
  const rotation = useMemo(() => partial
    ? new Quaternion()
    : new Quaternion().setFromAxisAngle(UP, MathUtils.degToRad(90 + yawOffset)), [partial, yawOffset]);
  const geometry = useMemo(
    () => coverage ? sphereTileGeometry(imageAddress(coverage), yawOffset, DEFAULT_PANORAMA_RADIUS, coverage) : null,
    [coverage, yawOffset],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  const previewEye: StereoEye = stereoPreview === "right" ? 1 : 0;
  const applyStereo = partial ? applySphereTileStereo : applyEquirectStereo;
  const bindStereo = (renderer: WebGLRenderer, camera: { userData?: Record<string, unknown> }) => {
    applyStereo(texture, stereo, stereoEyeFromRender(renderer, camera, previewEye));
  };
  useLayoutEffect(() => {
    applyStereo(texture, stereo, previewEye);
  }, [applyStereo, previewEye, stereo, texture]);
  const sphereArgs = useMemo(() => {
    // Stronger GPUs can afford a denser mesh so wide FOV views stay smoother.
    const strong = devicePerformance().strong;
    return [DEFAULT_PANORAMA_RADIUS, strong ? 192 : 128, strong ? 96 : 64] as const;
  }, []);
  return (
    <group ref={root} quaternion={levelRotation ?? [0, 0, 0, 1]} visible={visible}>
      <mesh
        quaternion={rotation}
        geometry={geometry ?? undefined}
        renderOrder={blurRegions?.length ? -10 : 0}
        onBeforeRender={(renderer, _scene, camera) => bindStereo(renderer as WebGLRenderer, camera)}
      >
        {geometry ? null : <sphereGeometry args={[...sphereArgs]} />}
        <PanoBasicMaterial map={texture} side={BackSide} toneMapped={false} />
      </mesh>
      {blurRegions?.length ? <PanoBlurLayer regions={blurRegions} preview={preview} yawOffset={yawOffset} coverage={coverage} /> : null}
    </group>
  );
}

function useEquirectTexture(
  url: string,
  gl: RootState["gl"],
  onLoad?: (texture: Texture) => void,
  onError?: (error: unknown) => void,
  partial = false,
) {
  const [loaded, setLoaded] = useState<{ url: string; gl: RootState["gl"]; texture: Texture }>();
  const [failed, setFailed] = useState<{ url: string; gl: RootState["gl"]; error: unknown }>();
  const onLoadRef = useRef(onLoad);
  const onErrorRef = useRef(onError);
  onLoadRef.current = onLoad;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!url) return;

    let active = true;
    const loader = new TextureLoader();
    setLoaded(undefined);
    setFailed(undefined);

    loader.load(
      url,
      (loadedTexture) => {
        if (!active) {
          loadedTexture.dispose();
          return;
        }

        fitImageTexture(gl, loadedTexture);
        configureEquirectTexture(loadedTexture, gl, true, partial);
        setLoaded({ url, gl, texture: loadedTexture });
        onLoadRef.current?.(loadedTexture);
      },
      undefined,
      (error) => {
        if (active) {
          setFailed({ url, gl, error });
          onErrorRef.current?.(error);
        }
      },
    );

    return () => {
      active = false;
    };
  }, [gl, partial, url]);

  useEffect(
    () => () => {
      loaded?.texture.dispose();
    },
    [loaded],
  );

  return {
    texture: loaded?.url === url && loaded.gl === gl ? loaded.texture : null,
    failure: failed?.url === url && failed.gl === gl ? failed : undefined,
  };
}

export function SphereSource({
  src,
  previewUrl,
  yawOffset = 0,
  coverage,
  gpano = false,
  onGPano,
  stereo,
  stereoPreview = "left",
  levelCorrection,
  blurRegions,
  onReady,
  onLoad,
  onError,
  onPreviewError,
  visible = true,
  previewOnly = false,
}: SphereProps & { previewOnly?: boolean }) {
  const gl = useThree((state) => state.gl);
  const startup = useContext(StartupPresentationContext);
  const qualityTrace = useContext(PanoQualityContext);
  const qualitySceneId = useContext(PanoQualitySceneContext);
  const compareSide = useContext(CompareSourceSideContext);
  const introDetail = useContext(CompareIntroDetailContext);
  const [discovered, setDiscovered] = useState<{ src: string; url: string; coverage?: EquirectCoverage }>();
  const onGPanoRef = useRef(onGPano);
  const onErrorRef = useRef(onError);
  onGPanoRef.current = onGPano;
  onErrorRef.current = onError;
  useEffect(() => {
    if (gpano !== "jpeg" || coverage || !src) return;
    const controller = new AbortController();
    let blobUrl = "";
    let published = false;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(src, { signal: controller.signal });
        if (!response.ok) throw new Error(`Panorama image returned HTTP ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const jpeg = readJpegContainer(bytes);
        let detected: EquirectCoverage | undefined;
        if (jpeg?.xmp) {
          const metadata = parseGPanoXmp(jpeg.xmp, jpeg.width, jpeg.height, jpeg.orientation);
          if (metadata?.usePanoramaViewer !== false) {
            detected = metadata?.coverage;
            if (metadata) onGPanoRef.current?.({
              coverage: detected,
              calibration: applyPanoramaCalibration({}, calibrationFromGPano(metadata)),
            });
          }
        }
        blobUrl = URL.createObjectURL(new Blob([bytes]));
        if (!active) return;
        published = true;
        setDiscovered({ src, url: blobUrl, coverage: detected });
      } catch (error) {
        if (active && !controller.signal.aborted) onErrorRef.current?.(error);
      }
    })();
    return () => {
      active = false;
      controller.abort();
      if (!published && blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [coverage, gpano, src]);
  useEffect(() => () => {
    if (discovered?.url.startsWith("blob:")) URL.revokeObjectURL(discovered.url);
  }, [discovered]);
  const discoveredMatch = discovered?.src === src ? discovered : undefined;
  const activeCoverage = coverage ?? discoveredMatch?.coverage;
  const textureUrl = gpano === "jpeg" && !coverage ? (discoveredMatch?.url ?? "") : src;
  const resolvedPreviewUrl = useMemo(
    () => previewUrl ? resolveUrlAgainstFile(src, previewUrl) : "",
    [previewUrl, src],
  );
  const loadKey = useMemo(() => ({ src, resolvedPreviewUrl, gl }), [src, resolvedPreviewUrl, gl]);
  const load = useStandaloneSceneLoad(loadKey, visible && !previewOnly && Boolean(src || resolvedPreviewUrl));
  const sceneLoad = useContext(SceneLoadSourceContext);
  const { texture, failure } = useEquirectTexture(previewOnly ? "" : textureUrl, gl, onLoad, onError, Boolean(activeCoverage));
  const configurePreview = useMemo(
    () => (previewTexture: Texture, renderer: RootState["gl"]) => configureEquirectTexture(previewTexture, renderer, false, Boolean(activeCoverage)),
    [activeCoverage],
  );
  const { texture: previewTexture, failure: previewFailure, showDetail } = usePreviewTexture(
    resolvedPreviewUrl,
    configurePreview,
    onPreviewError,
    { showPreviewFirst: visible && !compareSide && !startup, discardPreview: texture !== null && !previewOnly && !blurRegions?.length },
  );
  const startupEligible = visible && !previewOnly && !compareSide;
  const showFullTexture = !previewOnly && showDetail && texture !== null;
  const displayTexture = showFullTexture ? texture : previewTexture;
  useEffect(() => () => startup?.detach(loadKey), [startup, loadKey]);
  const root = useRef<Group>(null);
  useLittlePlanetSource(visible && !previewOnly && !compareSide && sceneLoad !== null, loadKey, () => root.current);
  const readyRef = useRef(false);
  const detailReporter = useSceneDetailReporter();
  useEffect(() => {
    if (showFullTexture || failure || !src) introDetail?.settle();
  }, [failure, introDetail, showFullTexture, src]);

  useEffect(() => {
    readyRef.current = false;
  }, [resolvedPreviewUrl, src]);

  useEffect(() => {
    if (showFullTexture && detailReporter?.isWaiting()) detailReporter.reportReady();
  }, [detailReporter, showFullTexture]);

  useEffect(() => {
    if (!displayTexture || readyRef.current) {
      return;
    }
    readyRef.current = true;
    onReady?.();
  }, [displayTexture, onReady]);

  useEffect(() => {
    if (displayTexture) {
      load.current?.ready();
    } else if ((!src || failure) && (!resolvedPreviewUrl || previewFailure)) {
      const error = failure?.error ?? previewFailure?.error ?? new Error("Panorama image source is missing");
      (sceneLoad ?? load.current)?.fail(error);
    }
  }, [displayTexture, failure, load, previewFailure, resolvedPreviewUrl, sceneLoad, src]);

  useFrame(() => {
    const failed = !displayTexture && (!src || failure !== undefined) &&
      (!resolvedPreviewUrl || previewFailure !== undefined);
    if (startupEligible && startup && !startup.isFinished()) {
      startup.stage(loadKey, {
        drawable: displayTexture !== null,
        detail: showFullTexture,
        detailStarted: texture !== null,
        failed,
      });
    }
    if (!qualityTrace?.recording) return;
    const image = displayTexture?.image as { width?: number; height?: number } | undefined;
    const residentBytes = image?.width && image.height
      ? mipmappedTextureBytes(image.width, image.height)
      : 0;
    qualityTrace.stage({
      source: "sphere",
      sceneId: qualitySceneId,
      visible,
      drawable: visible && displayTexture !== null,
      targetReady: visible && showFullTexture,
      settledReady: visible && showFullTexture,
      failed: visible && failed,
      dpr: gl.getPixelRatio(),
      level: null,
      expectedLevel: null,
      residentBytes,
    });
  });

  useRegisterCoverage(activeCoverage, visible);
  useRegisterSurface(root, visible && displayTexture !== null);

  if (!displayTexture) {
    return null;
  }

  return (
    <SphereSurface
      root={root}
      texture={displayTexture}
      preview={previewTexture}
      blurRegions={blurRegions}
      yawOffset={yawOffset}
      levelCorrection={levelCorrection}
      coverage={activeCoverage}
      stereo={stereo}
      stereoPreview={stereoPreview}
      visible={visible}
    />
  );
}

export const Sphere: (props: SphereProps) => ReturnType<typeof SphereSource> = SphereSource;
