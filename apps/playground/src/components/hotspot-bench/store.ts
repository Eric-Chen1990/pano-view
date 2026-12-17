import { message, type LocalizedMessage } from "../../i18n/locale";
import {
  normalizePanoPosition,
  validatePolygonVertices,
  type GraphicDefinition,
  type HotspotPosition,
} from "@ericchen1990/pano-view";
import { create } from "zustand";
import { DEMO_HOTSPOTS, SEQUENCE_SPRITE } from "../../constants";
import type {
  EditorHotspot,
  EditorPolygon,
  EditorPolyline,
  EditorTool,
} from "../../types";
import {
  cloneDemoHotspots,
  cloneDemoPolygons,
  cloneDemoPolylines,
  createGraphic,
  createId,
  defaultEditorTooltip,
  formatPosition,
  polygonIssueSummary,
  withoutTrailingDuplicate,
} from "../../utils";

export type HotspotPatch = Partial<
  Omit<EditorHotspot, "id" | "type" | "graphic">
> & {
  // Image-only field; omitted from the union Partial above.
  animation?: Extract<EditorHotspot, { type: "image" }>["animation"];
};
export type SequencePatch = Partial<
  Omit<Extract<EditorHotspot, { type: "sequence" }>, "id" | "type">
>;
export type VideoPatch = Partial<
  Omit<Extract<EditorHotspot, { type: "video" }>, "id" | "type">
>;
export type AudioPatch = Partial<
  Omit<Extract<EditorHotspot, { type: "audio" }>, "id" | "type">
>;
export type TextPatch = Partial<
  Omit<Extract<EditorHotspot, { type: "text" }>, "id" | "type">
>;
export type IframePatch = Partial<
  Omit<Extract<EditorHotspot, { type: "iframe" }>, "id" | "type">
>;

type HotspotBenchState = {
  tool: EditorTool;
  hotspots: EditorHotspot[];
  polygons: EditorPolygon[];
  polylines: EditorPolyline[];
  draftVertices: HotspotPosition[];
  draftPolygonFilled: boolean;
  selectedId: string | null;
  lastAction: LocalizedMessage;
};

type HotspotBenchActions = {
  setLastAction: (message: LocalizedMessage) => void;
  toggleDraftFill: () => void;
  selectPreset: (
    type: EditorHotspot["type"] | "polygon" | "polyline",
  ) => string | undefined;
  selectTool: (tool: EditorTool, message: LocalizedMessage) => void;
  selectItem: (id: string, message?: LocalizedMessage) => void;
  startPolygon: () => void;
  startPolyline: () => void;
  updateHotspot: (id: string, patch: HotspotPatch) => void;
  updateGraphic: (id: string, graphic: GraphicDefinition) => void;
  updateImageSource: (id: string, src: string) => void;
  updateSequence: (id: string, patch: SequencePatch) => void;
  updateVideo: (id: string, patch: VideoPatch) => void;
  updateAudio: (id: string, patch: AudioPatch) => void;
  updateText: (id: string, patch: TextPatch) => void;
  updateIframe: (id: string, patch: IframePatch) => void;
  updatePolygon: (
    id: string,
    patch: Partial<Omit<EditorPolygon, "id">>,
  ) => void;
  updatePolyline: (
    id: string,
    patch: Partial<Omit<EditorPolyline, "id">>,
  ) => void;
  cancelPolygonDraft: () => void;
  undoDraftVertex: () => void;
  finishPolygonDraft: () => void;
  addHotspot: (position: HotspotPosition) => void;
  deleteSelected: () => void;
  resetDemo: () => void;
};

export type HotspotBenchStore = HotspotBenchState & HotspotBenchActions;

function isPlacementTool(tool: EditorTool): boolean {
  return (
    tool === "image" ||
    tool === "graphic" ||
    tool === "sequence" ||
    tool === "video" ||
    tool === "audio" ||
    tool === "text" ||
    tool === "iframe"
  );
}

function isDrawingPolygon(tool: EditorTool): boolean {
  return tool === "polygon";
}

function isDrawingPolyline(tool: EditorTool): boolean {
  return tool === "polyline";
}

function isDrawingPath(tool: EditorTool): boolean {
  return isDrawingPolygon(tool) || isDrawingPolyline(tool);
}

export const useHotspotBenchStore = create<HotspotBenchStore>((set, get) => ({
  tool: "navigate",
  hotspots: cloneDemoHotspots(),
  polygons: cloneDemoPolygons(),
  polylines: cloneDemoPolylines(),
  draftVertices: [],
  draftPolygonFilled: true,
  selectedId: DEMO_HOTSPOTS[0]!.id,
  lastAction: "Select a tool to begin.",

  setLastAction: (lastAction) => set({ lastAction }),
  toggleDraftFill: () =>
    set((state) => ({ draftPolygonFilled: !state.draftPolygonFilled })),

  selectPreset: (type) => {
    const state = get();
    if (state.draftVertices.length) {
      set({
        lastAction:
          "Finish or cancel the current drawing before choosing a preset.",
      });
      return undefined;
    }
    let id: string;
    if (type === "polygon") {
      const preset = state.polygons[0] ?? cloneDemoPolygons()[0]!;
      id = preset.id;
      if (!state.polygons.length)
        set({ polygons: [...state.polygons, preset] });
    } else if (type === "polyline") {
      const preset = state.polylines[0] ?? cloneDemoPolylines()[0]!;
      id = preset.id;
      if (!state.polylines.length)
        set({ polylines: [...state.polylines, preset] });
    } else {
      const preset =
        state.hotspots.find((entry) => entry.type === type) ??
        cloneDemoHotspots().find((entry) => entry.type === type)!;
      id = preset.id;
      if (!state.hotspots.some((entry) => entry.id === id))
        set({ hotspots: [...state.hotspots, preset] });
    }
    set({
      selectedId: id,
      tool: "select",
      lastAction: message("{type} example selected. Existing edits are preserved.", { type }),
    });
    return id;
  },


  selectTool: (tool, lastAction) =>
    set((state) => state.draftVertices.length && state.tool !== tool
      ? { lastAction: "Finish or cancel the current drawing before choosing another tool." }
      : { tool, lastAction }),

  selectItem: (id, message) =>
    set((state) => state.draftVertices.length
      ? { lastAction: "Finish or cancel the current drawing before selecting a hotspot." }
      : { selectedId: id, tool: "select", ...(message ? { lastAction: message } : {}) }),

  startPolygon: () => {
    const { draftVertices, tool } = get();
    if (draftVertices.length && tool !== "polygon") {
      set({ lastAction: "Finish or cancel the current drawing before choosing another tool." });
      return;
    }
    set({
      selectedId: null,
      tool: "polygon",
      lastAction: draftVertices.length
        ? message("Continue polygon: {count} vertices.", { count: draftVertices.length })
        : "Click the panorama to add polygon vertices.",
    });
  },

  startPolyline: () => {
    const { draftVertices, tool } = get();
    if (draftVertices.length && tool !== "polyline") {
      set({ lastAction: "Finish or cancel the current drawing before choosing another tool." });
      return;
    }
    set({
      selectedId: null,
      tool: "polyline",
      lastAction: draftVertices.length
        ? message("Continue polyline: {count} vertices.", { count: draftVertices.length })
        : "Click the panorama to add polyline vertices.",
    });
  },

  updateHotspot: (id, patch) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id
          ? ({
              ...hotspot,
              ...patch,
              ...(patch.position
                ? { position: normalizePanoPosition(patch.position) }
                : {}),
            } as EditorHotspot)
          : hotspot,
      ),
    })),

  updateGraphic: (id, graphic) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id && hotspot.type === "graphic"
          ? { ...hotspot, graphic }
          : hotspot,
      ),
    })),

  updateImageSource: (id, src) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id && hotspot.type === "image"
          ? { ...hotspot, src }
          : hotspot,
      ),
    })),

  updateSequence: (id, patch) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id && hotspot.type === "sequence"
          ? { ...hotspot, ...patch }
          : hotspot,
      ),
    })),

  updateVideo: (id, patch) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id && hotspot.type === "video"
          ? { ...hotspot, ...patch }
          : hotspot,
      ),
    })),

  updateAudio: (id, patch) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id && hotspot.type === "audio"
          ? { ...hotspot, ...patch }
          : hotspot,
      ),
    })),

  updateText: (id, patch) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id && hotspot.type === "text"
          ? { ...hotspot, ...patch }
          : hotspot,
      ),
    })),

  updateIframe: (id, patch) =>
    set((state) => ({
      hotspots: state.hotspots.map((hotspot) =>
        hotspot.id === id && hotspot.type === "iframe"
          ? { ...hotspot, ...patch }
          : hotspot,
      ),
    })),

  updatePolygon: (id, patch) =>
    set((state) => ({
      polygons: state.polygons.map((polygon) =>
        polygon.id === id ? { ...polygon, ...patch } : polygon,
      ),
    })),

  updatePolyline: (id, patch) =>
    set((state) => ({
      polylines: state.polylines.map((polyline) =>
        polyline.id === id ? { ...polyline, ...patch } : polyline,
      ),
    })),

  cancelPolygonDraft: () =>
    set((state) => ({
      draftVertices: [],
      tool: "navigate",
      lastAction: message("{type} draft cancelled.", { type: state.tool === "polyline" ? "Polyline" : "Polygon" }),
    })),

  undoDraftVertex: () =>
    set((state) => {
      if (!isDrawingPath(state.tool) || !state.draftVertices.length) return state;
      return {
        draftVertices: state.draftVertices.slice(0, -1),
        lastAction: message("Last {type} vertex removed.", { type: state.tool }),
      };
    }),

  finishPolygonDraft: () => {
    const { tool, draftVertices, draftPolygonFilled } = get();
    if (isDrawingPolyline(tool)) {
      const vertices = withoutTrailingDuplicate(draftVertices);
      if (vertices.length < 2) {
        set({ lastAction: "A polyline needs at least two vertices." });
        return;
      }
      const polyline: EditorPolyline = {
        id: `polyline-${crypto.randomUUID().slice(0, 8)}`,
        label: "Drawn polyline",
        vertices,
        stroke: "#f5fbfc",
        strokeWidth: 2,
        strokeOpacity: 0.88,
        strokeDashSize: 0,
        strokeGapSize: 0,
        visible: true,
        pointerEvents: "auto",
        ...defaultEditorTooltip("Drawn polyline"),
      };
      set((state) => ({
        polylines: [...state.polylines, polyline],
        draftVertices: [],
        selectedId: polyline.id,
        tool: "select",
        lastAction: message("Polyline created with {count} vertices.", { count: polyline.vertices.length }),
      }));
      return;
    }
    if (!isDrawingPolygon(tool)) return;
    const vertices = withoutTrailingDuplicate(draftVertices);
    const issues = validatePolygonVertices(vertices);
    if (issues.length > 0) {
      set({
        draftVertices: vertices,
        lastAction: message("Polygon cannot be completed: {issues}", { issues: polygonIssueSummary(issues) }),
      });
      return;
    }
    const polygon: EditorPolygon = {
      id: `polygon-${crypto.randomUUID().slice(0, 8)}`,
      label: "Drawn polygon",
      vertices,
      fill: "#df6b42",
      fillOpacity: draftPolygonFilled ? 0.28 : 0,
      stroke: "#f5fbfc",
      strokeWidth: 2,
      strokeOpacity: 0.88,
      strokeDashSize: 0,
      strokeGapSize: 0,
      visible: true,
      pointerEvents: "auto",
      ...defaultEditorTooltip("Drawn polygon"),
    };
    set((state) => ({
      polygons: [...state.polygons, polygon],
      draftVertices: [],
      selectedId: polygon.id,
      tool: "select",
      lastAction: message("Polygon created with {count} vertices.", { count: vertices.length }),
    }));
  },

  addHotspot: (position) => {
    const normalizedPosition = normalizePanoPosition(position);
    const { tool, draftVertices } = get();
    if (isDrawingPath(tool)) {
      const vertices = [...draftVertices, normalizedPosition];
      if (withoutTrailingDuplicate(vertices).length === draftVertices.length) return;
      set({
        draftVertices: vertices,
        lastAction: message("{type} vertex {index} added at {position}.", { type: isDrawingPolyline(tool) ? "Polyline" : "Polygon", index: draftVertices.length + 1, position: formatPosition(normalizedPosition) }),
      });
      return;
    }
    if (tool === "image") {
      const hotspot: EditorHotspot = {
        id: createId("image"),
        type: "image",
        label: "Open image hotspot",
        position: normalizedPosition,
        width: 16,
        height: 9,
        rotation: 0,
        scale: 1,
        mode: "billboard",
        distance: 10,
        scaleMode: "fixed",
        opacity: 1,
        visible: true,
        pointerEvents: "auto",
        src: "/fixtures/hotspots/gallery-card.svg",
        ...defaultEditorTooltip("Open image hotspot"),
      };
      set((state) => ({
        hotspots: [...state.hotspots, hotspot],
        selectedId: hotspot.id,
        tool: "select",
        lastAction: message("Image placed at {position}.", { position: formatPosition(position) }),
      }));
      return;
    }
    if (tool === "graphic") {
      const hotspot: EditorHotspot = {
        id: createId("graphic"),
        type: "graphic",
        label: "Explore graphic hotspot",
        position: normalizedPosition,
        width: 9,
        height: 9,
        rotation: 0,
        scale: 1,
        mode: "billboard",
        distance: 10,
        scaleMode: "fixed",
        opacity: 1,
        visible: true,
        pointerEvents: "auto",
        graphic: createGraphic("circle"),
        ...defaultEditorTooltip("Explore graphic hotspot"),
      };
      set((state) => ({
        hotspots: [...state.hotspots, hotspot],
        selectedId: hotspot.id,
        tool: "select",
        lastAction: message("Graphic placed at {position}.", { position: formatPosition(position) }),
      }));
      return;
    }
    if (tool === "sequence") {
      const hotspot: EditorHotspot = {
        id: createId("sequence"),
        type: "sequence",
        label: "Play sequence marker",
        position: normalizedPosition,
        width: 13,
        height: 7.3,
        rotation: 0,
        scale: 1,
        mode: "billboard",
        distance: 10,
        scaleMode: "fixed",
        opacity: 1,
        visible: true,
        pointerEvents: "auto",
        src: SEQUENCE_SPRITE,
        frameCount: 4,
        frameDirection: "vertical",
        playing: true,
        fps: 12,
        loop: true,
        ...defaultEditorTooltip("Play sequence marker"),
      };
      set((state) => ({
        hotspots: [...state.hotspots, hotspot],
        selectedId: hotspot.id,
        tool: "select",
        lastAction: message("Sequence placed at {position}.", { position: formatPosition(position) }),
      }));
      return;
    }
    if (tool === "video") {
      const hotspot: EditorHotspot = {
        id: createId("video"),
        type: "video",
        label: "Play video window",
        position: normalizedPosition,
        width: 18,
        height: 10.1,
        rotation: 0,
        scale: 1,
        mode: "surface",
        distance: 10,
        scaleMode: "fov",
        opacity: 1,
        visible: true,
        pointerEvents: "auto",
        src: "/fixtures/hotspots/loop.webm",
        poster: "/fixtures/hotspots/gallery-card.svg",
        playing: false,
        loop: true,
        muted: false,
        volume: 1,
        ...defaultEditorTooltip("Play video window"),
      };
      set((state) => ({
        hotspots: [...state.hotspots, hotspot],
        selectedId: hotspot.id,
        tool: "select",
        lastAction: message("Video placed at {position}.", { position: formatPosition(position) }),
      }));
      return;
    }
    if (tool === "audio") {
      const hotspot: EditorHotspot = {
        id: createId("audio"),
        type: "audio",
        label: "Play fountain sound",
        position: normalizedPosition,
        width: 8,
        height: 8,
        rotation: 0,
        scale: 1,
        mode: "billboard",
        distance: 10,
        scaleMode: "fixed",
        opacity: 1,
        visible: true,
        pointerEvents: "auto",
        src: "/fixtures/hotspots/fountain.mp3",
        playing: false,
        loop: true,
        muted: false,
        volume: 1,
        pauseWhenHidden: true,
        range: 90,
        icon: "",
        playingIcon: "",
        marker: true,
        ...defaultEditorTooltip("Play fountain sound"),
      };
      set((state) => ({
        hotspots: [...state.hotspots, hotspot],
        selectedId: hotspot.id,
        tool: "select",
        lastAction: message("Audio placed at {position}.", { position: formatPosition(position) }),
      }));
      return;
    }
    if (tool === "text") {
      const hotspot: EditorHotspot = {
        id: createId("text"),
        type: "text",
        label: "Read courtyard caption",
        position: normalizedPosition,
        width: 16,
        height: 6,
        rotation: 0,
        scale: 1,
        mode: "billboard",
        distance: 10,
        scaleMode: "fixed",
        opacity: 1,
        visible: true,
        pointerEvents: "auto",
        text: "Courtyard overlook",
        fontFamily: "system-ui, sans-serif",
        fontSize: 96,
        fontWeight: 600,
        fontStyle: "normal",
        color: "#f8fafc",
        background: "#111827",
        backgroundOpacity: 0.72,
        align: "center",
        verticalAlign: "middle",
        whiteSpace: "normal",
        ...defaultEditorTooltip("Read courtyard caption"),
      };
      set((state) => ({
        hotspots: [...state.hotspots, hotspot],
        selectedId: hotspot.id,
        tool: "select",
        lastAction: message("Text placed at {position}.", { position: formatPosition(position) }),
      }));
      return;
    }
    if (tool === "iframe") {
      const hotspot: EditorHotspot = {
        id: createId("iframe"),
        type: "iframe",
        label: "Open visitor guide",
        position: normalizedPosition,
        width: 18,
        height: 12,
        rotation: 0,
        scale: 1,
        mode: "billboard",
        distance: 10,
        scaleMode: "fixed",
        opacity: 1,
        visible: true,
        pointerEvents: "auto",
        src: "/fixtures/hotspots/embed.html",
        title: "Visitor guide",
        sandbox: "allow-scripts allow-popups allow-forms",
        pointerPolicy: "hotspot",
        ...defaultEditorTooltip("Open visitor guide"),
      };
      set((state) => ({
        hotspots: [...state.hotspots, hotspot],
        selectedId: hotspot.id,
        tool: "select",
        lastAction: message("Iframe placed at {position}.", { position: formatPosition(position) }),
      }));
    }
  },

  deleteSelected: () => {
    const { selectedId, hotspots, polygons, polylines } = get();
    const selected =
      hotspots.find((hotspot) => hotspot.id === selectedId) ?? null;
    if (selected) {
      set({
        hotspots: hotspots.filter((hotspot) => hotspot.id !== selected.id),
        selectedId: null,
        lastAction: message("{initial}{rest} removed.", { initial: selected.type[0]!.toUpperCase(), rest: selected.type.slice(1) }),
      });
      return;
    }
    const selectedPolygon =
      polygons.find((polygon) => polygon.id === selectedId) ?? null;
    if (selectedPolygon) {
      set({
        polygons: polygons.filter(
          (polygon) => polygon.id !== selectedPolygon.id,
        ),
        selectedId: null,
        lastAction: "Polygon removed.",
      });
      return;
    }
    const selectedPolyline =
      polylines.find((polyline) => polyline.id === selectedId) ?? null;
    if (selectedPolyline) {
      set({
        polylines: polylines.filter(
          (polyline) => polyline.id !== selectedPolyline.id,
        ),
        selectedId: null,
        lastAction: "Polyline removed.",
      });
    }
  },

  resetDemo: () => {
    const next = cloneDemoHotspots();
    set({
      hotspots: next,
      polygons: cloneDemoPolygons(),
      polylines: cloneDemoPolylines(),
      draftVertices: [],
      selectedId: next[0]!.id,
      tool: "navigate",
      lastAction: "Demo hotspots restored.",
    });
  },
}));

export const selectPlacementTool = (state: HotspotBenchStore): boolean =>
  isPlacementTool(state.tool);

export const selectDrawingPolygon = (state: HotspotBenchStore): boolean =>
  isDrawingPolygon(state.tool);

export const selectDrawingPolyline = (state: HotspotBenchStore): boolean =>
  isDrawingPolyline(state.tool);

export const selectDrawingPath = (state: HotspotBenchStore): boolean =>
  isDrawingPath(state.tool);

export const selectSelected = (
  state: HotspotBenchStore,
): EditorHotspot | null =>
  state.hotspots.find((hotspot) => hotspot.id === state.selectedId) ?? null;

export const selectSelectedPolygon = (
  state: HotspotBenchStore,
): EditorPolygon | null =>
  state.polygons.find((polygon) => polygon.id === state.selectedId) ?? null;

export const selectSelectedPolyline = (
  state: HotspotBenchStore,
): EditorPolyline | null =>
  state.polylines.find((polyline) => polyline.id === state.selectedId) ?? null;

export const selectHotspotCount = (state: HotspotBenchStore): number =>
  state.hotspots.length + state.polygons.length + state.polylines.length;
