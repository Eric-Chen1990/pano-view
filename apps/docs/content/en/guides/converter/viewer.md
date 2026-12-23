# pano-view

[@ericchen1990/pano-view](../react/README.md) is the other package in this
repository. It is the React viewer for the `viewerConfig` returned by
[`convertImage`](#nodejs). Cubemap output maps to `Tile` (`type: "tile"`);
equirectangular output maps to `SphereTile` (`type: "sphereTile"`). Pass that
config, plus your application's `id` and `baseUrl`, to `Scenes`. See
[Frontend integration](#frontend-integration).

Prefer the default `cubemap` projection for new pano-view assets. Use
`equirectangular` when retaining an equirectangular tile format is required;
the viewer's current spherical renderer may still show visible pole artifacts.
