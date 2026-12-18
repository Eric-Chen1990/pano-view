import {
  assertEquirectCoverage,
  isFullEquirectCoverage,
  type EquirectCoverage,
} from "./equirect-coverage";

/** The portable rendering contract shared by the converter and browser viewer. */
export type ViewerCubeFace = "f" | "r" | "b" | "l" | "u" | "d";
export type { EquirectCoverage };
export type CubemapViewerConfig = {
  type: "tile";
  multires: { tileSize: number; levels: number[] };
  urlTemplate: string;
  previewUrl: string;
  previewFaceOrder: ViewerCubeFace[];
};
export type SphereViewerConfig = {
  type: "sphereTile";
  multires: { tileSize: number; levels: { width: number; height: number }[] };
  urlTemplate: string;
  previewUrl: string;
  indexBase: 0 | 1;
  /** Present only for a cropped equirectangular image. Full spheres omit it. */
  coverage?: EquirectCoverage;
};
/**
 * On-disk form for a cropped sphere. Older viewers reject this type instead of
 * stretching the crop across the whole sphere.
 */
export type PartialSphereViewerDocument = {
  type: "partialSphereTile";
  multires: SphereViewerConfig["multires"];
  urlTemplate: string;
  previewUrl: string;
  indexBase: 0 | 1;
  coverage: EquirectCoverage;
};
export type ViewerConfig = CubemapViewerConfig | SphereViewerConfig;
export type ViewerDocument = (ViewerConfig | PartialSphereViewerDocument) & { schemaVersion: 1 };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(`${field}: expected a nonempty string`);
  return value;
}

function positive(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0)
    throw new Error(`${field}: expected a positive safe integer`);
  return value;
}

function parseCoverage(value: unknown): EquirectCoverage {
  if (!isRecord(value)) throw new Error("coverage: expected an object");
  const coverage = {
    fullWidth: positive(value.fullWidth, "coverage.fullWidth"),
    fullHeight: positive(value.fullHeight, "coverage.fullHeight"),
    width: positive(value.width, "coverage.width"),
    height: positive(value.height, "coverage.height"),
    x: nonnegative(value.x, "coverage.x"),
    y: nonnegative(value.y, "coverage.y"),
  };
  return assertEquirectCoverage(coverage);
}

function nonnegative(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error(`${field}: expected a nonnegative safe integer`);
  return value;
}

function sphereLevels(
  input: unknown[],
  coverage: EquirectCoverage | undefined,
): { width: number; height: number }[] {
  const levels = input.map((level: unknown, i) => {
    if (!isRecord(level))
      throw new Error(`multires.levels[${i}]: expected dimensions`);
    const width = positive(level.width, `multires.levels[${i}].width`);
    const height = positive(level.height, `multires.levels[${i}].height`);
    if (!coverage && Math.abs(width - 2 * height) > 2)
      throw new Error(`multires.levels[${i}]: expected a full 2:1 panorama`);
    if (coverage && Math.abs(width * coverage.height - height * coverage.width) > 2 * Math.max(coverage.width, coverage.height))
      throw new Error(`multires.levels[${i}]: expected the cropped panorama aspect`);
    return { width, height };
  });
  if (
    levels.some(
      (level, i) =>
        i > 0 &&
        (level.width <= levels[i - 1]!.width ||
          level.height <= levels[i - 1]!.height)
    )
  )
    throw new Error("multires.levels: dimensions must increase");
  return levels;
}

/** Persist a cropped sphere under the type older parsers reject. */
export function viewerDocument(config: ViewerConfig): ViewerDocument {
  if (config.type === "sphereTile" && config.coverage && !isFullEquirectCoverage(config.coverage)) {
    return {
      schemaVersion: 1,
      type: "partialSphereTile",
      multires: config.multires,
      urlTemplate: config.urlTemplate,
      previewUrl: config.previewUrl,
      indexBase: config.indexBase,
      coverage: config.coverage,
    };
  }
  if (config.type === "sphereTile") {
    return {
      schemaVersion: 1,
      type: "sphereTile",
      multires: config.multires,
      urlTemplate: config.urlTemplate,
      previewUrl: config.previewUrl,
      indexBase: config.indexBase,
    };
  }
  return { schemaVersion: 1, ...config };
}

export function validateViewerConfig(value: unknown): ViewerConfig {
  if (!isRecord(value)) throw new Error("viewerConfig: expected an object");
  if (value.type !== "tile" && value.type !== "sphereTile" && value.type !== "partialSphereTile")
    throw new Error("type: expected tile, sphereTile, or partialSphereTile");
  if (!isRecord(value.multires))
    throw new Error("multires: expected an object");
  const tileSize = positive(value.multires.tileSize, "multires.tileSize");
  if (tileSize > 8192) throw new Error("multires.tileSize: maximum is 8192");
  const input = value.multires.levels;
  if (!Array.isArray(input) || input.length === 0 || input.length > 64)
    throw new Error("multires.levels: expected 1 to 64 levels");
  const urlTemplate = requiredString(value.urlTemplate, "urlTemplate");
  const previewUrl = requiredString(value.previewUrl, "previewUrl");
  if (/%/.test(urlTemplate.replace(/%s|%l|%0*[hxucvywr]/g, "")))
    throw new Error("urlTemplate: unsupported placeholder");
  if (value.type === "tile") {
    const levels = input.map((level, i) =>
      positive(level, `multires.levels[${i}]`)
    );
    if (levels.some((level, i) => i > 0 && level <= levels[i - 1]!))
      throw new Error("multires.levels: face sizes must increase");
    const order = value.previewFaceOrder;
    if (
      !Array.isArray(order) ||
      order.length !== 6 ||
      !["f", "r", "b", "l", "u", "d"].every((face) => order.includes(face))
    )
      throw new Error("previewFaceOrder: expected six unique cube faces");
    return {
      type: "tile",
      multires: { tileSize, levels },
      urlTemplate,
      previewUrl,
      previewFaceOrder: [...order] as ViewerCubeFace[],
    };
  }
  if (urlTemplate.includes("%s"))
    throw new Error("urlTemplate: sphere has no cube face");
  if (value.indexBase !== 0 && value.indexBase !== 1)
    throw new Error("indexBase: expected 0 or 1");
  if (value.type === "sphereTile" && value.coverage !== undefined)
    throw new Error("coverage: cropped panoramas use type partialSphereTile");
  const coverage = value.type === "partialSphereTile" ? parseCoverage(value.coverage) : undefined;
  if (value.type === "partialSphereTile" && (!coverage || isFullEquirectCoverage(coverage)))
    throw new Error("coverage: partialSphereTile requires a cropped panorama");
  const levels = sphereLevels(input, coverage);
  return {
    type: "sphereTile",
    multires: { tileSize, levels },
    urlTemplate,
    previewUrl,
    indexBase: value.indexBase,
    ...(coverage ? { coverage } : {}),
  };
}
