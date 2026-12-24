# API return values

`convertImage(input, options): Promise<ConversionResult>`

| Field        | Type                 | Meaning                                                                                                   |
| ------------ | -------------------- | --------------------------------------------------------------------------------------------------------- |
| `outputDir`    | string               | Final absolute output directory after successful conversion.                                                  |
| `manifest`     | ConversionManifest   | Full description, matching manifest.json in the output directory.                                         |
| `viewerConfig` | ViewerConfig \| null | Compact panorama viewer props; null for planar images.                                                    |
| `calibration` | PanoramaCalibration, optional | GPano pose and initial view, also saved as calibration.json when available. |
| `assets`       | OutputAsset[]        | Metadata for generated files, including manifest.json. Concurrent array order is not a business contract. |

`restoreImage(descriptionPath, options): Promise<RestorationResult>`

| Field          | Type                          | Meaning                                                                                             |
| -------------- | ----------------------------- | --------------------------------------------------------------------------------------------------- |
| `outputDir`      | string                        | Final absolute reconstruction directory.                                                            |
| `width / height` | number                        | Actual main-image size, determined by the selected level and cubemap outputWidth.                   |
| `projection`     | "equirectangular" \| "planar" | Main-image projection; a cubemap restores to equirectangular, with optional faces listed in assets. |
| `assets`         | OutputAsset[]                 | Main image and optional face files. RestorationResult has no manifest or viewerConfig.              |

## Asset and progress metadata

`assets[]` and `onAsset(asset, signal)` use the same `OutputAsset` fields:

| Field                | Meaning                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `kind`                 | tile, preview, thumbnail, descriptor, manifest, image or cube-face.                           |
| `absolutePath`         | Local absolute path: staging during the callback, final in the successful result.             |
| `relativePath`         | POSIX path relative to the output root, suitable for joining to a cloud key prefix; no host.  |
| `contentType / bytes`  | MIME type and actual encoded byte count.                                                      |
| `width / height`       | Optional actual image dimensions; typically absent on descriptors/manifests.                  |
| `face`                 | Optional f/r/b/l/u/d identifier for cube tiles or exported faces.                             |
| `level / row / column` | Optional stored tile coordinates, following the manifest indexBase rather than array offsets. |

`assets` includes the final manifest, but `onAsset` does not emit `manifest.json`. A shared thumbnail/preview is one file event; organize uploads by `relativePath` and manifest references.

`onProgress` receives `{ stage, completedAssets }`. Stages are `decode / project / tiles / previews / restore / complete`. `completedAssets` counts registered written files, potentially including files with pending application callbacks; it is not an upload-success count or a percentage. A stage notification does not replace awaiting the conversion/restoration promise for final success.

## Manifest helpers

| Method                               | Return value and boundary                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `validateManifest(value, pixelLimit?)` | Accepts unknown and returns a validated ConversionManifest. Default pixel limit is 268402689. Does not read files or verify tile presence. |
| `toViewerConfig(manifest)`             | Extracts ViewerConfig from a known valid manifest; null for planar. Parse and validate external JSON before calling it.                    |
