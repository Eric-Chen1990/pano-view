# 鼠标、触控与键盘控件

`PanoViewer` 默认启用 `MouseControls`、`TouchControls` 与 `KeyboardControls`。通过 `controls` 配置共享选项；仅当需要覆盖某通道属性时渲染对应控件组件。子实例会替换默认实例 — 无需先将通道设为 `false`。将 `controls.mouse` / `touch` / `keyboard` 设为 `false` 可关闭该通道。

可以在展示过程中实时调整这三个开关。例如，`controls={{ mouse: false, keyboard: true, touch: false }}` 保留默认的键盘控制，触屏手势可用于滚动页面。用 `controls={false}` 关闭三个默认通道，用 `contextMenu={false}` 关闭查看器右键菜单。自动旋转和程序化导航仍可移动视角。若显式渲染了控件子组件，可在相应组件上设置 `enabled={false}`。

```tsx
<PanoViewer
  controls={{
    invert: false,
    bouncingLimits: false,
    mouse: { zoomSpeed: 0.12, wheel: true, buttons: ["left"] },
    touch: { pinchZoom: true },
    keyboard: { enabled: true, rotateSpeed: 90 },
  }}
  style={{ height: 560 }}
>
  <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
</PanoViewer>
```

**鼠标**（指针类型 `mouse` / `pen`）：拖拽环视与可选滚轮缩放。默认：`rotateSpeed` `0.35`，`zoomSpeed` `0.08`，`wheel` `true`，`buttons` `["left"]`。

## MouseControls

通过 `controls.mouse` 或渲染子组件 `<MouseControls />` 覆盖默认通道。自行渲染子组件时**不会**继承 `controls.fovSpeed`，需要的话请直接传到组件上。

- `enabled` — 默认 `true`。
- `rotateSpeed` — 默认 `0.35`（相对位移缩放；`0` 关闭旋转）。
- `zoomSpeed` — 默认 `0.08`；滚轮实际步进为 `deltaY * zoomSpeed`。
- `wheel` — 默认 `true`。
- `invert` — 默认 `false`；可覆盖共享 `controls.invert`。
- `buttons` — 默认 `["left"]`；取值 `"left" | "middle" | "right"`。
- `fovSpeed` — 省略则不封顶；有值时把单次滚轮步进夹到 `±fovSpeed`（不是按秒限速）。

## TouchControls

单指拖拽与可选双指缩放。通过 `controls.touch` 或渲染 `<TouchControls />` 覆盖。

- `enabled` — 默认 `true`。
- `rotateSpeed` — 默认 `0.35`，语义同鼠标。
- `invert` — 默认 `false`。
- `pinchZoom` — 默认 `true`。捏合按两指距离比改 FOV，不受 `fovSpeed` 限制。

## KeyboardControls

按住方向键（或自定义绑定）连续环视 / FOV。通过 `controls.keyboard` 或渲染 `<KeyboardControls />` 覆盖。自行渲染时同样不会继承 `controls.fovSpeed`。

- `enabled` — 默认 `true`。
- `rotateSpeed` / `zoomSpeed` — 默认 `60` / `30`（度/秒）。
- `shiftMultiplier` — 默认 `3`。
- `invert` — 默认 `false`，仅翻转上下。
- `fovSpeed` — 省略不封顶；有值时按 `min(zoom, fovSpeed * dt)` 限制。
- `keys` — 按动作整组替换；未写出的动作保留默认；空数组等于解绑该动作。匹配时同时比较 `event.key` 与 `event.code`（均转小写）。
- `onPreviousScene` / `onNextScene` — 有绑定时按键仍会 `preventDefault`；无回调则不换场景。

`controls` 上跨模式共享选项：`enabled`、`invert`（鼠标/触控拖拽方向）、`bouncingLimits`、`fovSpeed`、`frictionStop`（默认 `0.01`），以及既有阻尼 / 惯性选项。

## 覆盖某个控件通道

用所需 props 渲染组件。该通道的默认实例会被跳过：

```tsx
import { useState } from "react";
import {
  KeyboardControls,
  Scenes,
  PanoViewer,
  cycleSceneId,
  type Scene,
} from "@ericchen1990/pano-view";

export function KeyboardExample({ scenes }: { scenes: Scene[] }) {
  const [activeSceneId, setActiveSceneId] = useState(scenes[0]!.id);

  return (
    <PanoViewer style={{ height: 560 }}>
      <KeyboardControls
        keys={{
          left: ["ArrowLeft", "a"],
          right: ["ArrowRight", "d"],
          up: ["ArrowUp", "w"],
          down: ["ArrowDown", "s"],
          zoomIn: ["=", "+"],
          zoomOut: ["-", "_"],
          previousScene: ["[", "PageUp"],
          nextScene: ["]", "PageDown"],
        }}
        rotateSpeed={60}
        zoomSpeed={30}
        onPreviousScene={() => {
          const next = cycleSceneId(scenes, activeSceneId, -1);
          if (next) setActiveSceneId(next);
        }}
        onNextScene={() => {
          const next = cycleSceneId(scenes, activeSceneId, 1);
          if (next) setActiveSceneId(next);
        }}
      />
      <Scenes scenes={scenes} activeSceneId={activeSceneId} />
    </PanoViewer>
  );
}
```

按住移动与缩放键以度/秒连续运动（`rotateSpeed` / `zoomSpeed`）。按住 Shift 乘以倍率（`shiftMultiplier`，默认 `3`）。场景与重置绑定每次按键触发一次。画布须获得焦点才能接收按键（先点击查看器）。

默认绑定：方向键与 WASD 环视；放大用 `+` 与 `=`，缩小用 `-` 与 `_`；`0` 重置；`[` / `PageUp` 与 `]` / `PageDown` 为上一/下一场景（无回调时不换场景，但仍可能拦截按键）。`MouseControls` 与 `TouchControls` 同样可用子组件覆盖。仅当需要关闭某通道时使用 `controls.mouse={false}` / `controls.touch={false}` / `controls.keyboard={false}`。
