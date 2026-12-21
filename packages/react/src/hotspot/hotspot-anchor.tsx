import { aimComparePointer, CompareHostContext, type PanoCompareSide } from "../compare/view";
import { toLeveledPanoPosition, toSourcePanoPosition } from "../level-correction";
import { HotspotLevelCorrectionContext, useLevelRotation } from "../level-rotation";
import { pointerInput, pointerStick } from "../webvr/input";
import { dispatchGazeHotspotClick, GAZE_POINTER_ID, isGazeHotspotClick } from "../webvr/gaze-target";
import {
  hotspotScaleMode,
  hotspotSizingScaleFactor,
  resolveHotspotSizing,
  tooltipScaleMode as resolveTooltipScaleMode,
} from "../../../../shared/hotspot-rendering";
import { getWebVRHotspotView, WebVRRuntimeContext } from "../webvr/host";
import { SpatialHostContext } from "../spatial/host";
import type { ThreeEvent } from "@react-three/fiber";
import { useFrame, useThree } from "@react-three/fiber";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import {
  resolveImageHotspotAnimation,
  sampleImageHotspotAnimation,
  type ImageHotspotAnimation,
} from "./image-animation";
import { useHotspotSizingContext } from "./sizing-context";
import {
  Box3,
  Camera,
  EdgesGeometry,
  MathUtils,
  Matrix4,
  Object3D,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Quaternion,
  Ray,
  Raycaster,
  Vector2,
  Vector3,
  WebGPUCoordinateSystem,
} from "three";
import { PanoEventBusContext } from "../pano-event-bus";
import {
  hotspotCursorClaimId,
  usePanoCursor,
} from "../pano-cursor";
import { PanoramaViewContext } from "../panorama-view-runtime";
import { DEFAULT_PANORAMA_RADIUS } from "../panorama-radius";
import { useHotspotAccessibility } from "./accessibility";
import {
  normalizePanoPosition,
  panoPositionToVector3,
  translateHotspotPosition,
  vector3ToPanoPosition,
} from "./coordinates";
import {
  suppressFollowingClick,
  trackPointerDrag,
  type DragEventSource,
  type DragPointerLike,
} from "./drag-session";
import { pointerMovedBeyondTapSlop } from "../video/panorama-tap";
import {
  HotspotTooltip,
  resolveHotspotTooltipContent,
  resolveHotspotTooltipOffset,
} from "./hotspot-tooltip";
import { HotspotTargetRegistryContext } from "./target-registry";
import { hotspotProjectionFramePriority } from "../frame-priority";
import {
  applyHotspotTransform,
  hotspotAnimatedWorldSize,
  hotspotContentOffset,
  resolveFloatingHotspotDistance,
  selectionFrameScale,
} from "./transform";
import { HotspotStrokeLine, type HotspotStrokePoint } from "./hotspot-stroke-line";
import {
  acceptsHotspotPointerEvents,
  type HotspotCommonProps,
  type HotspotCorners,
  type HotspotInteractionEvent,
  type HotspotMode,
  type HotspotPosition,
  type HotspotTooltipPlacement,
  type HotspotTooltipTrigger,
} from "./types";
import { useHotspotTiming } from "./timing-presentation";

const PANORAMA_RADIUS = DEFAULT_PANORAMA_RADIUS;
// Keep a stable gap from the shell; a sub-unit gap z-fights at radius 1000.
const PANORAMA_SURFACE_INSET = 4;
const DEFAULT_REFERENCE_FOV = 75;
const MIN_ANGULAR_SIZE = 0.01;
const MAX_ANGULAR_SIZE = 179;
const COARSE_POINTER_QUERY = "(pointer: coarse)";

function readCoarsePointer(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(COARSE_POINTER_QUERY).matches;
}

function subscribeReducedMotion(onStoreChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function reducedMotionSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
const DRAG_EPSILON_DEGREES = 0.001;
const SELECTION_BORDER_WIDTH = 3;
/** Clear CSS pixels between the hotspot image and the inner edge of the border. */
const SELECTION_BORDER_GAP = 3;
const SELECTION_BORDER_OUTSET = SELECTION_BORDER_GAP + SELECTION_BORDER_WIDTH / 2;
const SELECTION_CAMERA_POSITION = new Vector3();
const SELECTION_WORLD_SCALE = new Vector3();
const SELECTION_BORDER_POINTS: HotspotStrokePoint[] = [
  [-0.5, -0.5, 0.001],
  [0.5, -0.5, 0.001],
  [0.5, 0.5, 0.001],
  [-0.5, 0.5, 0.001],
  [-0.5, -0.5, 0.001],
];
const TOOLTIP_WORLD_BOX = new Box3();
const TOOLTIP_LOCAL_BOX = new Box3();
const TOOLTIP_CORNER = new Vector3();
const TOOLTIP_INVERSE = new Matrix4();
const TOOLTIP_WORLD_CORNER = new Vector3();
const TOOLTIP_PROJECTED = new Vector3();
const TOOLTIP_RAY_ORIGIN = new Vector3();
const TOOLTIP_RAY_FAR = new Vector3();
const TOOLTIP_RAY_DIRECTION = new Vector3();
const TOOLTIP_RAY = new Ray();
const TOOLTIP_PLANE = new Plane();
const TOOLTIP_INTERSECTION = new Vector3();
const TOOLTIP_PLANE_NORMAL = new Vector3();
const TOOLTIP_PLANE_POINT = new Vector3();

type TooltipLocalBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

type ViewportSize = {
  width: number;
  height: number;
};
const HOTSPOT_MODE_RENDERING: Record<
  HotspotMode,
  { orientation: "billboard" | "surface"; placement: "surface" | "floating" }
> = {
  surface: { orientation: "surface", placement: "surface" },
  billboard: { orientation: "billboard", placement: "floating" },
};

type DragState = {
  pointerId: number;
  startPosition: HotspotPosition;
  pointerOrigin: HotspotPosition;
  paneSide?: PanoCompareSide;
  lastPosition: HotspotPosition;
  releaseInteractionLock: () => void;
  moved: boolean;
  /** Touch waits for tap slop before the first position update. */
  armed: boolean;
  startClientX: number;
  startClientY: number;
  /** Window listeners follow the pointer after it leaves the mesh. */
  tracksOutsideMesh: boolean;
  stopTracking: () => void;
};

export type HotspotAnchorProps = Omit<HotspotCommonProps, "opacity"> & {
  width: number;
  height: number;
  /** Built-in looped motion for single-point image hotspots. */
  animation?: ImageHotspotAnimation;
  /** Internal escape hatch for world-space children such as polygons. */
  useAngularScale?: boolean;
  focusContent?: ReactNode;
  selectionContent?: ReactNode;
  captureRectangle?: boolean;
  children?: ReactNode;
  /** Private support for world-space polygon and polyline primitives. */
  internalOrientation?: "billboard" | "surface";
  /** Private support for world-space polygon and polyline primitives. */
  internalPlacement?: "surface" | "floating";
  /** Allow the viewer to track the fingers of a pinch starting on this hotspot. */
  allowTouchZoom?: boolean;
};

function angularSizeToWorldSize(size: number, radius: number): number {
  const safeSize = Number.isFinite(size)
    ? MathUtils.clamp(Math.abs(size), MIN_ANGULAR_SIZE, MAX_ANGULAR_SIZE)
    : MIN_ANGULAR_SIZE;
  return 2 * radius * Math.tan(MathUtils.degToRad(safeSize) / 2);
}

function resolveScale(scale: number | undefined): number {
  return Number.isFinite(scale) && scale! > 0 ? scale! : 1;
}

function maximumHotspotDistance(width: number, height: number): number {
  const safeWidth = MathUtils.clamp(
    Math.abs(Number.isFinite(width) ? width : MIN_ANGULAR_SIZE),
    MIN_ANGULAR_SIZE,
    MAX_ANGULAR_SIZE,
  );
  const safeHeight = MathUtils.clamp(
    Math.abs(Number.isFinite(height) ? height : MIN_ANGULAR_SIZE),
    MIN_ANGULAR_SIZE,
    MAX_ANGULAR_SIZE,
  );
  const cornerFactor = Math.hypot(
    1,
    Math.tan(MathUtils.degToRad(safeWidth) / 2),
    Math.tan(MathUtils.degToRad(safeHeight) / 2),
  );
  return (PANORAMA_RADIUS - PANORAMA_SURFACE_INSET) / cornerFactor;
}

/** World distance from the panorama origin to a `mode="surface"` hotspot plane. */
export function hotspotSurfaceDistance(width: number, height: number): number {
  return maximumHotspotDistance(width, height);
}

export function createSurfaceQuaternion(position: HotspotPosition): Quaternion {
  const outward = panoPositionToVector3(position).normalize();
  const inward = outward.clone().negate();
  const pitch = MathUtils.degToRad(position.pitch);
  const yaw = MathUtils.degToRad(position.yaw);
  const localUp = new Vector3(
    -Math.sin(pitch) * Math.sin(yaw),
    Math.cos(pitch),
    Math.sin(pitch) * Math.cos(yaw),
  ).normalize();
  const localRight = localUp.clone().cross(inward).normalize();
  const basis = new Matrix4().makeBasis(localRight, localUp, inward);
  return new Quaternion().setFromRotationMatrix(basis);
}

function makeInteractionEvent(
  id: string,
  position: HotspotPosition,
  event: ThreeEvent<MouseEvent | PointerEvent>,
): HotspotInteractionEvent {
  return {
    id,
    position: normalizePanoPosition(position),
    source: "pointer",
    nativeEvent: event.nativeEvent,
  };
}

function angularDistance(a: HotspotPosition, b: HotspotPosition): number {
  const aVector = panoPositionToVector3(a);
  const bVector = panoPositionToVector3(b);
  return MathUtils.radToDeg(aVector.angleTo(bVector));
}

const DRAG_POINTER = new Vector2();
const DRAG_RAYCASTER = new Raycaster();

function aimDragRaycaster(
  event: { clientX: number; clientY: number },
  element: HTMLElement,
  camera: Camera,
): boolean {
  const rect = element.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) {
    return false;
  }
  DRAG_POINTER.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  camera.updateMatrixWorld();
  DRAG_RAYCASTER.setFromCamera(DRAG_POINTER, camera);
  return true;
}

function isTooltipOpen(
  trigger: HotspotTooltipTrigger,
  hovered: boolean,
  focused: boolean,
  pinned: boolean,
): boolean {
  switch (trigger) {
    case "always":
      return true;
    case "hover":
      return hovered || focused;
    case "click":
      return pinned;
    default: {
      const exhaustive: never = trigger;
      return exhaustive;
    }
  }
}

function setTooltipAnchorOnLocalBox(
  anchor: Object3D,
  placement: HotspotTooltipPlacement,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
) {
  switch (placement) {
    case "top":
      anchor.position.set((minX + maxX) / 2, maxY, 0);
      return;
    case "bottom":
      anchor.position.set((minX + maxX) / 2, minY, 0);
      return;
    case "left":
      anchor.position.set(minX, (minY + maxY) / 2, 0);
      return;
    case "right":
      anchor.position.set(maxX, (minY + maxY) / 2, 0);
      return;
    default: {
      const exhaustive: never = placement;
      return exhaustive;
    }
  }
}

function resolveTooltipLocalBounds(
  group: Object3D,
  anchor: Object3D,
  useAngularScale: boolean,
  contentOffset: { x: number; y: number },
): TooltipLocalBounds | null {
  if (useAngularScale) {
    return {
      minX: contentOffset.x - 0.5,
      maxX: contentOffset.x + 0.5,
      minY: contentOffset.y - 0.5,
      maxY: contentOffset.y + 0.5,
    };
  }
  group.updateMatrixWorld(true);
  TOOLTIP_WORLD_BOX.makeEmpty();
  for (const child of group.children) {
    if (child === anchor) {
      continue;
    }
    TOOLTIP_WORLD_BOX.expandByObject(child);
  }
  if (TOOLTIP_WORLD_BOX.isEmpty()) {
    return { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5 };
  }
  TOOLTIP_INVERSE.copy(group.matrixWorld).invert();
  TOOLTIP_LOCAL_BOX.makeEmpty();
  for (let x = 0; x <= 1; x += 1) {
    for (let y = 0; y <= 1; y += 1) {
      for (let z = 0; z <= 1; z += 1) {
        TOOLTIP_CORNER.set(
          x === 0 ? TOOLTIP_WORLD_BOX.min.x : TOOLTIP_WORLD_BOX.max.x,
          y === 0 ? TOOLTIP_WORLD_BOX.min.y : TOOLTIP_WORLD_BOX.max.y,
          z === 0 ? TOOLTIP_WORLD_BOX.min.z : TOOLTIP_WORLD_BOX.max.z,
        ).applyMatrix4(TOOLTIP_INVERSE);
        TOOLTIP_LOCAL_BOX.expandByPoint(TOOLTIP_CORNER);
      }
    }
  }
  return {
    minX: TOOLTIP_LOCAL_BOX.min.x,
    maxX: TOOLTIP_LOCAL_BOX.max.x,
    minY: TOOLTIP_LOCAL_BOX.min.y,
    maxY: TOOLTIP_LOCAL_BOX.max.y,
  };
}

function projectLocalPointToScreen(
  localPoint: Vector3,
  group: Object3D,
  camera: Camera,
  viewport: ViewportSize,
): { x: number; y: number } | null {
  TOOLTIP_WORLD_CORNER.copy(localPoint).applyMatrix4(group.matrixWorld);
  if (TOOLTIP_PROJECTED.copy(TOOLTIP_WORLD_CORNER).applyMatrix4(camera.matrixWorldInverse).z >= 0) {
    return null;
  }
  TOOLTIP_PROJECTED.copy(TOOLTIP_WORLD_CORNER).project(camera);
  if (TOOLTIP_PROJECTED.z > 1) {
    return null;
  }
  return {
    x: (TOOLTIP_PROJECTED.x * 0.5 + 0.5) * viewport.width,
    y: (-TOOLTIP_PROJECTED.y * 0.5 + 0.5) * viewport.height,
  };
}

function screenEdgeMidpoint(
  placement: HotspotTooltipPlacement,
  minScreenX: number,
  maxScreenX: number,
  minScreenY: number,
  maxScreenY: number,
): { x: number; y: number } {
  switch (placement) {
    case "top":
      return { x: (minScreenX + maxScreenX) / 2, y: minScreenY };
    case "bottom":
      return { x: (minScreenX + maxScreenX) / 2, y: maxScreenY };
    case "left":
      return { x: minScreenX, y: (minScreenY + maxScreenY) / 2 };
    case "right":
      return { x: maxScreenX, y: (minScreenY + maxScreenY) / 2 };
    default: {
      const exhaustive: never = placement;
      return exhaustive;
    }
  }
}

function unprojectScreenPointToLocalPlane(
  screenX: number,
  screenY: number,
  group: Object3D,
  camera: Camera,
  viewport: ViewportSize,
  target: Vector3,
): boolean {
  const ndcX = (screenX / viewport.width) * 2 - 1;
  const ndcY = -(screenY / viewport.height) * 2 + 1;
  const near = camera.coordinateSystem === WebGPUCoordinateSystem ? 0 : -1;
  TOOLTIP_RAY_ORIGIN.set(ndcX, ndcY, camera.reversedDepth ? 1 : near).unproject(camera);
  TOOLTIP_RAY_FAR.set(ndcX, ndcY, camera.reversedDepth ? near : 1).unproject(camera);
  TOOLTIP_RAY_DIRECTION.copy(TOOLTIP_RAY_FAR).sub(TOOLTIP_RAY_ORIGIN).normalize();
  TOOLTIP_RAY.set(TOOLTIP_RAY_ORIGIN, TOOLTIP_RAY_DIRECTION);
  TOOLTIP_PLANE_POINT.set(0, 0, 0).applyMatrix4(group.matrixWorld);
  TOOLTIP_PLANE_NORMAL.set(0, 0, 1).transformDirection(group.matrixWorld);
  TOOLTIP_PLANE.setFromNormalAndCoplanarPoint(
    TOOLTIP_PLANE_NORMAL,
    TOOLTIP_PLANE_POINT,
  );
  const hit = TOOLTIP_RAY.intersectPlane(TOOLTIP_PLANE, TOOLTIP_INTERSECTION);
  if (!hit) {
    return false;
  }
  target.copy(hit).applyMatrix4(TOOLTIP_INVERSE.copy(group.matrixWorld).invert());
  return true;
}

function setTooltipAnchorFromScreenBounds(
  anchor: Object3D,
  group: Object3D,
  placement: HotspotTooltipPlacement,
  bounds: TooltipLocalBounds,
  camera: Camera,
  viewport: ViewportSize,
): boolean {
  const corners = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.minX, y: bounds.maxY },
    { x: bounds.maxX, y: bounds.maxY },
  ];
  let minScreenX = Number.POSITIVE_INFINITY;
  let maxScreenX = Number.NEGATIVE_INFINITY;
  let minScreenY = Number.POSITIVE_INFINITY;
  let maxScreenY = Number.NEGATIVE_INFINITY;
  let hasProjection = false;
  for (const corner of corners) {
    TOOLTIP_CORNER.set(corner.x, corner.y, 0);
    const projected = projectLocalPointToScreen(
      TOOLTIP_CORNER,
      group,
      camera,
      viewport,
    );
    if (!projected) {
      continue;
    }
    hasProjection = true;
    minScreenX = Math.min(minScreenX, projected.x);
    maxScreenX = Math.max(maxScreenX, projected.x);
    minScreenY = Math.min(minScreenY, projected.y);
    maxScreenY = Math.max(maxScreenY, projected.y);
  }
  if (!hasProjection) {
    return false;
  }
  const edge = screenEdgeMidpoint(
    placement,
    minScreenX,
    maxScreenX,
    minScreenY,
    maxScreenY,
  );
  if (
    !unprojectScreenPointToLocalPlane(
      edge.x,
      edge.y,
      group,
      camera,
      viewport,
      anchor.position,
    )
  ) {
    return false;
  }
  anchor.position.z = 0;
  return true;
}

function updateTooltipAnchor(
  anchor: Object3D,
  group: Object3D,
  placement: HotspotTooltipPlacement,
  useAngularScale: boolean,
  camera: Camera,
  viewport: ViewportSize,
  contentOffset: { x: number; y: number },
) {
  group.updateMatrixWorld(true);
  const bounds = resolveTooltipLocalBounds(
    group,
    anchor,
    useAngularScale,
    contentOffset,
  );
  if (
    bounds &&
    setTooltipAnchorFromScreenBounds(
      anchor,
      group,
      placement,
      bounds,
      camera,
      viewport,
    )
  ) {
    return;
  }
  if (bounds) {
    setTooltipAnchorOnLocalBox(
      anchor,
      placement,
      bounds.minX,
      bounds.maxX,
      bounds.minY,
      bounds.maxY,
    );
    return;
  }
  setTooltipAnchorOnLocalBox(
    anchor,
    placement,
    contentOffset.x - 0.5,
    contentOffset.x + 0.5,
    contentOffset.y - 0.5,
    contentOffset.y + 0.5,
  );
}

function placeSelectionFrame(
  frame: Object3D | null,
  group: Object3D,
  camera: Camera,
  viewportHeight: number,
) {
  if (!frame) {
    return;
  }
  group.getWorldScale(SELECTION_WORLD_SCALE);
  SELECTION_CAMERA_POSITION.setFromMatrixPosition(group.matrixWorld).applyMatrix4(
    camera.matrixWorldInverse,
  );
  const [scaleX, scaleY] = selectionFrameScale(
    SELECTION_WORLD_SCALE.x,
    SELECTION_WORLD_SCALE.y,
    -SELECTION_CAMERA_POSITION.z,
    camera instanceof PerspectiveCamera ? camera.fov : DEFAULT_REFERENCE_FOV,
    viewportHeight,
    SELECTION_BORDER_OUTSET,
  );
  frame.scale.set(scaleX, scaleY, 1);
}

/** Internal spatial and interaction primitive shared by concrete hotspots. */
export function HotspotAnchor({
  id,
  position,
  width,
  height,
  scale = 1,
  animationScale = 1,
  animation,
  anchor,
  useAngularScale = true,
  focusContent,
  selectionContent,
  captureRectangle = false,
  mode = "billboard",
  distance,
  internalOrientation,
  internalPlacement,
  allowTouchZoom = false,
  scaleMode,
  referenceFov = DEFAULT_REFERENCE_FOV,
  sizing,
  rotation = 0,
  renderOrder = 0,
  visible = true,
  selected = false,
  draggable = false,
  interactive = true,
  pointerEvents = "auto",
  cursor,
  ariaLabel,
  tooltip,
  tooltipTrigger = "always",
  tooltipPlacement = "top",
  tooltipOffset,
  tooltipAppearance,
  tooltipMode = "billboard",
  tooltipScaleMode,
  children,
  onClick,
  onContextMenu,
  onHoverChange,
  onDragStart,
  onPositionChange,
  onDragEnd,
}: HotspotAnchorProps) {
  const spatialHost = useContext(SpatialHostContext);
  const webVRRuntime = useContext(WebVRRuntimeContext);
  const vrMode = webVRRuntime?.mode;
  const inVR = Boolean(vrMode);
  const controlsRef = useContext(PanoramaViewContext);
  const hotspotTargetRegistry = useContext(HotspotTargetRegistryContext);
  const eventBus = useContext(PanoEventBusContext);
  const cursorApi = usePanoCursor();
  const { camera, gl, size, invalidate } = useThree();
  const compareHost = useContext(CompareHostContext);
  const sizingContext = useHotspotSizingContext();
  const resolvedSizing = useMemo(
    () => resolveHotspotSizing(sizing, sizingContext.project, sizingContext.viewer),
    [sizing, sizingContext.project, sizingContext.viewer],
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    reducedMotionSnapshot,
    () => false,
  );
  const timing = useHotspotTiming();
  const shown = visible && timing.opacity > 0;
  const timingInteractive = interactive && timing.opacity > 0;
  const resolvedMotion = useMemo(
    () => (shown ? resolveImageHotspotAnimation(animation) : null),
    [animation, shown],
  );
  const motionActive = Boolean(resolvedMotion) && !reducedMotion;
  const animationClockRef = useRef(0);
  const [coarsePointer, setCoarsePointer] = useState(readCoarsePointer);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia(COARSE_POINTER_QUERY);
    const sync = () => setCoarsePointer(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const aimPointer = (event: { clientX: number; clientY: number }, side?: PanoCompareSide) => {
    const pane = aimComparePointer(compareHost, event, gl.domElement, camera, size, gl.getPixelRatio(), DRAG_POINTER, side);
    if (!pane) return { valid: aimDragRaycaster(event, gl.domElement, camera) };
    DRAG_RAYCASTER.setFromCamera(DRAG_POINTER, pane.camera);
    return { valid: true, side: pane.side };
  };
  const groupRef = useRef<Object3D>(null);
  const selectionFrameRef = useRef<Object3D>(null);
  const tooltipAnchorRef = useRef<Object3D>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const updateDragRef = useRef<(event: DragPointerLike) => void>(() => undefined);
  const endDragRef = useRef<
    (event: DragPointerLike, emitDragEnd: boolean) => void
  >(() => undefined);
  const suppressNextClickRef = useRef(false);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pinned, setPinned] = useState(false);
  const tooltipContent = useMemo(
    () => resolveHotspotTooltipContent(tooltip),
    [tooltip],
  );
  const normalizedPosition = normalizePanoPosition(position);
  const correction = useContext(HotspotLevelCorrectionContext);
  const rotationToWorld = useLevelRotation(correction);
  const leveledPosition = toLeveledPanoPosition(normalizedPosition, correction);
  const sourcePositionFromRay = (direction: Vector3) =>
    toSourcePanoPosition(vector3ToPanoPosition(direction), correction);
  const contentOffset = useMemo(
    () => hotspotContentOffset(anchor),
    [anchor?.x, anchor?.y],
  );

  useEffect(() => {
    if (!hotspotTargetRegistry) {
      return;
    }
    const getCorners = (): HotspotCorners | null => {
      const group = groupRef.current;
      if (!group) return null;
      group.updateWorldMatrix(true, false);
      const cameraOrigin = camera.getWorldPosition(new Vector3());
      const direction = (x: number, y: number) => vector3ToPanoPosition(
        new Vector3(x, y, 0).applyMatrix4(group.matrixWorld).sub(cameraOrigin),
      );
      const { x: ox, y: oy } = contentOffset;
      return [
        direction(ox - 0.5, oy + 0.5),
        direction(ox + 0.5, oy + 0.5),
        direction(ox + 0.5, oy - 0.5),
        direction(ox - 0.5, oy - 0.5),
      ];
    };
    return hotspotTargetRegistry.register(id, leveledPosition, captureRectangle ? getCorners : undefined);
  }, [
    hotspotTargetRegistry,
    id,
    leveledPosition.pitch,
    leveledPosition.yaw,
    camera,
    captureRectangle,
    contentOffset.x,
    contentOffset.y,
  ]);
  const rendering =
    internalOrientation && internalPlacement
      ? { orientation: internalOrientation, placement: internalPlacement }
      : HOTSPOT_MODE_RENDERING[mode];
  const { orientation, placement } = rendering;
  const effectiveScaleMode = hotspotScaleMode(orientation, scaleMode);
  const effectiveTooltipScaleMode = resolveTooltipScaleMode(tooltipMode, tooltipScaleMode, effectiveScaleMode);
  const resolvedScale = resolveScale(scale);
  const resolvedAnimationScale = resolveScale(animationScale);
  const sampleMotion = (elapsedMs: number) =>
    sampleImageHotspotAnimation(animation, elapsedMs, reducedMotion || !shown);
  const scaledWidth = width * resolvedScale;
  const scaledHeight = height * resolvedScale;
  const floatingBillboard = orientation === "billboard" && placement === "floating" && useAngularScale;
  const maximumDistance = maximumHotspotDistance(scaledWidth, scaledHeight);
  const resolvedDistance = placement === "surface"
    ? maximumDistance
    : resolveFloatingHotspotDistance(distance, maximumDistance, inVR && floatingBillboard);
  const worldPosition = useMemo(
    () => {
      const point = panoPositionToVector3(normalizedPosition, resolvedDistance);
      return rotationToWorld ? point.applyQuaternion(rotationToWorld) : point;
    },
    [normalizedPosition.pitch, normalizedPosition.yaw, resolvedDistance, rotationToWorld],
  );
  const surfaceQuaternion = useMemo(
    () => {
      const surface = createSurfaceQuaternion(normalizedPosition);
      return rotationToWorld ? surface.premultiply(rotationToWorld) : surface;
    },
    [normalizedPosition.pitch, normalizedPosition.yaw, rotationToWorld],
  );
  const worldWidth = angularSizeToWorldSize(scaledWidth, resolvedDistance);
  const worldHeight = angularSizeToWorldSize(scaledHeight, resolvedDistance);
  const sizingFactorForViewport = (viewport: ViewportSize) => {
    if (!floatingBillboard || inVR || resolvedSizing === false) {
      return 1;
    }
    return hotspotSizingScaleFactor({
      widthDeg: scaledWidth,
      heightDeg: scaledHeight,
      referenceFov,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      coarsePointer,
      sizing: resolvedSizing,
    });
  };
  const layoutSizingFactor = sizingFactorForViewport(size);
  const layoutMotion = sampleMotion(animationClockRef.current);
  const layoutAnimationScale = resolvedAnimationScale * layoutMotion.animationScale * timing.scale;
  const layoutRotation = rotation + layoutMotion.rotationOffset;
  const sizedWorldWidth = hotspotAnimatedWorldSize(
    worldWidth,
    layoutSizingFactor,
    layoutAnimationScale,
  );
  const sizedWorldHeight = hotspotAnimatedWorldSize(
    worldHeight,
    layoutSizingFactor,
    layoutAnimationScale,
  );

  useEffect(() => {
    if (!motionActive) {
      animationClockRef.current = 0;
    }
    invalidate();
  }, [invalidate, motionActive, resolvedMotion?.periodMs, resolvedMotion?.intensity, resolvedMotion?.preset]);
  const focusGeometry = useMemo(() => {
    const planeGeometry = new PlaneGeometry(1, 1);
    const geometry = new EdgesGeometry(planeGeometry);
    planeGeometry.dispose();
    return geometry;
  }, []);
  const eventHovered = useRef(false);
  const hoverPointer = useRef<number | null>(null);
  useEffect(() => { if (!shown || !timingInteractive || pointerEvents === "none") eventHovered.current = false; }, [shown, timingInteractive, pointerEvents]);
  const acceptsPointer = acceptsHotspotPointerEvents(timingInteractive, pointerEvents);
  const canActivateFromKeyboard = Boolean(
    shown && timingInteractive && (onClick || tooltipTrigger === "click"),
  );
  const focused = useHotspotAccessibility({
    id,
    ariaLabel,
    onActivate: canActivateFromKeyboard
      ? (event) => {
          if (tooltipTrigger === "click") {
            setPinned((current) => !current);
          }
          onClick?.({
            id,
            position: normalizedPosition,
            source: "keyboard",
            nativeEvent: event,
          });
        }
      : undefined,
  });
  const tooltipOpen =
    shown &&
    tooltipContent !== null &&
    isTooltipOpen(tooltipTrigger, hovered, focused && !inVR, pinned);

  useLayoutEffect(() => {
    const clearHover = () => {
      hoverPointer.current = null;
      eventHovered.current = false;
      setHovered(false);
    };
    clearHover();
    if (inVR) return spatialHost?.input.onCancel(clearHover);
  }, [vrMode, inVR, spatialHost]);
  const cursorClaimId = hotspotCursorClaimId(id);

  useEffect(
    () => () => {
      const dragState = dragStateRef.current;
      dragState?.stopTracking();
      dragState?.releaseInteractionLock();
      dragStateRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!cursorApi) {
      return;
    }
    if (acceptsPointer && shown && dragging) {
      cursorApi.claim(cursorClaimId, "hotspotDragging");
      return;
    }
    if (acceptsPointer && shown && hovered) {
      cursorApi.claim(cursorClaimId, "hotspot", cursor);
      return;
    }
    cursorApi.release(cursorClaimId);
  }, [
    acceptsPointer,
    cursor,
    cursorApi,
    cursorClaimId,
    dragging,
    hovered,
    shown,
  ]);

  useEffect(
    () => () => {
      cursorApi?.release(cursorClaimId);
    },
    [cursorApi, cursorClaimId],
  );

  useEffect(() => () => focusGeometry.dispose(), [focusGeometry]);

  useEffect(() => {
    if (tooltipTrigger !== "click") {
      setPinned(false);
      return;
    }
    return eventBus?.subscribe("click", () => {
      setPinned(false);
    });
  }, [eventBus, tooltipTrigger]);

  useEffect(() => {
    if (tooltipTrigger !== "hover") {
      setHovered(false);
    }
  }, [tooltipTrigger]);

  useEffect(() => {
    if (acceptsPointer) {
      return;
    }
    setHovered(false);
    const dragState = dragStateRef.current;
    if (!dragState) {
      return;
    }
    dragState.stopTracking();
    dragState.releaseInteractionLock();
    dragStateRef.current = null;
    setDragging(false);
  }, [acceptsPointer]);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group || inVR) {
      return;
    }
    applyHotspotTransform(
      group,
      camera,
      orientation,
      surfaceQuaternion,
      layoutRotation,
      effectiveScaleMode,
      referenceFov,
      useAngularScale,
      sizedWorldWidth,
      sizedWorldHeight,
      resolvedDistance,
    );
    placeSelectionFrame(selectionFrameRef.current, group, camera, size.height);
    if (tooltipOpen && tooltipAnchorRef.current) {
      updateTooltipAnchor(
        tooltipAnchorRef.current,
        group,
        tooltipPlacement,
        useAngularScale,
        camera,
        size,
        contentOffset,
      );
    }
  }, [
    camera,
    coarsePointer,
    contentOffset,
    floatingBillboard,
    inVR,
    layoutAnimationScale,
    layoutRotation,
    orientation,
    referenceFov,
    resolvedDistance,
    resolvedSizing,
    effectiveScaleMode,
    size,
    selected,
    sizedWorldHeight,
    sizedWorldWidth,
    surfaceQuaternion,
    timing.scale,
    tooltipOpen,
    tooltipPlacement,
    useAngularScale,
  ]);

  useFrame((state, delta) => {
    const pane = compareHost?.getPane(state.camera, state.size, gl.getPixelRatio(), "before");
    const group = groupRef.current;
    if (!group) {
      return;
    }
    if (motionActive) {
      animationClockRef.current += Math.max(0, delta) * 1000;
      invalidate();
    }
    const motion = sampleMotion(animationClockRef.current);
    const frameAnimationScale = resolvedAnimationScale * motion.animationScale * timing.scale;
    const frameRotation = rotation + motion.rotationOffset;
    const vrView = webVRRuntime && getWebVRHotspotView(webVRRuntime, gl.xr.isPresenting);
    const presenting = inVR || gl.xr.isPresenting || Boolean(vrView);
    const readyView = vrView?.projectionScaleY ? vrView : null;
    group.visible = shown && (!presenting || !floatingBillboard || Boolean(readyView));
    if (presenting && !readyView) return;
    const view = readyView?.camera ?? state.camera;
    const viewport = pane?.rect ?? state.size;
    const frameSizingFactor = sizingFactorForViewport(viewport);
    applyHotspotTransform(
      group,
      view,
      orientation,
      surfaceQuaternion,
      frameRotation,
      effectiveScaleMode,
      referenceFov,
      useAngularScale,
      hotspotAnimatedWorldSize(worldWidth, frameSizingFactor, frameAnimationScale),
      hotspotAnimatedWorldSize(worldHeight, frameSizingFactor, frameAnimationScale),
      resolvedDistance,
      floatingBillboard ? readyView?.projectionScaleY ?? undefined : undefined,
    );
    placeSelectionFrame(
      selectionFrameRef.current,
      group,
      state.camera,
      viewport.height,
    );
    if (tooltipOpen && tooltipAnchorRef.current) {
      updateTooltipAnchor(
        tooltipAnchorRef.current,
        group,
        tooltipPlacement,
        useAngularScale,
        readyView ? view : pane?.camera ?? view,
        viewport,
        contentOffset,
      );
    }
  }, hotspotProjectionFramePriority(vrMode));

  const stopPointerEvent = (event: ThreeEvent<MouseEvent | PointerEvent>) => {
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation?.();
  };

  const dragPosition = (dragState: DragState, event: DragPointerLike) => {
    if (!aimPointer(event, dragState.paneSide).valid) {
      return dragState.lastPosition;
    }
    return translateHotspotPosition(
      dragState.startPosition,
      dragState.pointerOrigin,
      sourcePositionFromRay(DRAG_RAYCASTER.ray.direction),
    );
  };

  updateDragRef.current = (nativeEvent) => {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== nativeEvent.pointerId) {
      return;
    }
    if (
      !dragState.armed &&
      !pointerMovedBeyondTapSlop(
        { clientX: dragState.startClientX, clientY: dragState.startClientY },
        nativeEvent,
      )
    ) {
      return;
    }
    dragState.armed = true;
    const nextPosition = dragPosition(dragState, nativeEvent);
    dragState.lastPosition = nextPosition;
    dragState.moved ||=
      angularDistance(dragState.startPosition, nextPosition) >
      DRAG_EPSILON_DEGREES;
    onPositionChange?.({
      id,
      position: nextPosition,
      source: "pointer",
      nativeEvent: nativeEvent as PointerEvent,
      startPosition: dragState.startPosition,
    });
  };

  endDragRef.current = (nativeEvent, emitDragEnd) => {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== nativeEvent.pointerId) {
      return;
    }
    if (
      !dragState.armed &&
      pointerMovedBeyondTapSlop(
        { clientX: dragState.startClientX, clientY: dragState.startClientY },
        nativeEvent,
      )
    ) {
      dragState.armed = true;
    }
    const nextPosition = dragState.armed
      ? dragPosition(dragState, nativeEvent)
      : dragState.startPosition;
    dragState.lastPosition = nextPosition;
    if (dragState.armed) {
      dragState.moved ||=
        angularDistance(dragState.startPosition, nextPosition) >
        DRAG_EPSILON_DEGREES;
    }
    const moved = dragState.moved;
    const startPosition = dragState.startPosition;
    dragState.stopTracking();
    dragState.releaseInteractionLock();
    dragStateRef.current = null;
    suppressNextClickRef.current = moved;
    setDragging(false);
    if (!emitDragEnd) {
      return;
    }
    const group = groupRef.current;
    group?.updateMatrixWorld(true);
    const overHotspot = !!group && aimPointer(nativeEvent).valid &&
      DRAG_RAYCASTER.intersectObject(group, true).length > 0;
    eventHovered.current = overHotspot;
    setHovered(overHotspot);
    if (moved && typeof window !== "undefined") {
      suppressFollowingClick(window);
    }
    if (moved) {
      onPositionChange?.({
        id,
        position: nextPosition,
        source: "pointer",
        nativeEvent: nativeEvent as PointerEvent,
        startPosition,
      });
    }
    onDragEnd?.({
      id,
      position: nextPosition,
      source: "pointer",
      nativeEvent: nativeEvent as PointerEvent,
      startPosition,
    });
  };

  return (
    <group
      ref={groupRef}
      userData={screenshotHotspot}
      position={worldPosition}
      renderOrder={renderOrder}
      scale={[sizedWorldWidth, sizedWorldHeight, 1]}
      visible={shown && !(floatingBillboard && inVR)}
      onClick={acceptsPointer ? (event) => {
        if (spatialHost?.mode && !isGazeHotspotClick(event.nativeEvent)) {
          if (!spatialHost.input.accept(pointerInput(event), "click")) { event.stopPropagation(); return; }
          if (spatialHost.surfaces.size) {
            event.stopPropagation();
            dispatchGazeHotspotClick(spatialHost.surfaces, event.nativeEvent, () => {
              if (tooltipTrigger === "click") setPinned(current => !current);
              onClick?.(makeInteractionEvent(id, normalizedPosition, event));
            });
            return;
          }
        }
        stopPointerEvent(event);
        if (!suppressNextClickRef.current) {
          if (tooltipTrigger === "click") {
            setPinned((current) => !current);
          }
          onClick?.(makeInteractionEvent(id, normalizedPosition, event));
        }
        suppressNextClickRef.current = false;
      } : undefined}
      onLostPointerCapture={acceptsPointer ? (event) => {
        endDragRef.current(event.nativeEvent, true);
      } : undefined}
      onPointerCancel={acceptsPointer ? (event) => {
        endDragRef.current(event.nativeEvent, true);
      } : undefined}
      onContextMenu={acceptsPointer && onContextMenu ? (event) => {
        stopPointerEvent(event);
        event.nativeEvent.preventDefault();
        onContextMenu(makeInteractionEvent(id, normalizedPosition, event));
      } : undefined}
      onPointerDown={acceptsPointer ? (event) => {
        if (spatialHost?.mode && !spatialHost.input.accept(pointerInput(event), "down", !!pointerStick(pointerInput(event)))) { event.stopPropagation(); return; }
        if (spatialHost?.mode && spatialHost.surfaces.size) {
          event.stopPropagation();
          return;
        }
        const native = event.nativeEvent;
        if (native.button !== 0) {
          stopPointerEvent(event);
          return;
        }
        if (!draggable || dragStateRef.current) {
          if (allowTouchZoom && native.pointerType === "touch" && !inVR && !draggable) {
            event.stopPropagation();
            return;
          }
          stopPointerEvent(event);
          return;
        }
        const pointerId = native.pointerId;
        // Capture on the canvas element, not R3F's event target. R3F records the
        // hit before calling the DOM API, so a failed capture leaves later events
        // stuck on this mesh. Window listeners follow the pointer either way.
        stopPointerEvent(event);
        const releaseInteractionLock =
          controlsRef?.current?.acquireInteractionLock() ?? (() => undefined);
        const pointer = aimPointer(native);
        const pointerOrigin = sourcePositionFromRay(pointer.valid ? DRAG_RAYCASTER.ray.direction : event.ray.direction);
        const startPosition = { ...normalizedPosition };
        const tracksOutsideMesh = typeof window !== "undefined";
        const stopTracking = tracksOutsideMesh
          ? trackPointerDrag(
              window as DragEventSource,
              gl.domElement,
              pointerId,
              (pointerEvent) => updateDragRef.current(pointerEvent),
              (pointerEvent) => endDragRef.current(pointerEvent, true),
            )
          : () => undefined;
        dragStateRef.current = {
          pointerId,
          startPosition,
          pointerOrigin,
          paneSide: pointer.side,
          lastPosition: startPosition,
          releaseInteractionLock,
          moved: false,
          // Touch taps jitter a few CSS pixels; wait for tap slop before moving.
          armed: native.pointerType !== "touch",
          startClientX: native.clientX,
          startClientY: native.clientY,
          tracksOutsideMesh,
          stopTracking,
        };
        eventHovered.current = false;
        setHovered(false);
        setDragging(true);
        onDragStart?.({
          ...makeInteractionEvent(id, startPosition, event),
          source: "pointer",
          startPosition,
        });
      } : undefined}
      onPointerMove={acceptsPointer ? (event) => {
        const dragState = dragStateRef.current;
        if (!dragState || dragState.pointerId !== event.nativeEvent.pointerId) {
          return;
        }
        if (spatialHost?.mode && !spatialHost.input.accept(pointerInput(event), "hover", !!pointerStick(pointerInput(event)))) { event.stopPropagation(); return; }
        if (spatialHost?.mode && spatialHost.surfaces.size) { event.stopPropagation(); return; }
        stopPointerEvent(event);
        if (!dragState.tracksOutsideMesh) {
          updateDragRef.current(event.nativeEvent);
        }
      } : undefined}
      onPointerOut={acceptsPointer ? (event) => {
        if (!dragStateRef.current) {
          if (!shown || event.nativeEvent.pointerType === "touch" || !eventHovered.current) return;
          if (inVR && hoverPointer.current !== event.nativeEvent.pointerId) return;
          const inside = event.intersections.some(({ object }) => {
            for (let node: typeof object | null = object; node; node = node.parent) if (node === groupRef.current) return true;
            return false;
          });
          if (inside) return;
          eventHovered.current = false;
          hoverPointer.current = null;
          setHovered(false);
          onHoverChange?.(
            false,
            makeInteractionEvent(id, normalizedPosition, event),
          );
        }
      } : undefined}
      onPointerOver={acceptsPointer ? (event) => {
        if (!dragStateRef.current) {
          if (!shown || !groupRef.current?.visible || event.nativeEvent.pointerType === "touch") return;
          if (inVR && spatialHost) {
            const inputMode = spatialHost.input.getSnapshot().mode;
            if (event.nativeEvent.pointerId === GAZE_POINTER_ID) {
              if (inputMode !== "gaze") return;
            } else if (inputMode !== "pointer" ||
              !spatialHost.input.accept(pointerInput(event), "hover", !!pointerStick(pointerInput(event)))) return;
          }
          if (eventHovered.current) return;
          hoverPointer.current = event.nativeEvent.pointerId;
          eventHovered.current = true;
          setHovered(true);
          onHoverChange?.(
            true,
            makeInteractionEvent(id, normalizedPosition, event),
          );
        }
      } : undefined}
      onPointerUp={acceptsPointer ? (event) => {
        if (spatialHost?.mode && !spatialHost.input.accept(pointerInput(event), "up", !!pointerStick(pointerInput(event)))) { event.stopPropagation(); return; }
        if (spatialHost?.mode && spatialHost.surfaces.size) { event.stopPropagation(); return; }
        stopPointerEvent(event);
        endDragRef.current(event.nativeEvent, true);
      } : undefined}
    >
      <group position={[contentOffset.x, contentOffset.y, 0]}>
        {focused ? (focusContent ?? (
          <lineSegments
            geometry={focusGeometry}
            position={[0, 0, 0.01]}
            renderOrder={renderOrder + 1}
            scale={[1.12, 1.12, 1]}
          >
            <lineBasicMaterial color="#f5fbfc" depthTest={false} />
          </lineSegments>
        )) : null}
        {children}
        {selected ? selectionContent : null}
        {selected && useAngularScale ? (
          <group ref={selectionFrameRef}>
            <HotspotStrokeLine
              points={SELECTION_BORDER_POINTS}
              color="#ffb300"
              lineWidth={SELECTION_BORDER_WIDTH}
              opacity={1}
              renderOrder={renderOrder + 1}
            />
          </group>
        ) : null}
      </group>
      {tooltipOpen && tooltipContent ? (
        <group ref={tooltipAnchorRef}>
          <HotspotTooltip
            mode={tooltipMode}
            scaleMode={effectiveTooltipScaleMode}
            referenceFov={useAngularScale ? referenceFov : DEFAULT_REFERENCE_FOV}
            appearance={tooltipAppearance}
            content={tooltipContent}
            offset={resolveHotspotTooltipOffset(tooltipOffset)}
            placement={tooltipPlacement}
          />
        </group>
      ) : null}
    </group>
  );
}
import { screenshotHotspot } from "../screenshot";
