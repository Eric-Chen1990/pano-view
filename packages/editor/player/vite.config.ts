import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const reactRoot = fileURLToPath(
  new URL("../../react/src/index.ts", import.meta.url),
);
const reactData = fileURLToPath(
  new URL("../../react/src/data.ts", import.meta.url),
);
const reactUi = fileURLToPath(new URL("../../react/src/ui.ts", import.meta.url));
const reactStyles = fileURLToPath(
  new URL("../../react/src/styles.css", import.meta.url),
);
const reactUiStyles = fileURLToPath(
  new URL("../../react/src/ui/styles.css", import.meta.url),
);

/** Drop XR emulator room captures from the standalone tour player. */
function stubXrEmulationCaptures(): Plugin {
  const rooms =
    /(?:^|[\\/])(living_room|meeting_room|music_room|office_large|office_small)\.json$/;
  const virtual = "\0pano-empty-xr-capture";
  return {
    name: "stub-xr-emulation-captures",
    enforce: "pre",
    resolveId(id, importer) {
      if (id === virtual) return virtual;
      const path = id.split("?")[0]!.replace(/\\/g, "/");
      const fromCaptures = (importer ?? "").replace(/\\/g, "/").includes("/captures/");
      if (fromCaptures && rooms.test(path)) return virtual;
    },
    load(id) {
      if (id !== virtual) return;
      return "export default { type: \"room\", version: 0, spatialEntities: [] };";
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), stubXrEmulationCaptures()],
  publicDir: "public",
  resolve: {
    dedupe: [
      "react",
      "react-dom",
      "three",
      "@react-three/fiber",
      "@react-three/drei",
      "@react-three/xr",
    ],
    alias: [
      {
        find: /^@ericchen1990\/pano-view\/ui\/styles\.css$/,
        replacement: reactUiStyles,
      },
      {
        find: /^@ericchen1990\/pano-view\/ui$/,
        replacement: reactUi,
      },
      {
        find: /^@ericchen1990\/pano-view\/data$/,
        replacement: reactData,
      },
      {
        find: /^@ericchen1990\/pano-view\/styles\.css$/,
        replacement: reactStyles,
      },
      {
        find: /^@ericchen1990\/pano-view$/,
        replacement: reactRoot,
      },
    ],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "player",
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        entryFileNames: "player/[name]-[hash].js",
        chunkFileNames: "player/[name]-[hash].js",
        assetFileNames: "player/[name]-[hash][extname]",
      },
    },
  },
});
