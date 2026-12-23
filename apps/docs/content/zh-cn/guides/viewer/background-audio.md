# BackgroundAudio

`BackgroundAudio` 在查看器里播放背景音乐或环境声。它不是热点：没有球面位置、没有标记、音量也不随视角变化。必须作为 `PanoViewer` 的子组件，与 `Scenes`、`Sphere` 或 `Tile` **并列**。不要写进 `Scenes` 的 `renderHotspots`：场景过渡时热点会卸载，背景音频也会停止。

传入 `playing` 时，播放状态由宿主控制；省略时使用内部状态，初始值由 `defaultPlaying` 指定（默认 `false`）。`loop` 默认 `true`。浏览器可能阻止自动播放；此时 `onPlaybackStateChange` 收到 `"blocked"`，播放意图仍为 `true` 时会在下一次点击或按键后重试。

可使用以下两种音轨配置方式。

**全部场景共用一条音轨** — 只传 `src`，不要传 `sources`。切换场景时音频继续播放，不会从头播放。

```tsx
import { BackgroundAudio, PanoViewer, Scenes } from "@ericchen1990/pano-view";

<PanoViewer style={{ height: 560 }}>
  <BackgroundAudio src="/bgm/tour.mp3" playing={isBgmPlaying} />
  <Scenes scenes={scenes} activeSceneId={activeSceneId} />
</PanoViewer>;
```

**每个场景一条音轨** — 传 `sources`（键为 `Scene.id`）和当前的 `sceneId`。省略 `sceneId` 会抛错。切换场景时，若文件变了会按 `fadeMs` 交叉淡化，默认 400 毫秒，`0` 表示立即切换。每个组件最多同时保留当前音轨和一条正在淡出的旧音轨。两个场景共用同一文件时，播放保持连续。

```tsx
<PanoViewer style={{ height: 560 }}>
  <BackgroundAudio
    sources={{
      lobby: "/bgm/lobby.mp3",
      terrace: "/bgm/terrace.mp3",
    }}
    sceneId={activeSceneId}
    playing={isBgmPlaying}
  />
  <Scenes scenes={scenes} activeSceneId={activeSceneId} />
</PanoViewer>;
```

可选：同时传 `src` 作为未列出场景的默认音轨。某个场景要静音时，把该 id 写成 `""`（会覆盖 `src`，而不是回退到默认轨）。

```tsx
<BackgroundAudio
  src="/bgm/default.mp3"
  sources={{ lobby: "/bgm/courtyard.mp3", terrace: "" }}
  sceneId={activeSceneId}
  playing={isBgmPlaying}
/>;
```

上例中：`lobby` 播放庭院环境声，`terrace` 静音，其余场景播放 `default.mp3`。

需要将声源定位在全景某一点，并使立体声像随视角变化时，使用 `AudioHotspot`。

## 属性

- `src` / `sources` — `src` 为全局轨，或 `sources` 缺项时的回退。二者均可为字符串，或字符串数组（Howler 多格式回退）。`sources` 的键是 `Scene.id`。
- `sceneId` — 使用 `sources` 时必填；省略会抛错。
- `playing` / `defaultPlaying` — 受控播放，或非受控初始值（默认 `false`）。
- `loop` — 默认 `true`。
- `muted` — 默认 `false`。
- `volume` — 默认 `1`，范围 0–1。
- `pauseWhenHidden` — 默认 `true`。页面隐藏时暂停，返回后仅在当前音轨隐藏前正在播放且仍允许播放时恢复。
- `fadeMs` — 切轨交叉淡化毫秒，默认 `400`；`0` 为硬切。
- `crossOrigin` — `""` | `"anonymous"` | `"use-credentials"`；省略则不设。
- `onPlaybackStateChange` — `"playing" | "paused" | "ended" | "blocked"`。
- `onPlaybackError` — `play()` 等播放失败。
- `onEnded` — 播完；非受控时还会把内部播放设为 `false`。
- `onError` — 资源加载失败，参数 `{ error }`（与 `onPlaybackError` 不同）。
