# AudioHotspot

`AudioHotspot` 在球面位置播放定向声音。立体声像跟随相机朝向。普通立体声模式下，默认 `range={360}` 让音量在转动视角时保持稳定。设为较小的角度（例如 `90`）时，视线偏离声源达到该角度会衰减至静音。

音频通过 Howler.js 的 Web Audio 模式播放（Howler.js 已包含在本包构建产物中，宿主无需另行安装）。文件需完成解码后才能开始播放，可使用 MP3 格式。`src` 可以是字符串或回退 URL 数组。组件不使用 HTML5 流式音频模式，以保留立体声像控制。

对于 `blob:` 等没有扩展名的音频地址，可传 `format="mp3"`，或按素材顺序传格式数组。`project.json` 中的音频定义也支持可选 `format` 字段。

`playing` 与 `VideoHotspot` 一样受控。`loop` 默认 `false`，`muted` 默认 `false`，`volume` 默认 `1`，`pauseWhenHidden` 默认 `true`。标签页重新可见时，仅恢复隐藏前正在播放、仍有效且 `playing` 仍为 `true` 的热点。首次用户手势会解锁音频；若自动播放被阻止，会报告 `"blocked"`，并在 `playing` 仍为 true 时于下一次指针或按键后重试 `play()`。

默认标记在 **停止**（扬声器）与 **播放**（扬声器 + 声波）之间切换。可用 `icon` 自定义停止图标、`playingIcon` 自定义播放图标。只设 `icon` 时两种状态共用该图。`marker={false}` 隐藏标记，仍保留定点声源。整个漫游共用或按场景切换的非空间背景音频请使用 [`BackgroundAudio`](#backgroundaudio)。

```tsx
import { AudioHotspot } from "@ericchen1990/pano-view";

<AudioHotspot
  id="fountain"
  ariaLabel="Fountain"
  position={{ yaw: -30, pitch: -8 }}
  src="/hotspots/fountain.mp3"
  playing={isFountainPlaying}
  loop
  volume={0.8}
  range={90}
  onClick={() => setFountainPlaying((playing) => !playing)}
  onEnded={() => setFountainPlaying(false)}
  onPlaybackStateChange={(state) => console.log(state)}
  onPlaybackError={(error) => console.error(error)}
/>;
```

与其他媒体热点相同，`AudioHotspot` 不会自行改变 `playing`。省略标记尺寸时默认 `8×8`。也可设 `crossOrigin`；加载失败走 `onError({ id, error })`，与 `onPlaybackError` 不同。

## Directional 3D Sound（3D 音效）

给 `AudioHotspot` 设置 `spatialAudio` 即可启用 HRTF 三维定位。佩戴耳机转动视角，可以听到声源随朝向变化。使用支持位置追踪的 WebXR 头显时，走动也会改变听到的方向和音量。全景画面继续保持居中。

声源方向来自热点的 `yaw` 和 `pitch`。`soundDistance={3}` 表示声源距全景中心 3 米，也是默认距离。标记的摆放距离由 `distance` 单独控制。默认 `range={360}` 时，转身会让声源逐渐变小，到正后方比正前方低 12 dB，仍然可闻。要让声音在指定角度衰减至静音，可将 `range` 设为 180° 或更小。单声道素材适合独立声源。

为每个音频热点单独管理 `playing`，访客就能独立播放或暂停该声源。

编辑器和 `project.json` 的音频热点均可配置这两个字段（`"spatialAudio": true, "soundDistance": 3`）。省略 `spatialAudio` 时沿用立体声定位。HRTF 不可用时降级为立体声定位，Web Audio 不可用时尝试普通音频播放。可体验 [Directional 3D Sound 示例](https://pano-view-playground.vercel.app/directional-3d-sound)。
