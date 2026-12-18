import { addAfterEffect, useFrame, useThree } from "@react-three/fiber";
import { createContext, useEffect, useRef } from "react";
import { configuredPixelRatio } from "./device";
import type { PanoPerformanceFrameloop } from "./host";
import { readProcessMemoryBytes, type PanoQualityTrace } from "./quality-trace";

export const PanoQualityContext = createContext<PanoQualityTrace | null>(null);
export const PanoQualitySceneContext = createContext<string | null>(null);

function readFrameloop(value: unknown): PanoPerformanceFrameloop {
  switch (value) {
    case "always":
    case "demand":
    case "never":
      return value;
    default:
      return "always";
  }
}

/** Commits staged quality samples after the Fiber frame that draws them. */
export function PanoQualityTraceBridge({
  trace,
  dpr,
}: {
  trace: PanoQualityTrace;
  dpr: number | [number, number];
}) {
  const gl = useThree((state) => state.gl);
  const frameloop = useRef<PanoPerformanceFrameloop>("always");
  const dprRef = useRef(dpr);
  dprRef.current = dpr;

  useFrame((state) => {
    frameloop.current = readFrameloop(state.frameloop);
    const device = typeof window === "undefined" ? 1 : window.devicePixelRatio;
    trace.setExpectedDpr(configuredPixelRatio(dprRef.current, device));
  }, -1_000_000);

  useEffect(() => {
    return addAfterEffect(() => {
      trace.commitFrame({
        now: performance.now(),
        hidden: typeof document !== "undefined" && document.hidden,
        frameloop: frameloop.current,
        processBytes: readProcessMemoryBytes(
          performance as Performance & { memory?: { usedJSHeapSize?: number } },
        ),
      });
    });
  }, [gl, trace]);

  return null;
}
