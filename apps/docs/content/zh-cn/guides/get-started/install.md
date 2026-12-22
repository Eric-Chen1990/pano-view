# 安装

在宿主应用中安装 [@ericchen1990/pano-view](./packages/react/README.zh-CN.md)。对等依赖是否自动安装取决于包管理器及其配置；请按[包 README](./packages/react/README.zh-CN.md#对等依赖)中的版本范围确认所需依赖已安装。
[@ericchen1990/pano-converter](./packages/converter/README.zh-CN.md#安装) 的安装说明在它自己的 README 中。

<details name="pano-view-install" open>
<summary>npm</summary>

```bash
npm install @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>pnpm</summary>

```bash
pnpm add @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>yarn</summary>

```bash
yarn add @ericchen1990/pano-view
```

</details>
<details name="pano-view-install">
<summary>bun</summary>

```bash
bun add @ericchen1990/pano-view
```

</details>

使用内置 HTML 叠加层（视频控件、字幕、tooltip、右键菜单或 WebVR UI）时，在宿主应用中导入一次样式表。WebGL 全景本身不依赖该文件。

```ts
import "@ericchen1990/pano-view/styles.css";
```

支持的 React、Three.js、React Three Fiber、Drei 与 XR 范围、Next.js 用法和完整 API 见[包 README](./packages/react/README.zh-CN.md)。
