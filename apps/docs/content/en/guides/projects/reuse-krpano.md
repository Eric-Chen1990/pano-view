# Reuse existing krpano tile output

Pano View can render a krpano-style cube-tile pyramid in a React application.
Copy the values from your krpano XML rather than assuming the package default
path layout:

| krpano XML | Pano View prop |
| --- | --- |
| cube url | urlTemplate |
| cube multires | multires |
| preview url | previewUrl |
| preview striporder | previewFaceOrder |

Read the [krpano migration guide](/@lang/guides/viewer/krpano-migration). Pano View supports this tile
output format, but is not a krpano plugin, wrapper, replacement, or affiliated
project.
