import { useFrame } from "@react-three/fiber";
import { useContext, useEffect, useMemo, useRef } from "react";
import { Matrix4, Raycaster, Vector2, type Mesh, type MeshBasicMaterial, type Scene } from "three";
import { WebGPURuntimeContext } from "../pano-renderer";
import { PanoramaViewContext, type PortalZoomInput } from "../panorama-view-runtime";
import { usePanoFilterSnapshot } from "../pano-filter/host";
import { isPerspectiveCamera } from "../scene-transitions/overlay-utils";
import type { PortalHost, PortalWindow } from "./portal-host";
import {
  PORTAL_PREVIEW_PIXELS, portalCameraRotation, portalReadyForZoomEntry, portalTargetSize,
  projectPortal, selectPortalZoomTarget, setPortalCameraProjection, type PortalAperture,
} from "./portal-projection";
import { createPortalTarget, renderPortalTarget } from "./portal-rendering";

type Preview = {
  window: PortalWindow;
  target: ReturnType<typeof createPortalTarget>;
  projection?: PortalAperture;
  view?: { yaw: number; pitch: number; fov: number };
  filter?: ReturnType<typeof usePanoFilterSnapshot>;
  lastPaint: number;
  content: (number | string)[];
};

type Projection = { window: PortalWindow; world: Matrix4; aperture: PortalAperture | null };

/** Async texture changes can wake a stationary viewer without changing its camera. */
function readContent(scene: Scene, out: (number | string)[]) {
  out.length = 0;
  scene.traverseVisible(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material as MeshBasicMaterial;
    out.push(mesh.id, mesh.geometry.id, material.uuid, material.version, material.map?.id ?? 0, material.map?.version ?? 0);
  });
}

export function PortalPreviewPass({ host, windows, canEnter, paused, pendingPortalId, onReverseZoom }: {
  host: PortalHost;
  windows: Map<string, PortalWindow>;
  canEnter: boolean;
  paused: boolean;
  pendingPortalId?: string;
  onReverseZoom: () => void;
}) {
  const gpu = useContext(WebGPURuntimeContext)?.passes;
  const controls = useContext(PanoramaViewContext);
  const filter = usePanoFilterSnapshot();
  const cache = useMemo(() => new Map<string, Preview>(), [gpu]);
  const scratch = useMemo(() => ({
    world: new Matrix4(), projection: new Matrix4(), ray: new Raycaster(), point: new Vector2(),
    projections: new Map<string, Projection>(), content: [] as (number | string)[],
    slowFrames: 0, fastFrames: 0, reducedQuality: false,
  }), []);
  const gesture = useRef<{ id: object; target?: string; input?: PortalZoomInput } | null>(null);
  useEffect(() => () => {
    for (const { target } of cache.values()) target.dispose();
    cache.clear();
  }, [cache]);

  useFrame(({ gl, camera: source, size, invalidate }, frameSeconds) => {
    for (const [id, preview] of cache) {
      if (windows.get(id) === preview.window) continue;
      preview.target.dispose();
      cache.delete(id);
      scratch.projections.delete(id);
    }
    for (const id of scratch.projections.keys()) if (!windows.has(id)) scratch.projections.delete(id);
    if (!windows.size || paused) return;
    if (host.spatial || !isPerspectiveCamera(source) || size.width < 1 || size.height < 1) {
      gesture.current = null;
      for (const window of windows.values()) {
        window.requestPreview("off");
        window.setFocused(false);
        window.show(null);
      }
      for (const { target } of cache.values()) target.dispose();
      cache.clear();
      scratch.projections.clear();
      return;
    }

    source.updateMatrixWorld();
    const changed = !scratch.world.equals(source.matrixWorld) || !scratch.projection.equals(source.projectionMatrix);
    scratch.world.copy(source.matrixWorld);
    scratch.projection.copy(source.projectionMatrix);
    const projected = Array.from(windows).flatMap(([id, window]) => {
      const scene = host.scenes.get(window.targetId);
      if (!scene || !window.visible()) {
        scratch.projections.delete(id);
        return [];
      }
      let projection = scratch.projections.get(id);
      window.mesh.updateWorldMatrix(true, false);
      if (changed || projection?.window !== window || !projection.world.equals(window.mesh.matrixWorld)) {
        projection = { window, world: window.mesh.matrixWorld.clone(), aperture: projectPortal(window.mesh, source, window.outline) };
        scratch.projections.set(id, projection);
      }
      return projection.aperture ? [{ id, window, scene, aperture: projection.aperture }] : [];
    });

    const runtime = controls?.current;
    const input = runtime?.getPortalZoomInput();
    if (!input) gesture.current = null;
    else if (!input.zoomingIn) {
      if (gesture.current?.input !== input) onReverseZoom();
      gesture.current = { id: input.gesture, input };
    } else if (canEnter && runtime && input.gesture !== gesture.current?.id) {
      const rect = gl.domElement.getBoundingClientRect();
      const valid = Number.isFinite(input.focus.clientX) && Number.isFinite(input.focus.clientY) && rect.width > 0 && rect.height > 0;
      const focus = valid ? {
        x: (input.focus.clientX - rect.left) / rect.width,
        y: 1 - (input.focus.clientY - rect.top) / rect.height,
      } : { x: 0.5, y: 0.5 };
      const tolerance = input.event.type === "wheel" ? 12 : 24;
      const camera = input.originCamera ?? source;
      const target = focus.x >= 0 && focus.x <= 1 && focus.y >= 0 && focus.y <= 1
        ? selectPortalZoomTarget(Array.from(windows).flatMap(([id, window]) => {
            const aperture = window.visible() && projectPortal(window.mesh, camera, window.outline);
            if (!aperture) return [];
            return [{
              id, window, aperture, canSnap: Boolean(window.enterOnZoom),
              depthAt: () => {
                scratch.ray.setFromCamera(scratch.point.set(focus.x * 2 - 1, focus.y * 2 - 1), camera);
                return scratch.ray.intersectObject(window.mesh, false)[0]?.distance ?? Infinity;
              },
            }];
          }), focus, size, tolerance)
        : undefined;
      gesture.current = { id: input.gesture, target: target?.window.enterOnZoom ? target.id : undefined };
    }

    const selected = gesture.current;
    const selectedWindow = canEnter && selected?.target !== undefined ? windows.get(selected.target) : undefined;
    const entrance = selectedWindow && selected?.target !== undefined
      ? projected.find(({ id }) => id === selected.target)
      : undefined;
    if (selected?.target !== undefined && canEnter && (!selectedWindow?.visible() || !selectedWindow.enterOnZoom)) {
      selected.target = undefined;
    }
    if (runtime && selected && selectedWindow?.visible() && selectedWindow.enterOnZoom && input?.zoomingIn) {
      if (selected.input !== input) {
        runtime.aimPortalZoom(selectedWindow.position, input.amount - (selected.input?.amount ?? 0));
        selected.input = input;
      }
      if (performance.now() - input.at <= 400 &&
          portalReadyForZoomEntry(entrance?.aperture, input.amount, input.continuedAtLimit)) {
        runtime.consumePortalZoom(input);
        selectedWindow.enterOnZoom(input);
      }
    }

    const preferred = pendingPortalId ?? selected?.target;
    const coarse = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
    // Demand-mode idle gaps are excluded and the two thresholds avoid cycling between budgets.
    if (coarse && changed && projected.length && frameSeconds > 0 && frameSeconds < 0.15) {
      scratch.slowFrames = frameSeconds > 0.026 ? scratch.slowFrames + 1 : 0;
      scratch.fastFrames = frameSeconds < 0.02 ? scratch.fastFrames + 1 : 0;
      if (scratch.slowFrames >= 10) scratch.reducedQuality = true;
      if (scratch.fastFrames >= 45) scratch.reducedQuality = false;
    }
    const ranked = projected.sort((a, b) =>
      Number(b.id === preferred) - Number(a.id === preferred) || b.aperture.area - a.aperture.area,
    );
    const active = ranked.slice(0, coarse ? 3 : 4);
    const liveCount = coarse || pendingPortalId ? 1 : 2;
    for (const [id, window] of windows) {
      const index = active.findIndex(entry => entry.id === id);
      window.setFocused(id === preferred);
      if (index >= 0) continue;
      window.requestPreview("off");
      window.show(null);
      cache.get(id)?.target.dispose();
      cache.delete(id);
    }

    const now = performance.now();
    active.forEach(({ id, window, scene, aperture }, index) => {
      const live = index < liveCount;
      const leader = id === preferred;
      const maxPixels = coarse && scratch.reducedQuality
        ? (leader ? 384 ** 2 : live ? 256 ** 2 : 192 ** 2)
        : leader ? PORTAL_PREVIEW_PIXELS : live ? (coarse ? 384 ** 2 : PORTAL_PREVIEW_PIXELS) : 256 ** 2;
      const dpr = Math.min(gl.getPixelRatio(), coarse ? 1.25 : 2);
      const width = Math.max(32, Math.ceil(aperture.bounds.width * size.width * dpr / 64) * 64);
      const height = Math.max(32, Math.ceil(aperture.bounds.height * size.height * dpr / 64) * 64);
      const [bufferWidth, bufferHeight] = portalTargetSize(width, height, maxPixels);
      let preview = cache.get(id);
      const target = preview?.target;
      const resize = !target || target.width * target.height > maxPixels ||
        bufferWidth > target.width * 1.45 || bufferHeight > target.height * 1.45 ||
        (!input && (bufferWidth < target.width * 0.45 || bufferHeight < target.height * 0.45));

      window.requestPreview(live ? "detail" : "preview");
      window.setPreviewSize(resize ? bufferWidth : target.width, resize ? bufferHeight : target.height);
      if (!window.ready()) {
        window.show(preview?.projection ? aperture : null, preview?.target.texture);
        return;
      }
      const destination = host.destinationView(scene, window.arrivalView);
      readContent(window.preview, scratch.content);
      if (!scratch.content.length) {
        window.show(preview?.projection ? aperture : null, preview?.target.texture);
        return;
      }
      const contentChanged = !preview || preview.content.length !== scratch.content.length ||
        scratch.content.some((value, i) => preview!.content[i] !== value);
      if (!preview || resize || contentChanged || preview.filter !== filter ||
          preview.projection !== aperture || preview.view?.yaw !== destination.yaw ||
          preview.view.pitch !== destination.pitch || preview.view.fov !== destination.fov) {
        const interval = live ? 0 : 140;
        if (!preview || now - preview.lastPaint >= interval) {
          if (!preview) {
            preview = { window, target: createPortalTarget(gpu), lastPaint: -Infinity, content: [] };
            cache.set(id, preview);
          }
          if (resize) preview.target.setSize(bufferWidth, bufferHeight);
          const { camera } = window;
          camera.copy(source, false);
          portalCameraRotation(source.quaternion, window.position, destination, camera.quaternion);
          setPortalCameraProjection(camera, destination.fov, size, aperture.bounds);
          camera.updateMatrixWorld(true);
          renderPortalTarget(gl, gpu, preview.target, window.preview, camera);
          preview.lastPaint = now;
          preview.projection = aperture;
          preview.view = destination;
          preview.filter = filter;
          preview.content = scratch.content.slice();
        } else {
          scheduleRefresh(interval - (now - preview.lastPaint), invalidate);
        }
      }
      window.show(preview ? aperture : null, preview?.target.texture);
    });
  });

  const refresh = useRef<ReturnType<typeof setTimeout> | null>(null);
  function scheduleRefresh(delay: number, invalidate: () => void) {
    if (refresh.current !== null) return;
    refresh.current = setTimeout(() => {
      refresh.current = null;
      invalidate();
    }, delay);
  }
  useEffect(() => () => {
    if (refresh.current !== null) clearTimeout(refresh.current);
  }, []);

  return null;
}
