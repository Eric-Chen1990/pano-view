# PanoContextMenu

`PanoViewer` always suppresses the browser's native context menu on the
viewer (canvas, chrome, and other overlays). It also mounts a default
context menu on right-click. Default items: **Reset view** and **Enter
fullscreen** / **Exit fullscreen** (label and icon follow the current
fullscreen state), with a separator between them.

```tsx
<PanoViewer style={{ height: 560 }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

Disable the default menu (the native browser menu stays suppressed; mount
your own `PanoContextMenu` if you still want a custom menu):

```tsx
<PanoViewer contextMenu={false}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

Tune appearance while keeping the default items:

```tsx
<PanoViewer contextMenu={{ appearance: { opacity: 0.92, borderRadius: 8 } }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

## Adding items without rebuilding defaults

Use `append` or `prepend` to keep the built-in Reset / Fullscreen entries and
only add your own:

```tsx
<PanoViewer
  contextMenu={{
    append: [
      "separator",
      {
        id: "copy",
        label: "Copy yaw / pitch",
        onSelect: ({ position }) => {
          void navigator.clipboard.writeText(
            `${position.yaw.toFixed(1)}, ${position.pitch.toFixed(1)}`,
          );
        },
      },
    ],
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

## Built-in presets

When you need a custom order, reuse built-in presets by id instead of
reimplementing fullscreen enter/exit state:

- `"resetView"` — resets the view
- `"fullscreen"` — Enter / Exit fullscreen with the matching icon
- `"separator"` — a horizontal rule

```tsx
<PanoViewer
  contextMenu={{
    items: [
      "resetView",
      "separator",
      {
        id: "copy",
        label: "Copy yaw / pitch",
        onSelect: ({ position }) => {
          void navigator.clipboard.writeText(
            `${position.yaw.toFixed(1)}, ${position.pitch.toFixed(1)}`,
          );
        },
      },
      "separator",
      "fullscreen",
    ],
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

Override presentation on a preset with `{ preset: "fullscreen", label: "…" }`;
presets may also override `id`, `className`, `style`, `disabled`, and `hidden`.
For fully manual assembly outside the prop (for example a custom
`PanoContextMenu` child), call `createPanoContextMenuPresets({ reset,
toggleFullscreen, isFullscreen })` and use `.resetView` / `.fullscreen` /
`.defaults`.

Concrete items may use an `icon` React node or an `image` URL (optional
`imageAlt`). Items may also set `disabled`, `hidden`, `className`, and `style`.
`onSelect` receives `position`, `view`, `nativeEvent`, and `close()`. Separators
always come from the `"separator"` preset.

When `items` is provided, `prepend` / `append` are ignored. `children` is a
full custom render: `(props: { event, view, close }) => ReactNode`; it takes
precedence over `items` while open/close/positioning stay with the component.
`className`, `style`, `itemClassName`, and `separatorClassName` are also accepted.

Appearance fields and defaults: `background` `#161616`, `color` `#f4f4f4`,
`border` `"1px solid #2e2e2e"`, `borderRadius` `8`,
`shadow` `"0 8px 24px rgba(0,0,0,0.45)"`, `opacity` `1` (background only,
clamped to `[0.4, 1]`; labels and icons stay opaque), `fontSize` `13`,
optional `fontFamily` (inherits the host page when unset), `minWidth` `180`,
`padding` `4`, `iconSize` `16`, `itemPadding` `"6px 10px"`,
`itemHoverBackground` `#2a2a2a`, `itemDisabledColor` `#777777`,
`separatorColor` `#333333`, `separatorMargin` `"4px 6px"`. For an explicit
translucent fill without using `opacity`, you can still pass
`background: "rgba(...)"`.

For a fully custom DOM menu, set `contextMenu={false}` and render
`PanoContextMenu` as a child. Do not mount both the default menu and a child
`PanoContextMenu` at once. Avoid combining the context menu with
`controls.mouse.buttons: ["right"]` — both claim the right mouse button.
