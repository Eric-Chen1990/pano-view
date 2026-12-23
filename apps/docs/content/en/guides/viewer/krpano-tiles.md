# krpano-compatible tile output

Use this package when you want a React-native viewer around equirectangular
images or an existing krpano cube-tile pyramid. Copy the krpano `<cube>` `url`
and `multires` attributes into `Tile`'s `urlTemplate` and `multires`, and copy
`<preview url>` into `previewUrl`; krpano's on-disk naming is not the same as
this package's defaults, so omitting them loads the wrong tiles or preview.
Rendering, controls, hotspots, and scene transitions stay in your React
application. This package is compatible with that tile output format but is
not affiliated with krpano.
