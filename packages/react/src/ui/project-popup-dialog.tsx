import { useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import type { PanoPlayerDevice, ProjectContentStyle, PopupGalleryImage, ProjectPopupBlock, ProjectPopupDefinition } from "../data";
import { playerDeviceForSize, resolveContentPopup, useGuidedTourController, usePanoUiTranslation } from "../index";
import { MediaLifecycleContext, usePanoOverlay } from "../overlay/pano-overlay";
import { PanoDialog } from "./dialog";

export type ProjectPopupDialogProps = {
  popup: ProjectPopupDefinition | null;
  onOpenChange: (open: boolean) => void;
  closeLabel?: string;
  device?: PanoPlayerDevice;
  contentStyles?: readonly ProjectContentStyle[];
  pauseTourDefault?: boolean;
  onSelectScene?: (id: string) => void;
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
  useEffect(() => {
    if (ref.current) ref.current.volume = block.volume ?? 1;
  }, [block.volume]);
  const props = {
    controls: true, autoPlay: block.autoplay === true && !lifecycle?.isHidden(), loop: block.loop, muted: block.muted,
    preload: "metadata", src: block.src, onError,
  } as const;
  return block.type === "video"
    ? <video {...props} ref={(node) => { ref.current = node; }} playsInline poster={block.poster} aria-label={label} />
    : <audio {...props} ref={(node) => { ref.current = node; }} aria-label={label} />;
}


function PopupImage({ src, alt, lead, onError }: { src: string; alt: string; lead: boolean; onError: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="pano-popup-image" onClick={() => setOpen(true)}>
      <img data-popup-lead={lead ? "" : undefined} src={src} alt={alt} onError={onError} />
    </button>
    {open ? <button type="button" className="pano-popup-image-zoom" onClick={() => setOpen(false)}>
      <img src={src} alt={alt} />
    </button> : null}
  </>;
}

function RichText({ text }: { text: string }) {
  const inline = (line: string) => line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g).map((part, index) => {
    const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
    if (link) return <a key={index} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={index}>{part.slice(1, -1)}</em>;
    return part;
  });
  return text.split(/\n{2,}/).map((paragraph, index) => {
    const lines = paragraph.split("\n");
    return lines.every((line) => /^-\s/.test(line))
      ? <ul key={index}>{lines.map((line, item) => <li key={item}>{inline(line.slice(2))}</li>)}</ul>
      : <p key={index} className="pano-popup-text">{inline(paragraph)}</p>;
  });
}

function Gallery({ images, thumbnails, intervalMs, onError }: {
  images: readonly PopupGalleryImage[]; thumbnails?: boolean; intervalMs?: number; onError?: () => void;
}) {
  const t = usePanoUiTranslation();
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const [engaged, setEngaged] = useState(false);
  useEffect(() => {
    if (!intervalMs || paused || engaged || images.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setSelected((index) => (index + 1) % images.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, paused, engaged, images.length]);
  const index = Math.min(selected, images.length - 1);
  const image = images[index];
  if (!image) return null;
  return (
    <div className="pano-popup-gallery" onPointerEnter={() => setEngaged(true)} onPointerLeave={() => setEngaged(false)}
      onFocus={() => setPaused(true)}>
      <img src={image.src} alt={image.alt ?? ""} onError={onError} />
      {images.length > 1 ? <div className="pano-popup-gallery-controls">
        <button type="button" onClick={() => setSelected((index + images.length - 1) % images.length)}>{t("Previous image")}</button>
        <span aria-live={!intervalMs || paused ? "polite" : "off"}>{index + 1} / {images.length}</span>
        <button type="button" onClick={() => setSelected((index + 1) % images.length)}>{t("Next image")}</button>
        {intervalMs ? <button type="button" onClick={() => setPaused((value) => !value)}>
          {t(paused ? "Play slideshow" : "Pause slideshow")}
        </button> : null}
      </div> : null}
      {thumbnails && images.length > 1 ? <div className="pano-popup-gallery-thumbnails" role="group" aria-label={t("Gallery thumbnails")}>
        {images.map((item, itemIndex) => <button type="button" key={itemIndex} aria-pressed={index === itemIndex}
          aria-label={item.alt || `${t("Image")} ${itemIndex + 1}`} onClick={() => setSelected(itemIndex)}>
          <img src={item.src} alt="" loading="lazy" />
        </button>)}
      </div> : null}
    </div>
  );
}

/** Render inside PanoOverlay; the host owns selection and may replace this UI. */
export function ProjectPopupDialog({
  popup, onOpenChange, closeLabel, onMediaError, onSelectScene, device, pauseTourDefault, contentStyles,
}: ProjectPopupDialogProps) {
  const { size, visibleRect } = usePanoOverlay();
  const tour = useGuidedTourController();
  const pause = popup?.pauseTour ?? pauseTourDefault ?? false;
  const popupId = popup?.id;
  useEffect(() => {
    if (!popupId || !pause || tour.getSnapshot().status !== "playing") return;
    tour.pause();
    const paused = tour.getSnapshot();
    return () => {
      if (paused.status === "paused" && tour.getSnapshot() === paused) tour.resume();
    };
  }, [pause, popupId, tour]);

  const layoutDevice = device ?? playerDeviceForSize(size.width, size.height);
  const appearance = popup ? resolveContentPopup(popup, contentStyles, layoutDevice) : {};
  const layout = appearance.layout ?? "stack";
  const rect = visibleRect;
  const style: CSSProperties & Record<`--pano-dialog-${string}`, string> = {
    ...(appearance.width ? { "--pano-dialog-width": `${appearance.width}px` } : {}),
    ...(appearance.padding === undefined ? {} : { "--pano-dialog-padding": `${appearance.padding}px` }),
    ...(appearance.radius === undefined ? {} : { "--pano-dialog-radius": `${appearance.radius}px` }),
    ...(appearance.background ? { "--pano-dialog-background": appearance.background } : {}),
    ...(appearance.maxHeight === undefined ? {} : { maxHeight: `min(${appearance.maxHeight}px, var(--pano-dialog-available-height))` }),
    ...(appearance.openFadeMs === undefined ? {} : { "--pano-dialog-open-duration": `${appearance.openFadeMs}ms` }),
  };
  const backdropStyle: CSSProperties = {};
  if (appearance.backdropColor || appearance.backdropOpacity !== undefined) {
    backdropStyle.background = `color-mix(in srgb, ${appearance.backdropColor ?? "#000000"} ${(appearance.backdropOpacity ?? 0.65) * 100}%, transparent)`;
  }
  if (appearance.backdropBlur !== undefined) backdropStyle.backdropFilter = `blur(${appearance.backdropBlur}px)`;
  if (appearance.presentation === "fullscreen") Object.assign(style, {
    left: rect.left, top: rect.top, width: rect.width, height: rect.height, maxHeight: rect.height, transform: "none",
  });
  if (appearance.presentation === "drawer") Object.assign(style, {
    left: rect.left + rect.width / 2, top: rect.top + rect.height - 8, transform: "translate(-50%, -100%)",
  });
  if (appearance.presentation === "side") Object.assign(style, {
    left: rect.left + rect.width - 8, top: rect.top + rect.height / 2, transform: "translate(-100%, -50%)",
  });
  return <PanoDialog open={popup !== null} onOpenChange={onOpenChange} title={popup?.title || popup?.id || ""}
    closeLabel={closeLabel} style={style} dismissOnBackdrop={popup?.dismissOnBackdrop}
    showCloseButton={popup?.showCloseButton !== false || popup.dismissOnBackdrop === false}
    className={appearance.openFadeMs ? "pano-popup-fade" : undefined} backdropStyle={backdropStyle}>
    {popup ? <div className="pano-project-popup" data-layout={layout} key={popup.id}>
      {popup.blocks.map((block, index) => {
        if (block.type === "text") return <p key={block.id} className="pano-popup-text">{block.text}</p>;
        if (block.type === "heading") return <h3 key={block.id}>{block.text}</h3>;
        if (block.type === "richText") return <div key={block.id}><RichText text={block.text} /></div>;
        if (block.type === "separator") return <hr key={block.id} />;
        if (block.type === "image") return <PopupImage key={block.id} lead={index === 0} src={block.src} alt={block.alt ?? ""}
          onError={() => onMediaError?.(block)} />;
        if (block.type === "gallery") return <div data-popup-lead={index === 0 ? "" : undefined} key={block.id}>
          <Gallery images={block.images} thumbnails={block.thumbnails} intervalMs={block.intervalMs}
            onError={() => onMediaError?.(block)} />
        </div>;
        if (block.type === "button") {
          const target = block.target;
          return target.kind === "url"
            ? <a className="pano-popup-action" key={block.id} href={/^https?:\/\//i.test(target.href) ? target.href : undefined} target="_blank" rel="noopener noreferrer">{block.label}</a>
            : <button type="button" className="pano-popup-action" key={block.id} disabled={!onSelectScene}
                onClick={() => { tour.stop(); onSelectScene?.(target.sceneId); onOpenChange(false); }}>{block.label}</button>;
        }
        if (block.type === "video" || block.type === "audio") return <PopupMedia key={`${block.id}:${block.src}`} block={block}
          label={popup.title} onError={() => onMediaError?.(block)} />;
        return null;
      })}
    </div> : null}
  </PanoDialog>;
}
