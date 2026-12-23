# 常见问题与故障排查

## 为什么推荐立方体瓦片？

[`Tile`](#tile) 根据视野和缩放加载立方体瓦片，可避免将完整全景作为单张超大纹理加载，并避开当前球面渲染在极点附近的瑕疵。已有等距圆柱瓦片可使用 [`SphereTile`](#球面多分辨率瓦片)，同样支持按视野加载；瓦片化本身不会消除球面极点附近的渲染瑕疵。`Sphere` 适合尺寸可控的单张图像。预览图用于改善首次显示速度，仍应控制其尺寸。详见 [Sphere](#sphere)。

## 没有数据库，怎样发布多个场景？

保留转换目录结构，编写引用各 `viewer.json` 的 `project.json`，用 `loadPanoProject` 和 `ProjectScenes` 展示。将 React 构建产物和资源上传到静态托管即可。部署到 `/demo/` 等子目录时，项目入口也要带正确前缀；项目内部优先用相对地址。

## JSON 或纹理跨域加载失败？

先看浏览器 Network 与 Console，确认具体失败的是配置、预览还是瓦片。服务端/CDN 必须允许前端 origin 读取这些资源。公开资源可以使用 `Access-Control-Allow-Origin: *`；携带 Cookie 等凭据时必须使用明确允许的 origin 和 `Access-Control-Allow-Credentials: true`，动态响应 origin 时设置 `Vary: Origin`。浏览器可能只向 JavaScript 暴露 `Failed to fetch`，库不会据此断言原因。

`no-cors` 得到不可读取的 opaque 响应，不能解析 JSON，也不能用于需要 CORS 的 WebGL 纹理。应修改服务器配置，不能靠前端关闭安全检查。详见 [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) 和 [WebGL 纹理](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/Tutorial/Using_textures_in_WebGL)。

S3 控制台的公开读取 CORS 示例（替换成实际网站 origin）：

```json
[{
  "AllowedOrigins": ["https://app.example.com"],
  "AllowedMethods": ["GET", "HEAD"],
  "AllowedHeaders": ["Authorization"]
}]
```

CORS 不授予对象读取权限。使用 CDN 时也需确保实际响应带有正确头。参阅 [S3 CORS 官方说明](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html)。

## 404 或请求地址看起来不对？

比较 Network 中的完整 URL 与云端对象 key，检查 `baseUrl`、多一层目录、大小写及文件名。只换域名或前缀时调整根地址；内部文件也改名时使用资源映射。保留转换器的模板，尤其注意 `%v_%h` 与 `%h_%v` 的区别。

## 报 INVALID_JSON，响应却是 200？

打开响应正文检查是否为 HTML。常见原因是 SPA fallback 把不存在的 JSON 路径返回为首页，或认证系统重定向到登录页。修正配置地址和静态路由；HTTP 200 不代表内容一定是 JSON。

## JSON 正常，图片却是 401/403 或签名过期？

配置认证与图片读取权限分别处理。`requestInit` 的头和凭据只用于 JSON；配置 URL 的 token 不会自动附加到瓦片。为图片提供可用的公开 URL、签名 URL 或适合应用的认证访问方案。异步取得签名后再加载/映射，签名过期后重新获取；不要把临时凭据永久写入转换 JSON。

## 配置加载成功，为什么画面仍是空白？

检查 `PanoViewer` 的容器是否有非零高度、纹理是否成功，以及 Console 中的 WebGL 错误。保持 React、Three.js 和 React Three Fiber 单一副本。纯数据加载成功不代表资源可绘制，应观察 `onSceneReady` 和 `onTransitionError`。

## 预览正常，高清缺失或错位？

检查瓦片是否全部上传，使用实际层级尺寸及转换输出的 `urlTemplate`、`previewFaceOrder`、`indexBase`。不要假定层级总能乘二或混淆从零开始的逻辑地址与存储编号；自定义 resolver 需要返回原文件对应的地址。

## 热点不显示，或点击不跳转？

检查所属场景、`visible`、`interactive`、`pointerEvents`、角度与资源请求。场景过渡时热点会暂时隐藏。场景 ID 和热点 ID 按各自范围唯一，`action.sceneId` 必须存在；`preventDefault()` 会取消默认动作。未配置 action 的文本只是文字，不会自动创建弹窗。

## 音视频没有播放？

使用点击/键盘等用户手势触发播放，检查格式和权限，并用 `onHotspotError` 查看失败。浏览器可阻止非静音自动播放；隐藏的标签页和设备规则也可能影响播放。组件不会绕过浏览器限制。

## 双击本地 HTML、混合内容、缓存或版本问题？

通过本地 HTTP(S) 服务预览，不使用 `file://`。HTTPS 页面使用 HTTPS 资源。采用带版本的资源目录，并协调项目 JSON 与图片的缓存，避免旧配置请求新目录。`UNSUPPORTED_SCHEMA_VERSION` 需要匹配支持的配置版本；平面图没有 `viewer.json`，需要平面查看器。

转换阶段的问题另见 [converter 错误码与故障排查](../converter/README.zh-CN.md#错误码与故障排查)。

## 相机中心范围

`PanoViewer`、`Scenes` 的每个场景及 `project.json` 的每个场景均支持可选的 `viewLimits`：

```ts
viewLimits: {
  yaw: { min: 170, max: -170 },
  pitch: { min: -30, max: 45 },
  fov: { min: 40, max: 90 },
}
```

角度单位为度。Yaw 上下限在 −180…180 内；min > max 表示跨接缝，−180…180 表示完整一圈。Pitch 在 −90…90、FOV 在 1…179 内，均要求 min ≤ max。相等时锁定该轴。场景逐轴覆盖播放器设置；未配置的轴继承播放器，FOV 最后回退到原有 `minFov` / `maxFov`（默认 30 / 100）。范围限制相机中心，覆盖鼠标、触摸、键盘、惯性、自动旋转、陀螺仪及视角导航 API，不保证整个可见画面不超界。显式配置的轴即使启用 `bouncingLimits` 也使用硬边界。Yaw 动画沿允许区间插值，不走穿过禁区的最短路径；沉浸式 WebXR 继续由头显控制姿态。

新场景接管画面时先应用范围，再设置初始视角。实时修改会取消导航与惯性、收回越界视角，不修改保存的初始视角或重新加载纹理。移除场景范围时恢复播放器设置。

## 热点交互事件与自定义动作

`events` 为 `click`、`pointerenter`、`pointerleave` 分别绑定一个动作。三个事件均支持 `scene`、`view`、`popup` 和 `{ type: "custom", actionId, params? }`。`params` 是 JSON 对象；函数、凭据、API 实现和表单定义由宿主维护。参数内的字符串不作为素材解析或打包。

```json
{"events":{"click":{"type":"scene","sceneId":"hall"},"pointerenter":{"type":"custom","actionId":"product.preview","params":{"visible":true}},"pointerleave":{"type":"custom","actionId":"product.preview","params":{"visible":false}}}}
```

旧 `action` 继续作为点击动作的后备，`events.click` 优先；编辑或清除点击时移除旧字段。打开项目不自动迁移。新事件配置需要升级后的播放器。编辑器保存 `schemaVersion: 2`，查看器仍可打开 v1 项目。没有点击动作的媒体继续切换播放，悬停没有默认动作。

事件也可以是一层条件 `{ type: "branch", when, then, else? }`。`when` 为 `{ type: "sceneVisited", sceneId }` 或 `{ type: "tourPlaying" }`。`then` 必填，`else` 可省略，两侧都不能再嵌套条件。传送门点击仍然必须直接指向场景。宿主回调先执行；回调允许后，播放器读取实时访问记录，并只在导览状态为 `playing` 时认为导览正在播放，然后只执行选中的动作。未命中且没有 `else` 时不执行任何动作，也不切换媒体播放。`ProjectHotspotAction` 包含新的 `branch` 变体，对动作类型做穷举判断时必须处理它。只有作者设置了分支，项目里才会出现该字段。

`ProjectScenes.onHotspotEvent(event)` 提供 `trigger`、`sceneId`、`hotspot`、`interaction` 和 `preventDefault()`。点击时先调用它，再调用原有 `onHotspotClick`，任一回调均可取消动作。`onCustomAction(event)` 额外提供 `action`，支持返回 Promise。宿主按稳定的 `action.actionId` 分发，校验业务参数，对未知动作抛出错误。缺少执行器、同步异常和 Promise 拒绝进入附带 `trigger` 的 `onHotspotError`。请求、鉴权、取消、防重复和迟到响应由宿主负责；各事件独立分发，不自动重试。

悬停按整个热点的边界触发一次，跳过触屏和键盘焦点，并遵循可见性、指针交互设置。切换场景、隐藏和卸载仅清理状态，不执行离开动作。原有 tooltip 行为独立保留。自定义渲染器需同时转发 `context.onHoverChange(hovered, interaction)` 和 `context.onClick`；调用 `context.renderDefault()` 会自动接线。
