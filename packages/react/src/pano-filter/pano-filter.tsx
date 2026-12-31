import { useThree } from "@react-three/fiber";
import { WebVRRuntimeContext } from "../webvr/host";
import type { PanoFilterStyleParams } from "./catalog";
import { WebGPUClarityPass } from "./webgpu-clarity";
import { WebGPURuntimeContext } from "../pano-renderer";
import { useContext, useLayoutEffect, useMemo } from "react";
import type { PanoColorAdjustments } from "./adjustments";
import { PanoClarityPass } from "./clarity-pass";
import {
  claimPanoFilter,
  PanoFilterHostContext,
  releasePanoFilter,
  setPanoFilterSnapshot,
} from "./host";
import {
  resolvePanoFilterSnapshot,
  type PanoFilterPreset,
  type PanoColorMatrix,
} from "./presets";

export type PanoFilterProps = {
  /** Built-in look. Defaults to `none` (identity). */
  preset?: PanoFilterPreset;
  /** Optional controls specific to the selected look. */
  styleParams?: PanoFilterStyleParams;
  /** Show the original to the left of a draggable divider outside VR. */
  compare?: boolean;
  /** Mix each preset and matrix with its input, 0–1. Defaults to 1. */
  intensity?: number;
  /** Display-space RGBA matrix applied after the artistic preset. */
  colorMatrix?: PanoColorMatrix | null;
  /** `all` also filters hotspot textures. HTML tooltips/chrome remain host-styled. */
  colorMatrixScope?: "panorama" | "all";
  /** Source-only SDR color adjustments, independent of preset intensity. */
  adjustments?: PanoColorAdjustments;
  /** When false, the panorama renders without a filter. Defaults to true. */
  enabled?: boolean;
};

/**
 * Applies a color or artistic filter to the panorama source of the nearest
 * PanoViewer. Render one instance as a child of PanoViewer. colorMatrixScope
 * can include hotspot textures; HTML chrome remains host-styled.
 */
export function PanoFilter({
  preset = "none",
  intensity,
  styleParams,
  compare,
  enabled = true,
  colorMatrix,
  colorMatrixScope,
  adjustments,
}: PanoFilterProps) {
  const host = useContext(PanoFilterHostContext);
  if (!host) {
    throw new Error("<PanoFilter> must be rendered inside <PanoViewer>.");
  }

  const invalidate = useThree((state) => state.invalidate);
  const inVR = useContext(WebVRRuntimeContext)?.mode != null;
  const snapshot = useMemo(
    () =>
      resolvePanoFilterSnapshot({
        preset,
        styleParams,
        compare,
        intensity,
        enabled,
        colorMatrix,
        colorMatrixScope,
        adjustments,
      }),
    [enabled, intensity, preset, styleParams, compare, colorMatrix, colorMatrixScope, adjustments],
  );

  const gpu = useContext(WebGPURuntimeContext);

  useLayoutEffect(() => {
    claimPanoFilter(host);
    return () => {
      releasePanoFilter(host);
      invalidate();
    };
  }, [host, invalidate]);

  useLayoutEffect(() => {
    setPanoFilterSnapshot(host, snapshot);
    invalidate();
  }, [host, invalidate, snapshot, inVR]);

  useLayoutEffect(() => host.split.subscribe(() => invalidate()), [host, invalidate]);

  const blur = Boolean(snapshot.adjustments?.blur);
  const clarity = Boolean(snapshot.adjustments?.clarity) && !blur;
  const detail = Boolean(snapshot.adjustments?.sharpen) || blur;
  if (!snapshot.enabled || (!clarity && !detail)) return null;
  return gpu ? <WebGPUClarityPass host={host} passes={gpu.passes} clarity={clarity} detail={detail} blur={blur} />
    : <PanoClarityPass host={host} clarity={clarity} detail={detail} blur={blur} />;
}
