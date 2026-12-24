# PanoSceneMenu

`PanoSceneMenu` is a scrollable thumbnail strip for switching scenes. Mount it
inside `PanoOverlay` so it stays inside the viewer (including fullscreen).
Import `@ericchen1990/pano-view/styles.css` for the default layout.

The menu is host-driven: you pass `items`, `activeId`, and `onSelect`. It does
not read `Scenes` state or scene `previewUrl`. Cube `previewUrl` values are
often 1×6 preview strips and are not suitable thumbnails — use a dedicated
thumbnail URL (for converter output, prefer something like `previews/200.webp`).

## Basic wiring

Keep one controlled scene id and share it with `Scenes`:

```tsx
import { useState } from "react";
import {
  PanoOverlay,
  PanoSceneMenu,
  PanoViewer,
  Scenes,
  type PanoSceneMenuItem,
} from "@ericchen1990/pano-view";
import "@ericchen1990/pano-view/styles.css";

const menuItems: PanoSceneMenuItem[] = [
  {
    id: "lobby",
    title: "Lobby",
    thumbnailUrl: "/panoramas/lobby/thumb.webp",
  },
  {
    id: "terrace",
    title: "Terrace",
    thumbnailUrl: "/panoramas/terrace/previews/200.webp",
  },
];

export function Tour() {
  const [activeSceneId, setActiveSceneId] = useState("lobby");

  return (
    <PanoViewer style={{ height: 560 }}>
      <Scenes
        scenes={scenes}
        activeSceneId={activeSceneId}
        onActiveSceneIdChange={setActiveSceneId}
      />
      <PanoOverlay>
        <PanoSceneMenu
          activeId={activeSceneId}
          items={menuItems}
          onSelect={setActiveSceneId}
        />
      </PanoOverlay>
    </PanoViewer>
  );
}
```

Each item needs `id` and `thumbnailUrl`. Optional `title` is shown on the
thumbnail label and as the control tooltip; when omitted, `id` is used. The
active item gets a selection ring above the thumbnail and `data-active="true"`.
Scene names sit on a dark translucent bar at the bottom of each thumbnail;
use `appearance.labelAlign` for `"center"` or `"end"` alignment.

## Align, inset, and size

`anchor` is the shared `PanoOverlayAnchor` used by the scene menu and the floor-plan map.

- `anchor.align` — `"top"` | `"bottom"` | `"left"` | `"right"` | `"top-left"` | `"top-right"` | `"bottom-left"` | `"bottom-right"` (default `"bottom"`).
  Top and bottom are horizontal strips. Left and right are vertical strips.
  A corner uses `anchor.axis`.
- `anchor.axis` — `"horizontal"` | `"vertical"`. Edges ignore it. Corners default to `"horizontal"`: a horizontal strip slides up or down, and a vertical strip slides left or right.
- `anchor.inset` — gap from the viewer edges (default `12`). A number is pixels; a
  string keeps units such as `"1rem"`; an object sets `top` / `right` /
  `bottom` / `left` independently. Safe-area insets are added.
- `width` / `height` — menu size. A number is pixels; a string is used as CSS as-is,
  including `%`, `rem`, `calc()`, `min()`, `max()`, and `clamp()`.
  On an edge, a set main-axis size is centered and a missing one stretches between the cross-axis insets. A corner pins to both edges and shrinks to content when a size is omitted.
  Short lists pack toward the corner, or stay centered on an edge.
- `dragMotion` — scroll inertia and edge bounce. Omit for both on (custom pointer
  scrolling, including desktop drag). Set `false` for native overflow scroll.
  Pass `{ inertia?: boolean; bounce?: boolean }` to toggle either flag. A short
  press still selects; a drag past a few pixels suppresses the click.

```tsx
<PanoSceneMenu
  anchor={{ align: "bottom", inset: 16 }}
  width="min(720px, 100%)"
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

For a vertical menu in a corner, use this alternative.

```tsx
<PanoSceneMenu
  anchor={{
    align: "top-left",
    axis: "vertical",
    inset: { top: 24, right: 12, bottom: 24, left: 12 },
  }}
  height="70%"
  width={160}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

If you omit `width` on a top or bottom menu, the strip stretches between the left
and right insets. If you omit `height` on a left or right menu, it stretches between
the top and bottom insets. The menu also applies a max size that subtracts
`inset` and safe-area insets, so `100%` still stays inside the viewer.

Use `style` when you need one-off positioning overrides on top of these props.

## Collapsible menu and arrows

By default the menu stays open. Set `collapsible` to show a toggle centered on
the inner side of the collapse edge. Collapsing slides the list off-screen by
its size plus that edge's inset, and leaves the expand button on the viewer edge:

```tsx
<PanoSceneMenu
  collapsible
  defaultExpanded
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

To manage expansion in the host, use the controlled form.

```tsx
<PanoSceneMenu
  collapsible
  expanded={menuOpen}
  onExpandedChange={setMenuOpen}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

Set `showArrows` to add previous/next buttons at both ends of the list. By
default the buttons stop at the first and last items. Set `loop` so arrows and
arrow keys wrap from the last item to the first (and vice versa). Arrows stay
disabled when there are fewer than two scenes. Customize their accessible names
with `previousLabel` / `nextLabel`, and the toggle with `expandLabel` /
`collapseLabel`. Defaults are `"Previous scene"`, `"Next scene"`,
`"Show scenes"`, and `"Hide scenes"`. The radiogroup label defaults to `"Scenes"`
via `label`. When collapsible, `defaultExpanded` defaults to `true`.

```tsx
<PanoSceneMenu
  showArrows
  loop
  collapsible
  anchor={{ align: "bottom" }}
  width="min(720px, 100%)"
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
  previousLabel="Previous room"
  nextLabel="Next room"
/>
```

## Appearance and CSS hooks

Pass `appearance` for common chrome tokens without writing CSS. The border sits
inside the thumbnail: `selectionColor` defaults to white for the current scene;
`focusColor` defaults to `"#7dd3fc"` for mouse hover and keyboard focus, taking
priority over selection. All three states share `selectionWidth` (default 2px).
`selectionWidth: 0` hides these borders while retaining the independent keyboard
focus outline. Scene titles default to start alignment; set `labelAlign: "center"`
or `"end"` to change that.

Set `showVisited` (default `false`) to show a dark circular check icon in the
thumbnail's top-right corner, with no visible text. `visitedLabel` (default
`"Visited"`) customizes only the accessible description. A scene is recorded when
`Scenes` / `ProjectScenes` first reports it paintable, including the initial and
current scene; clicks, preloads and failed loads do not count. Both menu types in
the same `PanoViewer` share this session history, including visits made before
turning the option on. Collapsing, hiding or remounting a menu and entering/exiting
VR retain the history. Refreshing or remounting the viewer clears it. Standalone
menus without a scene-ready source do not generate visits; `activeId` alone does
not record one.

```tsx
<PanoSceneMenu items={menuItems} activeId={activeSceneId} onSelect={setActiveSceneId} showVisited />
```

```tsx
<PanoSceneMenu
  appearance={{
    background: "rgba(8, 12, 18, 0.88)",
    itemWidth: 144,
    itemHeight: 88,
    gap: 10,
    borderRadius: 10,
    selectionColor: "#7dd3fc",
    selectionWidth: 2,
    labelBackground: "rgba(0, 0, 0, 0.6)",
    labelColor: "#ffffff",
    labelAlign: "center",
    fontSize: 12,
    fontFamily: "Inter, system-ui, sans-serif",
    controlColor: "#f8fafc",
    controlBackground: "rgba(255, 255, 255, 0.14)",
  }}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

`DEFAULT_PANO_SCENE_MENU_APPEARANCE` exports the defaults (including
`padding: "8px 10px"` and `labelAlign: "start"`). Optional `fontFamily` styles
scene titles; unset inherits the host page. For deeper styling,
use `className` / `style` against these stable classes:

- `pano-scene-menu` — root chrome
- `pano-scene-menu-body` — arrows + list row/column (owns the strip background)
- `pano-scene-menu-list` — scrollable item list
- `pano-scene-menu-item` / `pano-scene-menu-thumb` / `pano-scene-menu-label`
- `pano-scene-menu-control` / `pano-scene-menu-arrow` / `pano-scene-menu-toggle`

The root also exposes `data-placement`, `data-align`, `data-orientation`
(`horizontal` | `vertical`), `data-expanded`, and `data-collapsible`. The active
item has `data-active="true"`; a visited item has `data-visited="true"` when
`showVisited` is enabled. The badge uses `pano-scene-menu-visited`.

When `collapsible` is set, `toggle` replaces the edge-tab icon or restyles that
button. Omit `toggle` to keep the default chevron. Pass an element (`<Icon />`)
for `icon`, not a component type. When the glyph depends on the collapsed
state, pass a function of `{ collapsed }` (`collapsed` is `false` while the
menu is expanded). `className` is appended to the button. `style` overrides
background, border, color, and size. Position and `transform` belong to the
edge layout; do not set them in `style`. The default chevron uses
`currentColor`, so `style.color` recolors it without replacing the icon.

```tsx
<PanoSceneMenu
  collapsible
  toggle={{ style: { color: "#7dd3fc" } }}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```

```tsx
<PanoSceneMenu
  collapsible
  toggle={{
    className: "scene-tab",
    style: {
      background: "#0c4a6e",
      color: "#7dd3fc",
      border: "1px solid #7dd3fc",
    },
    icon: ({ collapsed }) => (collapsed ? "+" : "–"),
  }}
  items={menuItems}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
/>
```
