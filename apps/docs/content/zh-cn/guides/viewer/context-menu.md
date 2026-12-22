# PanoContextMenu

`PanoViewer` 会始终屏蔽浏览器原生右键菜单（包括画布、内置界面与其他叠加层），并挂载默认右键菜单。默认项：**Reset view** 与 **Enter fullscreen** / **Exit fullscreen**（文案与图标随全屏状态变化），中间有分隔线。

```tsx
<PanoViewer style={{ height: 560 }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

关闭默认菜单（浏览器原生菜单仍会被屏蔽；若仍需自定义菜单，请自行挂载 `PanoContextMenu`）：

```tsx
<PanoViewer contextMenu={false}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

保留默认项的同时调整外观：

```tsx
<PanoViewer contextMenu={{ appearance: { opacity: 0.92, borderRadius: 8 } }}>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

## 在不重建默认项的情况下添加项

使用 `append` 或 `prepend` 保留内置 Reset / Fullscreen 条目，仅添加自定义项：

```tsx
<PanoViewer
  contextMenu={{
    append: [
      "separator",
      {
        id: "copy",
        label: "Copy yaw / pitch",
        onSelect: ({ position }) => {
          void navigator.clipboard.writeText(
            `${position.yaw.toFixed(1)}, ${position.pitch.toFixed(1)}`,
          );
        },
      },
    ],
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

## 内置预设

需要自定义顺序时，按 id 复用内置预设，无需重写全屏进入/退出状态：

- `"resetView"` — 重置视图
- `"fullscreen"` — 进入 / 退出全屏及对应图标
- `"separator"` — 水平分隔线

```tsx
<PanoViewer
  contextMenu={{
    items: [
      "resetView",
      "separator",
      {
        id: "copy",
        label: "Copy yaw / pitch",
        onSelect: ({ position }) => {
          void navigator.clipboard.writeText(
            `${position.yaw.toFixed(1)}, ${position.pitch.toFixed(1)}`,
          );
        },
      },
      "separator",
      "fullscreen",
    ],
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

使用 `{ preset: "fullscreen", label: "…" }` 可覆盖预设菜单项的显示文案；预设还可覆盖 `id`、`className`、`style`、`disabled`、`hidden`。在 prop 外完全手动组装时（例如自定义 `PanoContextMenu` 子组件），调用 `createPanoContextMenuPresets({ reset, toggleFullscreen, isFullscreen })` 并使用 `.resetView` / `.fullscreen` / `.defaults`。

具体项可使用 `icon` React 节点或 `image` URL（可用 `imageAlt`）。条目还可设 `disabled`、`hidden`、`className`、`style`。`onSelect` 上下文含 `position`、`view`、`nativeEvent` 与 `close()`。分隔线始终来自 `"separator"` 预设。

传入 `items` 时会忽略 `prepend` / `append`。`children` 为完全自定义渲染：`(props: { event, view, close }) => ReactNode`，优先于 `items`；打开、关闭与定位仍由组件处理。也可用 `className`、`style`、`itemClassName`、`separatorClassName`。

外观字段与默认值：`background` `#161616`，`color` `#f4f4f4`，`border` `"1px solid #2e2e2e"`，`borderRadius` `8`，`shadow` `"0 8px 24px rgba(0,0,0,0.45)"`，`opacity` `1`（仅背景，钳制到 `[0.4, 1]`；标签与图标保持不透明），`fontSize` `13`，可选 `fontFamily`（未设置时继承宿主页面），`minWidth` `180`，`padding` `4`，`iconSize` `16`，`itemPadding` `"6px 10px"`，`itemHoverBackground` `#2a2a2a`，`itemDisabledColor` `#777777`，`separatorColor` `#333333`，`separatorMargin` `"4px 6px"`。若需半透明填充而不使用 `opacity`，仍可传 `background: "rgba(...)"`。

完全自定义 DOM 菜单时，设 `contextMenu={false}` 并渲染 `PanoContextMenu` 子组件。不要同时挂载默认菜单与子 `PanoContextMenu`。避免与 `controls.mouse.buttons: ["right"]` 同时使用 — 两者都会占用右键。
