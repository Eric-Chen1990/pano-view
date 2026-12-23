import type { Config } from "@react-router/dev/config";
import { vercelPreset } from "@vercel/react-router/vite";
import { readFile } from "node:fs/promises";

export default {
  ssr: false,
  presets: [vercelPreset()],
  async prerender() {
    return JSON.parse(await readFile(".generated/paths.json", "utf8")) as string[];
  },
} satisfies Config;
