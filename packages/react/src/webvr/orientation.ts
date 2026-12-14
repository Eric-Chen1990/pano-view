export type MobileVROrientation = "portrait" | "transitioning" | "landscape";

const LANDSCAPE_SETTLE_MS = 100;
const ROTATION_RECHECK_MS = 280;

function getAspectDirection(width: number, height: number) {
  if (width <= 0 || height <= 0 || width === height) return null;
  return width > height ? "landscape" : "portrait";
}

/** CSS reports the layout viewport, which can lag the screen and visual viewport. */
export function readMobileVROrientation(
  win: Window,
  media = win.matchMedia("(orientation: landscape)"),
): MobileVROrientation {
  const type = win.screen.orientation?.type;
  const legacyAngle = (win as Window & { orientation?: number }).orientation;
  const screen = type?.startsWith("portrait") ? "portrait"
    : type?.startsWith("landscape") ? "landscape"
    : typeof legacyAngle === "number" && Number.isFinite(legacyAngle)
      ? legacyAngle % 180 === 0 ? "portrait" : "landscape"
      : null;
  const layout = getAspectDirection(win.innerWidth, win.innerHeight);
  const visual = win.visualViewport;
  const visible = visual ? getAspectDirection(visual.width, visual.height) : layout;

  if (screen === "portrait") return "portrait";
  if (layout === "landscape" && visible === "landscape" && media.matches) return "landscape";
  if (!screen && layout === "portrait" && visible === "portrait" && !media.matches) return "portrait";
  return "transitioning";
}

/** A single observer drives the DOM, stereo renderer and interaction for the session. */
export function observeMobileVROrientation(
  viewer: HTMLElement,
  onChange: (orientation: MobileVROrientation) => void,
): () => void {
  const win = viewer.ownerDocument.defaultView;
  if (!win) return () => {};
  const media = win.matchMedia("(orientation: landscape)");
  const visual = win.visualViewport;
  const screen = win.screen.orientation;
  let current: MobileVROrientation | undefined;
  let frame = 0;
  let recheck = 0;
  let candidate = "";
  let candidateSince = 0;

  const publish = (value: MobileVROrientation) => {
    if (current === value) return;
    current = value;
    onChange(value);
  };
  const read = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    const direction = readMobileVROrientation(win, media);
    const width = viewer.clientWidth;
    const height = viewer.clientHeight;
    if (direction !== "landscape" || width <= height || height <= 0) {
      candidate = "";
      publish(direction === "portrait" ? "portrait" : "transitioning");
      return;
    }
    if (current === "landscape") return;

    const dimensions = [width, height, visual?.width, visual?.height].join("/");
    const now = win.performance.now();
    if (dimensions !== candidate) {
      candidate = dimensions;
      candidateSince = now;
    } else if (now - candidateSince >= LANDSCAPE_SETTLE_MS) {
      publish("landscape");
      return;
    }
    publish("transitioning");
    frame = win.requestAnimationFrame(read);
  };
  const onResize = () => {
    read();
    win.clearTimeout(recheck);
    recheck = win.setTimeout(read, ROTATION_RECHECK_MS);
  };
  const onRotate = () => {
    candidate = "";
    if (current === "landscape") publish("transitioning");
    onResize();
  };

  if (typeof media.addEventListener === "function") media.addEventListener("change", onResize);
  else media.addListener(onResize);
  screen?.addEventListener?.("change", onRotate);
  win.addEventListener("orientationchange", onRotate);
  win.addEventListener("resize", onResize);
  visual?.addEventListener("resize", onResize);
  viewer.ownerDocument.addEventListener("fullscreenchange", onResize);
  viewer.ownerDocument.addEventListener("webkitfullscreenchange", onResize);
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
  observer?.observe(viewer);
  onResize();

  return () => {
    observer?.disconnect();
    if (typeof media.removeEventListener === "function") media.removeEventListener("change", onResize);
    else media.removeListener(onResize);
    screen?.removeEventListener?.("change", onRotate);
    win.removeEventListener("orientationchange", onRotate);
    win.removeEventListener("resize", onResize);
    visual?.removeEventListener("resize", onResize);
    viewer.ownerDocument.removeEventListener("fullscreenchange", onResize);
    viewer.ownerDocument.removeEventListener("webkitfullscreenchange", onResize);
    win.cancelAnimationFrame(frame);
    win.clearTimeout(recheck);
  };
}
