# IframeHotspot

`IframeHotspot` places an embedded document with `@react-three/drei` `Html`
`transform`, so it follows the same hotspot mode, rotation, and zoom scaling
as a texture plane. The iframe is a DOM overlay and is not occluded by the
panorama shell. There is no `srcdoc` prop.

```tsx
import { IframeHotspot } from "@ericchen1990/pano-view";

<IframeHotspot
  id="guide"
  ariaLabel="Open visitor guide"
  position={{ yaw: -62, pitch: 4 }}
  width={18}
  height={12}
  mode="billboard"
  src="/hotspots/embed.html"
  pointerPolicy="hotspot"
/>;
```

`pointerPolicy="hotspot"` (default) sets the iframe to `pointer-events: none`
so clicks and drags hit the WebGL plane. `"content"` makes the page
interactive and blocks dragging through the iframe. A hotspot
`pointerEvents="none"` also forces the iframe overlay not to capture pointer
events. `sandbox` defaults to
`allow-scripts allow-popups allow-forms` without `allow-same-origin`.
`referrerPolicy` defaults to `strict-origin-when-cross-origin`. Also accepted:
`title` (falls back to `ariaLabel`), `allow`, `loading` (`"eager"` | `"lazy"`),
`background`, and `onLoad` / `onError`. Omitted size defaults to `18×12`. Prefer
a same-origin document; many third-party sites send `X-Frame-Options` and will
not load.
