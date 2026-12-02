export type WebVRCapabilities = {
  webxr: boolean;
  mobile: boolean;
  sensor: boolean;
};

type VRNavigator = Pick<Navigator, "maxTouchPoints" | "platform" | "userAgent"> & {
  xr?: Pick<XRSystem, "isSessionSupported">;
};

// Standalone headset browsers also contain "Android". They have a real WebXR
// runtime. Phone and tablet Chrome reports immersive-vr support only to offer
// the discontinued Google VR Services install, so those devices stay on MobileVR.
const STANDALONE_XR_BROWSER =
  /OculusBrowser|\bQuest\b|PicoBrowser|\bPICO\b|\bPico\b|Vive Focus|Wolvic|Firefox Reality|Mobile VR|\bLynx\b|MagicLeap|Magic Leap/i;

function currentNavigator(): VRNavigator | undefined {
  return typeof navigator === "undefined" ? undefined : navigator;
}

export function isAndroidHandheld(userAgent = currentNavigator()?.userAgent ?? ""): boolean {
  return /Android/i.test(userAgent) && !STANDALONE_XR_BROWSER.test(userAgent);
}

export function isMobileVRDevice(nav: VRNavigator | undefined = currentNavigator()): boolean {
  if (!nav) {
    return false;
  }
  return (
    /Android|iPad|iPhone|iPod|Mobile/i.test(nav.userAgent) ||
    (nav.platform === "MacIntel" && nav.maxTouchPoints > 1)
  );
}

export async function detectWebVRCapabilities(
  nav: VRNavigator | undefined = currentNavigator(),
): Promise<WebVRCapabilities> {
  const mobile = isMobileVRDevice(nav);
  const sensor =
    typeof window !== "undefined" &&
    window.isSecureContext &&
    typeof DeviceOrientationEvent !== "undefined";
  let webxr = false;
  if (nav && !isAndroidHandheld(nav.userAgent)) {
    try {
      webxr =
        nav.xr !== undefined &&
        (await nav.xr.isSessionSupported("immersive-vr"));
    } catch {
      webxr = false;
    }
  }
  return { webxr, mobile, sensor };
}
