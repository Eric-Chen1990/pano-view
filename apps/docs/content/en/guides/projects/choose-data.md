# Data sources and choosing an approach

The viewer accepts configuration objects or loads JSON over HTTP. Choose where your application stores and serves that configuration:

- **Static JSON + CDN:** serve `project.json` and scene `viewer.json` files from static hosting. Loading configuration requires no database queries; storage, requests and traffic still have costs. Updates require publishing files and managing caches.
- **Database + backend API:** your backend queries and authorizes the data, then supplies configuration objects or a JSON API response. The viewer does not connect to the database. This suits editing, private content and per-user configuration; backend availability, query costs and cache management belong to your application.

**Prefer JSON + CDN for public, published tours; prefer database + API for editing previews, private content and personalization.** If you need both, keep the database as the editing source and generate a JSON snapshot on publication. Neither path automatically subscribes to configuration changes: the host must reload data and update the viewer in an already-open page.

See [Data sources and choosing an approach](./packages/react/README.md#data-sources-and-choosing-an-approach) for the comparison and database example, and [Caching and publishing updates](./packages/react/README.md#caching-and-publishing-updates) for versioned URLs, cache headers and CDN invalidation.
