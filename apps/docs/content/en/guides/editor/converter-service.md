# Connect your converter service

The converter is a Node.js library/CLI, not an HTTP server. Your backend wraps `convertImage`, stores the output, and exposes either `viewer.json` or a `viewerConfig` with its resource root. The editor owns no backend, storage, authentication or job polling.

```tsx
<PanoEditor
  baseUrl="https://cdn.example.com/tour/"
  onImportPanorama={async (file, { signal, onProgress }) => {
    const body = new FormData();
    body.append("image", file);
    onProgress({ stage: "convert" }); // indeterminate until the host reports progress
    const response = await fetch("/api/my-panorama-import", {
      method: "POST", body, signal,
    });
    if (!response.ok) throw new Error("Conversion failed");
    const result: { viewerUrl: string } = await response.json();
    return { viewerUrl: result.viewerUrl };
    // Or return { viewerConfig: result.viewerConfig, baseUrl: result.publicRoot }.
  }}
  onPickAsset={async ({ kind, sceneId, hotspotId, field, currentUrl }) => {
    return myAssetLibrary.pick({ kind, sceneId, hotspotId, field, currentUrl });
    // Return a persistent resource URL; return undefined to cancel.
  }}
/>
```

The sample endpoints and asset library belong to the host. Return from `onImportPanorama` only when the resulting JSON and assets are available. The host can implement direct uploads, synchronous conversion, job polling or streaming progress inside this callback. `onProgress({stage: "upload" | "convert", progress?: number})` takes an optional 0–1 fraction. Cancellation aborts the signal and discards late results; cleanup of already-created remote jobs/assets remains the host's responsibility.

Only a supplied `onImportPanorama` enables original-image import. The public local editor supplies no upload or save callbacks. Selecting a local directory in an embedded editor also enters a local-only session: host import/save controls are hidden, and local files are not passed to host resource pickers.
