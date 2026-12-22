# 接入自行部署的转换器

现有转换器是 Node.js 库和 CLI，不自带 HTTP 服务。宿主后端封装 `convertImage`、存储切图和预览，再提供 `viewer.json` 或 `viewerConfig + baseUrl`。编辑器不负责后端、鉴权、任务队列、数据库或存储。

```tsx
<PanoEditor
  baseUrl="https://cdn.example.com/tour/"
  onImportPanorama={async (file, { signal, onProgress }) => {
    const body = new FormData();
    body.append("image", file);
    onProgress({ stage: "convert" });
    const response = await fetch("/api/my-panorama-import", {
      method: "POST", body, signal,
    });
    if (!response.ok) throw new Error("转换失败");
    const result: { viewerUrl: string } = await response.json();
    return { viewerUrl: result.viewerUrl };
    // 也可以返回 { viewerConfig, baseUrl: "https://cdn.example.com/output/" }。
  }}
  onPickAsset={async (request) => {
    return myAssetLibrary.pick(request); // 返回素材地址；取消返回 undefined
  }}
/>
```

示例中的 API 和素材库由宿主实现。回调应等到 JSON 和资源可访问后才返回，内部可以使用直传、同步转换、轮询或流式进度。进度为 `{ stage: "upload" | "convert", progress?: number }`，数值范围 0–1，省略数值时显示不定进度。取消会触发 `signal` 并丢弃迟到结果；已经创建的远程任务、文件由宿主清理。

只有提供 `onImportPanorama` 才显示原图导入入口。公开在线页不配置上传或保存回调。嵌入时若用户选择本地目录，也进入本地会话，隐藏宿主上传和保存入口，且不会把本地文件交给宿主素材选择器。
