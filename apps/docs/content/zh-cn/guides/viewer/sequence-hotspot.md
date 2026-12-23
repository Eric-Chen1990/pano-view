# SequenceHotspot

`SequenceHotspot` 动画播放精灵图：等尺寸帧组成的竖向或横向条带。与常见 krpano 动画热点格式一致。`width` 与 `height` 应使用单帧宽高比，而非整条带。`playing` 由宿主受控；`fps` 默认 `12`，`loop` 默认 `true`，`frameDirection` 默认 `"vertical"`。省略尺寸时默认 `12×8`。

```tsx
import { SequenceHotspot } from "@ericchen1990/pano-view";

<SequenceHotspot
  id="pulse"
  ariaLabel="Play marker sequence"
  position={{ yaw: -42, pitch: -7 }}
  width={8}
  height={8}
  src="/hotspots/pulse-strip.png"
  frameCount={20}
  frameDirection="vertical"
  fps={12}
  loop
  playing={isPulsePlaying}
  onEnded={() => setPulsePlaying(false)}
  onError={({ error }) => console.error(error)}
/>;
```

序列加载使用 `onLoadProgress`（`{ id, total, loaded, failed }`）与 `onError`（`{ id, src, error }`）。另有 `onFrameChange`（`{ id, index, src }`）与 `onPlaybackStateChange`（`"playing" | "paused" | "ended"`，无 `"blocked"`）。组件不会自行改变 `playing`：请在 UI、点击处理、`onEnded` 或播放错误中更新该 prop。
