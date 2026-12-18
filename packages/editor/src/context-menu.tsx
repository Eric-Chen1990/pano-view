import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorOverlay } from "./field-help";

export type MenuItem = {
  id: string;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
};

export type MenuState = {
  x: number;
  y: number;
  items: MenuItem[];
};

/** Floating action menu inside the editor overlay, including API fullscreen. */
export function EditorMenu({
  x,
  y,
  items,
  onClose,
  label,
}: MenuState & {
  onClose: () => void;
  label: string;
}) {
  const container = useEditorOverlay();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!container || !menuRef.current) return;
    const place = () => {
      if (!menuRef.current) return;
      const host = container.getBoundingClientRect();
      const viewport = document.documentElement;
      const left = Math.max(0, host.left) + 8;
      const right = Math.min(viewport.clientWidth, host.right) - 8;
      const top = Math.max(0, host.top) + 8;
      const bottom = Math.min(viewport.clientHeight, host.bottom) - 8;
      const width = menuRef.current.offsetWidth;
      const height = menuRef.current.offsetHeight;
      setPosition({
        left: Math.max(left, Math.min(x, right - width)) - host.left,
        top: Math.max(top, Math.min(y, bottom - height)) - host.top,
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(container);
    observer.observe(menuRef.current);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [container, items, x, y]);
  useEffect(() => {
    const first = menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus();
    const key = (event: KeyboardEvent) => {
      const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        const next = event.key === "ArrowDown"
          ? (index + 1) % Math.max(buttons.length, 1)
          : (index - 1 + buttons.length) % Math.max(buttons.length, 1);
        buttons[next]?.focus();
        return;
      }
      if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        event.stopPropagation();
        (event.key === "Home" ? buttons[0] : buttons[buttons.length - 1])?.focus();
      }
    };
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [onClose]);
  if (!container) return null;
  return createPortal(
    <div
      ref={menuRef}
      className="pne-context-menu"
      role="menu"
      aria-label={label}
      style={position}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          onClick={() => {
            if (item.disabled) return;
            item.onSelect();
            onClose();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>,
    container,
  );
}

export function openMenuAt(
  event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void },
  items: MenuItem[],
): MenuState {
  event.preventDefault();
  event.stopPropagation();
  return { x: event.clientX, y: event.clientY, items };
}
