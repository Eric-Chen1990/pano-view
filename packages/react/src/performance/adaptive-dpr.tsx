import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { configuredPixelRatio, createDprAdaptor } from "./device";

export function AdaptiveDpr({
  dpr,
  enabled,
  onChange,
}: {
  dpr: number | [number, number];
  enabled: boolean;
  onChange: (ratio: number) => void;
}) {
  const gl = useThree((state) => state.gl);
  const ceiling = configuredPixelRatio(dpr, typeof window === "undefined" ? 1 : window.devicePixelRatio);
  const floor = Array.isArray(dpr) ? Math.min(dpr[0], dpr[1]) : dpr;
  const adaptor = useMemo(() => createDprAdaptor(ceiling, floor), [ceiling, floor]);
  const published = useRef(ceiling);
  const interacting = useRef(false);
  const previous = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const canvas = gl.domElement;
    const start = () => {
      interacting.current = true;
    };
    const stop = () => {
      interacting.current = false;
    };
    canvas.addEventListener("pointerdown", start);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      canvas.removeEventListener("pointerdown", start);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, [gl]);

  useFrame(() => {
    if (!enabled) return;
    const now = performance.now();
    const interval = previous.current === null ? 0 : now - previous.current;
    previous.current = now;
    const next = adaptor.sample(now, interval, interacting.current);
    if (Math.abs(next - published.current) <= 0.01) return;
    published.current = next;
    onChangeRef.current(next);
  });

  return null;
}
