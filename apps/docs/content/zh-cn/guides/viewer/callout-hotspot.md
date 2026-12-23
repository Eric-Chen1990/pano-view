# CalloutHotspot

`CalloutHotspot` 放置圆形标记，并以动画引线展开信息卡片：先画出引线，再显示内容。内容可以是标题、正文、图片，或它们的组合。

```tsx
import { CalloutHotspot } from "@ericchen1990/pano-view";

<CalloutHotspot
  id="info"
  ariaLabel="Default style"
  position={{ yaw: -20, pitch: 6 }}
  trigger="hover"
  content={{
    title: "Default style",
    text: "The default style can be customized in the default settings.",
  }}
  line={{ angle: 45, length: 96, color: "#ffffff", width: 2 }}
  appearance={{
    background: "rgba(16, 20, 24, 0.86)",
    titleBackground: "#8b1e1e",
  }}
/>;
```

`trigger` 默认为 `"hover"`。`"click"` 切换显示，点击空白全景关闭。`"look"` 在相机朝向与标记夹角持续处于按 FOV 缩放后的进入角内达 `lookDelay`（毫秒，默认 `250`）后打开。`lookAngle`（度，默认 `6`）是 `referenceFov`（默认 `75`）下的进入半径；运行时在更大 FOV 下变宽、缩小时变窄，使屏幕命中范围大致稳定。离开阈值为该有效角度的 `1.5` 倍。`"always"` 挂载后常开。触摸设备上 `"hover"` 回退为点按切换。除 `"always"` 外，键盘 Enter/Space 均可切换。

`line.angle` 为屏幕角度（`0` 向右，`90` 向上）。`line.length` / `line.width` 为 CSS 像素。圆点尺寸沿用 `width` / `height`（默认 `3.2×3.2`），`marker.color` 控制圆点及外围半透明呼吸光晕（`prefers-reduced-motion` 下为静态光晕）。`appearance.background` 默认为深色半透明底板，保证正文可读；设为 `"transparent"` 可保持透空。标题与正文使用独立字号（`appearance.titleFontSize` 默认 `15`，`appearance.fontSize` 默认 `13`）；`appearance.padding` 默认 `12`。可选 `appearance.fontFamily` 同时作用于标题与正文（桌面未设置时继承宿主页面；WebXR 栅格回退到 `system-ui, sans-serif`）。字体须在设备上可用，或由宿主页面加载。callout 不使用共享的 `tooltip*` 字段。

**桌面 / 移动：** 引线与卡片经 `PanoHtml` 以 DOM 叠加层绘制（WebGPU 与 WebGL 共用）。**WebVR / WebXR：** 引线为细网格，卡片栅格化为纹理平面，以便立体模式下的凝视停留与看向触发。两者均使用标准 `meshBasicMaterial`，保持 WebGPU 兼容。VR 中栅格化文字不会像 DOM 卡片那样回流。

项目 JSON 使用 `type: "callout"` 与上述字段。参见 Playground `/callouts` 示例。
