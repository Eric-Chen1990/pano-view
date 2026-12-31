import { isFullscreenEnabled } from "./fullscreen";
import { readMobileVROrientation } from "./webvr/orientation";

export type IphoneFullscreenHolder = "viewer" | "vr";

/** Matches krpano `display.iphonefullscreen`: 0 ready, 1 swipe up, 2 swipe down then up. */
export type IphoneFullscreenState = 0 | 1 | 2;

export type IphoneFullscreenViewport = {
  inIframe: boolean;
  landscape: boolean;
  /** Large viewport height (`100lvh`) once the browser bars are retracted. */
  largeViewportHeight: number;
  smallViewportHeight?: number;
  scrollMax?: number;
  scrollY: number;
  visualViewportHeight: number;
  visualViewportOffsetTop: number;
};

export type IphoneFullscreenExtents = {
  maxVisualHeight: number;
  minVisualHeight: number;
};

export type IphoneFullscreenSessionSnapshot = {
  active: boolean;
  /** True while landscape bars still need a document scroll gesture. */
  allowsDocumentScroll: boolean;
  element: HTMLElement | null;
  /** Portrait while session is active — show rotate hint. */
  portrait: boolean;
  state: IphoneFullscreenState;
};

/** Home-indicator / safe-area leftover after the URL bar itself is gone. */
const BAR_COLLAPSED_TOLERANCE_PX = 32;
const CHROME_GROWTH_PX = 24;
const SCROLL_OFFSET_TOLERANCE_PX = 2;
const REMEASURE_DELAY_MS = 280;
const IPHONE_USER_AGENT = /iPhone|iPod/i;
const ELEMENT_STYLE_PROPERTIES = [
  "background",
  "height",
  "left",
  "overflow",
  "position",
  "top",
  "width",
  "z-index",
] as const;

type ElementStyleSnapshot = Record<(typeof ELEMENT_STYLE_PROPERTIES)[number], string>;

type DocumentStyleSnapshot = {
  bodyHeight: string;
  bodyMinHeight: string;
  bodyOverflow: string;
  bodyOverscroll: string;
  documentHeight: string;
  documentOverflow: string;
  documentOverscroll: string;
  scrollX: number;
  scrollY: number;
};

type ActiveSession = {
  /** Latched after the bars collapse so a leftover scroll offset cannot bring the hint back. */
  barsHidden: boolean;
  skipBars: boolean;
  documentStyle: DocumentStyleSnapshot;
  element: HTMLElement;
  elementStyle: ElementStyleSnapshot;
  extents: IphoneFullscreenExtents;
  extentsLandscape: boolean | null;
  holders: Set<IphoneFullscreenHolder>;
  orientationCleanup: (() => void) | null;
  remeasureTimer: number;
  followUpFrame: number;
  restoreViewportFit: (() => void) | null;
};

/** Collapse same-frame viewport notifications into one layout pass. */
export function createFrameCoalescer(
  requestFrame: (callback: FrameRequestCallback) => number,
  cancelFrame: (id: number) => void,
) {
  let frame = 0;
  let pending: (() => void) | null = null;
  return {
    schedule(callback: () => void) {
      pending = callback;
      if (frame) return;
      frame = requestFrame(() => {
        frame = 0;
        const next = pending;
        pending = null;
        next?.();
      });
    },
    cancel() {
      if (frame) cancelFrame(frame);
      frame = 0;
      pending = null;
    },
    get scheduled() {
      return frame !== 0;
    },
  };
}

const globalListeners = new Set<() => void>();

let activeSession: ActiveSession | null = null;
let lastSnapshot: IphoneFullscreenSessionSnapshot = {
  active: false,
  allowsDocumentScroll: false,
  element: null,
  portrait: false,
  state: 0,
};

type NavigatorWithStandalone = Navigator & {
  standalone?: boolean;
};

function readStandaloneDisplay(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const nav = navigator as NavigatorWithStandalone;
  if (nav.standalone === true) {
    return true;
  }
  try {
    return window.matchMedia("(display-mode: standalone)").matches;
  } catch {
    return false;
  }
}

/**
 * True for iPhone / iPod browsers where the Fullscreen API is unavailable and
 * landscape document scrolling can hide the browser chrome.
 */
export function isIphoneLandscapeFullscreenCandidate(
  userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "",
  options: {
    fullscreenEnabled?: boolean;
    standalone?: boolean;
  } = {},
): boolean {
  if (!userAgent) {
    return false;
  }
  // iPadOS may report as Macintosh; iPhone fullscreen scrolling does not apply.
  if (/iPad/i.test(userAgent)) {
    return false;
  }
  if (!IPHONE_USER_AGENT.test(userAgent)) {
    return false;
  }
  const fullscreenEnabled =
    options.fullscreenEnabled ??
    (typeof document !== "undefined" ? isFullscreenEnabled() : false);
  if (fullscreenEnabled) {
    return false;
  }
  const standalone = options.standalone ?? readStandaloneDisplay();
  if (standalone) {
    return false;
  }
  return true;
}

export function supportsIphoneLandscapeFullscreen(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return isIphoneLandscapeFullscreenCandidate();
}

/** True when the Fullscreen API or the iPhone landscape scroll-away fallback is available. */
export function canEnterViewerFullscreen(): boolean {
  return isFullscreenEnabled() || supportsIphoneLandscapeFullscreen();
}

function coverIphoneViewport(): (() => void) | null {
  if (window.self !== window.top || !IPHONE_USER_AGENT.test(navigator.userAgent)) {
    return null;
  }
  const existing = document.head.querySelector<HTMLMetaElement>('meta[name="viewport" i]');
  const meta = existing ?? document.createElement("meta");
  const previous = meta.getAttribute("content");
  const content = previous?.trim() || "width=device-width, initial-scale=1";
  const viewportFit = /(^|[,;\s])viewport-fit\s*=\s*[^,;\s]+/gi;
  const covered = viewportFit.test(content)
    ? content.replace(viewportFit, "$1viewport-fit=cover")
    : `${content}, viewport-fit=cover`;
  if (covered === previous) return null;

  // WebKit insets the entire page in landscape until the top-level viewport opts in.
  meta.setAttribute("content", covered);
  if (!existing) {
    meta.name = "viewport";
    document.head.appendChild(meta);
  }
  return () => {
    if (meta.getAttribute("content") !== covered) return;
    if (!existing) meta.remove();
    else if (previous === null) meta.removeAttribute("content");
    else meta.setAttribute("content", previous);
  };
}

function readViewportHeight(win: Window, unit: "lvh" | "svh"): number {
  const root = win.document.documentElement;
  const attribute = `data-pano-${unit}-probe`;
  let probe = root.querySelector<HTMLElement>(`[${attribute}]`);
  if (!probe) {
    probe = win.document.createElement("div");
    probe.setAttribute(attribute, "");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText =
      `position:fixed;left:0;top:0;width:0;height:100${unit};visibility:hidden;pointer-events:none;`;
    root.appendChild(probe);
  }
  const measured = probe.getBoundingClientRect().height;
  if (measured > 0) {
    return measured;
  }
  if (unit === "svh") return 0;
  const screen = win.screen;
  if (screen?.width > 0 && screen.height > 0) {
    // Landscape height is the short side even when screen.height stays portrait.
    return Math.min(screen.width, screen.height);
  }
  return win.innerHeight;
}

function removeViewportProbes(win: Window = window): void {
  win.document.documentElement
    .querySelectorAll("[data-pano-lvh-probe], [data-pano-svh-probe]")
    .forEach((probe) => probe.remove());
}

export function readIphoneFullscreenViewport(
  win: Window = window,
  vr = false,
): IphoneFullscreenViewport {
  const visual = win.visualViewport;
  const landscape =
    vr ? readMobileVROrientation(win) === "landscape"
      : typeof win.matchMedia === "function"
        ? win.matchMedia("(orientation: landscape)").matches
        : win.innerWidth > win.innerHeight;
  let inIframe = false;
  try {
    inIframe = win.self !== win.top;
  } catch {
    inIframe = true;
  }
  const scroller = win.document.scrollingElement;
  return {
    inIframe,
    landscape,
    largeViewportHeight: readViewportHeight(win, "lvh"),
    smallViewportHeight: readViewportHeight(win, "svh"),
    scrollMax: scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : undefined,
    scrollY: win.scrollY || win.pageYOffset || 0,
    visualViewportHeight: visual?.height ?? win.innerHeight,
    visualViewportOffsetTop: visual?.offsetTop ?? 0,
  };
}

export function computeChromeOverlapPx(
  viewport: IphoneFullscreenViewport,
): number {
  return Math.max(0, viewport.largeViewportHeight - viewport.visualViewportHeight);
}

function emptyExtents(): IphoneFullscreenExtents {
  return {
    maxVisualHeight: 0,
    minVisualHeight: Number.POSITIVE_INFINITY,
  };
}

function noteVisualHeight(
  extents: IphoneFullscreenExtents,
  height: number,
): void {
  if (!(height > 0)) {
    return;
  }
  extents.minVisualHeight = Math.min(extents.minVisualHeight, height);
  extents.maxVisualHeight = Math.max(extents.maxVisualHeight, height);
}

/**
 * True once Safari's toolbar is gone. A scrolled page is not enough: the
 * visual viewport has to catch the large viewport, leaving at most the
 * home-indicator gap. Growth to a high-water mark covers the case where
 * `100lvh` stays taller than the viewport Safari will actually reveal.
 */
export function isIphoneChromeCollapsed(
  viewport: IphoneFullscreenViewport,
  extents?: IphoneFullscreenExtents,
): boolean {
  const overlap = computeChromeOverlapPx(viewport);
  const smallHeight = viewport.smallViewportHeight ?? 0;
  if (smallHeight > 0 && viewport.largeViewportHeight - smallHeight > 4) {
    // Small toolbars still need a swipe when the browser measures two viewport sizes.
    return overlap <= Math.min(8, (viewport.largeViewportHeight - smallHeight) / 3);
  }
  if (overlap <= BAR_COLLAPSED_TOLERANCE_PX) {
    return true;
  }
  if (!extents || !(extents.minVisualHeight > 0) || !(extents.maxVisualHeight > 0)) {
    return false;
  }
  // A finished swipe-up leaves scrollY and offsetTop above zero. That used to
  // flip the hint to "swipe down, then swipe up" even though the bars were gone.
  // Growth of the visual viewport is the collapse signal, not the scroll offset.
  const growth = extents.maxVisualHeight - extents.minVisualHeight;
  const atHighWater =
    viewport.visualViewportHeight >= extents.maxVisualHeight - 2;
  return growth >= CHROME_GROWTH_PX && atHighWater;
}

/**
 * Derives the swipe instruction state from a viewport measurement.
 * Portrait and iframes report 0 (no swipe UI); covering still applies.
 * State 0 also means the bars are already collapsed, even if the document
 * is still scrolled.
 */
export function computeIphoneFullscreenState(
  viewport: IphoneFullscreenViewport,
  extents?: IphoneFullscreenExtents,
): IphoneFullscreenState {
  if (!viewport.landscape || viewport.inIframe) {
    return 0;
  }
  if (isIphoneChromeCollapsed(viewport, extents)) {
    return 0;
  }
  const atEnd = viewport.scrollMax === undefined
    ? viewport.scrollY > SCROLL_OFFSET_TOLERANCE_PX || viewport.visualViewportOffsetTop > SCROLL_OFFSET_TOLERANCE_PX
    : viewport.scrollMax > 0 && viewport.scrollY >= viewport.scrollMax - SCROLL_OFFSET_TOLERANCE_PX;
  if (atEnd) {
    return 2;
  }
  return 1;
}

function captureElementStyle(element: HTMLElement): ElementStyleSnapshot {
  const snapshot = {} as ElementStyleSnapshot;
  for (const property of ELEMENT_STYLE_PROPERTIES) {
    snapshot[property] = element.style.getPropertyValue(property);
  }
  return snapshot;
}

function restoreElementStyle(
  element: HTMLElement,
  snapshot: ElementStyleSnapshot,
): void {
  for (const property of ELEMENT_STYLE_PROPERTIES) {
    const previous = snapshot[property];
    if (previous) {
      element.style.setProperty(property, previous);
    } else {
      element.style.removeProperty(property);
    }
  }
}

function captureDocumentStyle(): DocumentStyleSnapshot {
  const documentElement = document.documentElement;
  const body = document.body;
  return {
    bodyHeight: body.style.height,
    bodyMinHeight: body.style.minHeight,
    bodyOverflow: body.style.overflow,
    bodyOverscroll: body.style.overscrollBehaviorY,
    documentHeight: documentElement.style.height,
    documentOverflow: documentElement.style.overflow,
    documentOverscroll: documentElement.style.overscrollBehaviorY,
    scrollX: window.scrollX || window.pageXOffset || 0,
    scrollY: window.scrollY || window.pageYOffset || 0,
  };
}

function restoreDocumentStyle(snapshot: DocumentStyleSnapshot): void {
  const documentElement = document.documentElement;
  const body = document.body;
  documentElement.style.overflow = snapshot.documentOverflow;
  documentElement.style.height = snapshot.documentHeight;
  documentElement.style.overscrollBehaviorY = snapshot.documentOverscroll;
  body.style.overflow = snapshot.bodyOverflow;
  body.style.height = snapshot.bodyHeight;
  body.style.minHeight = snapshot.bodyMinHeight;
  body.style.overscrollBehaviorY = snapshot.bodyOverscroll;
  window.scrollTo({ left: snapshot.scrollX, top: snapshot.scrollY, behavior: "instant" });
}

function applyCoverStyle(element: HTMLElement): void {
  const visual = window.visualViewport;
  const top = visual?.offsetTop ?? 0;
  const left = visual?.offsetLeft ?? 0;
  const width = visual?.width ?? window.innerWidth;
  const height = visual?.height ?? window.innerHeight;
  element.style.setProperty("background", "#000");
  element.style.setProperty("position", "fixed");
  element.style.setProperty("top", `${top}px`);
  element.style.setProperty("left", `${left}px`);
  element.style.setProperty("width", `${width}px`);
  element.style.setProperty("height", `${height}px`);
  element.style.setProperty("z-index", "2147483000");
}

function setDocumentScrollable(largeViewportHeight: number): void {
  const documentElement = document.documentElement;
  const body = document.body;
  documentElement.style.overflow = "visible";
  documentElement.style.overscrollBehaviorY = "auto";
  body.style.overflow = "visible";
  body.style.overscrollBehaviorY = "auto";
  // Keep this space after collapse. Shrinking the document can clamp the
  // scroll offset and cause browsers to expand their toolbars again.
  body.style.minHeight = `${Math.ceil(largeViewportHeight + Math.max(largeViewportHeight, 256))}px`;
}

function lockDocumentScroll(): void {
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";
  document.body.style.minHeight = "";
}

function setVrPageCover(element: HTMLElement, active: boolean): void {
  element.toggleAttribute("data-pano-vr-cover-viewer", active);
  document.documentElement.toggleAttribute("data-pano-vr-cover-page", active);
}

function notifyListeners(): void {
  for (const listener of globalListeners) {
    listener();
  }
}

function publishSnapshot(
  session: ActiveSession,
  viewport: IphoneFullscreenViewport,
  state: IphoneFullscreenState,
): void {
  const allowsDocumentScroll = viewport.landscape && !viewport.inIframe && state !== 0;
  if (
    lastSnapshot.element === session.element && lastSnapshot.state === state &&
    lastSnapshot.portrait === !viewport.landscape && lastSnapshot.allowsDocumentScroll === allowsDocumentScroll
  ) return;
  lastSnapshot = {
    active: true,
    allowsDocumentScroll,
    element: session.element,
    portrait: !viewport.landscape,
    state,
  };
  notifyListeners();
}

function rememberViewport(
  session: ActiveSession,
  viewport: IphoneFullscreenViewport,
): void {
  if (session.extentsLandscape !== viewport.landscape) {
    session.extents = emptyExtents();
    session.extentsLandscape = viewport.landscape;
    session.barsHidden = false;
  }
  noteVisualHeight(session.extents, viewport.visualViewportHeight);
}

function resolveState(
  session: ActiveSession,
  viewport: IphoneFullscreenViewport,
): IphoneFullscreenState {
  if (session.skipBars) return 0;
  const state = computeIphoneFullscreenState(viewport, session.extents);
  if (!viewport.landscape || viewport.inIframe) {
    return state;
  }
  if (state === 0) {
    session.barsHidden = true;
    return 0;
  }
  if (!session.barsHidden) {
    return state;
  }
  // Bars already collapsed. A later sample can still report scroll offset;
  // only a real shrink means the chrome came back.
  const shrink = viewport.visualViewportHeight < session.extents.maxVisualHeight - 12;
  if (shrink) {
    session.barsHidden = false;
    return state;
  }
  return 0;
}

function syncSessionLayout(
  session: ActiveSession,
  options?: { followUp?: boolean },
): void {
  const vr = session.holders.has("vr");
  let viewport = readIphoneFullscreenViewport(window, vr);
  const startedLandscape = viewport.landscape && session.extentsLandscape !== true;
  rememberViewport(session, viewport);
  applyCoverStyle(session.element);

  if (!viewport.landscape || viewport.inIframe) {
    lockDocumentScroll();
    restoreElementOverflow(session);
    publishSnapshot(session, viewport, 0);
  } else {
    setDocumentScrollable(viewport.largeViewportHeight);
    if (startedLandscape && viewport.scrollY > 0 && resolveState(session, viewport) !== 0) {
      window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    }
    viewport = readIphoneFullscreenViewport(window, vr);
    rememberViewport(session, viewport);
    const state = resolveState(session, viewport);
    applyCoverStyle(session.element);
    if (state !== 0) session.element.style.setProperty("overflow", "clip");
    else restoreElementOverflow(session);
    publishSnapshot(session, viewport, state);
  }

  if (options?.followUp || (!vr && (!viewport.landscape || viewport.inIframe))) {
    return;
  }
  window.clearTimeout(session.remeasureTimer);
  session.remeasureTimer = window.setTimeout(() => {
    if (activeSession !== session) {
      return;
    }
    syncSessionLayout(session, { followUp: true });
  }, REMEASURE_DELAY_MS);
  if (session.followUpFrame) {
    window.cancelAnimationFrame(session.followUpFrame);
  }
  session.followUpFrame = window.requestAnimationFrame(() => {
    session.followUpFrame = 0;
    if (activeSession !== session) {
      return;
    }
    syncSessionLayout(session, { followUp: true });
  });
}

function restoreElementOverflow(session: ActiveSession): void {
  const overflow = session.elementStyle.overflow;
  if (overflow) session.element.style.setProperty("overflow", overflow);
  else session.element.style.removeProperty("overflow");
}

export function skipLandscapeFullscreenSwipe(element: HTMLElement): void {
  const session = activeSession;
  if (!session || session.element !== element || !session.holders.has("vr")) return;
  session.skipBars = true;
  syncSessionLayout(session);
}

function attachSessionListeners(session: ActiveSession): void {
  const coalescer = createFrameCoalescer(
    (callback) => window.requestAnimationFrame(callback),
    (id) => window.cancelAnimationFrame(id),
  );
  const onChange = () => {
    if (activeSession !== session) {
      return;
    }
    coalescer.schedule(() => {
      if (activeSession !== session) {
        return;
      }
      syncSessionLayout(session);
    });
  };
  window.addEventListener("resize", onChange);
  const orientation = window.screen.orientation;
  orientation?.addEventListener?.("change", onChange);
  window.addEventListener("orientationchange", onChange);
  window.addEventListener("scroll", onChange, { passive: true });
  window.visualViewport?.addEventListener("resize", onChange);
  window.visualViewport?.addEventListener("scroll", onChange);
  session.orientationCleanup = () => {
    coalescer.cancel();
    window.removeEventListener("resize", onChange);
    orientation?.removeEventListener?.("change", onChange);
    window.removeEventListener("orientationchange", onChange);
    window.removeEventListener("scroll", onChange);
    window.visualViewport?.removeEventListener("resize", onChange);
    window.visualViewport?.removeEventListener("scroll", onChange);
  };
}

function endSession(session: ActiveSession): void {
  if (activeSession !== session) {
    return;
  }
  activeSession = null;
  window.clearTimeout(session.remeasureTimer);
  if (session.followUpFrame) {
    window.cancelAnimationFrame(session.followUpFrame);
    session.followUpFrame = 0;
  }
  session.orientationCleanup?.();
  session.orientationCleanup = null;
  if (session.holders.has("vr")) setVrPageCover(session.element, false);
  session.restoreViewportFit?.();
  restoreElementStyle(session.element, session.elementStyle);
  removeViewportProbes();
  restoreDocumentStyle(session.documentStyle);
  lastSnapshot = {
    active: false,
    allowsDocumentScroll: false,
    element: null,
    portrait: false,
    state: 0,
  };
  notifyListeners();
}

/**
 * Starts or joins an iPhone landscape fullscreen session for `element`.
 * No-ops when the environment is not a candidate.
 */
export function acquireIphoneLandscapeFullscreen(
  element: Element,
  holder: IphoneFullscreenHolder,
  mobileFallback = false,
): boolean {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (mobileFallback ? readStandaloneDisplay() : !supportsIphoneLandscapeFullscreen()) {
    return false;
  }

  if (activeSession) {
    if (activeSession.element !== element) {
      endSession(activeSession);
    } else {
      if (holder === "vr" && !activeSession.holders.has("vr")) {
        setVrPageCover(element, true);
        activeSession.restoreViewportFit = coverIphoneViewport();
      }
      activeSession.holders.add(holder);
      syncSessionLayout(activeSession);
      return true;
    }
  }

  const session: ActiveSession = {
    barsHidden: false,
    skipBars: false,
    documentStyle: captureDocumentStyle(),
    element,
    elementStyle: captureElementStyle(element),
    extents: emptyExtents(),
    extentsLandscape: null,
    holders: new Set([holder]),
    orientationCleanup: null,
    remeasureTimer: 0,
    followUpFrame: 0,
    restoreViewportFit: holder === "vr" ? coverIphoneViewport() : null,
  };
  activeSession = session;
  if (holder === "vr") setVrPageCover(element, true);
  attachSessionListeners(session);
  syncSessionLayout(session);
  return true;
}

export function releaseIphoneLandscapeFullscreen(
  element: Element,
  holder: IphoneFullscreenHolder,
): void {
  const session = activeSession;
  if (!session || session.element !== element || !session.holders.has(holder)) {
    return;
  }
  if (session.holders.size === 1) {
    endSession(session);
    return;
  }
  session.holders.delete(holder);
  if (holder === "vr") {
    setVrPageCover(session.element, false);
    session.restoreViewportFit?.();
    session.restoreViewportFit = null;
    session.skipBars = false;
    syncSessionLayout(session);
  }
}

export function isIphoneLandscapeFullscreenActive(
  element?: Element | null,
): boolean {
  if (!activeSession) {
    return false;
  }
  if (!element) {
    return true;
  }
  return (
    activeSession.element === element ||
    activeSession.element.contains(element) ||
    element.contains(activeSession.element)
  );
}

export function getIphoneLandscapeFullscreenSnapshot(): IphoneFullscreenSessionSnapshot {
  return lastSnapshot;
}

/**
 * Subscribe to session snapshot changes. Works before a session starts so
 * chrome and touch controls can react to acquire/release.
 */
export function subscribeIphoneLandscapeFullscreen(
  onChange: () => void,
): () => void {
  globalListeners.add(onChange);
  return () => {
    globalListeners.delete(onChange);
  };
}

/** @internal Test helper — tear down any leftover session. */
export function __resetIphoneLandscapeFullscreenForTests(): void {
  if (activeSession) {
    endSession(activeSession);
  }
  lastSnapshot = {
    active: false,
    allowsDocumentScroll: false,
    element: null,
    portrait: false,
    state: 0,
  };
  globalListeners.clear();
}
