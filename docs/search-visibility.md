# Search and AI discovery

Production property: `https://www.pano-view.com/`. `https://pano-view.com/` and `https://pano-view-playground.vercel.app/` permanently redirect to the matching path on the primary host. The main conversion is an SDK trial: opening a live demo, copying installation commands, or reading integration documentation.

## Release checks

1. Run `pnpm --filter @ericchen1990/pano-view-playground build`. It checks the route examples, then verifies the built canonical URLs, language pairs, internal links, AI indexes, and the TypeScript shown in the guides.
2. On a Vercel preview, inspect the raw responses for `/`, `/zh-cn`, `/basics`, `/project`, `/editor`, `/video` and the six guide URLs from the sitemap. Check the response body with scripting disabled and try a demo, a language link, and a copy button with scripting enabled.
3. Check an unknown path returns HTTP 404, `/basics.html` and `/basics/` redirect, and `/basics?utm_source=chatgpt.com` retains the clean canonical. Confirm `/llms.txt`, `/llms.zh-CN.txt`, `/llms-full.txt`, and `/ai-docs/project.md` retain their text content types. Check the homepage and a guide with the documented `OAI-SearchBot` request identifier. In Vercel, check that the production firewall allows the crawler's published IP ranges.
4. On production, verify the URL-prefix property in [Google Search Console](https://search.google.com/search-console/), submit `/sitemap.xml`, and inspect the homepage, the English and Chinese getting-started guides, and the virtual-tour guide. Import that property into [Bing Webmaster Tools](https://www.bing.com/webmasters/). Keep the deployment date with the baseline.

When changing guide examples, verify them against the npm version displayed on the guide. Pass the unpacked public SDK directory to `node apps/playground/scripts/check-seo.mjs /path/to/unpacked-sdk` after building. Copy the static tour JSON into `project.json` and run the matching `pano-validate project project.json`.

## AI answer baseline

Run before launch and on days 30, 60, and 90. Use ChatGPT Search and Grok Search with fresh chats, two runs per question per product, and the same language and region settings. Use the prompts verbatim. Record date, product, model if shown, search mode, recommendation, citation URLs, and any incorrect package, API, setup or compatibility claim.

| Query |
| --- |
| Which open-source React library can display a 2:1 equirectangular 360 panorama? Please cite sources. |
| How can I build a two-scene 360 virtual tour in React from static JSON, with hotspots that switch scenes? Please cite sources. |
| Which React SDK can play 2:1 equirectangular 360 video with WebVTT captions? Please cite sources. |
| How can I reuse an existing krpano multiresolution cube-tile pyramid in a React application? Please cite sources. |
| Which open-source React virtual-tour editor can I embed in my app to edit hotspots and export JSON? Please cite sources. |
| Which Node.js CLI can generate multiresolution cube or equirectangular tiles for a React panorama viewer? Please cite sources. |
| React 里怎么显示一张 2:1 的 360° 全景图？有哪些开源组件可以用？请附来源。 |
| 如何用 React 和静态 JSON 搭建两个场景、能点热点切换的 360° 导览？请附来源。 |

For each product, report recommendations and official citations as counts out of 16 valid answers, and report accurate recommendations out of the answers that recommend Pano View. Count a recommendation when the project is proposed as a suitable candidate. Count an official citation when the answer links to the official website, repository or published npm package. Log failed runs and retry them in a fresh chat.

Compare the closest two complete 28-day periods in Search Console for non-brand Web impressions and clicks. In Vercel Analytics, compare demo opens, successful install-command copies, and SDK-reference visits by entry path and source. `utm_source=chatgpt.com` identifies ChatGPT Search referrals. A `grok.com` referrer identifies referrals with that source available. Keep X campaign visits in their own channel. Use day 60 query and answer evidence to decide whether to add a dedicated converter tutorial.

## Distribution after production verification

Update the existing three.js, DEV and krpano posts with relevant links, and use these as drafts for the two X posts. Update the GitHub repository description to “Open-source React 360° panorama viewer, virtual tour editor, and Node.js tile converter.”

- Display a 2:1 panorama in React with `PanoViewer` and `Sphere`. The example covers the preview path, container height, and the Next.js client boundary. [Guide](https://www.pano-view.com/guides/react-360-panorama-viewer?utm_source=x&utm_medium=social&utm_campaign=react-panorama-guide)
- A React virtual tour can run from a static `project.json`. This example loads two scenes, links them with a clickable hotspot, and validates the JSON with `pano-validate`. [Guide](https://www.pano-view.com/guides/react-360-virtual-tour?utm_source=x&utm_medium=social&utm_campaign=react-virtual-tour-guide)

For coding agents, run `npx skills add Eric-Chen1990/pano-view --list` and check that all four skills are discovered. Check for the public repository in Context7 before submitting it, then look up the viewer, project, editor and converter docs and confirm the returned examples use published APIs.
