# Accessibility matrices and tooltip typography

`PanoFilter` also accepts `colorMatrix`, a readonly row-major 4×5 RGBA matrix
(20 finite numbers, matching SVG `feColorMatrix`). The matrix is applied in
display/sRGB space after the panorama preset. `intensity` mixes each effect
with its input; `enabled={false}` disables both. Set
`colorMatrixScope="all"` to include hotspot textures; the default `"panorama"`
keeps existing behavior. Artistic presets always affect only the panorama.
HTML tooltips, iframes and other DOM chrome remain host-styled.

Hotspot `tooltipAppearance` accepts `fontFamily`, `lineHeight`, and
`letterSpacing`, in addition to `fontSize` and existing paint options.
`lineHeight` numbers are unitless; numeric `letterSpacing` values are CSS pixels.

Regression checks: `pnpm --filter @ericchen1990/pano-view test` (Node 22+).
