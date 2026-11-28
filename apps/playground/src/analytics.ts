import { track } from "@vercel/analytics";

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
    utm_source: search.get("utm_source") ?? referralSource(referrer),
    utm_campaign: search.get("utm_campaign") ?? undefined,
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
  return { ...captureEntrySource(), source_path: window.location.pathname };
}

export function trackCta(cta: string, destination: string) {
  track("pano_view_cta_clicked", { ...eventContext(), cta, destination });
}

export function trackDemoOpened(demo: string) {
  track("pano_view_demo_opened", { ...eventContext(), demo });
}

export function trackInstallCopied(packageManager: string) {
  track("pano_view_install_copied", { ...eventContext(), package_manager: packageManager });
}
