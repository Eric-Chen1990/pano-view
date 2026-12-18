import { useState, type ReactNode } from "react";
import { EditorMenu, openMenuAt, type MenuState } from "./context-menu";
import { IconEdit, IconPlus, IconTrash } from "./icons";

export function LibrarySection({
  title,
  count,
  onAdd,
  addLabel,
  onDelete,
  deleteLabel,
  children,
  empty,
}: {
  title: string;
  count?: number;
  onAdd?: () => void;
  addLabel?: string;
  onDelete?: () => void;
  deleteLabel?: string;
  children?: ReactNode;
  empty?: ReactNode;
}) {
  return (
    <div className="pne-library-section">
      <div className="pne-panel-title">
        <span className="pne-library-section-label">
          {title}
          {count !== undefined ? <span>{count}</span> : null}
        </span>
        <span className="pne-library-section-actions">
          {onAdd ? (
            <button
              type="button"
              className="pne-icon-button"
              title={addLabel}
              aria-label={addLabel}
              data-tip={addLabel}
              onClick={onAdd}
            >
              <IconPlus />
            </button>
          ) : null}
          {onDelete ? (
            <button
              type="button"
              className="pne-icon-button"
              title={deleteLabel}
              aria-label={deleteLabel}
              data-tip={deleteLabel}
              onClick={onDelete}
            >
              <IconTrash />
            </button>
          ) : null}
        </span>
      </div>
      {children}
      {empty}
    </div>
  );
}

export function LibraryRow({
  selected,
  label,
  detail,
  onSelect,
  onEdit,
  editLabel,
  onDelete,
  deleteLabel,
  leading,
}: {
  selected?: boolean;
  label: string;
  detail?: ReactNode;
  onSelect: () => void;
  onEdit?: () => void;
  editLabel?: string;
  onDelete?: () => void;
  deleteLabel?: string;
  leading?: ReactNode;
}) {
  const [menu, setMenu] = useState<MenuState>();
  const items = [
    ...(onEdit && editLabel ? [{ id: "edit", label: editLabel, onSelect: onEdit }] : []),
    ...(onDelete && deleteLabel ? [{ id: "delete", label: deleteLabel, onSelect: onDelete }] : []),
  ];
  const open = (event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }) => {
    if (!items.length) return;
    onSelect();
    setMenu(openMenuAt(event, items));
  };
  return (
    <li
      className="pne-row"
      data-selected={selected ? "true" : undefined}
      onContextMenu={open}
      onKeyDown={(event) => {
        if (event.key === "F10" && event.shiftKey && items.length) {
          const rect = event.currentTarget.getBoundingClientRect();
          onSelect();
          setMenu({ x: rect.left, y: rect.bottom, items });
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {leading}
      <button
        type="button"
        className="pne-row-select"
        aria-pressed={selected}
        title={label}
        onClick={onSelect}
      >
        <b>{label}</b>
        {detail ? <small>{detail}</small> : null}
      </button>
      <div className="pne-row-actions">
        {onEdit ? (
          <button
            type="button"
            className="pne-icon-button"
            title={editLabel}
            aria-label={editLabel}
            data-tip={editLabel}
            onClick={onEdit}
          >
            <IconEdit />
          </button>
        ) : null}
        {onDelete ? (
          <button
            type="button"
            className="pne-icon-button"
            title={deleteLabel}
            aria-label={deleteLabel}
            data-tip={deleteLabel}
            onClick={onDelete}
          >
            <IconTrash />
          </button>
        ) : null}
      </div>
      {menu ? <EditorMenu {...menu} label={label} onClose={() => setMenu(undefined)} /> : null}
    </li>
  );
}
