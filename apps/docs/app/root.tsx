import { Analytics } from "@vercel/analytics/react";
import { analyticsEnabled, filterAnalytics, trackDocsLink } from "./analytics";
import type { ReactNode } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation } from "react-router";
import "./styles.css";

const initializeTheme = `try {
  const preference = localStorage.getItem("pano-docs-theme");
  if (preference === "dark" || preference === "light") document.documentElement.dataset.theme = preference;
} catch {}`;

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const chinese = pathname.split("/")[1] === "zh-cn";
  return <html lang={chinese ? "zh-CN" : "en"} suppressHydrationWarning>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <link rel="icon" href="/art/logo-72.webp" type="image/webp" />
      <script dangerouslySetInnerHTML={{ __html: initializeTheme }} />
      <Meta />
      <Links />
    </head>
    <body onClick={analyticsEnabled ? (event) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (anchor instanceof HTMLAnchorElement) trackDocsLink(anchor, pathname);
    } : undefined}>
      {analyticsEnabled && <Analytics beforeSend={filterAnalytics} />}
      {children}
      <ScrollRestoration />
      <Scripts />
    </body>
  </html>;
}

export default function Root() {
  return <Outlet />;
}
