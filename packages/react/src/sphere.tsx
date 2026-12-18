import { PanoBlurLayer } from "./blur/layer";
import type { PanoBlurRegion } from "./blur/regions";
import type { PanoLevelCorrection } from "./level-correction";
import { useLevelRotation } from "./level-rotation";
import { getTextureAnisotropy, fitImageTexture } from "./renderer-capabilities";
import { useFrame, useThree, type RootState } from "@react-three/fiber";
import { useContext, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  BackSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Quaternion,
  Vector3,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from "three";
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
) {
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.repeat.x = -1;
  texture.offset.x = 1;
  texture.anisotropy = getTextureAnisotropy(gl);
  texture.magFilter = LinearFilter;
  texture.minFilter = generateMipmaps ? LinearMipmapLinearFilter : LinearFilter;
  texture.generateMipmaps = generateMipmaps;
  texture.needsUpdate = true;
}

function configureSpherePreview(texture: Texture, gl: RootState["gl"]) {
  configureEquirectTexture(texture, gl, false);
}

const UP = new Vector3(0, 1, 0);

function SphereSurface({ texture, preview, yawOffset, levelCorrection, visible = true, root, blurRegions }: {
  texture: Texture; yawOffset: number; visible?: boolean;
  root: RefObject<Group | null>;
  preview: Texture | null;
  blurRegions?: readonly PanoBlurRegion[];
  levelCorrection?: PanoLevelCorrection;
}) {
  const levelRotation = useLevelRotation(levelCorrection);
  const rotation = useMemo(() => new Quaternion().setFromAxisAngle(UP, MathUtils.degToRad(90 + yawOffset)), [yawOffset]);
  const sphereArgs = useMemo(() => {
    // Stronger GPUs can afford a denser mesh so wide FOV views stay smoother.
    const strong = devicePerformance().strong;
    return [DEFAULT_PANORAMA_RADIUS, strong ? 192 : 128, strong ? 96 : 64] as const;
  }, []);
  return (
    <group ref={root} quaternion={levelRotation ?? [0, 0, 0, 1]} visible={visible}>
      <mesh quaternion={rotation} renderOrder={blurRegions?.length ? -10 : 0}>
        <sphereGeometry args={[...sphereArgs]} />
        <PanoBasicMaterial map={texture} side={BackSide} toneMapped={false} />
      </mesh>
      {blurRegions?.length ? <PanoBlurLayer regions={blurRegions} preview={preview} yawOffset={yawOffset} /> : null}
    </group>
  );
}

function useEquirectTexture(
  url: string,
  gl: RootState["gl"],
  onLoad?: (texture: Texture) => void,
  onError?: (error: unknown) => void,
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
        configureEquirectTexture(loadedTexture, gl, true);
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
  }, [gl, url]);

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
  const qualityTrace = useContext(PanoQualityContext);
  const qualitySceneId = useContext(PanoQualitySceneContext);
  const compareSide = useContext(CompareSourceSideContext);
  const introDetail = useContext(CompareIntroDetailContext);
  const resolvedPreviewUrl = useMemo(
    () => previewUrl ? resolveUrlAgainstFile(src, previewUrl) : "",
    [previewUrl, src],
  );
  const loadKey = useMemo(() => ({ src, resolvedPreviewUrl, gl }), [src, resolvedPreviewUrl, gl]);
  const load = useStandaloneSceneLoad(loadKey, visible && !previewOnly && Boolean(src || resolvedPreviewUrl));
  const sceneLoad = useContext(SceneLoadSourceContext);
  const { texture, failure } = useEquirectTexture(previewOnly ? "" : src, gl, onLoad, onError);
  const { texture: previewTexture, failure: previewFailure, showDetail } = usePreviewTexture(
    resolvedPreviewUrl,
    configureSpherePreview,
    onPreviewError,
    { showPreviewFirst: visible && !compareSide, discardPreview: texture !== null && !previewOnly && !blurRegions?.length },
  );
  const showFullTexture = !previewOnly && showDetail && texture !== null;
  const displayTexture = showFullTexture ? texture : previewTexture;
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
    if (!qualityTrace?.recording) return;
    const image = displayTexture?.image as { width?: number; height?: number } | undefined;
    const residentBytes = image?.width && image.height
      ? mipmappedTextureBytes(image.width, image.height)
      : 0;
    const failed = !displayTexture && (!src || failure !== undefined) &&
      (!resolvedPreviewUrl || previewFailure !== undefined);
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

  if (!displayTexture) {
    return null;
  }

  return <SphereSurface root={root} texture={displayTexture} preview={previewTexture} blurRegions={blurRegions} yawOffset={yawOffset} levelCorrection={levelCorrection} visible={visible} />;
}

export const Sphere: (props: SphereProps) => ReturnType<typeof SphereSource> = SphereSource;
