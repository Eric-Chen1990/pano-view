import { useContext, useEffect, useRef } from "react";
import type { ProjectPopupBlock, ProjectPopupDefinition } from "../data";
import { MediaLifecycleContext } from "../overlay/pano-overlay";
import { PanoDialog } from "./dialog";

export type ProjectPopupDialogProps = {
  popup: ProjectPopupDefinition | null;
  onOpenChange: (open: boolean) => void;
  closeLabel?: string;
  onMediaError?: (block: ProjectPopupBlock) => void;
};

function PopupMedia({ block, label, onError }: {
  block: Extract<ProjectPopupBlock, { type: "audio" | "video" }>;
  label: string;
  onError?: () => void;
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  const lifecycle = useContext(MediaLifecycleContext);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  useEffect(() => {
    const media = ref.current;
    if (!media) return;
    // Strict Mode replays cleanup/setup on the same DOM node.
    if (media.getAttribute("src") !== block.src && !lifecycle?.hasExited()) {
      media.src = block.src;
      media.load();
    }
    let active = true;
    const onPlay = () => {
      if (lifecycle?.isHidden() || lifecycle?.hasExited()) media.pause();
    };
    media.addEventListener("play", onPlay);
    const dispose = () => {
      if (!active) return;
      active = false;
      media.removeEventListener("play", onPlay);
      media.pause();
      media.removeAttribute("src");
      media.load();
    };
    const unregister = lifecycle?.register({
      suspend: () => {
        const wasPlaying = !media.paused && !media.ended;
        media.pause();
        if (wasPlaying) return () => {
          if (!active) return;
          void media.play().catch((error: unknown) => {
            if (active && !(error instanceof DOMException &&
                (error.name === "AbortError" || error.name === "NotAllowedError"))) {
              onErrorRef.current?.();
            }
          });
        };
      },
      dispose,
    });
    return () => {
      unregister?.();
      dispose();
    };
  }, [block.src, lifecycle]);
  const props = { controls: true, autoPlay: false, preload: "metadata", src: block.src, onError } as const;
  return block.type === "video"
    ? <video {...props} ref={(node) => { ref.current = node; }} playsInline poster={block.poster} aria-label={label} />
    : <audio {...props} ref={(node) => { ref.current = node; }} aria-label={label} />;
}

/** Render inside PanoOverlay; the host owns selection and may replace this UI. */
export function ProjectPopupDialog({ popup, onOpenChange, closeLabel, onMediaError }: ProjectPopupDialogProps) {
  return <PanoDialog open={popup !== null} onOpenChange={onOpenChange} title={popup?.title || popup?.id || ""} closeLabel={closeLabel}>
    {popup ? <div className="pano-project-popup" key={popup.id}>
      {popup.blocks.map((block) => block.type === "text"
        ? <p key={block.id} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{block.text}</p>
        : block.type === "image"
          ? <img key={`${block.id}:${block.src}`} src={block.src} alt={block.alt ?? ""} onError={() => onMediaError?.(block)} />
          : <PopupMedia key={`${block.id}:${block.src}`} block={block} label={popup.title} onError={() => onMediaError?.(block)} />)}
    </div> : null}
  </PanoDialog>;
}
