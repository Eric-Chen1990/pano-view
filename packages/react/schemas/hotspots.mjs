import {
  array, boolean, choice, nonblank, nonnegative, number, object,
  positive, range, ref, safeInteger, string, tagged, unit,
} from "./common.mjs";

const stringOrNumber = { anyOf: [string, number] };
const position = {
  yaw: { ...number, description: "Horizontal angle in degrees. Positive values look right." },
  pitch: { ...range(-90, 90), description: "Vertical angle in degrees. Positive values look up." },
};
const view = {
  ...position,
  fov: { ...number, exclusiveMinimum: 0, exclusiveMaximum: 180, description: "Vertical field of view in degrees." },
};
const orientation = choice("surface", "billboard");
const layout = choice("horizontal", "vertical");
const crossOrigin = choice("", "anonymous", "use-credentials");
const strings = { anyOf: [string, array(nonblank, { minItems: 1 })] };

const base = object({
  id: nonblank,
  label: string,
  visible: boolean,
  interactive: boolean,
  pointerEvents: choice("auto", "none"),
  cursor: string,
  renderOrder: number,
  timeRange: {
    ...object({
      start: nonnegative,
      end: positive,
      enter: {
        ...object({
          effect: choice("none", "fade", "scale"),
          duration: nonnegative,
        }, ["effect", "duration"]),
        description: "How the hotspot appears at the start of the range. Duration is seconds.",
      },
      exit: {
        ...object({
          effect: choice("none", "fade", "scale"),
          duration: nonnegative,
        }, ["effect", "duration"]),
        description: "How the hotspot disappears before the exclusive end. Duration is seconds.",
      },
    }, ["start", "end"]),
    description: "Show this hotspot while scene time is in [start, end). Times are seconds. Optional enter and exit transitions stay inside the range.",
  },
  action: { ...ref("Action"), description: "Legacy click fallback. Prefer events.click." },
  events: object({ click: ref("Action"), pointerenter: ref("Action"), pointerleave: ref("Action") }),
}, ["id"]);

const tooltip = object({
  tooltip: { anyOf: [string, object({ text: string, image: string, imageAlt: string })] },
  tooltipTrigger: choice("always", "hover", "click"),
  tooltipPlacement: choice("top", "bottom", "left", "right"),
  tooltipMode: orientation,
  tooltipScaleMode: choice("inherit", "fov", "fixed"),
  tooltipOffset: number,
  tooltipAppearance: object({
    background: string, color: string, border: string, borderRadius: stringOrNumber,
    shadow: string, padding: stringOrNumber, fontSize: stringOrNumber,
    fontFamily: string, lineHeight: stringOrNumber, letterSpacing: stringOrNumber,
  }),
});

const hotspotSizing = {
  anyOf: [
    { const: false },
    object({
      targetSizePx: { ...positive, description: "Target CSS pixels for the projected short side. Defaults to 44." },
      maxScale: { ...number, minimum: 1, description: "Maximum multiplicative boost. Defaults to 2." },
    }),
  ],
  description: "Cross-device floating hotspot size compensation. false disables; an object enables with optional overrides.",
};
const placement = { position: ref("Position"), width: positive, height: positive, scale: positive, rotation: number };
const imageAnchor = object({
  x: { ...unit, description: "Normalized image X. 0 is left, 1 is right. Defaults to 0.5." },
  y: { ...unit, description: "Normalized image Y. 0 is top, 1 is bottom. Defaults to 0.5." },
});
const point = object({
  ...placement,
  mode: orientation,
  distance: positive,
  scaleMode: choice("fov", "fixed"),
  referenceFov: positive,
  sizing: ref("HotspotSizing"),
  opacity: unit,
  animationScale: {
    ...positive,
    description: "Multiplier applied after cross-device size compensation. Prefer this over scale for pulse-style animation.",
  },
  anchor: {
    ...imageAnchor,
    description: "Image point kept at position. (0, 0) is top-left; omit for the geometric center.",
  },
}, ["position"]);

const imageAnimation = object({
  preset: {
    ...choice("breathe", "swing", "pulse", "shake"),
    description: "Built-in looped motion. Applied only for single-point image hotspots without corners.",
  },
  periodMs: {
    ...positive,
    description: "Full cycle including rest, in milliseconds. Defaults depend on the preset.",
  },
  intensity: {
    ...unit,
    description: "Motion strength from 0 to 1. Defaults to 0.5.",
  },
}, ["preset"]);

const mediaPlacement = {
  corners: array(ref("Position"), {
    minItems: 4, maxItems: 4,
    description: "Four clockwise vertices of a convex quadrilateral, starting at the top left.",
  }),
  chromaKey: object({ color: { ...string, pattern: "^#[0-9a-fA-F]{6}$" }, threshold: unit, smoothing: unit }, ["color"]),
};
const playback = { playing: boolean, loop: boolean, muted: boolean, volume: unit, crossOrigin };
const stroke = { stroke: string, strokeWidth: number, strokeOpacity: unit, strokeDashSize: number, strokeGapSize: number };

// Subschemas contribute fields to the hotspot. Close the combined object after the variant is selected.
function open(schema) {
  const { additionalProperties, ...fields } = schema;
  return fields;
}

const tooltipFields = ref("HotspotTooltip");
const pointFields = ref("PointPlacement");

function hotspot(type, properties, required, fieldSchemas = [tooltipFields, pointFields]) {
  return { allOf: [...fieldSchemas, open(tagged(type, { ...properties, locked: boolean, styleId: nonblank, styleDevices: ref("ContentStyleDevices") }, required))] };
}

const paint = { fill: nonblank, stroke: nonblank, strokeWidth: number };
const graphic = (kind, properties, required = []) => object({ kind, ...properties }, ["kind", ...required]);
const calloutContent = object({ title: string, text: string, image: string, imageAlt: string });
const portalClick = {
  if: {
    type: "object",
    properties: { events: { type: "object", properties: { click: true }, required: ["click"] } },
    required: ["events"],
  },
  then: {
    type: "object",
    properties: { events: { type: "object", properties: { click: ref("SceneAction") } } },
  },
  else: { type: "object", properties: { action: ref("SceneAction") }, required: ["action"] },
};

export const hotspotDefinitions = {
  Position: object(position, ["yaw", "pitch"]),
  View: object(view, ["yaw", "pitch", "fov"]),
  InitialView: object(view),
  HotspotSizing: hotspotSizing,
  PointPlacement: open(point),
  HotspotTooltip: open(tooltip),
  SceneAction: tagged("scene", { sceneId: { ...nonblank, description: "ID of an existing scene." } }, ["sceneId"]),
  LeafAction: {
    oneOf: [
      ref("SceneAction"),
      tagged("popup", { popupId: { ...nonblank, description: "ID of an existing project popup." } }, ["popupId"]),
      tagged("view", { view: ref("View"), duration: nonnegative }, ["view"]),
      tagged("custom", { actionId: nonblank, params: { type: "object" } }, ["actionId"]),
    ],
  },
  HotspotCondition: {
    oneOf: [
      tagged("sceneVisited", { sceneId: { ...nonblank, description: "ID of an existing scene." } }, ["sceneId"]),
      tagged("tourPlaying", {}, []),
    ],
  },
  BranchAction: tagged("branch", {
    when: ref("HotspotCondition"),
    then: { ...ref("LeafAction"), description: "Action used when the condition matches. Nesting another condition is not supported." },
    else: { ...ref("LeafAction"), description: "Optional action used when the condition does not match." },
  }, ["when", "then"]),
  Action: { oneOf: [ref("LeafAction"), ref("BranchAction")] },
  Graphic: {
    oneOf: [
      graphic(choice("circle", "triangle", "diamond", "star", "arrow"), paint),
      graphic({ const: "rectangle" }, { ...paint, cornerRadius: number }),
      graphic({ const: "ring" }, { ...paint, innerRadius: number }),
      graphic({ const: "svg" }, { src: nonblank }, ["src"]),
      graphic({ const: "path" }, {
        ...paint,
        path: nonblank,
        viewBox: { type: "array", prefixItems: [number, number, positive, positive], minItems: 4, maxItems: 4 },
      }, ["path", "viewBox"]),
    ],
  },
  CalloutContent: {
    ...calloutContent,
    anyOf: ["title", "text", "image"].map((field) => ({ properties: { [field]: nonblank }, required: [field] })),
  },
  Hotspot: {
    ...open(base),
    unevaluatedProperties: false,
    oneOf: [
      hotspot("image", {
        src: nonblank,
        ...mediaPlacement,
        animation: {
          ...imageAnimation,
          description: "Looped image motion. Distinct from callout reveal animation.",
        },
        hitArea: {
          ...choice("alpha", "content"),
          description:
            "Pointer hit shape. content uses the padded opaque bounding box; alpha keeps only opaque texels.",
        },
      }, ["src"]),
      hotspot("portal", {
        ...placement,
        shape: choice("rectangle", "circle", "ellipse"),
        frame: object({ color: nonblank, src: nonblank, thickness: range(0, 0.25) }),
        enterOnZoom: boolean,
        arrivalView: ref("View"),
      }, ["position"], [tooltipFields, portalClick]),
      hotspot("graphic", { graphic: ref("Graphic") }, ["graphic"]),
      hotspot("sequence", {
        src: nonblank, frameCount: safeInteger, frameDirection: layout, playing: boolean, fps: positive, loop: boolean,
      }, ["src", "frameCount"]),
      hotspot("video", {
        src: nonblank, ...mediaPlacement, poster: string, ...playback,
        playsInline: boolean, preload: choice("none", "metadata", "auto"),
        showPlaybackIcon: boolean,
      }, ["src"]),
      hotspot("audio", {
        src: { anyOf: [nonblank, array(nonblank, { minItems: 1 })] }, format: strings, ...playback,
        pauseWhenHidden: boolean, range: number, spatialAudio: boolean, soundDistance: positive,
        icon: string, playingIcon: string, marker: boolean,
      }, ["src"]),
      hotspot("text", {
        text: string, fontFamily: string, fontSize: positive, fontWeight: stringOrNumber,
        fontStyle: choice("normal", "italic"), color: string, background: string, backgroundOpacity: unit,
        padding: number, align: choice("left", "center", "right"), verticalAlign: choice("top", "middle", "bottom"),
        whiteSpace: choice("normal", "nowrap"), lineHeight: positive, borderRadius: number, stroke: string, strokeWidth: number,
      }, ["text"]),
      hotspot("iframe", {
        src: nonblank, title: string, sandbox: string, allow: string,
        referrerPolicy: choice("", "no-referrer", "no-referrer-when-downgrade", "origin", "origin-when-cross-origin",
          "same-origin", "strict-origin", "strict-origin-when-cross-origin", "unsafe-url"),
        loading: choice("eager", "lazy"), pointerPolicy: choice("hotspot", "content"), background: string,
      }, ["src"]),
      hotspot("callout", {
        content: ref("CalloutContent"), trigger: choice("click", "hover", "look", "always"),
        line: object({ color: string, angle: number, length: positive, width: positive }),
        appearance: object({
          background: string, color: string, titleBackground: string, titleColor: string, accentColor: string,
          fontFamily: string, width: positive, fontSize: positive, titleFontSize: positive,
          padding: nonnegative, borderRadius: nonnegative,
        }),
        animation: object({ lineDuration: nonnegative, contentDuration: nonnegative }),
        marker: object({ color: string }), lookAngle: number, lookDelay: number,
      }, ["content"], [pointFields]),
      hotspot("polygon", {
        vertices: array(ref("Position"), { minItems: 3 }), fill: string, fillOpacity: unit, ...stroke,
      }, ["vertices"], [tooltipFields]),
      hotspot("polyline", { vertices: array(ref("Position"), { minItems: 2 }), ...stroke }, ["vertices"], [tooltipFields]),
    ],
  },
};
