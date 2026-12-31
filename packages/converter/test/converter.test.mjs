import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
  symlink,
  mkdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import childProcess, { spawn, spawnSync } from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  convertImage,
  restoreImage,
  validateManifest,
  toViewerConfig,
  ConverterError,
} from "../dist/index.mjs";

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), "pano-converter-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function raster(width, height) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      data[offset] = (x * 17) % 256;
      data[offset + 1] = (y * 23) % 256;
      data[offset + 2] = ((x + y) * 7) % 256;
      data[offset + 3] = (x + y) % 3 === 0 ? 128 : 255;
    }
  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

async function pixels(input) {
  return sharp(input)
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
}

async function equalPixels(actual, expected) {
  const a = await pixels(actual);
  const b = await pixels(expected);
  assert.equal(a.info.width, b.info.width);
  assert.equal(a.info.height, b.info.height);
  assert.deepEqual(a.data, b.data);
}

const code = (expected) => (error) =>
  error instanceof ConverterError && error.code === expected;
const ffmpegAvailable =
  spawnSync(process.env.FFMPEG_PATH ?? "ffmpeg", ["-version"], {
    stdio: "ignore",
  }).status === 0;
if (process.env.PANO_REQUIRE_FFMPEG && !ffmpegAvailable)
  throw new Error("CI requires FFmpeg; cube tests must not be skipped.");

test("custom planar levels, padded paths, bounded callbacks, and lossless partial-edge reconstruction", async (t) => {
  const root = await workspace(t);
  const input = await raster(131, 67);
  let active = 0;
  let peak = 0;
  let uploads = 0;
  const callbackPaths = [];
  const result = await convertImage(input, {
    projection: "planar",
    layout: "custom",
    outputDir: join(root, "tiles"),
    format: "png",
    tileSize: 32,
    concurrency: 2,
    levels: [
      { width: 65, height: 33 },
      { width: 131, height: 67 },
    ],
    tilePathTemplate: "tiles/z%l/row%00v/col%0h.%e",
    onAsset: async (asset, signal) => {
      assert.equal(signal.aborted, false);
      assert.ok((await stat(asset.absolutePath)).isFile());
      callbackPaths.push(asset.absolutePath);
      active++;
      peak = Math.max(active, peak);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      uploads++;
    },
  });
  assert.equal(active, 0);
  assert.ok(peak <= 2);
  assert.equal(uploads, result.assets.length - 1);
  assert.equal(result.viewerConfig, null);
  assert.equal(result.manifest.thumbnail.path, "thumbnail.png");
  assert.ok(
    result.assets.some((a) => a.relativePath === "tiles/z2/row001/col04.png"),
  );
  assert.ok(!JSON.stringify(result.manifest).includes(root));
  for (const asset of result.assets)
    assert.ok((await stat(asset.absolutePath)).isFile());
  assert.ok(
    callbackPaths.every((path) => !path.startsWith(result.outputDir + "/")),
  );
  assert.equal(
    (await readdir(root)).some(
      (name) => name.includes(".pano-") || name.endsWith(".lock"),
    ),
    false,
  );
  const restored = await restoreImage(join(result.outputDir, "manifest.json"), {
    outputDir: join(root, "restored"),
  });
  await equalPixels(restored.assets[0].absolutePath, input);
  const smaller = await restoreImage(join(result.outputDir, "manifest.json"), {
    outputDir: join(root, "small"),
    level: 1,
  });
  assert.equal(smaller.width, 65);
  assert.equal(smaller.height, 33);
});

test("full equirectangular tiles produce directly usable SphereTile props and legacy preview paths", async (t) => {
  const root = await workspace(t);
  const input = await raster(130, 65);
  const result = await convertImage(input, {
    projection: "equirectangular",
    format: "png",
    tileSize: 32,
    outputDir: join(root, "tiles"),
  });
  assert.equal(result.viewerConfig.type, "sphereTile");
  assert.equal(result.viewerConfig.indexBase, 1);
  assert.equal(result.viewerConfig.previewUrl, "previews/400.png");
  assert.equal(result.manifest.thumbnail.path, "previews/200.png");
  assert.deepEqual(result.viewerConfig.multires.levels.at(-1), {
    width: 130,
    height: 65,
  });
  assert.ok(
    result.assets.some(
      (asset) =>
        asset.relativePath.endsWith("5_3.png") &&
        asset.width === 2 &&
        asset.height === 1,
    ),
  );
  const restored = await restoreImage(join(result.outputDir, "manifest.json"), {
    outputDir: join(root, "restored"),
  });
  await equalPixels(restored.assets[0].absolutePath, input);
  assert.deepEqual(
    validateManifest(
      JSON.parse(
        await readFile(join(result.outputDir, "manifest.json"), "utf8"),
      ),
    ),
    result.manifest,
  );
});

test("default WebP previews preserve existing CMS paths and non-square invalid panoramas fail", async (t) => {
  const root = await workspace(t);
  const result = await convertImage(await raster(128, 64), {
    projection: "equirectangular",
    outputDir: join(root, "tiles"),
  });
  for (const name of ["200", "400", "800"])
    await stat(join(result.outputDir, `previews/${name}.webp`));
  assert.equal(result.manifest.thumbnail.path, "previews/200.webp");
  await assert.rejects(
    convertImage(await raster(128, 80), {
      projection: "equirectangular",
      outputDir: join(root, "bad"),
    }),
    code("INVALID_PROJECTION"),
  );
  assert.deepEqual((await readdir(root)).sort(), ["tiles"]);
});

test("native standard DZI and its JSON manifest reconstruct the same odd-sized image", async (t) => {
  const root = await workspace(t);
  const input = await raster(131, 67);
  const result = await convertImage(input, {
    projection: "planar",
    format: "png",
    tileSize: 32,
    outputDir: join(root, "tiles"),
  });
  assert.equal(result.manifest.tiles.layout, "deepzoom");
  assert.equal(result.manifest.tiles.indexBase, 0);
  assert.equal(result.manifest.tiles.levels[0].width, 1);
  for (const asset of result.assets) await stat(asset.absolutePath);
  const fromDzi = await restoreImage(join(result.outputDir, "image.dzi"), {
    outputDir: join(root, "from-dzi"),
  });
  const fromJson = await restoreImage(join(result.outputDir, "manifest.json"), {
    outputDir: join(root, "from-json"),
  });
  await equalPixels(fromDzi.assets[0].absolutePath, input);
  await equalPixels(fromJson.assets[0].absolutePath, input);
});

test("native Deep Zoom restore crops overlaps correctly and emits all-white tiles", async (t) => {
  const root = await workspace(t);
  const input = await raster(65, 39);
  await sharp(input)
    .png()
    .tile({ size: 16, overlap: 3, depth: "onepixel", skipBlanks: -1 })
    .toFile(join(root, "overlap"));
  const result = await restoreImage(join(root, "overlap.dzi"), {
    outputDir: join(root, "restored"),
  });
  await equalPixels(result.assets[0].absolutePath, input);
  const white = await sharp({
    create: { width: 65, height: 33, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const converted = await convertImage(white, {
    projection: "planar",
    outputDir: join(root, "white"),
    tileSize: 16,
    format: "png",
  });
  const count = converted.manifest.tiles.levels.reduce(
    (sum, level) => sum + level.rows * level.columns,
    0,
  );
  assert.equal(
    converted.assets.filter((asset) => asset.kind === "tile").length,
    count,
  );
});

test("JPEG/WebP encoding and TIFF/AVIF inputs reconstruct to their declared dimensions", async (t) => {
  const root = await workspace(t);
  const input = await raster(65, 33);
  for (const format of ["jpeg", "webp"]) {
    const result = await convertImage(input, {
      projection: "planar",
      format,
      tileSize: 16,
      outputDir: join(root, format),
    });
    const restored = await restoreImage(join(result.outputDir, "image.dzi"), {
      outputDir: join(root, format + "-restored"),
    });
    assert.equal(restored.width, 65);
    assert.equal(restored.height, 33);
    for (const asset of result.assets.filter((asset) => asset.kind === "tile"))
      assert.equal((await sharp(asset.absolutePath).metadata()).format, format);
  }
  for (const format of ["tiff", "avif"]) {
    const encoded = await sharp(input)[format]().toBuffer();
    const result = await convertImage(encoded, {
      projection: "planar",
      layout: "custom",
      format: "png",
      outputDir: join(root, format),
    });
    const restored = await restoreImage(
      join(result.outputDir, "manifest.json"),
      { outputDir: join(root, format + "-restored") },
    );
    await equalPixels(restored.assets[0].absolutePath, encoded);
  }
});

test("output ownership preserves existing files and accepts an empty user directory", async (t) => {
  const root = await workspace(t);
  const output = join(root, "out");
  await mkdir(output);
  await writeFile(join(output, "user.txt"), "preserve me");
  const input = await raster(16, 8);
  await assert.rejects(
    convertImage(input, {
      projection: "planar",
      outputDir: join(output, "user.txt", "child"),
    }),
    code("IO_ERROR"),
  );
  await assert.rejects(
    convertImage(input, { projection: "equirectangular", outputDir: output }),
    code("OUTPUT_CONFLICT"),
  );
  assert.equal(await readFile(join(output, "user.txt"), "utf8"), "preserve me");
  await rm(join(output, "user.txt"));
  const result = await convertImage(input, {
    projection: "equirectangular",
    outputDir: output,
  });
  assert.equal(result.manifest.projection, "equirectangular");
  assert.equal((await readdir(root)).length, 1);
});

test("small and portrait images retain real dimensions and EXIF orientation is applied", async (t) => {
  const root = await workspace(t);
  const tinySphere = await convertImage(await raster(4, 2), {
    projection: "equirectangular",
    format: "png",
    tileSize: 1,
    outputDir: join(root, "tiny-sphere"),
  });
  assert.deepEqual(tinySphere.viewerConfig.multires.levels, [
    { width: 2, height: 1 },
    { width: 4, height: 2 },
  ]);
  for (const [width, height] of [
    [2, 1],
    [1, 31],
    [7, 97],
  ]) {
    const input = await raster(width, height);
    const result = await convertImage(input, {
      projection: "planar",
      layout: "custom",
      format: "png",
      tileSize: 16,
      outputDir: join(root, `${width}-${height}`),
    });
    const restored = await restoreImage(
      join(result.outputDir, "manifest.json"),
      { outputDir: join(root, `restored-${width}-${height}`) },
    );
    await equalPixels(restored.assets[0].absolutePath, input);
  }
  const oriented = await sharp(await raster(40, 80))
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const result = await convertImage(oriented, {
    projection: "equirectangular",
    format: "png",
    tileSize: 16,
    outputDir: join(root, "oriented"),
  });
  assert.deepEqual(result.manifest.source, { width: 80, height: 40 });
  const restored = await restoreImage(join(result.outputDir, "manifest.json"), {
    outputDir: join(root, "oriented-restored"),
  });
  await equalPixels(
    restored.assets[0].absolutePath,
    await sharp(oriented).autoOrient().png().toBuffer(),
  );
});

test(
  "cube conversion and reconstruction preserve face orientation, scene fields, and optional face exports",
  { skip: !ffmpegAvailable },
  async (t) => {
    const root = await workspace(t);
    const width = 512;
    const height = 256;
    // Smooth longitude/latitude signal makes flips and face-order errors visible in the round trip.
    const data = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 3;
        data[offset] = Math.round(
          127 + 100 * Math.sin((x / width) * Math.PI * 2),
        );
        data[offset + 1] = Math.round(
          127 + 100 * Math.cos((x / width) * Math.PI * 2),
        );
        data[offset + 2] = Math.round((255 * y) / (height - 1));
      }
    const input = await sharp(data, { raw: { width, height, channels: 3 } })
      .png()
      .toBuffer();
    const result = await convertImage(input, {
      outputDir: join(root, "cube"),
      format: "png",
      tileSize: 32,
      levels: [64, 128],
    });
    assert.deepEqual(result.viewerConfig.multires, {
      tileSize: 32,
      levels: [64, 128],
    });
    assert.equal(result.viewerConfig.type, "tile");
    assert.equal(
      result.viewerConfig.urlTemplate,
      "tiles/%s/l%l/%v/l%l_%s_%v_%h.png",
    );
    assert.deepEqual(result.viewerConfig.previewFaceOrder, [
      "l",
      "f",
      "r",
      "b",
      "u",
      "d",
    ]);
    const cubePreview = result.manifest.previews.find(
      (preview) => preview.role === "viewer",
    );
    assert.equal(cubePreview.width, 128);
    assert.equal(cubePreview.height, 128 * 6);
    const restored = await restoreImage(
      join(result.outputDir, "manifest.json"),
      { outputDir: join(root, "restored"), exportCubeFaces: true },
    );
    assert.equal(
      restored.assets.filter((asset) => asset.kind === "cube-face").length,
      6,
    );
    const actual = await sharp(
      restored.assets.find((asset) => asset.kind === "image").absolutePath,
    )
      .removeAlpha()
      .raw()
      .toBuffer();
    assert.equal(actual.length, data.length);
    let difference = 0;
    for (let i = 0; i < actual.length; i++)
      difference += Math.abs(actual[i] - data[i]);
    assert.ok(
      difference / actual.length < 5,
      `round-trip mean absolute pixel difference: ${difference / actual.length}`,
    );
  },
);

test("invalid options, input errors, native dependencies, and path collisions have actionable errors", async (t) => {
  const root = await workspace(t);
  const input = await raster(128, 64);
  const cases = [
    [{ tileSize: 0 }, "INVALID_OPTIONS"],
    [{ projection: "other" }, "INVALID_OPTIONS"],
    [{ layout: "deepzoom" }, "INVALID_OPTIONS"],
    [
      { projection: "planar", levels: [{ width: 32, height: 16 }] },
      "INVALID_OPTIONS",
    ],
    [{ levels: [128, 64] }, "INVALID_OPTIONS"],
    [{ levels: [32, 32] }, "INVALID_OPTIONS"],
    [{ levels: [32], pyramidDownscale: 2 }, "INVALID_OPTIONS"],
    [{ tilePathTemplate: "../%l_%h_%v.%e" }, "INVALID_OPTIONS"],
    [{ tilePathTemplate: "tiles/CON/%l_%h_%v.%e" }, "INVALID_OPTIONS"],
    [{ tilePathTemplate: "tiles/%s/%l.%e", tileSize: 8 }, "OUTPUT_CONFLICT"],
    [{ sharpen: -0.1 }, "INVALID_OPTIONS"],
    [{ sharpen: 1.1 }, "INVALID_OPTIONS"],
    [{ clarity: Number.NaN }, "INVALID_OPTIONS"],
    [{ clarity: "0.2" }, "INVALID_OPTIONS"],
    [{ limitInputPixels: 32 }, "PIXEL_LIMIT_EXCEEDED"],
    [{ ffmpegPath: join(root, "missing-ffmpeg") }, "FFMPEG_UNAVAILABLE"],
    [{ ffmpegPath: process.execPath }, "FFMPEG_FAILED"],
  ];
  for (const [options, expected] of cases)
    await assert.rejects(
      convertImage(input, { outputDir: join(root, "invalid"), ...options }),
      code(expected),
    );
  await assert.rejects(
    convertImage(Buffer.from("broken"), { outputDir: join(root, "invalid") }),
    code("INVALID_IMAGE"),
  );
  await assert.rejects(
    convertImage(join(root, "missing.png"), {
      outputDir: join(root, "invalid"),
    }),
    code("INPUT_NOT_FOUND"),
  );
  assert.deepEqual(await readdir(root), []);
});

test("callback failure, cancellation, deadline, and concurrent output jobs clean up their own files", async (t) => {
  const root = await workspace(t);
  const input = await raster(128, 64);
  const base = {
    projection: "equirectangular",
    format: "png",
    tileSize: 16,
    outputDir: join(root, "out"),
  };
  await assert.rejects(
    convertImage(input, {
      ...base,
      onAsset: async () => {
        throw new Error("upload failed");
      },
    }),
    code("CALLBACK_FAILED"),
  );
  const controller = new AbortController();
  await assert.rejects(
    convertImage(input, {
      ...base,
      signal: controller.signal,
      onAsset: () => controller.abort(),
    }),
    code("ABORTED"),
  );
  await assert.rejects(
    convertImage(input, { ...base, timeoutMs: 1 }),
    code("TIMEOUT"),
  );
  assert.deepEqual(await readdir(root), []);
  let release;
  let started;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const entered = new Promise((resolve) => {
    started = resolve;
  });
  const first = convertImage(input, {
    ...base,
    concurrency: 1,
    onAsset: async () => {
      started();
      await held;
    },
  });
  await entered;
  await assert.rejects(convertImage(input, base), code("OUTPUT_CONFLICT"));
  release();
  await first;
  await assert.rejects(convertImage(input, base), code("OUTPUT_CONFLICT"));
  assert.ok((await stat(join(root, "out", "manifest.json"))).isFile());
});

test("restore rejects malformed/versioned manifests, missing/corrupt tiles, symlink escapes, and missing levels", async (t) => {
  const root = await workspace(t);
  const input = await raster(64, 32);
  const result = await convertImage(input, {
    projection: "equirectangular",
    format: "png",
    tileSize: 32,
    outputDir: join(root, "tiles"),
  });
  const manifestPath = join(result.outputDir, "manifest.json");
  const restoreOptions = { outputDir: join(root, "restored") };
  await assert.rejects(
    restoreImage(manifestPath, { ...restoreOptions, level: 999 }),
    code("LEVEL_NOT_FOUND"),
  );
  const unsupported = structuredClone(result.manifest);
  unsupported.schemaVersion = 2;
  assert.throws(
    () => validateManifest(unsupported),
    code("UNSUPPORTED_SCHEMA_VERSION"),
  );
  const inconsistent = structuredClone(result.manifest);
  inconsistent.tiles.levels[0].rows = 100;
  assert.throws(() => validateManifest(inconsistent), code("INVALID_MANIFEST"));
  const traversal = structuredClone(result.manifest);
  traversal.tiles.urlTemplate = "../%l/%h_%v.png";
  assert.throws(() => validateManifest(traversal), code("INVALID_MANIFEST"));
  const target = result.assets.find((asset) => asset.kind === "tile");
  const original = await readFile(target.absolutePath);
  await rm(target.absolutePath);
  await assert.rejects(
    restoreImage(manifestPath, { ...restoreOptions, level: target.level }),
    code("TILE_MISSING"),
  );
  await writeFile(target.absolutePath, "broken");
  await assert.rejects(
    restoreImage(manifestPath, { ...restoreOptions, level: target.level }),
    code("INVALID_TILE"),
  );
  if (process.platform !== "win32") {
    await rm(target.absolutePath);
    const outside = join(root, "outside.png");
    await writeFile(outside, original);
    await symlink(outside, target.absolutePath);
    await assert.rejects(
      restoreImage(manifestPath, { ...restoreOptions, level: target.level }),
      code("TILE_MISSING"),
    );
  }
  await writeFile(
    join(root, "unsafe.dzi"),
    '<!DOCTYPE Image [<!ENTITY x SYSTEM "file:///etc/passwd">]><Image TileSize="32" Overlap="0" Format="png"><Size Width="64" Height="32"/></Image>',
  );
  await assert.rejects(
    restoreImage(join(root, "unsafe.dzi"), restoreOptions),
    code("INVALID_DZI"),
  );
  for (const [index, xml] of [
    '<Image TileSize="32" Overlap="0" Format="png"><Size Width="64" Height="32"></Image>',
    '<Image TileSize="32" TileSize="16" Overlap="0" Format="png"><Size Width="64" Height="32"/></Image>',
    '<Image TileSize="32" Overlap="0" Format="png"><Size Width="64" Height="32"/><DisplayRect/></Image>',
  ].entries()) {
    const path = join(root, `bad-${index}.dzi`);
    await writeFile(path, xml);
    await assert.rejects(
      restoreImage(path, restoreOptions),
      code("INVALID_DZI"),
    );
  }
  const invalidPreview = structuredClone(result.manifest);
  invalidPreview.previews.find(
    (preview) => preview.role === "viewer",
  ).projection = "planar";
  assert.throws(
    () => validateManifest(invalidPreview),
    code("INVALID_MANIFEST"),
  );
  assert.deepEqual(toViewerConfig(result.manifest), result.viewerConfig);
});

function cli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      fileURLToPath(new URL("../dist/cli.mjs", import.meta.url)),
      ...args,
    ]);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data) => {
      stdout += data;
    });
    child.stderr.on("data", (data) => {
      stderr += data;
    });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

test("CLI help/version, machine-readable errors, conversion, and restore", async (t) => {
  const root = await workspace(t);
  const input = join(root, "input.png");
  await writeFile(input, await raster(65, 33));
  const help = await cli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /restore/);
  assert.match(help.stdout, /--sharpen/);
  assert.match(help.stdout, /--clarity/);
  assert.match(help.stdout, /0\.10-0\.30/);
  const version = await cli(["--version"]);
  assert.equal(version.status, 0);
  const packageJson = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(version.stdout.trim(), packageJson.version);
  const invalid = await cli(["--unknown", "--json-errors"]);
  assert.equal(invalid.status, 2);
  assert.equal(JSON.parse(invalid.stderr).code, "INVALID_OPTIONS");
  const converted = await cli([
    input,
    "--output",
    join(root, "tiles"),
    "--projection",
    "planar",
    "--format",
    "png",
    "--tile-size",
    "16",
    "--quiet",
  ]);
  assert.equal(converted.status, 0, converted.stderr);
  assert.equal(JSON.parse(converted.stdout).manifest.projection, "planar");
  const restored = await cli([
    "restore",
    join(root, "tiles", "manifest.json"),
    "--output",
    join(root, "restored"),
    "--quiet",
  ]);
  assert.equal(restored.status, 0, restored.stderr);
  await equalPixels(JSON.parse(restored.stdout).assets[0].absolutePath, input);
});

test("panorama viewer.json matches viewerConfig, is awaited/uploadable, and is absent for planar output", async (t) => {
  const root = await workspace(t);
  const input = await raster(128, 64);
  for (const projection of ["equirectangular", ...(ffmpegAvailable ? ["cubemap"] : []), "planar"]) {
    const events = [];
    let viewerUploaded = false;
    const result = await convertImage(input, {
      outputDir: join(root, projection), projection, tileSize: 32, format: "png",
      onAsset: async (asset) => {
        events.push(asset.relativePath);
        if (asset.relativePath === "viewer.json") {
          assert.equal(asset.kind, "descriptor");
          assert.equal(asset.contentType, "application/json");
          const document = JSON.parse(await readFile(asset.absolutePath, "utf8"));
          assert.equal(document.schemaVersion, 1);
          assert.ok(!("source" in document));
          await new Promise((resolve) => setTimeout(resolve, 5));
          viewerUploaded = true;
        }
      },
    });
    assert.ok(!events.includes("manifest.json"));
    assert.equal(events.length, result.assets.length - 1);
    if (projection === "planar") {
      assert.equal(result.viewerConfig, null);
      assert.equal(viewerUploaded, false);
      await assert.rejects(stat(join(result.outputDir, "viewer.json")), { code: "ENOENT" });
    } else {
      assert.equal(viewerUploaded, true);
      assert.equal(events.at(-1), "viewer.json");
      assert.deepEqual(JSON.parse(await readFile(join(result.outputDir, "viewer.json"), "utf8")), { schemaVersion: 1, ...result.viewerConfig });
      assert.ok(result.assets.some((asset) => asset.relativePath === "viewer.json"));
    }
  }
  const outputDir = join(root, "failed-viewer-upload");
  await assert.rejects(convertImage(input, { outputDir, projection: "equirectangular", onAsset(asset) {
    if (asset.relativePath === "viewer.json") throw new Error("upload failed");
  } }), code("CALLBACK_FAILED"));
  await assert.rejects(stat(outputDir), { code: "ENOENT" });
});

test("CLI and Node emit the same portable viewer document", async (t) => {
  const root = await workspace(t);
  const input = join(root, "input.png");
  await writeFile(input, await raster(128, 64));
  const result = await convertImage(input, { outputDir: join(root, "node"), projection: "equirectangular", tileSize: 32 });
  const converted = await cli([input, "--output", join(root, "cli"), "--projection", "equirectangular", "--tile-size", "32", "--quiet"]);
  assert.equal(converted.status, 0, converted.stderr);
  assert.deepEqual(JSON.parse(converted.stdout).viewerConfig, result.viewerConfig);
  assert.deepEqual(JSON.parse(await readFile(join(root, "cli", "viewer.json"), "utf8")), { schemaVersion: 1, ...result.viewerConfig });
});


test("cubemap projection streams six faces with legacy pixel orientation", { skip: !ffmpegAvailable }, async (t) => {
  const root = await workspace(t);
  const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
  const filters = [];
  const originalSpawn = childProcess.spawn;
  // Observe the real FFmpeg process without executing a Unix shebang script,
  // which Windows cannot launch through spawn(). Sync the ESM binding used by
  // the built library and restore both module views after this test.
  const spawnMock = t.mock.method(childProcess, "spawn", (command, args, options) => {
    if (command === ffmpeg) filters.push(args[args.indexOf("-vf") + 1]);
    return originalSpawn(command, args, options);
  });
  syncBuiltinESMExports();
  t.after(() => {
    spawnMock.mock.restore();
    syncBuiltinESMExports();
  });
  const width = 512, height = 256;
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 3;
    data[i] = Math.round(127 + 100 * Math.sin(x / width * Math.PI * 2));
    data[i + 1] = Math.round(127 + 100 * Math.cos(x / width * Math.PI * 2));
    data[i + 2] = Math.round(255 * y / (height - 1));
  }
  const input = join(root, "source.png");
  await sharp(data, { raw: { width, height, channels: 3 } }).png().toFile(input);
  const baseline = join(root, "atlas.png");
  const child = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-vf", "v360=input=equirect:output=c3x2:out_forder=frblud:w=384:h=256", "-frames:v", "1", baseline]);
  assert.equal(child.status, 0, child.stderr?.toString());
  const result = await convertImage(input, { outputDir: join(root, "cube"), format: "png", faceSize: 128, tileSize: 128, levels: [128], ffmpegPath: ffmpeg });
  assert.equal(filters.length, 6);
  assert.ok(filters.every((filter) =>
    filter.includes("output=flat:w=128:h=128") && !filter.includes("interp=")));
  for (const [index, face] of ["f", "r", "b", "l", "u", "d"].entries()) {
    const expected = await sharp(baseline).extract({ left: (index % 3) * 128, top: Math.floor(index / 3) * 128, width: 128, height: 128 }).removeAlpha().raw().toBuffer();
    const actual = await sharp(join(result.outputDir, `tiles/${face}/l1/1/l1_${face}_1_1.png`)).removeAlpha().raw().toBuffer();
    let total = 0;
    for (let i = 0; i < actual.length; i++) total += Math.abs(actual[i] - expected[i]);
    assert.ok(total / actual.length < 0.1, `${face} projection orientation`);
  }
});

async function jpegWithXmp(width, height, xml) {
  const jpeg = await sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 40, b: 80 } },
  }).jpeg().toBuffer();
  const packet = Buffer.from(`http://ns.adobe.com/xap/1.0/\0${xml}`, "latin1");
  const segment = Buffer.alloc(4 + packet.length);
  segment[0] = 0xff;
  segment[1] = 0xe1;
  segment.writeUInt16BE(packet.length + 2, 2);
  packet.copy(segment, 4);
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}

test("GPano crops stay on the partial sphere and restore to the cropped image", async (t) => {
  const root = await workspace(t);
  const xml = `
    <GPano:ProjectionType>equirectangular</GPano:ProjectionType>
    <GPano:PoseHeadingDegrees>20</GPano:PoseHeadingDegrees>
    <GPano:FullPanoWidthPixels>80</GPano:FullPanoWidthPixels>
    <GPano:FullPanoHeightPixels>40</GPano:FullPanoHeightPixels>
    <GPano:CroppedAreaImageWidthPixels>40</GPano:CroppedAreaImageWidthPixels>
    <GPano:CroppedAreaImageHeightPixels>20</GPano:CroppedAreaImageHeightPixels>
    <GPano:CroppedAreaLeftPixels>8</GPano:CroppedAreaLeftPixels>
    <GPano:CroppedAreaTopPixels>4</GPano:CroppedAreaTopPixels>
  `;
  const input = await jpegWithXmp(40, 20, xml);
  const result = await convertImage(input, {
    outputDir: join(root, "partial"),
    format: "png",
    tileSize: 16,
    levels: [{ width: 40, height: 20 }],
  });
  assert.equal(result.viewerConfig.type, "sphereTile");
  assert.equal(result.viewerConfig.coverage.x, 8);
  assert.equal(result.calibration.northYaw, -20);
  const document = JSON.parse(await readFile(join(result.outputDir, "viewer.json"), "utf8"));
  assert.equal(document.type, "partialSphereTile");
  assert.equal(document.coverage.width, 40);
  const restored = await restoreImage(join(result.outputDir, "manifest.json"), {
    outputDir: join(root, "restored"),
    format: "png",
  });
  assert.equal(restored.width, 40);
  assert.equal(restored.height, 20);
  await assert.rejects(
    convertImage(await jpegWithXmp(30, 20, ""), { outputDir: join(root, "plain"), projection: "equirectangular" }),
    code("INVALID_PROJECTION"),
  );
});

test("calibrated fisheye input becomes a partial sphere and dual fisheye covers the full sphere", { skip: !ffmpegAvailable }, async (t) => {
  const root = await workspace(t);
  const single = await sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 10, g: 80, b: 200 } },
  }).png().toBuffer();
  const partial = await convertImage(single, {
    outputDir: join(root, "one"),
    format: "png",
    tileSize: 16,
    projection: "equirectangular",
    lens: { model: "fisheye", fov: 180 },
  });
  assert.equal(partial.viewerConfig.coverage.width, 32);
  assert.equal(JSON.parse(await readFile(join(partial.outputDir, "viewer.json"), "utf8")).type, "partialSphereTile");
  const dual = await sharp({
    create: { width: 64, height: 32, channels: 3, background: { r: 200, g: 40, b: 10 } },
  }).png().toBuffer();
  const full = await convertImage(dual, {
    outputDir: join(root, "two"),
    format: "png",
    tileSize: 32,
    projection: "equirectangular",
    lens: { model: "dual-fisheye", fov: 180 },
  });
  assert.equal(full.viewerConfig.coverage, undefined);
  assert.deepEqual(full.manifest.source, { width: 64, height: 32 });
});

async function solid(width, height, color, alpha = 255) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = color[0];
    data[i * 4 + 1] = color[1];
    data[i * 4 + 2] = color[2];
    data[i * 4 + 3] = alpha;
  }
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function edgeRaster(width, height) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const edge = x >= Math.floor(width / 2);
      data[offset] = edge ? 210 : 40;
      data[offset + 1] = edge ? 180 : 50;
      data[offset + 2] = 70 + ((x + y) % 5) * 8;
      data[offset + 3] = x < 4 && y < 4 ? 0 : 255;
    }
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function wrapRaster(width, height) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const wave = Math.round(128 + 80 * Math.sin((x / width) * Math.PI * 2));
      data[i] = wave;
      data[i + 1] = 90 + (y % 7) * 6;
      data[i + 2] = 255 - wave;
    }
  return sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

async function restoredPixels(manifest, outputDir) {
  const restored = await restoreImage(manifest, { outputDir, format: "png" });
  return pixels(restored.assets[0].absolutePath);
}

function meanAbsDiff(actual, expected) {
  assert.equal(actual.data.length, expected.data.length);
  let total = 0;
  for (let i = 0; i < actual.data.length; i++)
    total += Math.abs(actual.data[i] - expected.data[i]);
  return total / actual.data.length;
}

function alphaChannel(image) {
  const alpha = Buffer.alloc(image.info.width * image.info.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = image.data[i * 4 + 3];
  return alpha;
}

test("optional sharpen and clarity stay off by default and bake into every conversion output", async (t) => {
  const root = await workspace(t);
  const planar = await edgeRaster(64, 48);
  const baseline = await convertImage(planar, {
    projection: "planar",
    layout: "custom",
    format: "png",
    tileSize: 16,
    outputDir: join(root, "planar-off"),
  });
  const zeros = await convertImage(planar, {
    projection: "planar",
    layout: "custom",
    format: "png",
    tileSize: 16,
    sharpen: 0,
    clarity: 0,
    outputDir: join(root, "planar-zero"),
  });
  const baselineRestored = await restoredPixels(
    join(baseline.outputDir, "manifest.json"),
    join(root, "planar-off-restored"),
  );
  const zeroRestored = await restoredPixels(
    join(zeros.outputDir, "manifest.json"),
    join(root, "planar-zero-restored"),
  );
  await equalPixels(baseline.assets.find((asset) => asset.kind === "preview").absolutePath, zeros.assets.find((asset) => asset.kind === "preview").absolutePath);
  assert.deepEqual(baselineRestored.data, zeroRestored.data);
  await equalPixels(
    (await restoreImage(join(baseline.outputDir, "manifest.json"), {
      outputDir: join(root, "planar-off-again"),
    })).assets[0].absolutePath,
    planar,
  );

  const sharpenOnly = await convertImage(planar, {
    projection: "planar",
    layout: "custom",
    format: "png",
    tileSize: 16,
    sharpen: 0.3,
    outputDir: join(root, "planar-sharpen"),
  });
  const clarityOnly = await convertImage(planar, {
    projection: "planar",
    layout: "custom",
    format: "png",
    tileSize: 16,
    clarity: 0.15,
    outputDir: join(root, "planar-clarity"),
  });
  const both = await convertImage(planar, {
    projection: "planar",
    layout: "custom",
    format: "png",
    tileSize: 16,
    sharpen: 0.2,
    clarity: 0.1,
    outputDir: join(root, "planar-both"),
  });
  const sharpenPixels = await restoredPixels(
    join(sharpenOnly.outputDir, "manifest.json"),
    join(root, "planar-sharpen-restored"),
  );
  const clarityPixels = await restoredPixels(
    join(clarityOnly.outputDir, "manifest.json"),
    join(root, "planar-clarity-restored"),
  );
  const bothPixels = await restoredPixels(
    join(both.outputDir, "manifest.json"),
    join(root, "planar-both-restored"),
  );
  assert.ok(meanAbsDiff(sharpenPixels, baselineRestored) > 0.1);
  assert.ok(meanAbsDiff(clarityPixels, baselineRestored) > 0.05);
  assert.ok(meanAbsDiff(bothPixels, sharpenPixels) > 0.02);
  assert.ok(meanAbsDiff(bothPixels, clarityPixels) > 0.02);
  assert.deepEqual(alphaChannel(bothPixels), alphaChannel(baselineRestored));
  assert.notDeepEqual(
    (await pixels(join(both.outputDir, both.manifest.thumbnail.path))).data,
    (await pixels(join(baseline.outputDir, baseline.manifest.thumbnail.path))).data,
  );
  assert.notDeepEqual(
    (await pixels(join(both.outputDir, "previews/400.png"))).data,
    (await pixels(join(baseline.outputDir, "previews/400.png"))).data,
  );

  const deepzoomOff = await convertImage(planar, {
    projection: "planar",
    format: "png",
    tileSize: 16,
    outputDir: join(root, "dz-off"),
  });
  const deepzoomOn = await convertImage(planar, {
    projection: "planar",
    format: "png",
    tileSize: 16,
    sharpen: 0.25,
    clarity: 0.1,
    outputDir: join(root, "dz-on"),
  });
  const deepzoomOffPixels = await restoredPixels(
    join(deepzoomOff.outputDir, "manifest.json"),
    join(root, "dz-off-restored"),
  );
  const deepzoomOnPixels = await restoredPixels(
    join(deepzoomOn.outputDir, "manifest.json"),
    join(root, "dz-on-restored"),
  );
  await equalPixels(
    (await restoreImage(join(deepzoomOff.outputDir, "image.dzi"), {
      outputDir: join(root, "dz-off-dzi"),
    })).assets[0].absolutePath,
    planar,
  );
  assert.ok(meanAbsDiff(deepzoomOnPixels, deepzoomOffPixels) > 0.1);

  const sphere = await wrapRaster(128, 64);
  const sphereOff = await convertImage(sphere, {
    projection: "equirectangular",
    format: "png",
    tileSize: 32,
    outputDir: join(root, "sphere-off"),
  });
  const sphereOn = await convertImage(sphere, {
    projection: "equirectangular",
    format: "png",
    tileSize: 32,
    sharpen: 0.25,
    clarity: 0.12,
    outputDir: join(root, "sphere-on"),
  });
  const sphereOffPixels = await restoredPixels(
    join(sphereOff.outputDir, "manifest.json"),
    join(root, "sphere-off-restored"),
  );
  const sphereOnPixels = await restoredPixels(
    join(sphereOn.outputDir, "manifest.json"),
    join(root, "sphere-on-restored"),
  );
  assert.deepEqual(sphereOffPixels.data, (await pixels(sphere)).data);
  assert.ok(meanAbsDiff(sphereOnPixels, sphereOffPixels) > 0.1);
  assert.notDeepEqual(
    (await pixels(join(sphereOn.outputDir, "previews/400.png"))).data,
    (await pixels(join(sphereOff.outputDir, "previews/400.png"))).data,
  );
  const width = sphereOnPixels.info.width;
  let wrapJump = 0;
  let interiorJump = 0;
  for (let y = 0; y < sphereOnPixels.info.height; y++) {
    const left = (y * width) * 4;
    const right = (y * width + width - 1) * 4;
    wrapJump += Math.abs(sphereOnPixels.data[left] - sphereOnPixels.data[right]);
    interiorJump += Math.abs(
      sphereOnPixels.data[left] - sphereOnPixels.data[left + 4],
    );
  }
  assert.ok(
    wrapJump / sphereOnPixels.info.height <
      interiorJump / sphereOnPixels.info.height + 8,
    "full panoramas should keep a continuous left/right wrap after enhancement",
  );

  const flat = await solid(48, 32, [118, 118, 118]);
  const flatOn = await convertImage(flat, {
    projection: "planar",
    layout: "custom",
    format: "png",
    tileSize: 16,
    sharpen: 0.4,
    clarity: 0.2,
    outputDir: join(root, "flat"),
  });
  await equalPixels(
    (await restoreImage(join(flatOn.outputDir, "manifest.json"), {
      outputDir: join(root, "flat-restored"),
    })).assets[0].absolutePath,
    flat,
  );

  const inputPath = join(root, "cli.png");
  await writeFile(inputPath, planar);
  const nodeCli = await convertImage(planar, {
    projection: "planar",
    layout: "custom",
    format: "png",
    tileSize: 16,
    sharpen: 0.2,
    clarity: 0.1,
    outputDir: join(root, "node-cli"),
  });
  const cliResult = await cli([
    inputPath,
    "--output",
    join(root, "cli-enhanced"),
    "--projection",
    "planar",
    "--layout",
    "custom",
    "--format",
    "png",
    "--tile-size",
    "16",
    "--sharpen",
    "0.2",
    "--clarity",
    "0.1",
    "--quiet",
  ]);
  assert.equal(cliResult.status, 0, cliResult.stderr);
  const nodeCliPixels = await restoredPixels(
    join(nodeCli.outputDir, "manifest.json"),
    join(root, "node-cli-restored"),
  );
  const cliPixels = await restoredPixels(
    join(root, "cli-enhanced", "manifest.json"),
    join(root, "cli-enhanced-restored"),
  );
  assert.deepEqual(cliPixels.data, nodeCliPixels.data);
  const restoreRejected = await cli([
    "restore",
    join(root, "cli-enhanced", "manifest.json"),
    "--output",
    join(root, "cli-restore-rejected"),
    "--sharpen",
    "0.2",
    "--json-errors",
  ]);
  assert.equal(restoreRejected.status, 2);
  assert.equal(JSON.parse(restoreRejected.stderr).code, "INVALID_OPTIONS");
});

test(
  "cubemap enhancement changes faces and the vertical preview strip",
  { skip: !ffmpegAvailable },
  async (t) => {
    const root = await workspace(t);
    const input = await wrapRaster(128, 64);
    const off = await convertImage(input, {
      outputDir: join(root, "cube-off"),
      format: "png",
      faceSize: 32,
      tileSize: 32,
      levels: [32],
    });
    const on = await convertImage(input, {
      outputDir: join(root, "cube-on"),
      format: "png",
      faceSize: 32,
      tileSize: 32,
      levels: [32],
      sharpen: 0.25,
      clarity: 0.1,
    });
    assert.notDeepEqual(
      (await pixels(join(on.outputDir, "tiles/f/l1/1/l1_f_1_1.png"))).data,
      (await pixels(join(off.outputDir, "tiles/f/l1/1/l1_f_1_1.png"))).data,
    );
    assert.notDeepEqual(
      (await pixels(join(on.outputDir, "previews/cube-vertical.png"))).data,
      (await pixels(join(off.outputDir, "previews/cube-vertical.png"))).data,
    );
    const restoredOff = await restoreImage(join(off.outputDir, "manifest.json"), {
      outputDir: join(root, "cube-off-restored"),
      outputWidth: 128,
    });
    const restoredOn = await restoreImage(join(on.outputDir, "manifest.json"), {
      outputDir: join(root, "cube-on-restored"),
      outputWidth: 128,
    });
    assert.ok(
      meanAbsDiff(
        await pixels(restoredOn.assets[0].absolutePath),
        await pixels(restoredOff.assets[0].absolutePath),
      ) > 0.05,
    );
  },
);


