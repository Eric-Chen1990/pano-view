import { inject } from "@vercel/analytics";
import { captureEntrySource, trackCta, trackDemoOpened, trackInstallCopied } from "../analytics";
import { rememberPlaygroundLocale } from "../i18n/locale-preference";
import "../styles.css";

captureEntrySource();
inject({ framework: "vite" });

const chinese = document.documentElement.lang === "zh-CN";
rememberPlaygroundLocale(chinese ? "zh-CN" : "en");
for (const box of document.querySelectorAll("[data-guide-code]")) {
  const button = box.querySelector<HTMLButtonElement>("[data-copy-code]");
  const code = box.querySelector("code");
  if (!button || !code || !navigator.clipboard) continue;
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? "");
      button.textContent = chinese ? "已复制" : "Copied";
      if (code.dataset.language === "bash") {
        trackInstallCopied(code.textContent?.includes("@ericchen1990") ? "pnpm" : "pnpm-peer-dependencies");
      }
    } catch {
      button.textContent = chinese ? "复制失败，请手动选取代码" : "Copy failed. Select the code to copy it.";
    }
  });
}

for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-demo-link]")) {
  link.addEventListener("click", () => trackDemoOpened(link.pathname.slice(1)));
}
for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-reference-link]")) {
  link.addEventListener("click", () => trackCta("open_sdk_reference", link.href));
}
