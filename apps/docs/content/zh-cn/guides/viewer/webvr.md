# WebVR

VR 设置按桌面模拟与手机分屏分别保存到 v2 存储，不继承旧版 v1。Reset 仅重置当前回退模式，未进入 VR 时重置两种模式。默认 `none` 使用每眼垂直 FOV 80°、虚拟眼距 60 mm 和居中光轴，不根据屏幕尺寸校准。只有手机自动尺寸查询 DPDB（5 秒超时），冲突结果需要手动校准；识别手机不会自动选择镜头。显式 props 优先，相关设置项只读。桌面解锁期间顶部按钮常显；锁定后空闲 3 秒淡出，悬停、键盘焦点或设置面板打开时保持显示。


`WebVR` 为最近的 `PanoViewer` 增加沉浸式观看。独立头戴设备使用 `immersive-vr` WebXR 会话。手持 Android 手机和平板使用设备方向的立体分屏，因为手机 Chrome 的 WebXR 会话会要求安装已停用的 Google VR Services。其他没有 WebXR 的手机同样使用立体分屏；桌面可提供鼠标驱动的模拟 VR 预览。进入 VR 由宿主通过查看器句柄触发；内置 chrome 仅在会话中显示退出 VR 与 MobileVR 设置（空闲后淡出）。

```tsx
import { useRef } from "react";
import {
  PanoViewer,
  Sphere,
  WebVR,
  type WebVRHandle,
} from "@ericchen1990/pano-view";

export function WebVRExample() {
  const webVRRef = useRef<WebVRHandle>(null);

  return (
    <PanoViewer style={{ height: 560 }}>
      <WebVR
        ref={webVRRef}
        chrome
        fakeSupport
        mobileVr
        onEnterVR={(mode) => console.log("Entered", mode)}
      />
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
  );
}
```

句柄暴露 `enterVR()`、`exitVR()`、`toggleVR()`、`isAvailable()`、`isEnabled()`、`getMode()`、`getState()`、`subscribe()`、`requestPermission()` 与 `resetSettings()`。模式为 `"webxr"`、`"mobilevr"`、`"fake"`。`profile` 接受 `"none"`、`"cardboard-v1"`、`"cardboard-v2"`、`"gear-vr"`、`"daydream"`，或自定义 `{ fov, ipdMm, k1, k2, screenToLensMm?, trayDistanceMm? }` 镜头配置。在已知物理屏幕尺寸时，MobileVR 会用瞳距与可选的托盘到镜片高度（`trayDistanceMm`；Cardboard V1 为 `35`）放置每只眼睛的光轴；`0` 或省略则保持垂直方向居中。当 `screensize` 为 `"auto"` 时，MobileVR 会加载 Cardboard Device Parameter Database（`databaseUrl`，默认 Google 公开 DPDB）估算对角线英寸；传 `""` 或 `null` 可跳过请求。无法识别时触发 `onUnknownDevice`，并继续使用镜头预设 FOV（尺寸未知前不做托盘偏移）。MobileVR 设置值会版本化并保存在当前源的 `localStorage` 中；`resetSettings()` 会清除该存储并恢复 props 或内置默认（Setup 面板也有 Reset）。VR 中中心准星显示十字；注视可交互热点时绘制顺时针填充环，经 `cursorDwellMs`（默认 1500）后触发热点点击。设 `cursorDwellMs={0}` 可保留准星但不自动点击。模拟桌面 VR（`fake` 模式）默认请求指针锁定（`mousePointerLock`），隐藏光标并用鼠标环视；右键释放鼠标但保留 VR，左键点击画面重新锁定（该次点击只恢复锁定）。解锁时隐藏准星并停止注视动作，重新锁定后重新计时。桌面十字及进度环为头显尺寸的 60%。保留浏览器原有 Esc 行为；锁定被拒绝或不支持时保留普通鼠标，可再次左键重试。回退会话通过 Screen Wake Lock API 或在不支持时的循环隐藏视频保持屏幕常亮（`wakelock`）。

WebXR 需要 HTTPS 与用户手势。移动端传感器访问也需要 HTTPS，iOS 可能需显式权限提示。嵌入查看器需要适当的 `xr-spatial-tracking`、`gyroscope`、`accelerometer` 权限。iframe 内容和视频控件在支持时使用空间界面。热点及其 tooltip 在沉浸式 VR 中作为场景对象呈现，并响应配置的凝视或控制器输入。

## 属性

- `chrome` — 默认 `true` 挂载会话内退出 / 设置界面（不含进入 VR 按钮）。也可传外观对象：`background`（默认 `rgba(16, 24, 32, 0.78)`）、`color`（`#ffffff`）、`accent`（`#7dd3fc`）、`borderRadius`（`6`）、`fontSize`（`14`）、可选 `fontFamily`、可选 `setupTitle`。会话按钮约 3 秒无操作后淡出，与查看器的指针 / 滚轮 / 键盘交互后再次显示。
- `mobileVr` — 默认 `true`。
- `desktopSupport` — 默认 `false`（与 `Gyro` 的同名 prop 独立）。
- `fakeSupport` — 默认 `true`，允许鼠标驱动的桌面模拟 VR。
- `screensize` — `"auto"`（出厂 / 省略时的存储默认）或英寸数；数字会被夹到 **3–20** 并保留一位小数。
- `databaseUrl` — `"auto"` 屏幕尺寸时使用的 Cardboard DPDB URL。默认 `https://storage.googleapis.com/cardboard-dpdb/dpdb.json`。传 `""` 或 `null` 可关闭在线查询。
- `profile` — 省略时用已存设置，出厂为 `"none"`。也可传 `"none"`、`"cardboard-v2"`、`"gear-vr"`、`"daydream"`，或自定义 `{ fov, ipdMm, k1, k2, screenToLensMm?, trayDistanceMm?, label?, id? }`。`trayDistanceMm` 为头显托盘底边到镜片中心的毫米距离；`0` / 省略时垂直光轴保持屏幕中心。
- `absolute` — 默认 `false`。MobileVR 的俯仰跟随重力，水平朝向从进入 VR 时的画面开始。启用 `absolute` 可让水平朝向跟随罗盘。WebXR 直接跟踪头显姿态。
- `north` — 默认 `0`。启用 `absolute` 时，全景中代表北方的 yaw。
- `friction` — 默认 `0`（范围 `0–0.99`）。MobileVR 陀螺仪平滑；正常观看保持 `0`。
- `touchSupport` — 手机端默认 `true`，桌面传感器模拟默认 `false`。单指拖动可调整 MobileVR 的水平朝向和俯仰，陀螺仪继续跟随设备转动。设为 `false` 可以避免镜筒托盘误触导致视角移动。
- `oversampling` — 默认 `1`，夹到 **0.5–2**。仅放大 MobileVR 畸变离屏目标（视口不变）。WebGL WebXR 在会话开始前设置 framebuffer 缩放（会话中途不可改）。原生 WebGPU XR 忽略该值，因为 three.js r185 不会把 `scaleFactor` 传给投影层。
- `foveation` — 可选 WebXR 固定注视点渲染，范围 **0–1**。省略则用设备默认；`0` 为全分辨率，`1` 为边缘最大降采样。
- `frameRate` — 可选 WebXR 目标刷新率，可指定 `"low" | "mid" | "high"` 或具体 Hz（取最接近的支持值）。默认 `"high"`。设备拒绝请求时，会话以当前刷新率继续运行。
- `cursor` — 默认 `true`；`false` 关闭中心准星。
- `cursorDwellMs` — 默认 `1500`；`0` 不自动点击。
- `wakelock` / `mousePointerLock` — 默认均为 `true`。
- `onAvailable` / `onUnavailable` — VR 能力变化。
- `onEnterVR` / `onExitVR` — 参数为模式 `"webxr" | "mobilevr" | "fake"`。
- `onDenied` — 权限或会话被拒绝，参数为可选 `error`。
- `onUnknownDevice` — `"auto"` 屏幕尺寸无法从 DPDB 解析时（URL 关闭、无匹配或请求失败）。
