# PanoVideo

`PanoVideo` 将 2:1 等距圆柱视频映射到与 `Sphere` 相同的内表面球体上。可传单个 `src`，或传含多档质量的 `variants`，以便浏览器选择 mp4 / webm，且控制栏可切换分辨率。切换质量时保留当前时间与播放/暂停状态。

页面隐藏时，查看器暂停全景视频、视频热点和内置弹窗的音视频。返回页面后，查看器仅尝试恢复隐藏前正在播放且仍有效的媒体。浏览器可能要求再次交互才能恢复。旧场景退出时释放其媒体，关闭或卸载查看器时也会释放背景音轨。

默认播放栏挂载在查看器叠加层上，包含播放／暂停、进度、时间、音量、倍速、画质、字幕、VR 与全屏。查看器挂载 `WebVR` 且可进入 VR 时，会显示头显图标。当浏览器允许 `HTMLMediaElement.volume` 时，音量使用垂直滑块，iOS Safari 则提供静音按钮。字幕菜单提供字号与背景不透明度设置。查看器较窄时，倍速、画质与字幕会收入「更多」菜单。

传 `controls={false}` 可隐藏整条播放栏。传入对象可同时配置按钮和外观。所有可用按钮默认启用，可在 `controls.buttons` 中将 `play`、`volume`、`playbackRate`、`quality`、`captions`、`vr` 或 `fullscreen` 设为 `false`，同时隐藏它在「更多」中的入口。例如，`controls={{ buttons: { vr: false, fullscreen: false } }}` 会隐藏 VR 与全屏按钮。
也可将 `PanoVideoControls` 作为 `PanoViewer` 子组件以替换默认实例。

同时挂载 `WebVR` 时，按手柄握把键打开或关闭播放栏。凝视模式下，快速低头打开，抬头关闭。播放栏展开时固定在场景中。用扳机或凝视确认，可以播放、暂停、重播、定位进度、静音、开关字幕和切换字幕轨。字幕悬浮在视野下方，平滑跟随视线，并由 `captions` 控制。

VR 默认沿用普通模式的播放栏和字幕设置。用 `vr={{ controls: false }}` 仅隐藏 VR 播放栏，或用 `vr={{ captions: false }}` 仅隐藏 VR 字幕和字幕按钮。字段设为 `true` 时可单独在 VR 中启用对应功能。两种模式共用当前选择的字幕轨。

字幕使用 WebVTT `tracks`。视频元素以透明的 1×1 像素节点挂载在查看器内，字幕提示文本（cue）通过屏幕空间叠加层渲染。`captions={false}` 会隐藏叠加层与语言菜单；对象会与默认外观合并（`color`、`background`、`fontSize`、`fontFamily`、`textShadow`、`padding`、`borderRadius`、`maxWidth`、`bottom`）。这些值作为字幕初始外观；观众仍可在运行时通过默认控制栏菜单调整字幕大小与背景。

```tsx
"use client";

import { PanoViewer, PanoVideo } from "@ericchen1990/pano-view";

export function VideoExample() {
  return (
    <PanoViewer style={{ width: "100%", height: 560 }}>
      <PanoVideo
        defaultVariantId="1024"
        variants={[
          {
            id: "1024",
            label: "1024p",
            poster: "/video/1024-poster.jpg",
            sources: [
              { src: "/video/1024.mp4", type: "video/mp4" },
              { src: "/video/1024.webm", type: "video/webm" },
            ],
          },
          {
            id: "1920",
            label: "1920p",
            poster: "/video/1920-poster.jpg",
            sources: [
              { src: "/video/1920.mp4", type: "video/mp4" },
              { src: "/video/1920.webm", type: "video/webm" },
            ],
          },
        ]}
        tracks={[
          { src: "/video/en.vtt", srcLang: "en", label: "English", default: true },
          { src: "/video/zh.vtt", srcLang: "zh", label: "中文" },
        ]}
        captions={{ fontSize: 16, color: "#fff" }}
        muted
      />
    </PanoViewer>
  );
}
```

`muted` 默认为 `true`，以提高自动播放的兼容性；实际播放仍受浏览器策略约束。`playsInline` 也默认开启，并写入 `playsinline`、`webkit-playsinline` 以及 X5 的 `h5-page` 属性，向 iPhone Safari、微信、QQ 和 UC 请求页内播放；实际行为取决于浏览器及其版本。画中画和远程播放保持关闭，以便该元素持续作为球面纹理。元素会以 1×1 像素挂在查看器内。非静音播放可能需要用户手势；`play()` 被拒绝时 `onPlaybackStateChange` 会收到 `"blocked"`。非同源的远程视频与 VTT 文件应设置 `crossOrigin`（通常为 `"anonymous"`）。移动端请提供 H.264 + AAC 的 MP4 备选源、poster、CORS 与 Range 支持。

## 属性

- `src` — 单个视频文件或 HLS 清单；与 `variants` 二选一。
- `poster` — 封面图。多档时也可写在各 `variants[].poster`。
- `variants` / `defaultVariantId` — 多分辨率列表；找不到 `defaultVariantId` 时回退到第一项。切换档位保留当前时间与播放/暂停状态。
- `autoQuality` — 为同一视频、带 `width` 和 `height` 的 MP4 或 WebM 档位启用自动画质。从最低合格档起播，手机和平板的常规自动上限为 `2048 × 1080`。高档可用 `decoding: { bitrate, framerate }` 和带 codec 的源类型声明编码信息。通过设备解码检查及持续播放检测后，高性能移动设备或 WebXR 头显可以尝试更高档。可手动锁档，或通过 `controller.setAutoQuality?.()` 恢复自动。
- `fallbackVariantId` — 可选。在活动源因解码、格式支持或纹理尺寸错误无法继续时，尝试指定变体一次，并恢复可用的播放进度和播放状态。
- `tracks` — WebVTT 字幕轨。每项可含 `src`、`srcLang`、`label`、`default`、`id`（省略时用 `srcLang`）、`kind`（`"subtitles"` 或 `"captions"`，默认 `"subtitles"`）。
- `captions` — `true` / 省略显示默认字幕层；`false` 隐藏叠加层与语言菜单；对象与默认外观合并。默认外观：`color` `#ffffff`，`background` `rgba(0, 0, 0, 0.55)`，`fontSize` `16`，`fontFamily` Inter / system-ui，`fontWeight` `500`，`textShadow` `0 1px 2px rgba(0, 0, 0, 0.8)`，`padding` `"6px 10px"`，`borderRadius` `6`，`maxWidth` `"min(90%, max(80%, 28em), 48em)"`，`bottom` `72`，`lineHeight` `1.35`。屏幕字幕保留 WebVTT 的手动分行，过长的行会根据可用宽度和所选字幕轨语言自动换行。
- `controls` — `true` 或省略时挂载默认播放栏，`false` 隐藏播放栏。`PanoVideoControlsOptions` 对象支持 `buttons`，以及 `background`（默认 `rgba(16, 16, 16, 0.88)`）、`color`（`#f4f4f4`）、`accent`（`#75cbd3`）、`borderRadius`（`8`）、`fontSize`（`12`）、`fontFamily`（`Inter, ui-sans-serif, system-ui, sans-serif`）和 `padding`（`"8px 10px"`）外观字段。
- `clickToTogglePlayback` — 默认 `true`。在普通观看和全屏时，点击或轻触全景画面可切换播放与暂停。传 `false` 关闭此手势，也可在全景点击回调中调用 `nativeEvent.preventDefault()` 取消本次切换。
- `showCenterPlayButton` — 默认 `true`。在普通观看和全屏时，视频暂停、自动播放受阻或播完时，画面中央显示半透明播放按钮。传 `false` 隐藏。此按钮与 `clickToTogglePlayback` 均独立于 `controls`。
- `yawOffset` — 水平偏移，单位为度，默认 `0`。
- `loop` — 默认 `false`。
- `muted` — 默认 `true`。
- `volume` — 默认 `1`，范围 0–1。
- `autoPlay` — 默认 `false`。为 `true` 时会作为媒体激活的触发条件。
- `playsInline` — 默认 `true`。
- `preload` — `"none"` | `"metadata"` | `"auto"`，默认 `"metadata"`。
- `crossOrigin` — `""` | `"anonymous"` | `"use-credentials"`；原生 HLS 默认匿名。
- `playbackRates` — 倍速菜单列表，默认 `[0.5, 1, 1.25, 1.5, 2]`。
- `visible` — 默认 `true`；`false` 时预加载但不绘制。
- `onLoad` — 视频可播放时。
- `onError` — `{ source: "poster" | "video" | "track", error }`。
- `onPlaybackStateChange` — `"playing" | "paused" | "ended" | "blocked"`。
- `onEnded` — 播放到结尾（未循环时）。
- `onVariantChange` / `onTrackChange` — 当前档位 id，或当前字幕轨 id（无轨时为 `null`）。

## HLS 播放

传入多档 HLS 主清单，即可启用自动清晰度和手动选档。

```tsx
<PanoVideo src="/360/tour/master.m3u8" crossOrigin="anonymous" />
```

`PanoVideo` 在支持的浏览器中按需加载 hls.js，其余支持 HLS 的浏览器走原生播放。自动模式显示视频实际报告的分辨率。URL 无 `.m3u8` 后缀时，可在 `variants[].sources` 里指定 `type: "application/vnd.apple.mpegurl"`。跨域清单、分片、密钥需要 CORS 响应头。原生 HLS 默认使用匿名 CORS。

支持分片内嵌音轨、由 `EXT-X-MEDIA:TYPE=AUDIO` 关联的独立音轨和无音轨视频。独立的音视频地址由宿主在主清单内配对。原生模式下，依赖独立音轨等主清单信息的档位可通过 `variants` 传入各档完整可播的单档主清单。需要同时提供自动选档时，将原始多档主清单作为一个「自动」档位。

原生手动切换适用于时间轴对齐的点播档位。目标档缓冲期间继续播放当前档。有声交接可能需要再次点击，目标档超时则保留当前档。自定义控件可读 `getSnapshot().hlsQuality` 和 `qualitySwitch`，调用 `setHlsLevel?.(index)` 锁定发现的档位，或调用 `setHlsLevel?.("auto")` 返回自动。显式配置的档位仍使用 `setVariantId`。
