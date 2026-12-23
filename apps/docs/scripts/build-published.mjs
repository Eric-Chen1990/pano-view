import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { products } from "./packages.mjs";

const registry = "https://registry.npmjs.org";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const shell = process.platform === "win32";
// pnpm run copies its own settings into npm_config_*. npm does not recognize
// those keys and warns on every invocation.
const npmEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^npm_config_/i.test(key)),
);
const directory = await mkdtemp(join(tmpdir(), "pano-docs-stable-"));
try {
  const versions = Object.fromEntries(await Promise.all(Object.values(products).map(async ({ name }) => {
    const output = execFileSync(npm, ["view", name, "dist-tags.latest", "--json", "--registry", registry], {
      encoding: "utf8", shell, env: npmEnv,
    });
    const version = JSON.parse(output);
    assert.match(version, /^\d+\.\d+\.\d+$/, "Expected a stable version for " + name);
    return [name, version];
  })));
  await writeFile(join(directory, "package.json"), JSON.stringify({ private: true, dependencies: versions }));
  execFileSync(npm, ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--registry", registry], {
    cwd: directory, stdio: "inherit", shell, env: npmEnv,
  });
  const modules = join(directory, "node_modules");
  for (const [name, version] of Object.entries(versions)) {
    const manifest = JSON.parse(await readFile(join(modules, name, "package.json"), "utf8"));
    assert.equal(manifest.name, name);
    assert.equal(manifest.version, version);
  }
  console.log("Latest stable npm packages", versions);
  const env = { ...process.env, PANO_DOCS_PACKAGE_DIR: modules };
  execFileSync(pnpm, ["typecheck"], { env, stdio: "inherit", shell });
  execFileSync(pnpm, ["build"], { env, stdio: "inherit", shell });
} finally {
  await rm(directory, { recursive: true, force: true });
}
