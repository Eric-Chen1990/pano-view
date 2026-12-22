# Install

<details name="pano-converter-install" open>
<summary>npm</summary>

```sh
npm install @ericchen1990/pano-converter
```

</details>
<details name="pano-converter-install">
<summary>pnpm</summary>

```sh
pnpm add @ericchen1990/pano-converter
```

</details>
<details name="pano-converter-install">
<summary>yarn</summary>

```sh
yarn add @ericchen1990/pano-converter
```

</details>
<details name="pano-converter-install">
<summary>bun</summary>

```sh
bun add @ericchen1990/pano-converter
```

</details>

Requires Node.js >=20.19. Cubemap conversion and cubemap-to-equirectangular reconstruction additionally require an external FFmpeg executable with the `v360` filter. Install it with your OS package manager; set `ffmpegPath` or `FFMPEG_PATH` if it is not on `PATH`. Equirectangular and planar operations do not use FFmpeg.

Sharp is a normal runtime dependency, external to the JS bundle. Its optional packages select the native binary for the installation OS/CPU/libc. Install dependencies on the deployment target or configure your package manager for cross-target installation; do not copy macOS/Windows `node_modules` into Linux. Both Linux glibc and musl require their matching binaries. See [Sharp installation](https://sharp.pixelplumbing.com/install/). This package does not bundle FFmpeg or native binaries.
