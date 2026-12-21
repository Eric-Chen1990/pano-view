import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyPanoramaCalibration,
  calibrationFromGPano,
  containEquirectView,
  coverageAngles,
  coverageContainsDirection,
  croppedUvToSphere,
  equirectCoverageError,
  isFullEquirectCoverage,
  orientFullCoverage,
  parseGPanoXmp,
  readJpegContainer,
  sphereUvToCropped,
  verticalFovFromHorizontal,
} from "../../../shared/equirect-coverage";
import { validateViewerConfig, viewerDocument } from "../../../shared/viewer-config";

const partial = {
  fullWidth: 4000,
  fullHeight: 2000,
  width: 2000,
  height: 1000,
  x: 100,
  y: 200,
};

test("partial coverage maps image pixels onto the same sphere direction", () => {
  assert.equal(equirectCoverageError(partial), undefined);
  assert.equal(isFullEquirectCoverage(partial), false);
  const center = croppedUvToSphere(0.5, 0.5, partial);
  assert.equal(center.u, (100 + 1000) / 4000);
  assert.equal(center.v, (200 + 500) / 2000);
  assert.ok(Math.abs((sphereUvToCropped(center.u, center.v, partial)?.v ?? 0) - 0.5) < 1e-9);
  assert.equal(sphereUvToCropped(0, 0, partial), null);
  const angles = coverageAngles(partial);
  assert.ok(coverageContainsDirection(angles.centerYaw, angles.centerPitch, partial));
  assert.equal(coverageContainsDirection(-180, 0, partial), false);
});

test("GPano scales an upright crop, rejects a rotated partial, and maps pose without replacing an existing view", () => {
  const xml = `
    <GPano:ProjectionType>equirectangular</GPano:ProjectionType>
    <GPano:PoseHeadingDegrees>90</GPano:PoseHeadingDegrees>
    <GPano:PosePitchDegrees>2</GPano:PosePitchDegrees>
    <GPano:InitialViewHeadingDegrees>180</GPano:InitialViewHeadingDegrees>
    <GPano:InitialHorizontalFOVDegrees>80</GPano:InitialHorizontalFOVDegrees>
    <GPano:FullPanoWidthPixels>400</GPano:FullPanoWidthPixels>
    <GPano:FullPanoHeightPixels>200</GPano:FullPanoHeightPixels>
    <GPano:CroppedAreaImageWidthPixels>200</GPano:CroppedAreaImageWidthPixels>
    <GPano:CroppedAreaImageHeightPixels>100</GPano:CroppedAreaImageHeightPixels>
    <GPano:CroppedAreaLeftPixels>20</GPano:CroppedAreaLeftPixels>
    <GPano:CroppedAreaTopPixels>10</GPano:CroppedAreaTopPixels>
  `;
  const metadata = parseGPanoXmp(xml, 100, 50, 1);
  assert.deepEqual(metadata?.coverage, {
    fullWidth: 200, fullHeight: 100, width: 100, height: 50, x: 10, y: 5,
  });
  const calibration = calibrationFromGPano(metadata!);
  assert.equal(calibration.northYaw, -90);
  assert.deepEqual(calibration.levelCorrection, { pitch: 2 });
  assert.equal(calibration.initialView?.yaw, 90);
  assert.equal(calibration.initialHorizontalFov, 80);
  assert.equal(applyPanoramaCalibration({ initialView: { yaw: 4, pitch: 0, fov: 50 } }, calibration).initialView?.fov, 50);
  assert.equal(applyPanoramaCalibration({ northYaw: 12 }, calibration).northYaw, 12);
  assert.throws(() => parseGPanoXmp(xml, 100, 50, 6), /EXIF orientation 6/);
  const full = parseGPanoXmp(`
    <GPano:FullPanoWidthPixels>20</GPano:FullPanoWidthPixels>
    <GPano:FullPanoHeightPixels>40</GPano:FullPanoHeightPixels>
    <GPano:CroppedAreaImageWidthPixels>20</GPano:CroppedAreaImageWidthPixels>
    <GPano:CroppedAreaImageHeightPixels>40</GPano:CroppedAreaImageHeightPixels>
    <GPano:CroppedAreaLeftPixels>0</GPano:CroppedAreaLeftPixels>
    <GPano:CroppedAreaTopPixels>0</GPano:CroppedAreaTopPixels>
  `, 20, 40, 6);
  assert.equal(full?.coverage, undefined);
  assert.deepEqual(orientFullCoverage({
    fullWidth: 20, fullHeight: 40, width: 20, height: 40, x: 0, y: 0,
  }, 6, 20, 40), { fullWidth: 40, fullHeight: 20, width: 40, height: 20, x: 0, y: 0 });
});

test("a cropped viewer document is rejected by the old type and normalized for rendering", () => {
  const document = {
    schemaVersion: 1,
    type: "partialSphereTile",
    previewUrl: "preview.webp",
    urlTemplate: "tiles/%l/%h_%v.webp",
    indexBase: 1,
    multires: { tileSize: 16, levels: [{ width: 32, height: 16 }] },
    coverage: { fullWidth: 64, fullHeight: 32, width: 32, height: 16, x: 8, y: 4 },
  };
  const config = validateViewerConfig(document);
  assert.equal(config.type, "sphereTile");
  if (config.type === "sphereTile") assert.deepEqual(config.coverage, document.coverage);
  assert.equal(viewerDocument(config).type, "partialSphereTile");
  assert.throws(() => validateViewerConfig({ ...document, type: "sphereTile" }), /partialSphereTile/);
  const wide = verticalFovFromHorizontal(90, 2);
  assert.ok(wide < 90);
  const contained = containEquirectView({ yaw: 170, pitch: 80, fov: 20 }, document.coverage, 1);
  assert.ok(Math.abs(contained.yaw) < 50);
  assert.ok(Math.abs(contained.pitch) < 60);
  const tooWide = containEquirectView({ yaw: 10, pitch: 0, fov: 170 }, document.coverage, 1);
  assert.equal(tooWide.yaw, 10);
});

test("projection demo crops validate as partial sphere tiles", () => {
  const crops = [
    {
      coverage: { fullWidth: 4096, fullHeight: 2048, width: 2048, height: 1024, x: 512, y: 256 },
      previous: { fullWidth: 1280, fullHeight: 640, width: 640, height: 320, x: 160, y: 80 },
    },
    {
      coverage: { fullWidth: 4096, fullHeight: 2048, width: 2048, height: 2048, x: 1024, y: 0 },
      previous: { fullWidth: 640, fullHeight: 320, width: 320, height: 320, x: 160, y: 0 },
    },
  ];
  for (const { coverage, previous } of crops) {
    const config = validateViewerConfig({
      schemaVersion: 1,
      type: "partialSphereTile",
      previewUrl: "preview.webp",
      urlTemplate: "tiles/%l/%h_%v.webp",
      indexBase: 1,
      multires: { tileSize: 512, levels: [{ width: coverage.width, height: coverage.height }] },
      coverage,
    });
    assert.equal(config.type, "sphereTile");
    if (config.type === "sphereTile") assert.deepEqual(config.coverage, coverage);
    assert.deepEqual(coverageAngles(coverage), coverageAngles(previous));
  }
});

test("a narrower viewport changes the contained yaw limit", () => {
  const coverage = { fullWidth: 1280, fullHeight: 640, width: 640, height: 320, x: 160, y: 80 };
  const view = { yaw: 40, pitch: 0, fov: 70 };
  const wide = containEquirectView(view, coverage, 2);
  const narrow = containEquirectView(view, coverage, 0.5);
  assert.ok(wide.yaw < view.yaw);
  assert.ok(narrow.yaw > wide.yaw);
});

test("JPEG containers expose XMP without accepting another image format", () => {
  const xmp = "http://ns.adobe.com/xap/1.0/\0<GPano:PoseHeadingDegrees>10</GPano:PoseHeadingDegrees>";
  const payload = Buffer.from(xmp, "latin1");
  const length = payload.length + 2;
  const bytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255]),
    payload,
    Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x20, 0x01, 0x00, 0xff, 0xd9]),
  ]);
  const jpeg = readJpegContainer(bytes);
  assert.equal(jpeg?.width, 32);
  assert.equal(jpeg?.height, 16);
  assert.match(jpeg?.xmp ?? "", /PoseHeadingDegrees/);
  assert.equal(readJpegContainer(Buffer.from("PNG")), undefined);
});
