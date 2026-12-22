# Gyro

`Gyro` 为可选的设备方向控制，默认关闭。在 `PanoViewer` 内渲染并通过 `enabled` 控制。默认 `mode="gravity"` 的俯仰跟随设备的实际倾斜，水平朝向从当前画面开始。若要以开启时的设备姿态和画面为基准，设 `mode="relative"`。两种模式都可以通过 `absolute` 请求罗盘航向，并用 `north` 设置正北对应的全景 yaw。罗盘模式需要设备浏览器提供绝对方向数据。

```tsx
import { useRef, useState } from "react";
import {
  Gyro,
  PanoViewer,
  Sphere,
  type GyroHandle,
} from "@ericchen1990/pano-view";

export function GyroExample() {
  const gyroRef = useRef<GyroHandle>(null);
  const [enabled, setEnabled] = useState(false);

  const toggle = async () => {
    if (enabled) {
      setEnabled(false);
      return;
    }
    // iOS requires this call to run directly inside a user gesture.
    setEnabled((await gyroRef.current?.requestPermission()) ?? false);
  };

  return (
    <>
      <button onClick={() => void toggle()}>
        {enabled ? "Disable gyro" : "Enable gyro"}
      </button>
      <PanoViewer style={{ height: 560 }}>
        <Gyro
          ref={gyroRef}
          enabled={enabled}
          camroll
          friction={0}
          softstart={0.5}
          touchMode="full"
          onDenied={() => setEnabled(false)}
        />
        <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
      </PanoViewer>
    </>
  );
}
```

`camroll`（默认 `true`）根据设备的翻滚角（roll）调整相机倾斜。`friction` 接受 `0` 到 `0.99`；越高越平滑但延迟更大。`softstart` 为启用时的混合时长（秒，默认 `0.5`）。`desktopSupport` 默认为 `false`，因桌面浏览器可能暴露 API 却无物理传感器。

`touchMode` 控制触控拖拽与设备运动的组合方式：

- `off` 忽略触控 yaw/pitch，仍保留双指 FOV。
- `horizontaloffset` 仅加水平偏移。
- `full` 加水平与垂直偏移；设备移动时垂直偏移会回到物理朝向。
- `disablegyro` 在下一次触控时关闭当前陀螺仪会话。

关闭时默认使用 `exitMode="level"`，保持水平朝向和缩放，将俯仰回到水平并消除侧倾。选择 `"keep"` 可同时保留关闭时的俯仰，选择 `"restore"` 可回到收到第一笔有效传感器数据时的视角。三种方式都消除侧倾。`softstop` 默认 `0.5` 秒，设为 `0` 或系统已开启减少动态效果时会立即应用。进入 VR 时普通陀螺仪暂停，VR 独立处理进入和退出。

`GyroHandle` 暴露 `resetSensor(yaw?, pitch?)`、`isAvailable()`、`isEnabled()` 与 `requestPermission()`。陀螺仪活动会暂停 `AutoRotate`，并计为查看器交互以用于空闲追踪。传感器 API 通常需要 HTTPS。跨域 iframe 需宿主页允许，例如 `allow="gyroscope; accelerometer"` 与兼容的 `Permissions-Policy` 头。

## 属性

- `enabled` — 默认 `false`。iOS 须在用户手势里先 `requestPermission()` 再设为 `true`。
- `camroll` — 默认 `true`。
- `mode` — 默认 `"gravity"`，可设为 `"relative"` 以开启时的姿态为基准。
- `absolute` — 默认 `false`，设为 `true` 时水平朝向跟随罗盘。
- `north` — 表示正北的全景 yaw，单位为度，默认 `0`。
- `friction` — `0`–`0.99`，默认 `0`。
- `touchMode` — 默认 `"full"`；取值见上文。
- `softstart` — 启用时的混合秒数，默认 `0.5`。
- `exitMode` — `"level"`（默认）、`"keep"` 或 `"restore"`。
- `softstop` — 关闭后的过渡秒数，默认 `0.5`。
- `desktopSupport` — 默认 `false`。
- `onAvailable` / `onUnavailable` — 传感器能力探测结果变化时。
- `onEnable` / `onDisable` — 会话实际开启 / 关闭时。
- `onDenied` — 权限被拒绝时（示例中常用来把 `enabled` 设回 `false`）。

这些是 `Gyro` 组件自身的回调。`PanoEvents` 上的 `onGyro*` 订阅同一事件总线，供查看器级监听使用。
