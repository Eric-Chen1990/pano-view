# Classroom annotations

Mount `<PanoAnnotations />` inside `<PanoOverlay>` and import the package's `styles.css`. The viewer-local toolbar supports text, arrows, rectangles, circles, and freehand strokes. Click a stroke to edit its color, width, or transparency. Right-click a mark to open the delete confirmation, or right-click empty space to resume browsing. Browse mode resumes camera controls while keeping marks attached to the panorama. Each scene's marks and history last until the component unmounts. Use one instance per viewer.

Choose Text, then click or tap the panorama to open a transparent multiline input. Press Enter to save, Shift+Enter for a new line, or Escape to cancel. Select the text, then click inside the box again or press Enter to edit the text. Use the toolbar to adjust size, color, and transparency. Drag inside the selected box or use the arrow keys to move it. Drawing tools share the color for new marks and start with red unless `defaultStroke.color` is set. The input grows as you type. Drag the right edge or press Shift+Left or Shift+Right to adjust the width and wrap the text. In Browse, text follows its scene position at a fixed screen size and the editing outline is hidden.

```tsx
<PanoOverlay>
  <PanoAnnotations
    anchor={{ align: "bottom-left", inset: { left: 16, bottom: 56 } }}
    appearance={{ theme: "light", accent: "#096777" }}
    defaultCollapsed
    defaultStroke={{ color: "#40c8ff", width: 6, opacity: 0.85 }}
  />
</PanoOverlay>
```

- `anchor` defaults to `top-left` with an 8 px inset on each side. It accepts the four corner and four centered edge alignments, with one inset in CSS pixels or separate values per side. The toolbar stays within the visible part of the viewer. Changing the anchor or insets resets its position after a manual move.
- `appearance.theme` defaults to `dark`. Use `light` for a white panel. `background`, `color`, and `accent` override the panel background, foreground, and interactive accent.
- `defaultCollapsed` and `defaultStroke` are read on mount. By default the toolbar is expanded and new marks use `#ff453a` at 4 px with opacity `1`. Set a `#RRGGBB` color, a width from 1 to 16 px, or an opacity from `0.05` to `1` in steps of `0.05`.

Pass `annotations` and `onAnnotationsChange` to share committed scene snapshots with other viewers. Store one snapshot per scene in the host and use a React key for each scene’s editor history. Render the same snapshot with `toolbarVisible={false}` for participants. Hosts can use their own toggle with `toolbarVisible`, and give that button `data-pano-annotation-toggle` so closing the toolbar cancels a text draft.
