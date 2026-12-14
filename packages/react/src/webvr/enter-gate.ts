export type VREnterOutcome = "enter" | "cancel" | "deny";

export type VREnterGate = {
  begin: () => number;
  invalidate: () => void;
  outcome: (
    requestId: number,
    granted: boolean,
    mounted: boolean,
  ) => VREnterOutcome;
};

/** One id per enter attempt. Exit and unmount invalidate every in-flight attempt. */
export function createVREnterGate(): VREnterGate {
  let generation = 0;
  return {
    begin() {
      generation += 1;
      return generation;
    },
    invalidate() {
      generation += 1;
    },
    outcome(requestId, granted, mounted) {
      if (!mounted || requestId !== generation) return "cancel";
      return granted ? "enter" : "deny";
    },
  };
}

/**
 * The enter handshake reports denial once. Gyro's own denial is forwarded
 * only after a mobile session is already running.
 */
export function shouldForwardGyroDenied(
  enterOwnsPermission: boolean,
  mobileSessionActive: boolean,
): boolean {
  return !enterOwnsPermission && mobileSessionActive;
}
