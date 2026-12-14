export const VR_PANEL_BUTTON_FILL = "#243240";
export const VR_PANEL_BUTTON_PRESSED_FILL = "#315063";
export const VR_PANEL_BUTTON_SELECTED_FILL = "rgba(125, 211, 252, 0.27)";
export const VR_PANEL_BUTTON_FOCUS = "#7dd3fc";
export const VR_PANEL_BUTTON_LABEL = "#ffffff";
export const VR_PANEL_BUTTON_DISABLED_LABEL = "#8c9cab";

/** Fill stays on the idle, pressed or selected color while focus is a separate stroke. */
export function vrPanelButtonAppearance(options: {
  pressed?: boolean;
  selected?: boolean;
  disabled?: boolean;
  focused: boolean;
  label?: string;
}) {
  return {
    fill: options.pressed
      ? VR_PANEL_BUTTON_PRESSED_FILL
      : options.selected
        ? VR_PANEL_BUTTON_SELECTED_FILL
        : VR_PANEL_BUTTON_FILL,
    label: options.disabled
      ? VR_PANEL_BUTTON_DISABLED_LABEL
      : options.label ?? VR_PANEL_BUTTON_LABEL,
    stroke: options.focused && !options.disabled ? VR_PANEL_BUTTON_FOCUS : null,
  };
}
