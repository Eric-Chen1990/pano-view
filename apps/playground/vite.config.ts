import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "vite";
import { playgroundAiDocs } from "./ai-docs-plugin";
import { assetProxy, devAssetProxy, playgroundAssets } from "./assets-plugin";
import { playgroundSeo } from "./seo-plugin";

export default defineConfig(({ command, isPreview }) => {
  const localDocsOrigin = command === "serve" && !isPreview ? "http://localhost:5174" : "";
  const docsOrigin = process.env.PANO_DOCS_ORIGIN || localDocsOrigin;
  if (docsOrigin) process.env.PANO_DOCS_ORIGIN = docsOrigin;

  return {
    appType: "mpa",
    define: {
      "process.env.PANO_PLAYGROUND_ORIGIN": JSON.stringify(process.env.PANO_PLAYGROUND_ORIGIN || ""),
      "process.env.PANO_DOCS_ORIGIN": JSON.stringify(docsOrigin),
    },
    build: {
      rollupOptions: {
        input: [
          fileURLToPath(new URL("./index.html", import.meta.url)),
          fileURLToPath(new URL("./guide.html", import.meta.url)),
        ],
      },
    },
    plugins: [react(), tailwindcss(), basicSsl(), playgroundAssets(), playgroundSeo(), playgroundAiDocs()],
    publicDir: command === "serve" && !isPreview ? "public" : false,
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: devAssetProxy,
    },
    preview: {
      proxy: assetProxy,
    },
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
          find: /^@ericchen1990\/pano-view\/blur-editor\/styles\.css$/,
          replacement: fileURLToPath(new URL("../../packages/react/src/blur/editor.css", import.meta.url)),
        },
        {
          find: /^@ericchen1990\/pano-view\/blur-editor$/,
          replacement: fileURLToPath(new URL("../../packages/react/src/blur-editor.ts", import.meta.url)),
        },
        {
          find: /^@ericchen1990\/pano-view\/ui\/styles\.css$/,
          replacement: fileURLToPath(new URL("../../packages/react/src/ui/styles.css", import.meta.url)),
        },
        {
          find: /^@ericchen1990\/pano-view\/ui$/,
          replacement: fileURLToPath(new URL("../../packages/react/src/ui.ts", import.meta.url)),
        },
        {
          find: /^@ericchen1990\/pano-editor\/styles\.css$/,
          replacement: fileURLToPath(
            new URL("../../packages/editor/src/styles.css", import.meta.url),
          ),
        },
        {
          find: /^@ericchen1990\/pano-editor$/,
          replacement: fileURLToPath(
            new URL("../../packages/editor/src/index.ts", import.meta.url),
          ),
        },
        {
          find: /^@ericchen1990\/pano-view\/data$/,
          replacement: fileURLToPath(
            new URL("../../packages/react/src/data.ts", import.meta.url),
          ),
        },
        {
          find: /^@ericchen1990\/pano-view\/styles\.css$/,
          replacement: fileURLToPath(
            new URL("../../packages/react/src/styles.css", import.meta.url),
          ),
        },
        {
          find: /^@ericchen1990\/pano-view$/,
          replacement: fileURLToPath(
            new URL("../../packages/react/src/index.ts", import.meta.url),
          ),
        },
      ],
    },
  };
});
