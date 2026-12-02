import { Fragment, useMemo, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import { panoVideoTrackId } from "./format";
import type { PanoVideoCaptionAppearance, PanoVideoController } from "./types";

const chineseSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("zh", { granularity: "word" })
  : undefined;
const han = /\p{Script=Han}/u;
const openingPunctuation = /[\p{Ps}\p{Pi}]$/u;
const closingPunctuation = /^[\p{Pe}\p{Pf}、。，．？！；：％…]/u;

function chineseCaptionWords(text: string, language: string | undefined): string[] | undefined {
  if (!chineseSegmenter || !language || !/^zh(?:-|$)/i.test(language) || !han.test(text)) return;

  const words: string[] = [];
  let part = "";
  let previous = "";
  // Expose word boundaries as soft breaks while keeping adjacent punctuation with its word.
  for (const { segment } of chineseSegmenter.segment(text)) {
    if ((han.test(previous) || han.test(segment)) && !/\s$/.test(previous) && !/^\s/.test(segment) &&
        !openingPunctuation.test(previous) && !closingPunctuation.test(segment) && part) {
      words.push(part);
      part = "";
    }
    part += segment;
    previous = segment;
  }
  if (part) words.push(part);
  return words;
}

export const DEFAULT_PANO_VIDEO_CAPTION_APPEARANCE: Required<PanoVideoCaptionAppearance> =
  {
    color: "#ffffff",
    background: "rgba(0, 0, 0, 0.55)",
    fontSize: 16,
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
    fontWeight: 500,
    textShadow: "0 1px 2px rgba(0, 0, 0, 0.8)",
    padding: "6px 10px",
    borderRadius: 6,
    maxWidth: "min(90%, max(80%, 28em), 48em)",
    bottom: 72,
    lineHeight: 1.35,
  };

export function resolvePanoVideoCaptionAppearance(
  appearance: PanoVideoCaptionAppearance | undefined,
): Required<PanoVideoCaptionAppearance> {
  return {
    ...DEFAULT_PANO_VIDEO_CAPTION_APPEARANCE,
    ...appearance,
  };
}

export function PanoVideoCaptionsOverlay({
  controller,
}: {
  controller: Pick<PanoVideoController, "subscribe" | "getSnapshot">;
}) {
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  const { captionText, trackId, tracks } = snapshot;
  const language = tracks.find((track) => panoVideoTrackId(track) === trackId)?.srcLang;
  const words = useMemo(() => chineseCaptionWords(captionText, language), [captionText, language]);
  if (!captionText) {
    return null;
  }

  const wrapperStyle: CSSProperties = {
    bottom: snapshot.captionAppearance.bottom,
  };

  const textStyle: CSSProperties = {
    background: snapshot.captionAppearance.background,
    borderRadius: snapshot.captionAppearance.borderRadius,
    color: snapshot.captionAppearance.color,
    fontFamily: snapshot.captionAppearance.fontFamily,
    fontSize: snapshot.captionAppearance.fontSize,
    fontWeight: snapshot.captionAppearance.fontWeight,
    lineHeight: snapshot.captionAppearance.lineHeight,
    maxWidth: snapshot.captionAppearance.maxWidth,
    padding: snapshot.captionAppearance.padding,
    textShadow: snapshot.captionAppearance.textShadow,
  };

  return (
    <div
      className="pano-video-captions"
      data-pano-video-captions=""
      style={wrapperStyle}
    >
      <div
        className="pano-video-captions-text"
        data-word-wrap={words ? "" : undefined}
        dir="auto"
        lang={language}
        style={textStyle}
      >
        {words ? words.map((word, index) => (
          <Fragment key={index}>{index > 0 && <wbr />}{word}</Fragment>
        )) : captionText}
      </div>
    </div>
  );
}

/** Marker inside the R3F tree; captions render in the viewer chrome overlay. */
export function PanoVideoCaptions({
  appearance: _appearance,
}: {
  appearance?: PanoVideoCaptionAppearance;
}) {
  return null;
}
