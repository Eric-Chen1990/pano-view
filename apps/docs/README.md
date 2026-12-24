# Pano View Docs

This private pnpm app pre-renders the guides, API and configuration reference, and changelogs. Markdown lives under `content/en` and `content/zh-cn`. Both locales use the same slugs. Each document starts with a single level-one heading. Link to another documentation topic with `/@lang/guides/…` to resolve it in the current language.

From the workspace root with Node 26 and pnpm 10.29.2:

~~~sh
pnpm install --frozen-lockfile
pnpm docs:dev
pnpm docs:build
pnpm docs:preview
~~~

The dev and local build commands first build the three workspace packages so the reference can read their public declarations, CLI help, and JSON schemas. The static files are in `apps/docs/build/client`. The local preview serves that directory and returns HTTP 404 for unknown routes.

`pnpm docs:dev` serves Docs at `http://localhost:5174`. Run `pnpm dev` in another terminal for Playground at `https://localhost:5173`. Local Docs links to that Playground origin unless `PANO_DOCS_PLAYGROUND` is set. Local Playground links to the Docs origin unless `PANO_DOCS_ORIGIN` is set.

For an output verified against the latest registry packages, run `pnpm --filter @ericchen1990/pano-view-docs build:published`. This command installs the three exact stable versions into a new temporary directory, checks the reference and representative examples, and builds the static site. Use `PANO_DOCS_ORIGIN` for the site's canonical HTTP(S) origin and `PANO_DOCS_PLAYGROUND` to override the linked Playground origin. A published build with a canonical origin emits indexable metadata. The static host should serve deep paths from their `index.html` and use `404.html` as its error document with status 404.

Playground uses `PANO_PLAYGROUND_ORIGIN` when building its canonical URLs, sitemap, and AI references. The default is `https://www.pano-view.com`. `https://pano-view.com` and `https://pano-view-playground.vercel.app` remain compatibility redirects. Set `PANO_DOCS_ORIGIN` for the Playground build after the linked documentation address is ready. Without it, existing quickstart links and GitHub references remain available. The legacy tutorial routes stay in the output until the public migration is enabled separately.

Docs only includes Vercel Web Analytics in a published build with a canonical origin. Analytics filters events to that origin. Events record fixed actions such as example clicks and successful command copies, without including copied text.

## Maintain and verify

- Add each new topic to both locale directories. Check the [original-to-topic mapping](content/migration.json) when moving or splitting an existing section.
- Public exports and CLI help come from the package artifacts. Add behavior and version notes in `scripts/reference.mjs` and update both changelogs alongside package Changesets entries. Follow repository review and release procedures.
- `scripts/playground.mjs` maps every registered Playground example to a guide. Four quick-start examples and the introductory tour JSON come from the same source as the Playground guides. Local validation also checks the bilingual filter and sun components and the v2 guided-tour project.
- CI verifies the static output, code examples, route and anchor links, and sample searches. The generated API coverage report is available at `apps/docs/.generated/coverage.json`.
- Verify the new site's deep URLs, content types, old targets, and bilingual links before switching public entry points. To roll back a link switch, restore its prior mapping and serve the previous complete static build, including its search data and assets.
