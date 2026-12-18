/** Placement of a cropped equirectangular image on a full 360×180 sphere. */
export type EquirectCoverage = {
  /** Width of the full sphere, in source pixels. */
  fullWidth: number;
  /** Height of the full sphere, in source pixels. Always half of `fullWidth` within tolerance. */
  fullHeight: number;
  /** Width of the stored image. */
  width: number;
  /** Height of the stored image. */
  height: number;
  /** Left edge of the stored image on the full sphere. */
  x: number;
  /** Top edge of the stored image on the full sphere. */
  y: number;
};

export type PanoramaCalibration = {
  /** Viewer yaw that faces true north. */
  northYaw?: number;
  levelCorrection?: { pitch?: number; roll?: number };
  /** Image-relative initial view. Horizontal FOV is kept separate. */
  initialView?: { yaw?: number; pitch?: number };
  /** Initial horizontal field of view in degrees. Convert with the viewport aspect. */
  initialHorizontalFov?: number;
};

export type GPanoMetadata = {
  projectionType: "equirectangular";
  coverage?: EquirectCoverage;
  poseHeading?: number;
  posePitch?: number;
  poseRoll?: number;
  initialHeading?: number;
  initialPitch?: number;
  initialHorizontalFov?: number;
  usePanoramaViewer: boolean;
};

const GPANO_FIELDS = [
  "UsePanoramaViewer",
  "ProjectionType",
  "PoseHeadingDegrees",
  "PosePitchDegrees",
  "PoseRollDegrees",
  "InitialViewHeadingDegrees",
  "InitialViewPitchDegrees",
  "InitialHorizontalFOVDegrees",
  "CroppedAreaImageWidthPixels",
  "CroppedAreaImageHeightPixels",
  "FullPanoWidthPixels",
  "FullPanoHeightPixels",
  "CroppedAreaLeftPixels",
  "CroppedAreaTopPixels",
] as const;

type GPanoField = (typeof GPANO_FIELDS)[number];

export function isFullEquirectCoverage(coverage: EquirectCoverage): boolean {
  return coverage.x === 0 && coverage.y === 0 &&
    coverage.width === coverage.fullWidth && coverage.height === coverage.fullHeight;
}

export function equirectCoverageError(coverage: EquirectCoverage): string | undefined {
  for (const [field, value] of Object.entries(coverage)) {
    if (!Number.isSafeInteger(value) || value < 0)
      return `${field}: expected a nonnegative safe integer`;
  }
  if (coverage.fullWidth < 2 || coverage.fullHeight < 1 || coverage.width < 1 || coverage.height < 1)
    return "coverage: expected positive dimensions";
  const tolerance = Math.max(2, Math.round(coverage.fullWidth * 0.001));
  if (Math.abs(coverage.fullWidth - 2 * coverage.fullHeight) > tolerance)
    return "coverage: the full panorama must be 2:1";
  if (coverage.x + coverage.width > coverage.fullWidth || coverage.y + coverage.height > coverage.fullHeight)
    return "coverage: the crop extends outside the full panorama";
  return undefined;
}

export function assertEquirectCoverage(coverage: EquirectCoverage): EquirectCoverage {
  const error = equirectCoverageError(coverage);
  if (error) throw new Error(error);
  return coverage;
}

/** Image UV (origin at the top left) to UV on the full sphere. */
export function croppedUvToSphere(u: number, v: number, coverage: EquirectCoverage): { u: number; v: number } {
  return {
    u: (coverage.x + u * coverage.width) / coverage.fullWidth,
    v: (coverage.y + v * coverage.height) / coverage.fullHeight,
  };
}

/** Full-sphere UV to image UV, or null when that direction has no pixels. */
export function sphereUvToCropped(u: number, v: number, coverage: EquirectCoverage): { u: number; v: number } | null {
  const left = coverage.x / coverage.fullWidth;
  const right = (coverage.x + coverage.width) / coverage.fullWidth;
  const top = coverage.y / coverage.fullHeight;
  const bottom = (coverage.y + coverage.height) / coverage.fullHeight;
  if (u < left || u > right || v < top || v > bottom) return null;
  const width = right - left;
  const height = bottom - top;
  if (width <= 0 || height <= 0) return null;
  return { u: (u - left) / width, v: (v - top) / height };
}

export function coverageAngles(coverage: EquirectCoverage) {
  const left = coverage.x / coverage.fullWidth;
  const right = (coverage.x + coverage.width) / coverage.fullWidth;
  const top = coverage.y / coverage.fullHeight;
  const bottom = (coverage.y + coverage.height) / coverage.fullHeight;
  const yawMin = (left - 0.5) * 360;
  const yawMax = (right - 0.5) * 360;
  const pitchMax = (0.5 - top) * 180;
  const pitchMin = (0.5 - bottom) * 180;
  return {
    yawMin,
    yawMax,
    pitchMin,
    pitchMax,
    centerYaw: (yawMin + yawMax) / 2,
    centerPitch: (pitchMin + pitchMax) / 2,
  };
}

function normalizeDegrees(value: number): number {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

export function coverageContainsDirection(yaw: number, pitch: number, coverage: EquirectCoverage): boolean {
  const angles = coverageAngles(coverage);
  const wrapped = normalizeDegrees(yaw);
  const yawMatches = wrapped >= angles.yawMin - 1e-6 && wrapped <= angles.yawMax + 1e-6;
  return yawMatches && pitch >= angles.pitchMin - 1e-6 && pitch <= angles.pitchMax + 1e-6;
}

export function verticalFovFromHorizontal(horizontalFov: number, aspect: number): number {
  if (!Number.isFinite(horizontalFov) || horizontalFov <= 0 || horizontalFov > 360)
    throw new Error("initialHorizontalFov: expected a number from 0 to 360");
  if (!Number.isFinite(aspect) || aspect <= 0) return Math.min(179, horizontalFov);
  const vertical = 2 * Math.atan(Math.tan(horizontalFov * Math.PI / 360) / aspect) * 180 / Math.PI;
  return Math.min(179, Math.max(1, vertical));
}

export type ContainableView = { yaw: number; pitch: number; fov: number };

/**
 * Keep the whole viewport inside the cropped image when it fits.
 * Returns the original view when the viewport is larger than the image.
 */
export function containEquirectView<T extends ContainableView>(view: T, coverage: EquirectCoverage, aspect: number): T {
  const angles = coverageAngles(coverage);
  const spanYaw = angles.yawMax - angles.yawMin;
  const spanPitch = angles.pitchMax - angles.pitchMin;
  const halfPitch = view.fov / 2;
  const halfYaw = Math.atan(Math.tan(view.fov * Math.PI / 360) * Math.max(aspect, 0.01)) * 180 / Math.PI;
  if (halfYaw * 2 >= spanYaw - 0.5 || halfPitch * 2 >= spanPitch - 0.5) return view;
  const yaw = Math.min(angles.yawMax - halfYaw, Math.max(angles.yawMin + halfYaw, view.yaw));
  const pitch = Math.min(angles.pitchMax - halfPitch, Math.max(angles.pitchMin + halfPitch, view.pitch));
  return yaw === view.yaw && pitch === view.pitch ? view : { ...view, yaw, pitch };
}

function finite(value: string | undefined, field: string, min: number, max: number): number | undefined {
  if (value === undefined || value === "") return undefined;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max)
    throw new Error(`${field}: expected a number from ${min} to ${max}`);
  return number;
}

function integerField(value: string | undefined, field: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new Error(`${field}: expected an integer`);
  return number;
}

export function readGPanoFields(xml: string): Partial<Record<GPanoField, string>> {
  const fields: Partial<Record<GPanoField, string>> = {};
  for (const name of GPANO_FIELDS) {
    const attribute = new RegExp(`(?:GPano:|panorama/)${name}\\s*=\\s*"([^"]*)"`, "i").exec(xml);
    const element = new RegExp(`<(?:[\\w.-]+:)?${name}\\b[^>]*>([^<]*)<`, "i").exec(xml);
    const value = (attribute ?? element)?.[1]?.trim();
    if (value) fields[name] = value;
  }
  return fields;
}

function scaleCrop(
  fullWidth: number,
  fullHeight: number,
  width: number,
  height: number,
  x: number,
  y: number,
  imageWidth: number,
  imageHeight: number,
): EquirectCoverage {
  if (width === imageWidth && height === imageHeight)
    return { fullWidth, fullHeight, width, height, x, y };
  const declared = width / height;
  const actual = imageWidth / imageHeight;
  if (!Number.isFinite(declared) || Math.abs(declared - actual) / declared > 0.01)
    throw new Error("GPano crop does not match the image size or aspect ratio");
  const scale = imageWidth / width;
  return {
    fullWidth: Math.max(1, Math.round(fullWidth * scale)),
    fullHeight: Math.max(1, Math.round(fullHeight * scale)),
    width: imageWidth,
    height: imageHeight,
    x: Math.round(x * scale),
    y: Math.round(y * scale),
  };
}

/** Stored JPEG/TIFF orientation. Partial crops are rejected unless the image is already upright. */
export function orientFullCoverage(
  coverage: EquirectCoverage,
  orientation: number | undefined,
  storedWidth: number,
  storedHeight: number,
): EquirectCoverage {
  if (orientation === undefined || orientation === 1) return coverage;
  if (orientation < 1 || orientation > 8 || !Number.isInteger(orientation))
    throw new Error("EXIF orientation: expected an integer from 1 to 8");
  const fillsStored = coverage.x === 0 && coverage.y === 0 &&
    coverage.width === storedWidth && coverage.height === storedHeight &&
    coverage.fullWidth === storedWidth && coverage.fullHeight === storedHeight;
  if (!fillsStored)
    throw new Error(`GPano partial crop cannot be combined with EXIF orientation ${orientation}. Export an upright image.`);
  const swaps = orientation >= 5;
  const width = swaps ? storedHeight : storedWidth;
  const height = swaps ? storedWidth : storedHeight;
  return { fullWidth: width, fullHeight: height, width, height, x: 0, y: 0 };
}

export function parseGPanoXmp(
  xml: string,
  imageWidth: number,
  imageHeight: number,
  orientation?: number,
): GPanoMetadata | undefined {
  const fields = readGPanoFields(xml);
  if (Object.keys(fields).length === 0) return undefined;
  const usePanoramaViewer = fields.UsePanoramaViewer === undefined || !/^(false|0)$/i.test(fields.UsePanoramaViewer);
  const projection = fields.ProjectionType ?? "equirectangular";
  if (projection !== "equirectangular")
    throw new Error(`GPano projection ${projection} is not supported. Use an equirectangular image.`);
  const cropFields = [
    fields.FullPanoWidthPixels,
    fields.FullPanoHeightPixels,
    fields.CroppedAreaImageWidthPixels,
    fields.CroppedAreaImageHeightPixels,
    fields.CroppedAreaLeftPixels,
    fields.CroppedAreaTopPixels,
  ];
  let coverage: EquirectCoverage | undefined;
  if (cropFields.some((value) => value !== undefined)) {
    if (cropFields.some((value) => value === undefined))
      throw new Error("GPano crop requires full size, crop size, and crop origin");
    const scaled = scaleCrop(
      integerField(fields.FullPanoWidthPixels, "FullPanoWidthPixels")!,
      integerField(fields.FullPanoHeightPixels, "FullPanoHeightPixels")!,
      integerField(fields.CroppedAreaImageWidthPixels, "CroppedAreaImageWidthPixels")!,
      integerField(fields.CroppedAreaImageHeightPixels, "CroppedAreaImageHeightPixels")!,
      integerField(fields.CroppedAreaLeftPixels, "CroppedAreaLeftPixels")!,
      integerField(fields.CroppedAreaTopPixels, "CroppedAreaTopPixels")!,
      imageWidth,
      imageHeight,
    );
    coverage = assertEquirectCoverage(orientFullCoverage(scaled, orientation, imageWidth, imageHeight));
    if (isFullEquirectCoverage(coverage)) coverage = undefined;
  }
  return {
    projectionType: "equirectangular",
    usePanoramaViewer,
    ...(coverage ? { coverage } : {}),
    ...(finite(fields.PoseHeadingDegrees, "PoseHeadingDegrees", 0, 360) !== undefined
      ? { poseHeading: finite(fields.PoseHeadingDegrees, "PoseHeadingDegrees", 0, 360)! % 360 }
      : {}),
    ...(finite(fields.PosePitchDegrees, "PosePitchDegrees", -90, 90) !== undefined
      ? { posePitch: finite(fields.PosePitchDegrees, "PosePitchDegrees", -90, 90) }
      : {}),
    ...(finite(fields.PoseRollDegrees, "PoseRollDegrees", -180, 180) !== undefined
      ? { poseRoll: finite(fields.PoseRollDegrees, "PoseRollDegrees", -180, 180) }
      : {}),
    ...(finite(fields.InitialViewHeadingDegrees, "InitialViewHeadingDegrees", 0, 360) !== undefined
      ? { initialHeading: finite(fields.InitialViewHeadingDegrees, "InitialViewHeadingDegrees", 0, 360)! % 360 }
      : {}),
    ...(finite(fields.InitialViewPitchDegrees, "InitialViewPitchDegrees", -90, 90) !== undefined
      ? { initialPitch: finite(fields.InitialViewPitchDegrees, "InitialViewPitchDegrees", -90, 90) }
      : {}),
    ...(finite(fields.InitialHorizontalFOVDegrees, "InitialHorizontalFOVDegrees", 0, 360) !== undefined
      ? { initialHorizontalFov: finite(fields.InitialHorizontalFOVDegrees, "InitialHorizontalFOVDegrees", 0, 360) }
      : {}),
  };
}

export function calibrationFromGPano(metadata: GPanoMetadata): PanoramaCalibration {
  const calibration: PanoramaCalibration = {};
  if (metadata.poseHeading !== undefined) calibration.northYaw = normalizeDegrees(-metadata.poseHeading);
  const pitch = metadata.posePitch ?? 0;
  const roll = metadata.poseRoll ?? 0;
  if (pitch || roll) calibration.levelCorrection = {
    ...(pitch ? { pitch } : {}),
    ...(roll ? { roll } : {}),
  };
  const heading = metadata.poseHeading ?? 0;
  const initial: { yaw?: number; pitch?: number } = {};
  if (metadata.initialHeading !== undefined) initial.yaw = normalizeDegrees(metadata.initialHeading - heading);
  if (metadata.initialPitch !== undefined) initial.pitch = metadata.initialPitch;
  if (initial.yaw !== undefined || initial.pitch !== undefined) calibration.initialView = initial;
  if (metadata.initialHorizontalFov !== undefined && metadata.initialHorizontalFov > 0)
    calibration.initialHorizontalFov = metadata.initialHorizontalFov;
  return calibration;
}

export function hasPanoramaCalibration(calibration: PanoramaCalibration | undefined): calibration is PanoramaCalibration {
  return Boolean(calibration && (calibration.northYaw !== undefined || calibration.levelCorrection ||
    calibration.initialView || calibration.initialHorizontalFov !== undefined));
}

export function parsePanoramaCalibration(value: unknown): PanoramaCalibration {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("calibration: expected an object");
  const record = value as Record<string, unknown>;
  const calibration: PanoramaCalibration = {};
  if (record.northYaw !== undefined) {
    if (typeof record.northYaw !== "number" || !Number.isFinite(record.northYaw))
      throw new Error("calibration.northYaw: expected a finite number");
    calibration.northYaw = normalizeDegrees(record.northYaw);
  }
  if (record.levelCorrection !== undefined) {
    if (!record.levelCorrection || typeof record.levelCorrection !== "object" || Array.isArray(record.levelCorrection))
      throw new Error("calibration.levelCorrection: expected an object");
    const level = record.levelCorrection as Record<string, unknown>;
    const correction: { pitch?: number; roll?: number } = {};
    for (const axis of ["pitch", "roll"] as const) {
      if (level[axis] === undefined) continue;
      const limit = axis === "pitch" ? 90 : 180;
      if (typeof level[axis] !== "number" || !Number.isFinite(level[axis]) || Math.abs(level[axis]) > limit)
        throw new Error(`calibration.levelCorrection.${axis}: expected a number from ${-limit} to ${limit}`);
      correction[axis] = level[axis];
    }
    if (correction.pitch || correction.roll) calibration.levelCorrection = correction;
  }
  if (record.initialView !== undefined) {
    if (!record.initialView || typeof record.initialView !== "object" || Array.isArray(record.initialView))
      throw new Error("calibration.initialView: expected an object");
    const view = record.initialView as Record<string, unknown>;
    const initial: { yaw?: number; pitch?: number } = {};
    if (view.yaw !== undefined) {
      if (typeof view.yaw !== "number" || !Number.isFinite(view.yaw))
        throw new Error("calibration.initialView.yaw: expected a finite number");
      initial.yaw = normalizeDegrees(view.yaw);
    }
    if (view.pitch !== undefined) {
      if (typeof view.pitch !== "number" || !Number.isFinite(view.pitch) || Math.abs(view.pitch) > 90)
        throw new Error("calibration.initialView.pitch: expected a number from -90 to 90");
      initial.pitch = view.pitch;
    }
    if (initial.yaw !== undefined || initial.pitch !== undefined) calibration.initialView = initial;
  }
  if (record.initialHorizontalFov !== undefined) {
    if (typeof record.initialHorizontalFov !== "number" || !Number.isFinite(record.initialHorizontalFov) ||
      record.initialHorizontalFov <= 0 || record.initialHorizontalFov > 360)
      throw new Error("calibration.initialHorizontalFov: expected a number from 0 to 360");
    calibration.initialHorizontalFov = record.initialHorizontalFov;
  }
  return calibration;
}

/** Fill only the calibration fields the scene does not already set. */
export function applyPanoramaCalibration<T extends object>(
  scene: T,
  calibration: PanoramaCalibration | undefined,
): T {
  if (!hasPanoramaCalibration(calibration)) return scene;
  const current = scene as T & {
    northYaw?: number;
    levelCorrection?: { pitch?: number; roll?: number };
    initialView?: { yaw?: number; pitch?: number; fov?: number };
    initialHorizontalFov?: number;
  };
  const initial = current.initialView ?? calibration.initialView;
  return {
    ...current,
    ...(current.northYaw === undefined && calibration.northYaw !== undefined ? { northYaw: calibration.northYaw } : {}),
    ...(current.levelCorrection === undefined && calibration.levelCorrection ? { levelCorrection: calibration.levelCorrection } : {}),
    ...(current.initialView === undefined && initial ? { initialView: initial } : {}),
    ...(current.initialHorizontalFov === undefined && calibration.initialHorizontalFov !== undefined
      ? { initialHorizontalFov: calibration.initialHorizontalFov }
      : {}),
  };
}

function readString(bytes: Uint8Array, offset: number, length: number): string {
  let text = "";
  for (let index = 0; index < length && offset + index < bytes.length; index += 1)
    text += String.fromCharCode(bytes[offset + index]!);
  return text;
}

function u16(bytes: Uint8Array, offset: number, little: boolean): number {
  const first = bytes[offset] ?? 0;
  const second = bytes[offset + 1] ?? 0;
  return little ? first + second * 256 : first * 256 + second;
}

/** Read dimensions, EXIF orientation, and the XMP packet from a JPEG. Returns undefined for other formats. */
export function readJpegContainer(bytes: Uint8Array): { width: number; height: number; orientation?: number; xmp?: string } | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let offset = 2;
  let width = 0;
  let height = 0;
  let orientation: number | undefined;
  let xmp: string | undefined;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1]!;
    offset += 2;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    const length = u16(bytes, offset, false);
    if (length < 2 || offset + length > bytes.length) break;
    const isStart = marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3 ||
      marker === 0xc5 || marker === 0xc6 || marker === 0xc7 || marker === 0xc9 ||
      marker === 0xca || marker === 0xcb || marker === 0xcd || marker === 0xce || marker === 0xcf;
    if (isStart && length >= 7) {
      height = u16(bytes, offset + 3, false);
      width = u16(bytes, offset + 5, false);
    }
    if (marker === 0xe1) {
      const header = readString(bytes, offset + 2, 29);
      if (header.startsWith("http://ns.adobe.com/xap/1.0/"))
        xmp = readString(bytes, offset + 2 + "http://ns.adobe.com/xap/1.0/\0".length, length - 2 - 29);
      if (header.startsWith("Exif\0\0")) orientation = orientation ?? readExifOrientation(bytes, offset + 8, offset + length);
    }
    offset += length;
  }
  if (!width || !height) return undefined;
  return { width, height, ...(orientation ? { orientation } : {}), ...(xmp ? { xmp } : {}) };
}

function readExifOrientation(bytes: Uint8Array, start: number, end: number): number | undefined {
  if (start + 8 > end) return undefined;
  const order = readString(bytes, start, 2);
  const little = order === "II";
  if (!little && order !== "MM") return undefined;
  if (u16(bytes, start + 2, little) !== 42) return undefined;
  const read32 = (offset: number) => {
    const a = bytes[offset] ?? 0;
    const b = bytes[offset + 1] ?? 0;
    const c = bytes[offset + 2] ?? 0;
    const d = bytes[offset + 3] ?? 0;
    return little ? a + b * 256 + c * 65536 + d * 16777216 : ((a * 256 + b) * 256 + c) * 256 + d;
  };
  let directory = start + read32(start + 4);
  for (let guard = 0; guard < 8 && directory + 2 <= end; guard += 1) {
    const count = u16(bytes, directory, little);
    for (let index = 0; index < count; index += 1) {
      const entry = directory + 2 + index * 12;
      if (entry + 12 > end) return undefined;
      if (u16(bytes, entry, little) === 0x0112) return u16(bytes, entry + 8, little);
    }
    const next = read32(directory + 2 + count * 12);
    if (!next) return undefined;
    directory = start + next;
  }
  return undefined;
}
