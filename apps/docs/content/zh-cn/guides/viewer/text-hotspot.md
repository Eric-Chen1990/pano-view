# TextHotspot

`TextHotspot` 将纯文本栅格化到 canvas 纹理。不接受 HTML 或 Markdown。`\n` 为硬换行；`whiteSpace="normal"`（默认）在热点角向宽度内自动换行，也可 `"nowrap"`。尺寸与其他点热点一样为度，默认面板 `16×6`。排版使用与 CSS 相同的名称（`fontFamily`、`fontSize`、`fontWeight`、`fontStyle`），但绘制在 canvas 上，非 DOM 样式。`fontSize` 为 canvas 像素（默认 96），不随面板高度缩放。`fontWeight` 默认 `600`，`fontStyle` 默认 `"normal"`。`align` 默认 `"center"`（`left` | `center` | `right`），`verticalAlign` 默认 `"middle"`（`top` | `middle` | `bottom`）。`color` 默认 `#f8fafc`；`background` 默认 `#111827`（空字符串跳过底板）；`backgroundOpacity` 默认 `0.72`。`padding` 默认 `0.08`，`borderRadius` 默认 `0.08`（相对较短边，`0`–`0.5`）。`lineHeight` 默认 `1.25`（相对字号的倍数）。`stroke` / `strokeWidth` 在 `strokeWidth > 0` 时描边（默认宽度 `0`）。

```tsx
import { TextHotspot } from "@ericchen1990/pano-view";

<TextHotspot
  id="caption"
  ariaLabel="Courtyard overlook"
  position={{ yaw: 0, pitch: -16 }}
  width={16}
  height={6}
  mode="billboard"
  scaleMode="fixed"
  text={"Courtyard overlook\nNorth terrace"}
  fontFamily="system-ui, sans-serif"
  fontSize={96}
  fontWeight={600}
  fontStyle="normal"
  align="center"
  verticalAlign="middle"
  color="#f8fafc"
  background="#111827"
  backgroundOpacity={0.72}
/>;
```

在热点绘制前于页面加载自定义 `fontFamily`。存在 `document.fonts.load` 时热点会等待，再用文档已有字体绘制。`onLoad(texture)` 与 `onError(error)` 与 `ImageHotspot` 一致。
