import { usePlaygroundLanguage } from "../../i18n/language";
import {
  GraphicHotspot, PolylineHotspot, panoPositionToVector3, vector3ToPanoPosition,
  type HotspotPosition,
} from "@ericchen1990/pano-view";
import { useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { MathUtils, Vector3 } from "three";

const CENTER_MARKER = {
  kind: "circle",
  // Hotspot hit testing ignores transparent pixels. Keep the center hittable.
  fill: "rgba(8, 22, 25, 0.08)",
  stroke: "#627377",
  strokeWidth: 18,
} as const;
const MARKER_SIZE = 44;
const REFERENCE_FOV = 75;

export function SunGuide({ position, angularSize, showOutline, onMove }: {
  position: HotspotPosition;
  angularSize: number;
  showOutline: boolean;
  onMove: (position: HotspotPosition) => void;
}) {
  const { t } = usePlaygroundLanguage();
  const height = useThree((state) => state.size.height);
  const extent = MARKER_SIZE / Math.max(MARKER_SIZE, height)
    * Math.tan(MathUtils.degToRad(REFERENCE_FOV / 2));
  const markerScale = MathUtils.radToDeg(2 * Math.atan(extent));

  return (
    <>
      {showOutline && <SunOutline position={position} angularSize={angularSize} />}
      <GraphicHotspot id="sun-center-marker" ariaLabel={t("Drag sun center")} graphic={CENTER_MARKER}
        position={position} width={1} height={1} scale={markerScale} scaleMode="fixed"
        referenceFov={REFERENCE_FOV} cursor="move" draggable
        onPositionChange={({ position: next }) => onMove(next)} />
    </>
  );
}

function SunOutline({ position, angularSize }: { position: HotspotPosition; angularSize: number }) {
  const outline = useMemo(() => {
    const center = panoPositionToVector3(position);
    const yaw = MathUtils.degToRad(position.yaw);
    const right = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const up = new Vector3().crossVectors(right, center);
    const radius = MathUtils.degToRad(angularSize / 2);
    const point = new Vector3();
    const segments = 48;
    return Array.from({ length: segments + 1 }, (_, i) => {
      const angle = 2 * Math.PI * i / segments;
      point.copy(center).multiplyScalar(Math.cos(radius))
        .addScaledVector(right, Math.sin(radius) * Math.cos(angle))
        .addScaledVector(up, Math.sin(radius) * Math.sin(angle));
      return vector3ToPanoPosition(point);
    });
  }, [position, angularSize]);

  return (
    <>
      <PolylineHotspot id="sun-disc-outline-shadow" vertices={outline} interactive={false}
        stroke="#081619" strokeWidth={4} strokeOpacity={0.9} />
      <PolylineHotspot id="sun-disc-outline" vertices={outline} interactive={false}
        renderOrder={11} stroke="#fff4de" strokeWidth={2} strokeDashSize={3} strokeGapSize={3} />
    </>
  );
}
