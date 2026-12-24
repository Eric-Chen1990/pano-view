# 上传和保存数据

```ts
const prefix = `panoramas/${panoramaId}/${conversionId}/`;
const result = await convertImage(localInputPath, {
  outputDir: localOutputDir,
  onAsset: async (asset, signal) => {
    await storage.uploadFile({
      localPath: asset.absolutePath,
      key: prefix + asset.relativePath,
      contentType: asset.contentType,
      signal,
    });
  },
});

// 所有图片和 DZI 描述文件的回调完成后，才上传清单并更新数据库。
await storage.uploadJson(prefix + "manifest.json", result.manifest);
await db.savePanorama({
  id: panoramaId,
  assetPrefix: prefix,
  manifestKey: prefix + "manifest.json",
  schemaVersion: result.manifest.schemaVersion,
  viewerConfig: result.viewerConfig,
  thumbnailPath: result.manifest.thumbnail.path,
});
```

`storage`、`db`、ID 和存储前缀均为业务代码示例。`onAsset` 以受限并发执行，库会等待它完成；回调包含瓦片、预览、缩略图、DZI 描述文件和前端 `viewer.json`，不包含最终 `manifest.json`。一个小预览兼作缩略图时，只回调一次。转换成功后再上传完整清单。

回调中的绝对路径指向临时工作目录，仅保证在该次异步回调期间有效；必须等待上传/读取完成再返回，不要删除或修改这些文件。成功返回的 `result.assets` 使用最终绝对路径。标准 Deep Zoom 在原生金字塔完成后逐文件回调；自定义模式在各瓦片编码完成后回调。

回调报错会使任务失败。库不回滚已上传的云文件；请使用独立转换前缀，由业务清理失败上传、更新状态，并在不再需要时删除成功的本地输出。取消或超时会停止调度、终止 FFmpeg，等待活跃原生任务和回调后清理工作目录。上传客户端应使用回调提供的信号及自身超时；永不结束的回调无法由库安全地强制清理。

存在标定数据时，`calibration.json` 也作为 descriptor 传给 `onAsset`。供编辑器导入时，将它与 `viewer.json` 放在同一目录。
