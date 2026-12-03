import { useMemo, useState, useSyncExternalStore } from "react";
import {
  PanoEvents,
  PanoViewer,
  type PanoContextMenuActionItem,
  type PanoContextMenuProps,
  type PanoViewerProps,
  type UsePanoViewerResult,
} from "@ericchen1990/pano-view";
import { usePlaygroundLanguage } from "../../i18n/language";

export const VR_HEADSET_ICON_PATH = "M5 5h14a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-3.5a2 2 0 0 1-1.6-.8L12 14.7l-1.9 2.5a2 2 0 0 1-1.6.8H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zm0 2a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h3.5l2.3-3a1.5 1.5 0 0 1 2.4 0l2.3 3H19a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1zm2.5 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z";

type PlaygroundVRViewerProps = Omit<PanoViewerProps, "contextMenu"> & {
  viewer: UsePanoViewerResult;
  contextMenu?: PanoContextMenuProps;
  vrMenuEnabled?: boolean;
};

export function PlaygroundVRViewer({
  children,
  contextMenu,
  renderOverlay,
  viewer,
  vrMenuEnabled = true,
  ...props
}: PlaygroundVRViewerProps) {
  const { t } = usePlaygroundLanguage();
  const available = useSyncExternalStore(
    viewer.subscribeVR,
    () => viewer.isVRAvailable(),
    () => false,
  );
  const [denial, setDenial] = useState<string | null>(null);
  const menu = useMemo(() => {
    if (!available || !vrMenuEnabled) return contextMenu;
    const entry: PanoContextMenuActionItem = {
      id: "enter-vr",
      label: t("Enter VR"),
      icon: (
        <svg aria-hidden fill="currentColor" height="100%" viewBox="0 0 24 24" width="100%">
          <path d={VR_HEADSET_ICON_PATH} />
        </svg>
      ),
      onSelect: () => {
        setDenial(null);
        void viewer.enterVR();
      },
    };
    return contextMenu?.items
      ? { ...contextMenu, items: [...contextMenu.items, entry] }
      : { ...contextMenu, append: [...(contextMenu?.append ?? []), entry] };
  }, [available, contextMenu, t, viewer, vrMenuEnabled]);

  return (
    <PanoViewer
      {...props}
      ref={viewer.ref}
      contextMenu={menu}
      renderOverlay={(overlay) => (
        <>
          {renderOverlay?.(overlay)}
          {denial !== null ? (
            <p
              className="absolute inset-x-3 top-3 mx-auto w-fit max-w-[calc(100%-1.5rem)] rounded-md bg-[#08191d]/95 px-3 py-2 text-sm text-ink"
              role="alert"
            >
              {t("VR denied: {reason}", { reason: t(denial) })}
            </p>
          ) : null}
        </>
      )}
    >
      <PanoEvents
        onVRDenied={(error) => setDenial(
          error instanceof Error ? error.message : "VR permission was denied",
        )}
        onVREnter={() => setDenial(null)}
      />
      {children}
    </PanoViewer>
  );
}
