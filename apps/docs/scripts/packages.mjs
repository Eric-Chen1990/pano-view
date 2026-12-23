import { resolve } from "node:path";

export const products = {
  viewer: { directory: "react", name: "@ericchen1990/pano-view" },
  editor: { directory: "editor", name: "@ericchen1990/pano-editor" },
  converter: { directory: "converter", name: "@ericchen1990/pano-converter" },
};

export function packageRoot(product) {
  const { name, directory } = products[product];
  return process.env.PANO_DOCS_PACKAGE_DIR
    ? resolve(process.env.PANO_DOCS_PACKAGE_DIR, name)
    : resolve("../../packages", directory);
}
