import { useRef, useState } from "react";
import {
  POPUP_LAYOUTS, POPUP_PRESENTATIONS, isPopupMediaBlock, inheritedContentStyle,
  type PanoProjectDefinition, type ProjectPopupBlock, type ProjectPopupDefinition, type PopupAppearance,
} from "@ericchen1990/pano-view/data";
import { ContentStylePicker } from "./content-style-panel";
import { applyStyleToPopup, detachPopupKeepingAppearance } from "./content-style-document";
import { Field } from "./fields";
import { newId, popupReferences } from "./document";
import type { Translate } from "./i18n";
import { IconDown, IconTrash, IconUp } from "./icons";
import { LibraryRow, LibrarySection } from "./library-list";

export function PopupLibrary({ project, selectedId, onSelect, onEdit, onAdd, onDelete, t }: {
  project: PanoProjectDefinition; selectedId?: string;
  onSelect: (id: string) => void; onEdit: (id: string) => void;
  onAdd: () => void; onDelete: (id: string) => void; t: Translate;
}) {
  const popups = project.popups ?? [];
  return <div className="pne-popup-library">
    <LibrarySection
      title={t("Popup content")}
      count={popups.length}
      onAdd={onAdd}
      addLabel={t("New shared popup")}
    >
      <p className="pne-field-help pne-library-help">{t("Edit once to update every hotspot that uses this popup.")}</p>
      {popups.length ? (
        <ul className="pne-row-list" aria-label={t("Popup content")}>
          {popups.map((popup) => {
            const references = popupReferences(project, popup.id).length;
            const title = popup.title || t("Untitled popup");
            return (
              <LibraryRow
                key={popup.id}
                selected={selectedId === popup.id}
                label={title}
                detail={`${t("References")}: ${references}`}
                onSelect={() => onSelect(popup.id)}
                onEdit={() => onEdit(popup.id)}
                editLabel={`${t("Edit popup")}: ${title}`}
                onDelete={() => onDelete(popup.id)}
                deleteLabel={`${t("Delete popup")}: ${title}`}
              />
            );
          })}
        </ul>
      ) : (
        <p className="pne-hint">{t("Select or create a shared popup.")}</p>
      )}
    </LibrarySection>
  </div>;
}

export function PopupInspector({ popup, project, device: lockedDevice, onDevice, onChange, onBegin, onEnd, onPick, onReference, onPreview, t }: {
  popup: ProjectPopupDefinition; project: PanoProjectDefinition;
  device?: "desktop" | "tablet" | "phone";
  onDevice?: (device: "desktop" | "tablet" | "phone") => void;
  onChange: (popup: ProjectPopupDefinition) => void;
  onBegin: () => void; onEnd: () => void;
  onPick: (blockId: string, field: "src" | "poster") => void;
  onReference: (sceneId: string, hotspotId: string) => void;
  onPreview?: () => void;
  t: Translate;
}) {
  const refs = popupReferences(project, popup.id);
  const dragIndex = useRef<number | undefined>(undefined);
  const [localDevice, setDevice] = useState<"general" | "tablet" | "phone">("general");
  const device = lockedDevice === "tablet" || lockedDevice === "phone" ? lockedDevice : lockedDevice === "desktop" ? "general" : localDevice;
  const selectedAppearance = device === "general" ? popup.appearance : popup.devices?.[device];
  const changeAppearance = (patch: Partial<PopupAppearance>) => {
    const own = { ...selectedAppearance, ...patch };
    for (const key of Object.keys(own) as (keyof PopupAppearance)[]) {
      if (own[key] === undefined) delete own[key];
    }
    const next = Object.keys(own).length ? own : undefined;
    onChange(device === "general" ? { ...popup, appearance: next } : { ...popup, devices: { ...popup.devices, [device]: next } });
  };
  const effective = {
    ...inheritedContentStyle(project.contentStyles, "popup", popup.styleId, device === "general" ? "desktop" : device),
    ...popup.appearance, ...selectedAppearance,
  };
  const update = (blockId: string, field: string, value: unknown) => onChange({ ...popup,
    blocks: popup.blocks.map((block) => block.id === blockId ? { ...block, [field]: value } : block),
  });
  const move = (index: number, offset: number) => {
    onEnd();
    const blocks = [...popup.blocks];
    [blocks[index], blocks[index + offset]] = [blocks[index + offset]!, blocks[index]!];
    onChange({ ...popup, blocks });
  };
  return <div className="pne-inspector-fields">
    <div className="pne-fields">
      {onPreview ? <button type="button" onClick={onPreview}>{t("Preview popup")}</button> : null}
      <Field spec={{ name: "title", label: "Popup title" }} value={popup.title} onChange={(title) => onChange({ ...popup, title: String(title ?? "") })} onBegin={onBegin} onEnd={onEnd} t={t} />
      <p className="pne-field-help">{t("Shared content is saved in project.json. Media files are included when exporting a project package.")}</p>
      {refs.length ? <div className="pne-popup-references">
        <p>{t("Deleting this popup also removes its hotspot actions. You can undo the deletion.")}</p>
        {refs.map((ref) => <button type="button" key={`${ref.sceneId}:${ref.hotspotId}:${ref.trigger}`} onClick={() => onReference(ref.sceneId, ref.hotspotId)}>{ref.label}</button>)}
      </div> : null}
    </div>
    <ContentStylePicker styles={project.contentStyles} target="popup" styleId={popup.styleId} local={popup.appearance ?? {}}
      onApply={(style, keep) => { onEnd(); onChange(applyStyleToPopup(popup, style, keep)); }}
      onClear={() => { onEnd(); onChange(detachPopupKeepingAppearance(popup, project.contentStyles)); }} t={t} />
    <fieldset className="pne-popup-block">
      <legend>{t("Popup layout")}</legend>
      <div className="pne-fields">
        <label>{t("Player layout size")}
          <select value={device} onChange={(event) => {
            onEnd();
            const mode = event.currentTarget.value;
            if (mode === "general" || mode === "tablet" || mode === "phone") {
              setDevice(mode);
              onDevice?.(mode === "general" ? "desktop" : mode);
            }
          }}>
            <option value="general">{t("General layout")}</option>
            <option value="tablet">{t("Tablet")}</option>
            <option value="phone">{t("Phone")}</option>
          </select>
        </label>
        <label>{t("Layout template")}
          <select value={selectedAppearance?.layout ?? ""} onChange={(event) => changeAppearance({
            layout: POPUP_LAYOUTS.find((mode) => mode === event.currentTarget.value),
          })}>
            <option value="">{t(device === "general" ? "Default value" : "Inherited from General")} · {t(effective.layout ?? "stack")}</option>
            {POPUP_LAYOUTS.map((mode) => <option value={mode} key={mode}>{t(mode)}</option>)}
          </select>
        </label>
        <label>{t("Popup presentation")}
          <select value={selectedAppearance?.presentation ?? ""} onChange={(event) => changeAppearance({
            presentation: POPUP_PRESENTATIONS.find((mode) => mode === event.currentTarget.value),
          })}>
            <option value="">{t(device === "general" ? "Default value" : "Inherited from General")} · {t(effective.presentation ?? "center")}</option>
            {POPUP_PRESENTATIONS.map((mode) => <option value={mode} key={mode}>{t(mode)}</option>)}
          </select>
        </label>
        {([["width", "Width", 160, 1600, 640], ["maxHeight", "Maximum height (px)", 120, 1200, 720],
          ["padding", "Padding", 0, 64, 20], ["radius", "Corner radius (px)", 0, 64, 12],
          ["backdropOpacity", "Backdrop opacity", 0, 1, 0.65], ["backdropBlur", "Backdrop blur (px)", 0, 32, 0],
          ["openFadeMs", "Opening fade (ms)", 0, 2000, 0]] as const).map(([key, label, min, max, fallback]) => (
          <label key={key}>{t(label)}
            <input type="number" step={key === "backdropOpacity" ? 0.05 : 1} min={min} max={max}
              value={selectedAppearance?.[key] ?? ""} placeholder={String(effective[key] ?? fallback)}
              onFocus={onBegin} onBlur={onEnd}
              onChange={(event) => {
                const number = event.currentTarget.valueAsNumber;
                if (event.currentTarget.value === "") changeAppearance({ [key]: undefined });
                else if (Number.isFinite(number) && number >= min && number <= max) changeAppearance({ [key]: number });
              }} />
          </label>
        ))}
        <label>{t("Background color")}
          <select value={selectedAppearance?.background === undefined ? "" : "custom"}
            onChange={(event) => changeAppearance({ background: event.currentTarget.value ? effective.background ?? "#161b22" : undefined })}>
            <option value="">{t(device === "general" ? "Follow theme" : "Inherited from General")}</option>
            <option value="custom">{t("Custom")}</option>
          </select>
          {selectedAppearance?.background ? <input type="color" value={selectedAppearance.background}
            onFocus={onBegin} onBlur={onEnd} onChange={(event) => changeAppearance({ background: event.currentTarget.value })} /> : null}
        </label>
        <label>{t("Backdrop color")}
          <input type="color" value={selectedAppearance?.backdropColor ?? effective.backdropColor ?? "#000000"}
            onFocus={onBegin} onBlur={onEnd} onChange={(event) => changeAppearance({ backdropColor: event.currentTarget.value })} />
        </label>
        {selectedAppearance?.backdropColor ? <button type="button" onClick={() => changeAppearance({ backdropColor: undefined })}>
          {t("Reset backdrop color")}
        </button> : null}
        <label className="pne-check"><input type="checkbox" checked={popup.dismissOnBackdrop ?? true}
          onChange={(event) => onChange({ ...popup, dismissOnBackdrop: event.currentTarget.checked })} />{t("Close when clicking backdrop")}</label>
        <label className="pne-check"><input type="checkbox" checked={popup.showCloseButton !== false || popup.dismissOnBackdrop === false}
          disabled={popup.dismissOnBackdrop === false}
          onChange={(event) => onChange({ ...popup, showCloseButton: event.currentTarget.checked })} />{t("Show close button")}</label>
        <label>{t("Pause tour while open")}
          <select value={popup.pauseTour === undefined ? "" : String(popup.pauseTour)}
            onChange={(event) => onChange({ ...popup, pauseTour: event.currentTarget.value ? event.currentTarget.value === "true" : undefined })}>
            <option value="">{t("Follow project")}</option><option value="true">{t("Enable")}</option><option value="false">{t("Disable")}</option>
          </select>
        </label>
      </div>
    </fieldset>
    {popup.blocks.map((block, index) => <fieldset key={block.id} className="pne-popup-block"
      onDragOver={(event) => { if (dragIndex.current !== undefined) event.preventDefault(); }}
      onDrop={(event) => {
        event.preventDefault();
        const from = dragIndex.current;
        dragIndex.current = undefined;
        if (from === undefined || from === index) return;
        onEnd();
        const blocks = [...popup.blocks];
        const [item] = blocks.splice(from, 1);
        if (item) { blocks.splice(index, 0, item); onChange({ ...popup, blocks }); }
      }}>
      <legend className="pne-popup-block-legend">
        <span draggable onDragStart={(event) => {
          dragIndex.current = index;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", block.id);
        }} onDragEnd={() => { dragIndex.current = undefined; }}>{index + 1}. {t(block.type)}</span>
        <span className="pne-row-actions">
          <button type="button" className="pne-icon-button" aria-label={`${t("Move up")}: ${index + 1}`} disabled={index === 0} onClick={() => move(index, -1)}><IconUp /></button>
          <button type="button" className="pne-icon-button" aria-label={`${t("Move down")}: ${index + 1}`} disabled={index === popup.blocks.length - 1} onClick={() => move(index, 1)}><IconDown /></button>
          <button type="button" className="pne-icon-button" aria-label={`${t("Delete block")}: ${index + 1}`} onClick={() => { onEnd(); onChange({ ...popup, blocks: popup.blocks.filter((item) => item.id !== block.id) }); }}><IconTrash /></button>
        </span>
      </legend>
      <div className="pne-fields">
        {"text" in block ? <Field spec={{ name: "text", label: "Text", type: "textarea" }} value={block.text} onChange={(value) => update(block.id, "text", value)} onBegin={onBegin} onEnd={onEnd} t={t} /> : isPopupMediaBlock(block) ? <>
          <Field spec={{ name: "src", label: "Resource path", asset: true }} value={block.src} onChange={(value) => update(block.id, "src", value)} onBegin={onBegin} onEnd={onEnd} onPick={() => onPick(block.id, "src")} t={t} />
          {!block.src ? <p role="status">{t("Choose a resource before testing or exporting.")}</p> : null}
          {block.type === "image" ? <Field spec={{ name: "alt", label: "Image description" }} value={block.alt ?? ""} onChange={(value) => update(block.id, "alt", value)} onBegin={onBegin} onEnd={onEnd} t={t} /> : null}
          {block.type === "video" ? <Field spec={{ name: "poster", label: "Poster image", asset: true }} value={block.poster ?? ""} onChange={(value) => update(block.id, "poster", value)} onBegin={onBegin} onEnd={onEnd} onPick={() => onPick(block.id, "poster")} t={t} /> : null}
          {block.type === "audio" || block.type === "video" ? <>
            {([["autoplay", "Autoplay"], ["loop", "Loop"], ["muted", "Muted"]] as const).map(([key, label]) => (
              <label className="pne-check" key={key}><input type="checkbox" checked={block[key] ?? false}
                onChange={(event) => { onEnd(); update(block.id, key, event.currentTarget.checked); }} />{t(label)}</label>
            ))}
            <Field spec={{ name: "volume", label: "Volume", type: "number", number: { min: 0, max: 1 }, defaultValue: 1 }}
              value={block.volume} onChange={(value) => update(block.id, "volume", value ?? 1)} onBegin={onBegin} onEnd={onEnd} t={t} />
          </> : null}
        </> : block.type === "gallery" ? <>
          <label className="pne-check"><input type="checkbox" checked={block.thumbnails ?? false}
            onChange={(event) => { onEnd(); update(block.id, "thumbnails", event.currentTarget.checked); }} />{t("Show thumbnails")}</label>
          <label>{t("Slideshow interval (ms)")}
            <input type="number" min={1000} max={30000} step={100} placeholder={t("Manual")} value={block.intervalMs ?? ""}
              onFocus={onBegin} onBlur={onEnd} onChange={(event) => {
                const interval = event.currentTarget.valueAsNumber;
                if (!event.currentTarget.value) update(block.id, "intervalMs", undefined);
                else if (Number.isFinite(interval) && interval >= 1000 && interval <= 30000) update(block.id, "intervalMs", interval);
              }} />
          </label>
          {block.images.map((image, imageIndex) => (
            <fieldset key={imageIndex}>
              <legend>{t("image")} {imageIndex + 1}</legend>
              <Field spec={{ name: "src", label: "Resource path", asset: true }} value={image.src}
                onChange={(value) => update(block.id, "images", block.images.map((item, i) => i === imageIndex
                  ? { ...item, src: String(value ?? "") } : item))} onBegin={onBegin} onEnd={onEnd}
                onPick={() => onPick(block.id, "src")} t={t} />
              <Field spec={{ name: "alt", label: "Image description" }} value={image.alt}
                onChange={(value) => update(block.id, "images", block.images.map((item, i) => i === imageIndex
                  ? { ...item, alt: String(value ?? "") } : item))} onBegin={onBegin} onEnd={onEnd} t={t} />
              <button type="button" onClick={() => update(block.id, "images", block.images.filter((_, i) => i !== imageIndex))}>{t("Remove image")}</button>
            </fieldset>
          ))}
          <label>{t("Add gallery image")}
            <select value="" onChange={(event) => {
              const path = event.currentTarget.value.trim();
              update(block.id, "images", [...block.images, { src: path }]);
            }}>
              <option value="" disabled>{t("Choose a project asset")}</option>
              <option value=" ">{t("Enter a resource path")}</option>
              {project.assetLibrary?.filter((asset) => asset.kind === "image").map((asset) =>
                <option key={asset.id} value={asset.path}>{asset.name}</option>)}
            </select>
          </label>
        </> : block.type === "button" ? <>
          <Field spec={{ name: "label", label: "Button text" }} value={block.label}
            onChange={(value) => update(block.id, "label", value)} onBegin={onBegin} onEnd={onEnd} t={t} />
          <label>{t("Button action")}
            <select value={block.target.kind} onChange={(event) => update(block.id, "target", event.currentTarget.value === "scene"
              ? { kind: "scene", sceneId: project.scenes[0]?.id ?? "" } : { kind: "url", href: "" })}>
              <option value="url">{t("Open URL")}</option><option value="scene">{t("Switch scene")}</option>
            </select>
          </label>
          {block.target.kind === "url" ? <Field spec={{ name: "href", label: "URL" }} value={block.target.href}
            onChange={(value) => update(block.id, "target", { kind: "url", href: String(value ?? "") })}
            onBegin={onBegin} onEnd={onEnd} t={t} /> : (
            <label>{t("Target scene")}<select value={block.target.sceneId}
              onChange={(event) => update(block.id, "target", { kind: "scene", sceneId: event.currentTarget.value })}>
              <option value="">{t("Choose scene")}</option>
              {project.scenes.map((scene) => <option value={scene.id} key={scene.id}>{scene.title ?? scene.id}</option>)}
            </select></label>
          )}
        </> : null}
      </div>
    </fieldset>)}
    <div className="pne-fields">
      <label>{t("Add content block")}
        <select value="" onChange={(event) => {
          const type = event.currentTarget.value as ProjectPopupBlock["type"];
          if (!type) return;
          onEnd();
          const id = newId();
          const block: ProjectPopupBlock = type === "text" || type === "heading" || type === "richText"
            ? { id, type, text: "" }
            : type === "gallery" ? { id, type, images: [] }
            : type === "button" ? { id, type, label: t("button"), target: { kind: "url", href: "" } }
            : type === "separator" ? { id, type }
            : { id, type, src: "" };
          onChange({ ...popup, blocks: [...popup.blocks, block] });
        }}>
          <option value="">{t("Choose content type")}</option>
          {(["heading", "text", "richText", "image", "gallery", "video", "audio", "button", "separator"] as const).map((type) => <option key={type} value={type}>{t(type)}</option>)}
        </select>
      </label>
    </div>
  </div>;
}
