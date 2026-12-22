# WebVRSceneMenu

在 `PanoViewer` 内与 `WebVR`、`Scenes` 同级挂载。仅在 WebXR、手机 VR 或桌面模拟 VR 中显示：前下方的三按钮导航可切换场景并打开弧形缩略图网格，支持凝视、指针和键盘操作。当前场景带选中框和勾选标记；再次打开时定位到当前场景所在页。

```tsx
<WebVRSceneMenu
  items={[
    { id: "hall", thumbnailUrl: "/hall.webp", title: "大厅" },
    { id: "garden", thumbnailUrl: "/garden.webp", title: "花园" },
  ]}
  activeId={activeSceneId}
  onSelect={setActiveSceneId}
  columns={4}
  rows={3}
  appearance={{ labelPlacement: "center", selectionColor: "#ffffff" }}
/>
```

`items` 复用 `PanoSceneMenuItem`。标题默认居中叠字，最多两行，超长省略；空标题回退到 ID，完整标题保留为无障碍名称。缩略图需允许跨域图片访问，加载失败时仍可通过标题选择。

| 参数 | 默认值／范围 |
| --- | --- |
| `layout` | `"compact"`（默认，原有弧形网格）、`"flat"`（平面墙）、`"arc"`（独立平卡环绕画廊） |
| `displayMode` | `"paged"`（默认）或 `"all"`；全部模式自动增长行数，忽略 `rows`，隐藏翻页与页码 |
| `arcAngle` | 180°；范围 60–360°，仅环绕布局使用 |
| `columns`、`rows` | compact/flat 默认 4 列；arc 自动按每 22.5° 一列（半环 8 列，整圈 16 列）；compact 列范围 2–4，新布局 2–24。分页默认 3 行，范围 1–3 |
| `loop` | `true`，场景首尾循环；分页始终在边界停止 |
| `closeOnSelect` | `true`；设为 `false` 可连续浏览 |
| `follow` | `true`；收起导航平滑跟随视线，瞄准时暂停；`false` 保留原有固定朝向与世界俯仰角 |
| `followPitch` | `true`；需要开启 `follow`；`false` 恢复仅水平跟随 |
| `navigationPitch` | −25°；−40°至 −15°；两个跟随选项均开启时表示视线下方偏移（根据实际双眼视锥自动缩小，保留完整按钮与底部空间），否则为固定世界俯仰角 |
| `distance`、`scale` | 2 米、1；范围 1.5–3、0.75–1.25 |
| `fadeDurationMs` | 200；0–600ms，尊重减少动态效果设置 |
| `showTitles` | `true` |
| `showVisited`、`visitedLabel` | `false`、`"Visited"`；已浏览图标及其无障碍描述 |

凝视时间沿用 `WebVR.cursorDwellMs`。`activeId` 是选中状态来源，`onSelect` 请求宿主切换场景；场景加载和错误处理仍由宿主负责。弹窗或 VR Setup 打开时暂时隐藏此组件。无场景时隐藏，单场景时禁用左右导航。

`appearance` 是有限的空间样式接口：`controlColor`（白色）、`controlBackground`（`transparent`）、`controlOpacity`（0.75，范围 0–1）、`selectionColor`（白色）、`focusColor`（`#7dd3fc`）、`selectionWidth`（4，范围 0–8）、`borderRadius`（8，范围 0–48）、`labelColor`（白色）、`labelBackground`（`transparent`）、`fontSize`（28，范围 16–48）、`fontFamily`（`sans-serif`）、`labelPlacement`（`"center"` 或 `"bottom"`）。场景边框从外侧紧贴缩略图边缘。选中、凝视和键盘焦点共用 `selectionWidth`；设为零时隐藏这些边框，但保留独立的键盘焦点提示。可选的已浏览勾选图标与选中状态独立，边框宽度为零时仍显示。当前场景使用 `selectionColor`；凝视和键盘焦点使用 `focusColor`。焦点落在当前场景上时两圈同时保留，焦点圈画在选中圈外侧。数值尺寸使用参考画布像素并随整体缩放。导出 `WebVRSceneMenuProps`、`WebVRSceneMenuAppearance` 和 `DEFAULT_WEBVR_SCENE_MENU_APPEARANCE`。

`showVisited` 和 `visitedLabel` 沿用上述 `PanoSceneMenu` 的会话及场景就绪规则。隐藏标题（`showTitles={false}`）或缩略图加载失败时，已浏览图标仍显示；弹窗、VR Setup、翻页和重新进入 VR 均保留查看器共享记录。

`/webvr` 示例讲解 VR 进入、退出、能力事件与凝视激活。`/vr-scene-menu` 提供行为、布局、外观设置及当前场景标题编辑、25 场景分页演示、恢复默认，以及用于验证进出 VR 后共享浏览记录的普通菜单；`/spatial-controls` 分别讲解媒体、模型及滚动控件，`/immersive-tour` 展示完整组合。设置仅保存在当前页面状态中。

悬浮导航作为紧凑的整体按钮组呈现，默认仅显示等高图标，以轻微阴影增强场景中的辨识度。

垂直跟随默认开启。导航初始位于当前视线下方，以 0.2 秒时间常数平滑跟随设定偏移，不跟随头部侧倾。朝按钮缓慢移动视线时暂时保持其俯仰角，避免按钮逃离；接近按钮瞄准、指针／射线命中及键盘聚焦时暂停两个方向的跟随。移开视线后恢复归位，在瞄准区域外停住也会重新对齐，避免留在旧高度。自动归位经过准星时不会自行锁定，归位期间暂停凝视激活，防止误选。导航采用相对视线的偏移，深度低头看向地面时也不会因固定世界俯仰角限制而被挤到视线上方。设置 `followPitch={false}` 可恢复原有仅水平跟随，`follow={false}` 保持固定导航。关闭列表后，导航重新定位到当前视线下方再淡入。

平面墙与环绕画廊使用有界分块图集。全部模式保留卡片尺寸并扩展墙面；大列表可能需要更多转头浏览。三种布局打开时均以当前视线的水平和垂直方向为中心（俯仰角限制在 ±75°，不跟随头部侧倾），展开后不跟随转头，但随用户平移。新布局的关闭和翻页按钮始终位于正前方独立控制区。`/vr-scene-menu` 支持切换布局、全部／分页和环绕角度；列数留空使用自动值。

VR 场景标题默认不带背景，并带有轻微黑色文字阴影。菜单纹理以 2 倍分辨率绘制，使用 mipmap 与各向异性过滤；布局和命中区域保持不变。

## iframe 渲染能力

`viewer.getIframeSupport()`（也通过 `usePanoViewer()` 暴露）返回稳定快照，模式变化通过 `subscribeVR` 订阅。普通模式和元素全屏返回 `{ sameOrigin: "native", crossOrigin: "native" }`；当前 WebXR、MobileVR 和模拟 VR 的空间面板返回 `{ sameOrigin: "limited", crossOrigin: "unsupported" }`。`limited` 仅表示同源截图和基础交互，不保证表单、键盘或动态内容。`native` 表示使用浏览器原生渲染，不保证目标网页允许嵌入；CSP、sandbox、重定向和响应头仍然适用。本方法不加载或检测具体 URL。
