import { usePanoUiTranslation } from "./ui-translation";
import { useSyncExternalStore, type RefObject } from "react";
import {
  getIphoneLandscapeFullscreenSnapshot,
  skipLandscapeFullscreenSwipe,
  subscribeIphoneLandscapeFullscreen,
  type IphoneFullscreenSessionSnapshot,
} from "./ios-landscape-fullscreen";
import { RotatePhonePrompt } from "./webvr/chrome";
import {
  isMobileVRWaitingForLandscape,
  subscribeWebVRHost,
  type WebVRHost,
} from "./webvr/host";

function swipeMessage(state: IphoneFullscreenSessionSnapshot["state"]): string | null {
  switch (state) {
    case 0:
      return null;
    case 1:
      return "Swipe up to hide the browser bars";
    case 2:
      return "Swipe down, then swipe up to hide the browser bars";
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}

/**
 * Portrait / swipe instructions while a landscape scroll session
 * is active. Skips the portrait layer when MobileVR already shows its own.
 */
export function IphoneLandscapeFullscreenChrome({
  viewerRef,
  webVRHost,
}: {
  viewerRef: RefObject<HTMLDivElement | null>;
  webVRHost: WebVRHost;
}) {
  const t = usePanoUiTranslation();
  const snapshot = useSyncExternalStore(
    subscribeIphoneLandscapeFullscreen,
    getIphoneLandscapeFullscreenSnapshot,
    getIphoneLandscapeFullscreenSnapshot,
  );
  useSyncExternalStore(
    (listener) => subscribeWebVRHost(webVRHost, listener),
    () => webVRHost.revision,
    () => webVRHost.revision,
  );

  if (!snapshot.active || snapshot.element !== viewerRef.current) {
    return null;
  }

  const { mobileOrientation } = webVRHost.snapshot;
  if (isMobileVRWaitingForLandscape(webVRHost.snapshot)) return null;
  if (snapshot.portrait) return mobileOrientation === null ? <RotatePhonePrompt /> : null;

  const message = swipeMessage(snapshot.state);
  if (!message) {
    return null;
  }

  return (
    <div className="pano-iphone-fullscreen-swipe-prompt">
      <p className="pano-iphone-fullscreen-swipe-text" role="status">{t(message)}</p>
      {mobileOrientation === "landscape" && (
        <button
          className="pano-webvr-button pano-iphone-fullscreen-continue"
          type="button"
          onClick={() => {
            if (viewerRef.current) skipLandscapeFullscreenSwipe(viewerRef.current);
          }}
        >
          {t("Continue viewing")}
        </button>
      )}
    </div>
  );
}
