# Embed in React

Install the editor and compatible `@ericchen1990/pano-view` peer dependencies. Import both stylesheets once. The editor ships scoped CSS and needs no Tailwind setup in the host.

```tsx
import { PanoEditor } from "@ericchen1990/pano-editor";
import type { PanoProjectDefinition } from "@ericchen1990/pano-view/data";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-editor/styles.css";

export function Authoring({ project }: { project: PanoProjectDefinition }) {
  return (
    <PanoEditor
      defaultValue={project}
      baseUrl="https://cdn.example.com/tour/"
      style={{ height: 780 }}
      onSave={async (updated) => {
        const response = await fetch("/api/my-project", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updated),
        });
        if (!response.ok) throw new Error("Could not save project");
      }}
    />
  );
}
```

Use `value` and `onChange` for a controlled document, or `defaultValue` for an internally owned document. Do not supply both. `onChange` returns authoring snapshots, including an empty `scenes` list after removing the last scene. Host save and project ZIP export accept an empty scene list. Standalone JSON and website ZIP exports require at least one scene. Camera browsing, selection, media playback and unfinished geometry are not saved in the document.

Changing the host's project should remount the editor with a React `key` for that project. External controlled document replacements reset history. Acknowledging an `onChange` snapshot preserves history. Editor instances have separate state, local file maps and cancellation.
