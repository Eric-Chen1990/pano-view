# @ericchen1990/pano-editor

[搭建和编辑双场景全景导览](https://pano-view-playground.vercel.app/zh-cn/guides/react-360-virtual-tour) · [AI 快速入门（英文）](https://pano-view-playground.vercel.app/ai-docs/editor.md)

可嵌入的 React 漫游编辑器，支持场景、初始视角、九种热点、场景跳转，以及可选的平面图。输出沿用 `schemaVersion: 1` 的 `project.json`，可交给现有 `loadPanoProject` 与 `ProjectScenes` 播放。

[English](./README.md)

## 在线编辑本地项目

运行 `pnpm dev`，访问 `/editor`，即可编辑内置的双场景示例。在入口场景选中图片或视频热点，即可调整四角或旋转。页面提供已转换好的示例 ZIP，解压后可直接打开项目目录或测试拖放，无需先运行转换器。

使用自己的素材时，先在本地使用 `pano-convert` 生成切图，再选择整个项目根目录：

```text
tour/
  project.json              # 首次使用可没有；导出后放回这里
  panoramas/lobby/
    viewer.json
    tiles/...
    previews/...
  media/marker.svg
```

根目录已有 `project.json` 时直接打开，否则从目录内的 `viewer.json` 选择场景。所选目录应包含瓦片、预览与热点素材；资源缺失会显示具体路径，不会回退请求在线编辑器服务器。

“添加场景”和“替换场景源”区分“本地文件夹”和“在线 URL”。在线入口需填写直接返回 viewer.json 的完整 HTTP(S) 地址；演示页使用无需登录的公开资源，预览图和全部瓦片也需在线可访问。跨站服务器需配置 CORS，HTTPS 编辑器应使用 HTTPS 资源。素材目录地址通常留空，默认从 viewer.json 所在目录解析相对路径；导出 JSON 不会下载或打包在线素材。

本地入口支持拖入或选择包含 `viewer.json`、预览和瓦片的文件夹，原有 URL 入口保留。添加会导入目录内的全部场景并保留当前编辑内容；替换要求目录内只有一个 `viewer.json`。追加目录使用独立的 `imports/<id>/<目录名>/` 路径，避免同名文件冲突。导出 JSON 不打包素材；自行托管时应按导出的场景源路径放置这些目录。

浏览器在本机读取选中的文件，用临时地址预览。会话不上传文件，也不写源文件或云端草稿。也可仅导出 JSON，放回原根目录并保持资源目录结构；仅导出 JSON 不会复制素材。

传入 `draftKey` 后，非受控编辑器会把草稿写入 IndexedDB。受控文档，以及带有 `onSave`、`onImportPanorama` 或资源选择回调的宿主会话不会使用它。这个键用来区分工作区，不是文件夹名称。草稿保存项目、当前场景、目录指纹和被引用的散落媒体，不保存瓦片树、远程全景、临时地址、底图密钥或撤销历史。刷新后可以选择恢复、暂不恢复或删除。恢复后散落媒体可以立即预览，并要求重新关联各个全景目录；目录中的 `viewer.json` 必须与草稿一致，编辑器不会用磁盘上的项目替换草稿。空间不足或存储不可用时会保留上一份完整草稿，并提示导出。保存和导出仍使用严格校验。

本地模式面向支持目录选择的桌面浏览器，仅接收已经转换好的 `tile` / `sphereTile`，不在浏览器中转换原始全景图片。

本地 iframe 只作静态预览，禁用脚本和表单；导出的 JSON 保留原始沙箱设置，宿主接入模式维持查看器原有行为。

## 嵌入 React 项目

安装编辑器及兼容的 `@ericchen1990/pano-view` 对等依赖，导入两份样式。编辑器 CSS 带独立作用域，宿主无需配置 Tailwind。

```tsx
import { PanoEditor } from "@ericchen1990/pano-editor";
import "@ericchen1990/pano-view/styles.css";
import "@ericchen1990/pano-editor/styles.css";

<PanoEditor
  defaultValue={project}
  baseUrl="https://cdn.example.com/tour/"
  locale="zh-CN"
  style={{ height: 780 }}
  onSave={async (updated) => {
    const response = await fetch("/api/my-project", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    if (!response.ok) throw new Error("保存失败");
  }}
/>
```

受控模式使用 `value/onChange`，非受控模式使用 `defaultValue`，不要同时提供。`onChange` 返回编辑草稿；删掉最后一个场景后可以是空场景列表，但保存、导出要求至少一个有效场景。浏览视角、选中状态、预览播放和未完成绘制不写进文档。

宿主切换项目时通过不同的 React `key` 重新挂载组件。外部替换受控文档会清空历史，正常回传 `onChange` 的文档保留历史。多个实例的文档、文件映射和取消状态相互独立。

## 接入自行部署的转换器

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

## 接口与定制

| 属性 | 用途 |
| --- | --- |
| `value/defaultValue/onChange` | 复用现有 `PanoProjectDefinition`。 |
| `baseUrl` | HTTP(S) 项目资源根目录，默认宿主页面所在目录。 |
| `requestInit/resolveAssetUrl` | 复用查看器的 JSON 请求选项和同步资源映射；运行时映射结果不写回文档。 |
| `resolvePopupAssetUrl` | 与查看器加载器相同的弹窗媒体地址映射。 |
| `onImportPanorama` | 宿主负责 `File` → `PanoProjectSceneDefinition["source"]`。 |
| `onPickAsset` | 收到素材种类、场景/热点 ID、字段和当前地址，返回持久地址或 `undefined`。`field` 常见值为热点侧的 `src`、`poster`、`icon`、`playingIcon`、`graphic.src`、`tooltip.image`、`cursor`，以及平面图的 `map.image` / `map.icon`。`kind` 为 `image` \| `video` \| `audio` \| `document`。 |
| `onPickPopupAsset` | 弹窗内容块选材；请求含 `kind`、`popupId`、`blockId`、`field: "src" \| "poster"`、可选 `currentUrl`。 |
| `onSave` | 接收校验后的项目，失败保留未保存状态。 |
| `customActions` | 注入可配置的自定义动作定义（`id`、`label`、`fields` 等）。 |
| `onPreviewCustomAction` | 编辑器内测试自定义动作时的宿主分发器。 |
| `locale` | 默认 `en`，支持 `zh-CN`。 |
| `className/style` | 设置尺寸和宿主样式。 |

主题变量为 `--pne-bg`、`--pne-panel`、`--pne-text`、`--pne-muted`、`--pne-border`、`--pne-accent`、`--pne-brand`。全屏作用于整个编辑器，弹层仍在全屏元素内。

可以选择多个场景，只修改勾选的初始水平角、垂直角或视场角，也可以一次复制这些场景并一步撤销。副本使用新的场景和热点 ID。被复制的一组场景之间的跳转会指向对应副本；组外目标、共享弹窗和媒体路径保持不变。复制不会新增地图点位，也不改变起始场景或导览顺序。

在当前场景中可以选择多个热点，统一设置可见性和可交互性，或复制到一个或多个场景。复制保留几何、样式、动作和媒体引用，并生成新 ID。如果热点会指向目标场景自身，或引用缺失的场景、弹窗，对话框会列出原因并跳过这些组合。每次确认只产生一步撤销；没有变化时不新增历史。

平面图或在线地图至少有两个点位时，可以使用“建议场景链接”。建议只使用项目里已有的点位。平面图距离是按原图宽高修正后的对角线百分比；地理距离在同一坐标系内以米计算。可以限制邻居数量和最大距离，并分别取消每个方向。已有箭头、传送门和旧版场景动作会被保留。缺少朝向或虚拟北时会提示校准，而不会直接生成。确认后写入可编辑的箭头热点和场景点击；再次运行不会重复创建。独立网站即使隐藏在线底图，仍可通过这些热点切换场景。

左侧按“场景 → 热点”展示层级，可展开当前场景查看、编辑或删除其热点。右键场景、热点、地图点位或共享弹窗，或按 Shift+F10，可编辑或删除该对象。在画布上右键热点可编辑、添加或清除时间，或删除该热点；点空白处不会删除先前选中的对象。拖拽场景标题左侧的手柄调整顺序，标题右侧可删除场景。键盘可用空格或 Enter 拾起手柄、方向键调整位置、空格或 Enter 放下，Escape 取消排序。场景和热点的删除（包括 Delete 快捷键）均需在确认弹窗中确认，取消不会修改文档。虚拟北、水平校正和观看范围默认收起，标题仍显示是否已设置。批量选择从「批量」菜单进入。点击“添加热点”后选择类型，再到全景中放置或绘制；媒体类型先选择素材。选中热点后可在属性面板继续修改，也可拖动热点或顶点调整位置。删除支持撤销。时间轴上聚焦的片段、关键帧或时间条按 Delete 只处理该时间项。

编辑态点击热点只选择，不播放媒体、不跳转。宽屏可以分别收起和展开场景资料与属性，宽度在刷新前保留，这些状态不写入项目；950px 及更窄时仍使用底部工具栏和抽屉。预览会隐藏编辑界面，只在画面上保留「返回编辑」和全屏；Esc 会先交给弹窗和浏览器全屏，再返回编辑，并恢复场景、视角、选择和焦点。预览态使用查看器正常行为。属性面板与高级热点 JSON 保留未编辑的受支持字段。一次拖动或一次聚焦输入形成一条撤销记录。快捷键限定在编辑器内：Ctrl/Cmd+Z、Shift+Ctrl/Cmd+Z、Delete、Enter 完成绘制、Escape 取消、Backspace 删除最后一个草稿顶点；文本输入保留原生快捷键。

验证命令：`pnpm --filter @ericchen1990/pano-editor test`、`typecheck`、`build`；构建查看器与编辑器后运行 `pack:check`。这些命令不会发布包。

### 可携带的项目包

在浏览器或本地项目会话中，编辑场景时可将一个图片、视频或音频文件拖到全景画面。松手的位置就是热点的放置位置。编辑器自动识别类型并选中新建热点。图片和视频保留原始宽高比，初始边缘与屏幕对齐，较长的一边约占全景画布短边的三分之一。松手后即可使用四角锚点和旋转手柄，整次操作可以一步撤销。

如需更换视频封面或弹窗音频等指定字段，打开「选择素材」并拖入或点选文件，也可输入资源路径或选用项目目录中的文件。本地素材保留在当前会话中，导出项目包可将素材和项目一起保存。媒体播放取决于浏览器支持的编码。

选中图片或视频热点后，在 **位置与尺寸** 中选择 **启用四角定位**。可拖动单个角点、拖动主体整体移动，或拖动圆形旋转手柄旋转。属性面板也可输入精确坐标和本次顺时针旋转角度。选择 **恢复矩形** 可恢复原放置设置。每次拖动、旋转和模式切换均可撤销。JSON 和 ZIP 导出会保留四个锚点。

从 **添加热点 → 传送门** 选择目标场景，再点击全景放置。拖动门体可移动，拖边缘手柄可调整尺寸，拖圆形旋转手柄可绕中心旋转。在 **传送门设置** 中可精确输入尺寸和角度、更换目标场景并自定义门框。门框图可以使用带透明开口的 PNG 或 WebP。选择 **测试进入** 可体验跳转，点击 **编辑** 可返回原场景和选中的传送门。

选择 **自定义进入视角** 后，可左右拖动滑条或输入精确的水平角、垂直角和视场角。设置面板使用低清预览图实时显示目标画面。点击 **测试进入** 时，镜头会从当前全景视角转向门洞，再播放穿门动画并落到设定的视角。

“导出项目包”下载 `panorama-project.zip`，包含 `project.json`、各场景的 `panoramas/<序号>/viewer.json`、所有预览图和全部层级的瓦片，以及 `assets/` 中的热点媒体、提示图片、光标图片、平面图和点位图标。本地和在线资源均会复制到包中，并改写为包内相对路径。重新打开前请先解压，再通过“打开项目目录”选择解压目录。使用现有播放器时，通过 HTTP 托管该目录；包中不包含播放器页面。“导出 JSON”仍然仅下载配置。

“导出静态网站”下载 `panorama-site.zip`，在上述项目资源之外附带 `index.html` 与内置播放器。解压后把全部文件上传到任意 HTTP(S) 静态主机的根目录或子目录，打开站点网址即可观看，无需安装依赖、编写代码或使用 CDN。不支持双击本地 `index.html`（`file://`）。项目数据会随网站公开。若项目含在线地图或自定义动作，导出会先列出影响：配置仍会写入包内，但独立播放器会隐藏在线地图，并提示自定义动作不可用；平面图与其他热点功能照常可用。会话中的底图密钥与宿主代码不会写入网站包。

打包最多同时传输四个资源，支持取消。任何资源缺失、无法读取或受到跨域限制时，会明确报错，且不会下载不完整 ZIP；不会拿编辑器的缺失瓦片占位图代替原文件。项目包限制为 60000 个文件、1 GB。含外部资源或脚本依赖的 HTML/CSS/SVG 无法保证资源完整，会停止导出；需先提供资源内嵌且没有运行时依赖的文档。错误中的路径指向包内条目，不包含签名地址的查询参数。

“悬停光标”提供常用样式选择、本地 PNG 图片选择（不超过 32 × 32 像素）、预览及恢复默认。本地光标保留在浏览器会话中，并包含在项目包中；旧的 CSS 光标配置及其偏移、回退样式仍可读取。宿主托管模式继续通过素材选择回调管理持久资源。

## 点击动作与共享内容

属性面板的“点击动作”支持切换场景、调整当前场景视角、打开共享弹窗。可用“使用当前视角”填写水平角、垂直角和视场角，默认动画 700 毫秒。未设置显式动作的媒体热点点击播放/暂停，其他热点无动作。

“测试此热点”进入真实预览，源场景就绪后执行一次点击；返回编辑恢复原场景、相机和热点选择，不修改文档。隐藏热点或关闭指针交互的热点需先启用再测试。编辑模式为了选中和拖动热点会覆盖交互并暂停媒体，预览才应用浏览者设置。

左栏切换“弹窗内容”可新建、复制和编辑共享内容。每项包含标题及有序的文字、图片、视频、音频块，支持添加、上下移动、删除和浏览资源。编辑草稿可暂留空标题或媒体路径，保存、导出前必须补全。文字按纯文本展示，不执行 HTML。

热点通过 `{ type: "popup", popupId }` 引用项目 `popups`。修改共享内容会影响全部引用；复制热点保留共享关系，复制弹窗则生成独立内容和新 ID。删除弹窗会同时移除所有场景、所有交互事件中引用它的热点动作，撤销会一起恢复弹窗及其动作。删除场景不删除内容库。JSON 和项目包保留整个内容库，包括未被引用的条目，媒体文件去重打包。

已知默认值直接显示有效值，仅覆盖默认值时出现“重置”；光标保留明确的继承选项，浏览器默认设置也会注明。相机距离仅在浮动模式启用，参考视场角仅在固定屏幕尺寸模式启用。打开项目不会写入默认值或产生撤销记录。

### 播放器外观

场景资料中的「播放器外观」提供「经典深色」和「简约浅色」。可以调整强调色（`#RGB` 或 `#RRGGBB`）、圆角（0–32）、场景条位置，以及场景条是否默认展开。项目只保存模板 ID 和实际改过的值，字段为可选的 `skin`。选择「默认外观」会删除 `skin`，播放器继续使用原来的外观。热点样式和编辑器界面不变。预览和导出的独立站使用同一套场景菜单、导览按钮和弹窗。React 宿主仍然自己决定挂载哪些控件。打开旧项目不会自动写入 `skin`。

### 导览

画布下方的时间线直接编辑 `tour.steps`、当前场景的 `timeline` 和热点的 `timeRange`。可以从场景资料拖入场景，或使用「插入当前场景」。拖动片段，或按空格 / Enter 拿起、方向键移动、再按空格 / Enter 放下（Esc 取消），即可排序。拖动片段右缘修改停留时长，后续片段会自动靠拢。移除片段不会删除场景。重复进入同一场景时共用镜头和热点时间，片段会标为「共用」，停留时长仍然各自独立。拖动播放头或按空格可预演整条导览：画布会切换场景、跟随镜头关键帧，并按时间显示或隐藏热点。预演不执行热点动作、不记录访问，也不产生撤销记录。一次完整拖动或一次连续数字修改只产生一条撤销记录。可以用当前视角录入关键帧，横向拖动且不能覆盖其他帧，也可以在属性栏精确修改。没有时间的热点始终可用，但不会各自占一行轨道。热点标题会显示已设时间的数量。「添加时间」可按名称或 ID 搜索尚未计时的热点；选中未计时热点时，也可以按当前场景的局部时间添加。播放头在其他场景时，新区间从 0 开始。之后可以平移或调整两端。时间区间包含开始、不包含结束。清除时间会保留热点。右键片段、关键帧或时间条可执行对应的移除或清除。超出步骤时长的内容会提示并保留，不会被裁剪。删除场景会同时删除它的步骤。删除最后一步或最后一帧后，对应的可选字段也会删除。复制场景不会自动加入步骤。静态步骤的时长必须为正。这一版完整支持瓦片和等距圆柱瓦片。视频步骤跟随媒体时钟；未填写停留且尚未取得媒体时长时，时间线只标记为待定，不编造总时长。编辑器不提供源视频裁剪。

`PanoEditorProps` 增加 `resolvePopupAssetUrl`（与查看器加载器相同）和 `onPickPopupAsset(request)`。后者收到 `{ kind: "image" | "video" | "audio", popupId, blockId, field: "src" | "poster", currentUrl? }`，返回持久资源路径或 undefined；原有 `onPickAsset` 场景/热点契约不变。本地会话使用目录资源，不调用宿主素材选择器。编辑器 CSS 会导入查看器独立 UI 样式，用于预览弹窗。

内容结构保存在 project.json，媒体保留为独立文件；宿主后端也可将同一份文档存进数据库。导出后的展示接线见[查看器弹窗集成](../react/README.zh-CN.md#热点动作与共享弹窗内容)：使用 `ProjectScenes.onPopupRequest` 配合 `ProjectPopupDialog` 或自定义 Overlay。

### 场景观看范围

打开「场景设置 → 虚拟北」，转向正北后点击「将当前朝向设为北」，也可以直接填写北向角。在线地图上同一场景的点位共用此标定。清除标定后，点位恢复使用各自已有的朝向。

打开「水平校正」的参考线，调整俯仰和横滚，直到全景水平线与参考线对齐。转动视角可以从不同方向检查效果。热点随原图移动。两项设置均支持撤销，并随场景写入 `project.json` 和 ZIP 项目包。

场景设置包含“初始视角”和“观看范围”。分别启用 Yaw、Pitch 或 FOV 后输入最小值和最大值；启用默认值依次为 −180 / 180、−90 / 90 和 30 / 100。限制在编辑和预览中立即生效，支持撤销、重做；非法值在字段旁提示，不提交到项目。Yaw 最小值大于最大值表示跨越 ±180°；两值相等时锁定该轴。限制相机中心，不保证整个画面不超界。范围保存在 `project.json` 各场景可选的 `viewLimits` 中。场景设置隐藏素材源路径，仍可通过“替换场景源”更换素材。

ZIP 导出对场景文件、预览图、瓦片、热点资源、光标／提示图片、弹窗媒体、平面图和点位图标使用包内相对路径。解压后可将完整目录放到任意 HTTP 子目录。文字内的 URL 不变；单独 JSON 导出保留在线地址，不打包资源。

### 热点交互事件与自定义动作

`events` 为 `click`、`pointerenter`、`pointerleave` 分别绑定一个动作。三个事件均支持 `scene`、`view`、`popup` 和 `{ type: "custom", actionId, params? }`。`params` 是 JSON 对象；函数、凭据、API 实现和表单定义由宿主维护。参数内的字符串不作为素材解析或打包。

```json
{"events":{"click":{"type":"scene","sceneId":"hall"},"pointerenter":{"type":"custom","actionId":"product.preview","params":{"visible":true}},"pointerleave":{"type":"custom","actionId":"product.preview","params":{"visible":false}}}}
```

旧 `action` 继续作为点击动作的后备，`events.click` 优先；编辑或清除点击时移除旧字段。打开项目不自动迁移。新事件配置需要升级后的播放器，项目 schemaVersion 仍为 1。没有点击动作的媒体继续切换播放，悬停没有默认动作。

事件也可以是一层条件：`{ type: "branch", when, then, else? }`。`when` 为 `{ type: "sceneVisited", sceneId }` 或 `{ type: "tourPlaying" }`。`then` 必填，`else` 可以省略。两侧都不能再嵌套条件，传送门点击仍必须直接指向场景。宿主回调先执行；回调允许之后，播放器读取当前的访问记录和导览状态，只执行被选中的动作。条件未命中且没有 `else` 时不执行任何动作，也不会切换媒体播放。删除条件中的场景或必填动作会清除该事件。只删除可选动作时，去掉这一侧并保留条件，不会把另一侧变成无条件动作。`ProjectHotspotAction` 新增了 `branch`，对动作类型做穷举判断时需要处理它。打开项目不会补写作者没有设置的分支。独立站仍然不执行宿主自定义动作，包括写在分支两侧的自定义动作。

`ProjectScenes.onHotspotEvent(event)` 提供 `trigger`、`sceneId`、`hotspot`、`interaction` 和 `preventDefault()`。点击时先调用它，再调用原有 `onHotspotClick`，任一回调均可取消动作。`onCustomAction(event)` 额外提供 `action`，支持返回 Promise。宿主按稳定的 `action.actionId` 分发，校验业务参数，对未知动作抛出错误。缺少执行器、同步异常和 Promise 拒绝进入附带 `trigger` 的 `onHotspotError`。请求、鉴权、取消、防重复和迟到响应由宿主负责；各事件独立分发，不自动重试。

悬停按整个热点的边界触发一次，跳过触屏和键盘焦点，并遵循可见性、指针交互设置。切换场景、隐藏和卸载仅清理状态，不执行离开动作。原有 tooltip 行为独立保留。自定义渲染器需同时转发 `context.onHoverChange(hovered, interaction)` 和 `context.onClick`；调用 `context.renderDefault()` 会自动接线。

`PanoEditor.customActions` 注入 `{ id, label, description?, fields }` 动作定义。字段结构为 `{ name, label, type, required?, min?, max?, options?, defaultValue? }`，支持 `string`、`textarea`、`number`、`boolean`、`select`（字符串选项）。默认值仅在选择新动作时写入；编辑保留已有额外参数。已注册参数非法时阻止事件测试、保存及两种导出。未注册动作保留只读参数，仍可保存、导出。

```tsx
const customActions = [{
  id: "product.preview", label: "预览商品",
  fields: [{ name: "visible", label: "显示", type: "boolean" as const, defaultValue: true }],
}];
<PanoEditor defaultValue={project} customActions={customActions}
  onPreviewCustomAction={async ({ action, trigger, sceneId }) => {
    // 宿主预览分发器：使用模拟方法，或明确选择的真实方法。
    await previewActions.execute(action.actionId, action.params ?? {}, { trigger, sceneId });
  }} />;
```

“交互事件”面板分别配置、测试三个触发时机。编辑态不执行业务动作。预览单独使用 `onPreviewCustomAction`；未提供时提示缺少预览方法，保存仍可用。场景、弹窗引用覆盖全部事件并标明触发时机。导出项目保留配置，播放器宿主仍需接入 `ProjectScenes.onCustomAction`。

## 媒体热点色键抠像

选中图片或视频热点，在「内容」中启用「色键抠像」。可用色板、输入 HEX，或点击「从素材取色」在原图及暂停的视频帧上取色。调整阈值和平滑度时，全景画面会实时更新。设置随热点保存到 `project.json`。

## 平面图

左栏切换到“地图”，可为整个项目添加一张平面图。选择平面图后，在“下一次点击的场景”中选好场景，再点击地图放置点位。拖动点位改变位置。选中点位时，查看器会切到该点位的场景。扇形画在当前场景的第一个匹配点位上；拖动扇形设置朝向。新点位的 `heading` 取放置时 yaw 的相反数，因此相机停在该 yaw 时扇形指向图像上方。

地图页签的编辑模式使用较大的编辑面板，不使用已保存的访客布局。预览以及其他侧栏页签使用这份已保存的布局，点击点位会切换场景。可从列表、属性面板，或在地图页签选中点位后按 Delete / Backspace 删除点位；删除点位不再确认。撤销会恢复放置、移动、朝向、属性修改和删除。删除场景会同时去掉指向该场景的点位。移除平面图会删除整个 `map`。

属性面板把呈现方式、交互和共用扇形写入 `project.map`：

- **呈现方式**为面板或对话框按钮。`anchor.align` 是八个位置之一，并设置边距；四角还可设置收起轴向。宽度和高度决定尺寸。
- **地图交互**为固定（仅适配面板，手势和缩放按钮关闭）或缩放并平移。缩放模式可设置最大倍数，并选择是否显示缩放按钮。
- 面板可显示展开和收起。面板滑出屏幕，边缘留下拉手。图标尺寸单位为 CSS 像素。
- 扇形可以关闭。打开后可设置角度、半径、是否跟随查看器视场角、纯色或径向／线性渐变、整体不透明度，以及描边颜色、宽度和不透明度。扇形不透明度缩放整块填充；渐变色标只描述渐隐形状。颜色控件会把渐变色标同步为该颜色。

编辑过程中平面图路径可以暂空。保存和两种导出都要求图像路径非空，且每个点位都指向已有场景。坐标为归一化值：X、Y 从左上角的 0 到右下角的 1。朝向是 yaw 为 0 时、从图像向上方向起算的顺时针角度。

宿主托管会话里，平面图和点位图标都通过 `onPickAsset` 选择。请求的 `kind` 为 `"image"`，`sceneId` 为空字符串，`field` 为 `"map.image"` 或 `"map.icon"`。点位图标还会把 `hotspotId` 设为当前点位 id。返回持久路径，或返回 `undefined` 取消。本地会话通过目录选择读取文件，路径记在 `assets/map/<id>/` 下，不会交给宿主选择器。运行时的地址映射不会写回文档。

项目包会复制平面图和点位图标，并改写为包内相对路径。仅导出 JSON 时保留文档中的原路径。播放已保存的 `map` 见[查看器平面图](../react/README.zh-CN.md#平面图地图)：在 `PanoOverlay` 中挂载 `PanoMapOverlay`，并在 `onSelectScene` 中切换场景。

热点贴合与提示缩放遵循查看器统一规则：悬浮点热点默认固定屏幕大小，贴合热点始终随 FOV 缩放，多边形和折线本体只支持球面贴合。提示默认悬浮并跟随热点缩放，可通过 `tooltipMode` 和 `tooltipScaleMode` 独立覆盖；贴合提示始终随 FOV 缩放。旧项目省略配置时也使用这些默认值，打开编辑器不会回写项目数据。


## 在线地图

给 `geoMapSources` 传入与播放器相同的[底图配置](../react/docs/geo-map.md)。编辑器「底图」页签可在 OpenStreetMap、谷歌、高德、百度之间切换本次编辑使用的地图，支持的供应商还可选择路网或卫星图。此处填写的浏览器密钥只留在编辑会话中，不会写入 `project.json`；发布后的播放仍使用宿主的 `geoMapSources`。宿主已经传入的密钥会预填到这次会话。在「地图 → 在线地图」选场景并放点，可以拖动或用经纬度修改位置。切换底图后，可在侧栏选择已有点位，再点击「补充在当前底图的位置」。拖动雷达可以校准朝向。在「布局」中可填写可选的最低层级、最高层级与初始层级（Web Mercator 0–24）。留空则不写入对应字段；播放器会把项目限制与各底图瓦片范围取交集。JSON 和 ZIP 都保存各坐标系下已确认的位置，ZIP 也会打包自定义点位图标。

## 可选的全景模糊工具

从 `@ericchen1990/pano-view/blur-editor` 导入 `PanoBlurEditor`，加载 `@ericchen1990/pano-view/blur-editor/styles.css`，再为有编辑权限的用户传入 `blurRegionEditor={PanoBlurEditor}`。场景设置中的「模糊区域」可框选、涂抹、调整强度和笔刷直径。右键点击已绘制区域可打开删除菜单，确认后可通过项目撤销恢复。

区域随 `onSave`、项目 JSON 和项目包保存在 `scenes[].blurRegions`。播放器实时显示模糊，项目包仍包含原始素材。可在 [Playground 演示](https://pano-view-playground.vercel.app/blur) 切换两种接入方式。
