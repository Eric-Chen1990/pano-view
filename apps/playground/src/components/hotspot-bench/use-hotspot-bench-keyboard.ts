import { useEffect } from "react";
import { selectDrawingPath, useHotspotBenchStore } from "./store";

export function useHotspotBenchKeyboard() {
  const drawingPath = useHotspotBenchStore(selectDrawingPath);

  useEffect(() => {
    if (!drawingPath) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (
        event.target instanceof Element &&
        event.target.closest('input, select, textarea, [contenteditable="true"], [role="dialog"]')
      )) return;

      const { cancelPolygonDraft, undoDraftVertex } = useHotspotBenchStore.getState();
      if (event.key === "Escape") {
        event.preventDefault();
        cancelPolygonDraft();
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        undoDraftVertex();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawingPath]);
}
