# Error codes and troubleshooting

Branch on the stable `code`, use `stage` to locate the operation, and read `message` for diagnostics. `cause` retains the original error for local debugging. `toJSON()` and CLI `--json-errors` emit only the following public fields, excluding `cause`:

```json
{
  "name": "ConverterError",
  "code": "OUTPUT_CONFLICT",
  "stage": "output",
  "message": "outputDir must not exist or must be an empty directory."
}
```

| Code                         | Meaning and action                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INVALID_OPTIONS`            | Invalid options, incompatible mode/settings, dimensions or template. Check the options table; select `layout: "custom"` for custom rules.           |
| `INPUT_NOT_FOUND`            | Input image/description is missing, not a regular file or unreadable. Check paths/permissions; descriptions must be smaller than 8 MiB.             |
| `INVALID_IMAGE`              | Image header cannot be identified/decoded. Check file integrity and codec support; inspect `cause`.                                                 |
| `UNSUPPORTED_IMAGE`          | Unsupported format or animated/multipage input. Convert to a supported single-frame raster image first.                                             |
| `INVALID_PROJECTION`         | Panorama is outside the full 2:1 aspect tolerance. Supply an equirectangular panorama; use `planar` for ordinary images.                            |
| `PIXEL_LIMIT_EXCEEDED`       | Input/reconstruction canvas exceeds the pixel limit. Downsize, select a lower restore level, or explicitly raise the limit within available memory. |
| `SHARP_UNAVAILABLE`          | Sharp or its native binary cannot load. Reinstall for the target OS/CPU/libc with optional dependencies; do not copy node_modules across platforms. |
| `FFMPEG_UNAVAILABLE`         | FFmpeg cannot start. Install an executable with v360 and check ffmpegPath / FFMPEG_PATH.                                                            |
| `FFMPEG_FAILED`              | FFmpeg started but failed. Inspect the exit status and bounded diagnostics in message; check filters and dimensions.                                |
| `OUTPUT_CONFLICT`            | Output is nonempty/locked or generated paths collide. Use a fresh empty directory and a unique tile template.                                       |
| `IO_ERROR`                   | Filesystem, encoding or another processing operation failed. Use stage/cause to check parent paths, permissions, disk space and codec limits.       |
| `CALLBACK_FAILED`            | onAsset/onProgress threw. Check application callback logic, upload credentials and client timeouts.                                                 |
| `ABORTED`                    | The abort signal fired. Treat as cancellation; start a new job if needed.                                                                           |
| `TIMEOUT`                    | Job deadline exceeded. Identify the slow stage and adjust resources/deadline; upload callbacks must still honor cancellation and their own timeout. |
| `INVALID_MANIFEST`           | JSON syntax, schema, grid or preview data is invalid. Validate the original manifest instead of guessing fields.                                    |
| `UNSUPPORTED_SCHEMA_VERSION` | Unsupported schemaVersion. Use a compatible reader; do not bypass validation by editing the version number.                                         |
| `INVALID_DZI`                | Invalid DZI XML or unsupported DTD/entities/sparse structure. Supply a complete regular standard DZI.                                               |
| `LEVEL_NOT_FOUND`            | Requested stored level does not exist. Choose tiles.levels[].level or the actual standard DZI level number.                                         |
| `TILE_MISSING`               | Tile is missing/unreadable or escapes the input directory. Check complete downloads, relative layout, permissions and symlinks.                     |
| `INVALID_TILE`               | Tile is corrupt or has dimensions inconsistent with the grid/overlap. Re-download/regenerate it and check the description.                          |

```ts
import { convertImage, ConverterError } from "@ericchen1990/pano-converter";

try {
  await convertImage("./room.jpg", { outputDir: "./output/room" });
} catch (error) {
  if (error instanceof ConverterError) {
    console.error(error.toJSON());
    // Update application failure/cancellation status and clean this upload prefix by error.code.
  }
  throw error;
}
```

Common integration symptoms:

| Symptom                            | Check first                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Misaligned tiles or frontend 404s  | Use viewerConfig and check row/column order, sphere indexBase and relative cloud layout. Do not pass the full manifest to Scenes.           |
| Missing CMS thumbnail              | Default WebP retains legacy preview paths. Custom paths/formats require CMS to consume thumbnail.path instead of hardcoded legacy paths.    |
| High reconstruction memory         | Choose a lower level or smaller cubemap outputWidth. Concurrency bounds active work, not the full RGBA canvas allocation.                   |
| Job does not finish                | Check that upload callbacks settle; forward the signal and set client timeouts. The library waits for active callbacks before safe cleanup. |
| Reconstruction dimensions rejected | WebP limits each side to 16383, JPEG to 65535, and FFmpeg v360 output to 32767. Select PNG, a lower level or smaller projection dimensions. |
| Shell cannot find the command      | Open the command for your package manager in the command-line section, or install the CLI globally. |
