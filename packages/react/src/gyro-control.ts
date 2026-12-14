import type { WebVRMode } from "./webvr/types";

export type GyroControlOwner = "ordinary" | "vr";

export type GyroControlClaims = {
  ordinary: boolean;
  vr: boolean;
};

export function createGyroControlClaims(): GyroControlClaims {
  return { ordinary: false, vr: false };
}

export function gyroViewIsControlled(claims: GyroControlClaims): boolean {
  return claims.ordinary || claims.vr;
}

/** Ordinary Gyro pauses view writes while any VR mode is active. */
export function ordinaryGyroShouldDrive(vrMode: WebVRMode | null | undefined): boolean {
  return vrMode == null;
}

export function setGyroControlClaim(
  claims: GyroControlClaims,
  owner: GyroControlOwner,
  active: boolean,
): { effectiveChanged: boolean; wasActive: boolean } {
  const wasActive = gyroViewIsControlled(claims);
  switch (owner) {
    case "ordinary":
      claims.ordinary = active;
      break;
    case "vr":
      claims.vr = active;
      break;
    default: {
      const exhaustive: never = owner;
      return exhaustive;
    }
  }
  return {
    wasActive,
    effectiveChanged: gyroViewIsControlled(claims) !== wasActive,
  };
}
