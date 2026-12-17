import type { HotspotChromaKey } from "../../../../shared/chroma-key";
import { getTextureAnisotropy, fitImageTexture } from "../renderer-capabilities";
import { useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from "three";
import type { HotspotHitArea } from "./content-hit-bounds";
import type { ImageHotspotAnimation } from "./image-animation";
import { HotspotMediaPlane } from "./hotspot-media-plane";
import type { HotspotCommonProps, HotspotCornerProps } from "./types";

export type ImageHotspotProps = HotspotCommonProps & HotspotCornerProps & {
  src: string;
  chromaKey?: HotspotChromaKey;
  /**
   * Built-in looped motion for single-point placement. Ignored when `corners`
   * are set. Omit to keep the image still.
   */
  animation?: ImageHotspotAnimation;
  /**
   * Pointer hit shape on the texture. `"alpha"` keeps only opaque texels;
   * `"content"` uses the padded opaque bounding box so gaps inside a callout
   * still receive clicks. Defaults to `"alpha"`.
   */
  hitArea?: HotspotHitArea;
  onLoad?: (texture: Texture) => void;
  onError?: (error: unknown) => void;
};

export function useHotspotImageTexture(
  src: string,
  onLoad: ImageHotspotProps["onLoad"],
  onError: ImageHotspotProps["onError"],
) {
  const gl = useThree((state) => state.gl);
  const [texture, setTexture] = useState<Texture | null>(null);
  const onLoadRef = useRef(onLoad);
  const onErrorRef = useRef(onError);
  onLoadRef.current = onLoad;
  onErrorRef.current = onError;

  useEffect(() => {
    let active = true;
    setTexture(null);
    if (!src) {
      return () => {
        active = false;
      };
    }

    const loader = new TextureLoader();
    loader.load(
      src,
      (loadedTexture) => {
        if (!active) {
          loadedTexture.dispose();
          return;
        }
        fitImageTexture(gl, loadedTexture);
        loadedTexture.colorSpace = SRGBColorSpace;
        loadedTexture.wrapS = ClampToEdgeWrapping;
        loadedTexture.wrapT = ClampToEdgeWrapping;
        loadedTexture.magFilter = LinearFilter;
        loadedTexture.minFilter = LinearMipmapLinearFilter;
        loadedTexture.generateMipmaps = true;
        loadedTexture.anisotropy = getTextureAnisotropy(gl);
        loadedTexture.needsUpdate = true;
        setTexture(loadedTexture);
        onLoadRef.current?.(loadedTexture);
      },
      undefined,
      (error) => {
        if (active) {
          onErrorRef.current?.(error);
        }
      },
    );

    return () => {
      active = false;
    };
  }, [gl, src]);

  useEffect(
    () => () => {
      texture?.dispose();
    },
    [texture],
  );

  return texture;
}

export function ImageHotspot({
  src,
  width = 12,
  height = 8,
  opacity,
  chromaKey,
  hitArea,
  onLoad,
  onError,
  ...anchorProps
}: ImageHotspotProps) {
  const texture = useHotspotImageTexture(src, onLoad, onError);

  return (
    <HotspotMediaPlane
      {...anchorProps}
      height={height}
      width={width}
      map={texture}
      opacity={opacity}
      chromaKey={chromaKey}
      hitArea={hitArea}
    />
  );
}
