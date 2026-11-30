import { useFrame } from "@react-three/fiber";
import { useContext, useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending, MathUtils, PerspectiveCamera, Quaternion, Vector3,
  type Group, type Mesh, type MeshBasicMaterial, type PlaneGeometry,
} from "three";
import { panoPositionToVector3 } from "../hotspot/coordinates";
import { DEFAULT_PANORAMA_RADIUS } from "../panorama-radius";
import { WebVRRuntimeContext } from "../webvr/host";
import {
  projectSunFlare, resolveSun, type PanoSunFlareStyle, type PanoSunLightStyle, type PanoSunProps,
} from "./sun-settings";
import { createSpectralFlareTexture, createSunTexture, type SunFlareTexture } from "./sun-texture";

const SUN_RADIUS = DEFAULT_PANORAMA_RADIUS - 2;
const SUN_RENDER_ORDER = -20;
const GHOST_DISTANCE = DEFAULT_PANORAMA_RADIUS * 0.85;
type FlareGhost = {
  mask: SunFlareTexture;
  offset: number;
  width: number;
  height?: number;
  strength: number;
};

const FLARE_PRESETS: Record<PanoSunFlareStyle | "legacy", readonly FlareGhost[]> = {
  legacy: [
    { mask: "flare", offset: 0.57, width: 0.052, strength: 0.31 },
    { mask: "flare", offset: 0.27, width: 0.078, strength: 0.46 },
    { mask: "flare", offset: -0.32, width: 0.045, strength: 0.28 },
    { mask: "flare", offset: -0.76, width: 0.125, strength: 0.38 },
  ],
  modern: [
    { mask: "spot", offset: 0.72, width: 0.1, strength: 0.42 },
    { mask: "clipped", offset: -0.28, width: 0.074, strength: 0.42 },
    { mask: "flare", offset: -0.75, width: 0.14, strength: 0.27 },
  ],
  vintage: [
    { mask: "veil", offset: 0.75, width: 0.88, height: 0.72, strength: 0.56 },
    { mask: "spot", offset: 0.34, width: 0.068, strength: 0.44 },
    { mask: "flare", offset: -0.27, width: 0.18, strength: 0.4 },
    { mask: "crescent", offset: -0.87, width: 0.3, height: 0.25, strength: 0.73 },
  ],
  cinema: [
    { mask: "clipped", offset: 0.65, width: 0.095, strength: 0.62 },
    { mask: "spot", offset: 0.12, width: 0.052, strength: 0.43 },
    { mask: "flare", offset: -0.32, width: 0.082, strength: 0.37 },
    { mask: "clipped", offset: -0.57, width: 0.12, height: 0.09, strength: 0.59 },
    { mask: "crescent", offset: -0.95, width: 0.24, strength: 0.64 },
  ],
  anamorphic: [
    { mask: "streak", offset: 0.94, width: 1.55, height: 0.046, strength: 0.95 },
    { mask: "streak", offset: 0.48, width: 0.61, height: 0.09, strength: 0.27 },
    { mask: "spot", offset: 0.11, width: 0.056, height: 0.09, strength: 0.41 },
    { mask: "crescent", offset: -0.73, width: 0.12, height: 0.24, strength: 0.52 },
  ],
};

function ignoreRaycast() {}

function SunLayer({ layer, style, diameter, color, opacity }: {
  layer: "disc" | "glow" | "rays";
  style?: PanoSunLightStyle;
  diameter: number;
  color: string;
  opacity: number;
}) {
  const geometry = useRef<PlaneGeometry>(null);
  const material = useRef<MeshBasicMaterial>(null);

  useLayoutEffect(() => {
    const plane = geometry.current!;
    const positions = plane.attributes.position;
    const uv = plane.attributes.uv;
    const extent = Math.tan(MathUtils.degToRad(diameter / 2));

    // Map the tangent plane to the inside of the panorama shell.
    for (let i = 0; i < positions.count; i++) {
      const x = (2 * uv.getX(i) - 1) * extent;
      const y = (2 * uv.getY(i) - 1) * extent;
      const scale = SUN_RADIUS / Math.hypot(x, y, 1);
      positions.setXYZ(i, x * scale, y * scale, -scale);
    }
    positions.needsUpdate = true;
    plane.computeBoundingSphere();
  }, [diameter]);

  useLayoutEffect(() => {
    const texture = createSunTexture(layer, style);
    const layerMaterial = material.current!;
    layerMaterial.map = texture;
    layerMaterial.needsUpdate = true;
    return () => texture.dispose();
  }, [layer, style]);

  return (
    <mesh raycast={ignoreRaycast} renderOrder={SUN_RENDER_ORDER}>
      <planeGeometry ref={geometry} args={[1, 1, 16, 16]} />
      <meshBasicMaterial
        ref={material}
        blending={AdditiveBlending}
        color={color}
        depthWrite={false}
        opacity={opacity}
        toneMapped={false}
        transparent
      />
    </mesh>
  );
}

function SunFlare({ center, color, strength, scale, style }: {
  center: Vector3;
  color?: string;
  strength: number;
  scale: number;
  style: PanoSunFlareStyle | undefined;
}) {
  const vr = useContext(WebVRRuntimeContext);
  const group = useRef<Group>(null);
  const pattern = FLARE_PRESETS[style ?? "legacy"];
  const spectral = color === undefined;
  const scratch = useMemo(() => ({
    projected: new Vector3(),
    position: new Vector3(),
    rotation: new Quaternion(),
  }), []);

  useLayoutEffect(() => {
    const masks = new Map<SunFlareTexture, ReturnType<typeof createSunTexture>>();
    const meshes = group.current!.children as Mesh<PlaneGeometry, MeshBasicMaterial>[];
    pattern.forEach(({ mask }, index) => {
      let texture = masks.get(mask);
      if (!texture) {
        texture = spectral ? createSpectralFlareTexture(mask) : createSunTexture(mask);
        masks.set(mask, texture);
      }
      meshes[index].material.map = texture;
      meshes[index].material.needsUpdate = true;
    });
    return () => masks.forEach((texture) => texture.dispose());
  }, [pattern, spectral]);

  useFrame(({ camera, gl }) => {
    const ghosts = group.current!;
    if (vr?.mode || vr?.stereoView.active || gl.xr.isPresenting || !(camera instanceof PerspectiveCamera)) {
      ghosts.visible = false;
      return;
    }

    const { projected, position, rotation } = scratch;
    const fade = projectSunFlare(center, camera, projected);
    ghosts.visible = fade > 0;
    if (!ghosts.visible) return;

    camera.getWorldQuaternion(rotation);
    const shortSide = Math.min(1, camera.aspect);
    const projectionScale = camera.projectionMatrix.elements[5];
    const sourceAngle = Math.atan2(projected.y, camera.aspect * projected.x);
    const offAxis = MathUtils.smoothstep(Math.hypot(projected.x, projected.y), 0.04, 0.35);
    const meshes = ghosts.children as Mesh<PlaneGeometry, MeshBasicMaterial>[];
    for (let i = 0; i < pattern.length; i++) {
      const ghost = pattern[i];
      const mesh = meshes[i];
      // Back-project through the camera to preserve each ghost's shape and its
      // alignment to the sun-to-center axis at any aspect ratio or zoom.
      position.set(projected.x * ghost.offset, projected.y * ghost.offset, 0.5)
        .applyMatrix4(camera.projectionMatrixInverse)
        .setLength(GHOST_DISTANCE);
      const size = scale * shortSide * (-2 * position.z / projectionScale);
      mesh.position.copy(position).applyMatrix4(camera.matrixWorld);
      mesh.quaternion.copy(rotation);
      const asymmetric = ghost.mask === "clipped" || ghost.mask === "crescent";
      if (asymmetric) mesh.rotateZ(sourceAngle);
      mesh.scale.set(size * ghost.width, size * (ghost.height ?? ghost.width), 1);
      mesh.material.opacity = strength * fade * ghost.strength * (asymmetric ? offAxis : 1);
    }
  });

  return (
    <group ref={group} visible={false}>
      {pattern.map(({ offset }) => (
        <mesh key={offset} raycast={ignoreRaycast} renderOrder={SUN_RENDER_ORDER}>
          <planeGeometry />
          <meshBasicMaterial
            blending={AdditiveBlending}
            color={color ?? "#ffffff"}
            depthWrite={false}
            toneMapped={false}
            transparent
          />
        </mesh>
      ))}
    </group>
  );
}

/** Renders sunlight and lens flare inside a PanoViewer. */
export function PanoSun(props: PanoSunProps) {
  const sun = resolveSun(props);
  if (!sun) return null;

  const {
    position, angularSize, glowAngularSize, raysAngularSize, color, lightStyle, flareStyle, flareScale,
    disc, glow, rays, flare,
  } = sun;
  // Preserve the single tint used by existing callers that omit a flare style.
  const flareColor = props.color !== undefined || !flareStyle ? color : undefined;
  return (
    <>
      <group rotation={[
        MathUtils.degToRad(position.pitch), MathUtils.degToRad(-position.yaw), 0, "YXZ",
      ]}>
        {glow > 0 && <SunLayer layer="glow" style={lightStyle} diameter={glowAngularSize} color={color} opacity={glow} />}
        {rays > 0 && <SunLayer layer="rays" style={lightStyle} diameter={raysAngularSize} color={color} opacity={rays} />}
        {disc > 0 && <SunLayer layer="disc" diameter={angularSize} color="#fffdf6" opacity={disc} />}
      </group>
      {flare > 0 && <SunFlare center={panoPositionToVector3(position, SUN_RADIUS)} color={flareColor}
        strength={flare} style={flareStyle} scale={flareScale} />}
    </>
  );
}
