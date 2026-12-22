# Next.js and SSR

The component entry is marked as a client module; render it within a Client
Component boundary. Use `@ericchen1990/pano-view/data` for server-side
configuration loading. The browser loads panorama assets. The viewer itself
needs no API key; asset servers still need appropriate access and CORS settings.

Import the stylesheet once from a Client Component or a global CSS file:

```ts
import "@ericchen1990/pano-view/styles.css";
```

See [Stylesheet (HTML chrome)](#stylesheet-html-chrome).
