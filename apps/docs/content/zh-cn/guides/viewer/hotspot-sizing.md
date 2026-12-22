# 热点模式与缩放行为

点热点通过 `mode` 统一设置朝向与放置方式：

- `mode="surface"` 将平面附着于局部全景表面。
- `mode="billboard"` 使平面始终朝向相机并浮于壳层前方。`distance` 是热点到相机的距离（世界单位，默认 `10`），减小该值可将热点移近相机。内置全景壳层约在 `1000` 单位；距离会自动限制在允许范围内，避免热点角点穿过壳层。
- 悬浮热点默认 `scaleMode="fixed"`，保持固定屏幕大小；可用 `scaleMode="fov"` 随视角缩放。贴合热点始终使用 `fov`，显式的 `fixed` 不生效。`scaleMode="fixed"` 补偿 FOV 变化，屏幕尺寸接近 `referenceFov`（默认 `75`）时的大小。
- 悬浮点热点默认启用跨设备尺寸适配：在触控设备与窄窗口中，投影短边小于 `targetSizePx`（默认 `44` CSS 像素）时最多放大 `maxScale`（默认 `2`）倍；已够大的热点不变。贴面、门户、四角媒体、多边形、折线与 VR 热点不受影响。可通过 `PanoViewer` / 项目的 `hotspotSizing`，或单点 `sizing` 配置。省略表示继承；`false` 恢复未适配前的尺寸；对象可重新启用并覆盖参数。优先级为单点 → 项目 → 查看器 → 内置默认。
- VR 中，悬浮热点朝向双眼中心，最近距离为 2 个世界单位。`fixed` 以普通模式在 `referenceFov` 下的画面高度占比为基准，使用实际双眼投影补偿尺寸。
- `rotation` 绕自身法线旋转（度）；正值顺时针，负值逆时针。`scale` 为角向 width/height 的整体正倍率，默认 `1`。

```tsx
<PanoViewer hotspotSizing={{ targetSizePx: 48, maxScale: 1.8 }}>
  <ImageHotspot
    id="callout"
    ariaLabel="Open callout"
    position={{ yaw: 18, pitch: 5 }}
    width={10}
    height={6}
    mode="billboard"
    distance={14}
    rotation={-12}
    scale={1.25}
    scaleMode="fixed"
    sizing={false}
    src="/hotspots/callout.webp"
  />
</PanoViewer>
```

```json
{
  "schemaVersion": 1,
  "hotspotSizing": { "targetSizePx": 48, "maxScale": 1.8 },
  "scenes": [
    {
      "id": "lobby",
      "source": { "viewerUrl": "lobby/viewer.json" },
      "hotspots": [
        {
          "type": "image",
          "id": "info",
          "src": "hotspots/info.webp",
          "position": { "yaw": 18, "pitch": 5 },
          "sizing": false
        }
      ]
    }
  ]
}
```
