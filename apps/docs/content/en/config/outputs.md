# Converter output and map sources

Each converted panorama has a `viewer.json` that describes the scene source. A planar image can have a `manifest.json` with levels, paths, and tile dimensions. Standard Deep Zoom output includes `image.dzi`, the XML descriptor for the tile pyramid. Use the descriptor or manifest expected by the consumer. See [conversion output](/@lang/guides/converter/output) and [manifest examples](/@lang/guides/converter/json-examples).

Map sources are runtime inputs for the viewer and editor. Keep provider keys and tile endpoints with the host configuration. The project stores placement, selected source ID, and display preferences. See [basemap settings](/@lang/guides/viewer/online-map).
