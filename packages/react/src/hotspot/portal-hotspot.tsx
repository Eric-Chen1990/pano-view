import { SceneLoadSourceContext } from "../scene-load-progress";
import { createPortal } from "@react-three/fiber";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { DataTexture, DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene as ThreeScene, ShaderMaterial, Vector4, type Texture } from "three";
import type { Node } from "three/webgpu";
import { WebGPURuntimeContext } from "../pano-renderer";
import { toLeveledPanoPosition } from "../level-correction";
import { HotspotLevelCorrectionContext } from "../level-rotation";
import { SceneSource } from "../scenes";
import type { PanoViewerState } from "../types";
import { HotspotAnchor } from "./hotspot-anchor";
import { useHotspotTiming } from "./timing-presentation";
import { useHotspotImageTexture } from "./image-hotspot";
import { DEFAULT_PORTAL_FRAME_COLOR, DEFAULT_PORTAL_FRAME_THICKNESS, portalFrameGeometry,
  type PortalHotspotFrame, type PortalHotspotShape } from "./portal-geometry";
import { PortalHostContext, PortalTileViewportContext } from "./portal-host";
import type { PortalAperture } from "./portal-projection";
import type { HotspotCommonProps } from "./types";

export type PortalHotspotProps = Omit<
  HotspotCommonProps, "mode" | "distance" | "scaleMode" | "referenceFov" | "opacity"
> & {
  targetSceneId: string;
  /** Base view through the portal and the camera view after entering the scene. */
  arrivalView?: PanoViewerState;
  /** Enter when the visitor aims at the opening and zooms in. Defaults to false. */
  enterOnZoom?: boolean;
  shape?: PortalHotspotShape;
  frame?: PortalHotspotFrame;
  /** Called when the destination first paints through this opening. */
  onPreviewReady?: () => void;
  onError?: (error: unknown) => void;
};

const empty = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
empty.needsUpdate = true;

function useWindowMaterial() {
  const gpu = useContext(WebGPURuntimeContext);
  const visual = useMemo(() => {
    const bounds = new Vector4(0, 0, 1, 1);
    if (gpu) {
      const { modelViewProjection, texture, uniform, vec2, vec4 } = gpu.passes.modules.tsl;
      const area = uniform(bounds);
      const map = texture(empty);
      const clip = modelViewProjection as Node<"vec4">;
      const uv = clip.xy.div(clip.w).mul(0.5).add(0.5).sub(area.xy).div(area.zw).clamp();
      const material = new gpu.passes.modules.three.MeshBasicNodeMaterial({
        toneMapped: false, side: DoubleSide, transparent: true,
      });
      material.colorNode = vec4(map.sample(vec2(uv.x, uv.y.oneMinus())).rgb, 1);
      return { material, bounds, setTexture: (value: Texture) => { map.value = value; } };
    }
    const source = { value: empty as Texture };
    const material = new ShaderMaterial({
      side: DoubleSide, toneMapped: false, transparent: true,
      uniforms: { source, bounds: { value: bounds }, opacity: { value: 1 } },
      vertexShader: `
        varying vec4 clip;
        void main() {
          clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = clip;
        }`,
      fragmentShader: `
        varying vec4 clip;
        uniform sampler2D source;
        uniform vec4 bounds;
        uniform float opacity;
        void main() {
          vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
          gl_FragColor = vec4(texture2D(source, clamp((uv - bounds.xy) / bounds.zw, 0.0, 1.0)).rgb, opacity);
          #include <colorspace_fragment>
        }`,
    });
    return { material, bounds, setTexture: (value: Texture) => { source.value = value; } };
  }, [gpu]);
  useEffect(() => () => visual.material.dispose(), [visual]);
  return visual;
}

export function PortalHotspot({
  targetSceneId, width, height, shape = "rectangle", frame, visible = true, ariaLabel, enterOnZoom = false,
  arrivalView, onClick, onPreviewReady, onError, ...anchor
}: PortalHotspotProps) {
  const host = useContext(PortalHostContext);
  const target = host?.scenes.get(targetSceneId);
  const canPreview = Boolean(target && !host?.spatial);
  const mesh = useRef<Mesh>(null);
  const placeholder = useRef<MeshBasicMaterial>(null);
  const [mode, setMode] = useState<"off" | "preview" | "detail">("off");
  const requestedMode = useRef<typeof mode>("off");
  const tileViewport = useMemo(() => ({
    width: 1, height: 1,
    priority: (): 0 | 1 => requestedMode.current === "detail" ? 1 : 0,
  }), []);
  const border = useRef<MeshBasicMaterial>(null);
  const appliedBorder = useRef<{ material: MeshBasicMaterial; focused: boolean; color: string } | null>(null);
  const readiness = useRef(false);
  const painted = useRef(false);
  const previewReady = useRef(onPreviewReady);
  previewReady.current = onPreviewReady;
  const sourceLocation = target?.type === "sphere"
    ? target.src
    : target?.type === "video"
      ? target.src ?? target.poster
      : target?.baseUrl;
  const previewUrl = !target || target.type === "video" ? target?.poster : target.previewUrl;
  const preview = useMemo(() => new ThreeScene(), [targetSceneId, target?.type, previewUrl, sourceLocation]);
  const camera = useMemo(() => new PerspectiveCamera(), []);
  const visual = useWindowMaterial();
  const timing = useHotspotTiming();
  useFrame(() => {
    visual.material.opacity = timing.opacity;
    visual.material.transparent = timing.opacity < 1;
    const shader = visual.material as ShaderMaterial;
    if (shader.uniforms?.opacity) shader.uniforms.opacity.value = timing.opacity;
  });
  const outerWidth = width ?? (shape === "circle" ? height ?? 10 : 10);
  const outerHeight = shape === "circle" ? outerWidth : height ?? 16;
  const thickness = frame?.thickness ?? DEFAULT_PORTAL_FRAME_THICKNESS;
  const geometry = useMemo(() =>
    portalFrameGeometry(shape, outerWidth * (anchor.scale ?? 1), outerHeight * (anchor.scale ?? 1), thickness),
  [shape, outerWidth, outerHeight, anchor.scale, thickness]);
  const frameImage = useHotspotImageTexture(frame?.src ?? "", undefined, onError);
  const hasFrameImage = useRef(false);
  hasFrameImage.current = Boolean(frameImage);
  const position = anchor.position;
  const click = useRef(onClick);
  click.current = onClick;
  const correction = useContext(HotspotLevelCorrectionContext);
  const { yaw, pitch } = position;
  const worldPosition = useMemo(() => toLeveledPanoPosition({ yaw, pitch }, correction), [yaw, pitch, correction]);
  const activate = onClick ?? (target && host ? () => host.enter(anchor.id, targetSceneId) : undefined);
  const autoEntry = enterOnZoom && anchor.interactive !== false && anchor.pointerEvents !== "none" && Boolean(activate);
  useLayoutEffect(() => {
    readiness.current = false;
    painted.current = false;
  }, [preview, canPreview]);
  useLayoutEffect(() => {
    if (!host || !mesh.current || !placeholder.current || !target) return;
    const surface = mesh.current;
    const fallback = placeholder.current;
    return host.register(anchor.id, {
      targetId: targetSceneId, arrivalView, position: worldPosition, mesh: mesh.current, outline: geometry.inner, preview, camera,
      visible: () => visible && canPreview,
      ready: () => readiness.current,
      enterOnZoom: autoEntry ? (input) => {
        const handler = click.current;
        if (handler) host.dispatchZoom(input, () => handler({ id: anchor.id, position: { yaw, pitch }, nativeEvent: input.event, source: "pointer" }));
        else host.enter(anchor.id, targetSceneId, input);
      } : undefined,
      requestPreview(next) {
        if (next === requestedMode.current) return;
        requestedMode.current = next;
        if (next === "off") readiness.current = false;
        setMode(next);
      },
      setPreviewSize(width, height) {
        tileViewport.width = width;
        tileViewport.height = height;
      },
      setFocused(focused) {
        const material = border.current;
        if (!material) return;
        const color = hasFrameImage.current ? "#ffffff" : frame?.color ?? DEFAULT_PORTAL_FRAME_COLOR;
        const previous = appliedBorder.current;
        if (previous?.material === material && previous.focused === focused && previous.color === color) return;
        material.color.set(color).multiplyScalar(focused ? 1.25 : 1);
        appliedBorder.current = { material, focused, color };
      },
      show(aperture: PortalAperture | null, texture?: Texture) {
        surface.material = aperture && texture ? visual.material : fallback;
        if (aperture && texture) {
          const { x, y, width, height } = aperture.bounds;
          visual.bounds.set(x, y, width, height);
          visual.setTexture(texture);
          if (!painted.current) {
            painted.current = true;
            previewReady.current?.();
          }
        }
      },
    });
  }, [host, target, preview, camera, geometry, anchor.id, yaw, pitch, worldPosition, targetSceneId, arrivalView, visible, canPreview, visual, autoEntry, tileViewport, frame?.color]);

  return (
    <HotspotAnchor
      {...anchor} visible={visible} width={outerWidth} height={outerHeight} mode="surface"
      allowTouchZoom={Boolean(autoEntry)}
      ariaLabel={ariaLabel ?? targetSceneId}
      onClick={activate}
    >
      <mesh ref={mesh}>
        {/* Fiber owns the mounted geometry so StrictMode effect replay does not release its GPU buffers. */}
        <bufferGeometry
          key={geometry.window.uuid}
          index={geometry.window.index}
          attributes={geometry.window.attributes}
        />
        <meshBasicMaterial ref={placeholder} color="#172b32" transparent opacity={timing.opacity} side={DoubleSide} toneMapped={false} />
      </mesh>
      {frameImage ? (
        <mesh key="frame-image" raycast={() => {}}>
          <planeGeometry args={[1, 1]} />
          {/* The image intentionally overlaps the coplanar aperture. Bias its
              depth so the two surfaces stay ordered at panorama distances. */}
          <meshBasicMaterial
            ref={border}
            map={frameImage}
            transparent
            alphaTest={0.01}
            opacity={timing.opacity}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-4}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ) : geometry.hasBorder ? (
        <mesh key="frame-solid" raycast={() => {}}>
          <bufferGeometry
            key={geometry.frame.uuid}
            index={geometry.frame.index}
            attributes={geometry.frame.attributes}
          />
          <meshBasicMaterial ref={border} color={frame?.color ?? DEFAULT_PORTAL_FRAME_COLOR} transparent opacity={timing.opacity} side={DoubleSide} toneMapped={false} />
        </mesh>
      ) : null}
      {mode !== "off" && canPreview ? createPortal(
        <SceneLoadSourceContext.Provider value={null}>
          <PortalTileViewportContext.Provider value={tileViewport}>
            <SceneSource scene={target ?? null} visible
              baseOnly={mode === "preview" && !previewUrl}
              previewOnly={mode === "preview" && Boolean(previewUrl)}
              onReady={() => { readiness.current = true; }}
              onError={(error) => onError?.(error)}
              onPreviewError={(error) => onError?.(error)}
            />
          </PortalTileViewportContext.Provider>
        </SceneLoadSourceContext.Provider>, preview, { camera, events: { enabled: false } },
      ) : null}
    </HotspotAnchor>
  );
}
