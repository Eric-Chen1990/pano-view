# 安装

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

需要 Node.js >=20.19。立方体转换和立方体还原为球面需要外部 FFmpeg，且必须包含 `v360` 滤镜。通过系统包管理器安装；可用 `ffmpegPath` 或 `FFMPEG_PATH` 指定程序路径。球面和平面操作无需 FFmpeg。

Sharp 是运行时依赖，不内联到 JavaScript 构建产物中。包管理器根据安装目标的操作系统、CPU、Linux libc 选择可选原生包。请在部署目标安装依赖，或正确配置跨平台安装；不要将 macOS/Windows 的 `node_modules` 复制到 Linux。glibc 和 musl 需要各自的二进制。详见 [Sharp 安装说明](https://sharp.pixelplumbing.com/install/)。本包不分发 FFmpeg 或原生二进制。
