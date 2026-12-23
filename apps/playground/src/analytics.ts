import { track, type BeforeSend } from "@vercel/analytics";
import { SITE_URL } from "./page-meta";

const sources = new Set(["github", "chatgpt", "x", "docs", "playground"]);
const campaigns = new Set([
  "repository", "package-readme", "krpano-migration", "react-360-video",
  "react-panorama-guide", "react-virtual-tour-guide",
]);

export const filterAnalytics: BeforeSend = (event) => {
  const url = new URL(event.url, window.location.origin);
  if (window.location.origin !== SITE_URL || url.origin !== SITE_URL) return null;
  return { ...event, url: url.origin + url.pathname };
};

type EntrySource = {
  entry_path: string;
  utm_source?: string;
  utm_campaign?: string;
};

const entryKey = "pano-view.playground.entry";
let entry: EntrySource | undefined;

function referralSource(referrer: URL | undefined): string | undefined {
  switch (referrer?.hostname) {
    case "chatgpt.com":
    case "grok.com":
      return referrer.hostname;
    default:
      return undefined;
  }
}

export function captureEntrySource(): EntrySource {
  if (entry) return entry;

  const search = new URLSearchParams(window.location.search);
  const referrer = document.referrer ? new URL(document.referrer) : undefined;
  entry = {
    entry_path: window.location.pathname,
    utm_source: sources.has(search.get("utm_source") ?? "") ? search.get("utm_source")! : referralSource(referrer),
    utm_campaign: campaigns.has(search.get("utm_campaign") ?? "") ? search.get("utm_campaign")! : undefined,
  };

  try {
    const previousEntry = sessionStorage.getItem(entryKey);
    if (previousEntry && referrer?.origin === window.location.origin && !entry.utm_source) {
      entry = JSON.parse(previousEntry) as EntrySource;
    } else {
      sessionStorage.setItem(entryKey, JSON.stringify(entry));
    }
  } catch {
    // Storage may be unavailable. Keep the current page data in memory.
  }

  return entry;
}

function eventContext() {
  return { ...captureEntrySource(), site: "playground", language: document.documentElement.lang, source_path: window.location.pathname };
}

export function trackCta(cta: string, destination: string) {
  const url = new URL(destination, window.location.origin);
  track("pano_view_cta_clicked", { ...eventContext(), cta, destination: url.origin === window.location.origin
    ? url.pathname + url.hash : url.origin + url.pathname });
}

export function trackDemoOpened(demo: string, topic?: string) {
  track("pano_view_demo_opened", { ...eventContext(), demo, topic });
}

export function trackInstallCopied(packageManager: string) {
  track("pano_view_install_copied", { ...eventContext(), package_manager: packageManager });
}

export function trackExampleCopied(format: string) {
  track("pano_view_example_copied", { ...eventContext(), format });
}
