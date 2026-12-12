const slider = (label: string, initial = 0.5) => ({ label, initial, min: 0, max: 1, step: 0.01 });
const levels = (label: string, initial: number, min = 2, max = 12) => ({ label, initial, min, max, step: 1 });

export const FILTER_CATEGORIES = [
  { id: "tone", label: "Classic tones", presets: ["grayscale", "sepia", "vintage", "cool", "warm"] },
  { id: "drawing", label: "Drawing", presets: ["pencil", "coloredPencil", "crayon", "crosshatch"] },
  { id: "painting", label: "Painting", presets: ["watercolor", "oilPainting", "inkWash", "pointillism"] },
  { id: "print", label: "Printmaking", presets: ["woodcut", "halftone", "cyanotype"] },
  { id: "effects", label: "Creative effects", presets: ["cartoon", "paperCut", "neon"] },
] as const;

export const FILTER_LABELS = {
  none: "None", grayscale: "Grayscale", sepia: "Sepia", vintage: "Vintage", cool: "Cool", warm: "Warm",
  pencil: "Pencil", coloredPencil: "Colored pencil", crayon: "Crayon", crosshatch: "Crosshatch",
  watercolor: "Watercolor", oilPainting: "Oil painting", inkWash: "Ink wash", pointillism: "Pointillism",
  woodcut: "Woodcut", halftone: "Comic halftone", cyanotype: "Cyanotype",
  cartoon: "Cartoon", paperCut: "Paper cut", neon: "Neon",
} satisfies Record<"none" | (typeof FILTER_CATEGORIES)[number]["presets"][number], string>;

// The property order is the uniform layout. Keep it in sync with the two shader implementations.
const STYLE_PARAMETERS = {
  vintage: { grain: slider("Film grain") },
  pencil: { lineStrength: slider("Line strength"), paperGrain: slider("Paper grain") },
  coloredPencil: { lineStrength: slider("Line strength"), paperGrain: slider("Paper grain") },
  crayon: { strokeTexture: slider("Stroke texture"), colorLevels: levels("Color levels", 5) },
  crosshatch: { hatchDensity: slider("Hatch density"), lineStrength: slider("Line strength") },
  watercolor: { colorBlocks: slider("Color blocks"), paperGrain: slider("Paper grain") },
  cartoon: { colorLevels: levels("Color levels", 3), outlineStrength: slider("Outline strength") },
  oilPainting: { brushSize: slider("Brush size"), thickness: slider("Paint thickness"), canvasTexture: slider("Canvas texture") },
  inkWash: { inkDensity: slider("Ink density"), bleed: slider("Ink spread"), whiteSpace: slider("White space") },
  pointillism: { dotSize: slider("Dot size"), dotDensity: slider("Dot density") },
  woodcut: { threshold: slider("Black and white threshold"), hatchDensity: slider("Hatch density") },
  halftone: { dotSize: slider("Dot size"), outlineStrength: slider("Outline strength") },
  cyanotype: { blueDepth: slider("Blue depth"), paperGrain: slider("Paper grain") },
  paperCut: { colorLevels: levels("Color levels", 5), shadowStrength: slider("Shadow strength") },
  neon: { glowStrength: slider("Glow strength"), outlineWidth: slider("Outline width"), hue: slider("Hue") },
};

type KeysOfUnion<T> = T extends unknown ? keyof T : never;
type StyleKey = KeysOfUnion<(typeof STYLE_PARAMETERS)[keyof typeof STYLE_PARAMETERS]>;
export type PanoFilterStyleParams = Readonly<Partial<Record<StyleKey, number>>>;

type StyleParameter = ReturnType<typeof slider> & { key: StyleKey };
const parametersByPreset = new Map<string, readonly StyleParameter[]>(
  Object.entries(STYLE_PARAMETERS).map(([preset, parameters]) => [
    preset, Object.entries(parameters).map(([key, spec]) => ({ key: key as StyleKey, ...spec })),
  ]),
);

export function getFilterStyleParameters(preset: keyof typeof FILTER_LABELS): readonly StyleParameter[] {
  return parametersByPreset.get(preset) ?? [];
}

export function resolveFilterStyleValues(preset: keyof typeof FILTER_LABELS, params?: PanoFilterStyleParams) {
  const values: [number, number, number] = [0, 0, 0];
  getFilterStyleParameters(preset).forEach(({ key, min, max, step, initial }, index) => {
    const candidate = params?.[key];
    const value = typeof candidate === "number" && Number.isFinite(candidate)
      ? Math.min(max, Math.max(min, candidate)) : initial;
    values[index] = step === 1 ? Math.round(value) : value;
  });
  return values;
}
