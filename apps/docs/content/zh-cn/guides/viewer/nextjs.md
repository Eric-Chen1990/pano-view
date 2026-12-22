# Next.js 与 SSR

组件入口标记为客户端模块，应在 Client Component 边界内渲染。服务端加载配置时使用 `@ericchen1990/pano-view/data`。全景资源由浏览器加载；查看器本身无需 API 密钥，资源服务器仍需配置正确的访问权限与 CORS。

在 Client Component 或全局 CSS 中导入一次样式表：

```ts
import "@ericchen1990/pano-view/styles.css";
```

见 [样式表（HTML 叠加层）](#样式表html-叠加层)。
