# PortalHotspot

在 `Scenes.renderHotspots` 中放置传送门，传入 `id`、`position` 和
`targetSceneId`。编辑器和项目 JSON 使用 `type: "portal"`，点击目标写为
`events.click: { type: "scene", sceneId: "hall" }`。目标支持球面全景、立方体瓦片和球面瓦片。

门框贴在全景表面，默认宽 `10°`、高 `16°`。转动会更新门内朝向。
缩放当前全景时，门框改变大小，门内预览保持目标场景的视野范围。
触屏设备同时为一扇优先门加载清晰图层，其他优先门复用较低分辨率的预览。
视角和内容静止时复用已渲染的画面。进入后沿用目标场景的 `initialView`，
默认视角为 yaw `0`、pitch `0`、FOV `75`，并应用目标场景的视角限制。
可为单扇门设置 `arrivalView={{ yaw: 35, pitch: -5, fov: 65 }}`，同时设定正对门洞时看到的基准视角和进入后的视角。
项目 JSON 也支持这个可选字段。门内画面仍会随游客转动，以设定的视角为基准产生视差。
WebGL 和 WebGPU 均支持穿门动画。减少动态效果、WebXR 和双眼模式会在目标就绪后直切。
React 的自定义 `onClick` 可替换默认进入行为，项目的热点事件可用 `preventDefault()` 取消。
开启 `enterOnZoom` 后，把鼠标或双指中点放在门洞上并放大即可进入。
手势焦点靠近唯一一扇门时可以轻微吸附，靠近多扇门时只缩放全景。
一次手势会保持已选目标。达到场景的放大上限后可继续放大以穿入。
目标场景仍在加载时，反向缩小可取消本次穿入。
编辑器可保存此选项，并在预览模式中试走。

`shape` 支持 `rectangle`、`circle` 和 `ellipse`。圆形以 `width` 作为角直径。
`frame.color` 设置边框颜色，`frame.thickness` 按短边比例设置粗细，取值为 `0` 到 `0.25`。
`frame.src` 可以使用门洞透明的 PNG 或 WebP。图片会填满边框外侧矩形，请将门洞形状和粗细调到与图片开口一致。
这些设置可以在编辑器修改，也会随项目 JSON 保存。

在 `Scenes.renderHotspots` 中返回下方 JSX，目标 ID 对应场景列表里的大厅。

```tsx
<PortalHotspot
  id="door"
  ariaLabel="Enter the hall"
  position={{ yaw: 20, pitch: 0 }}
  targetSceneId="hall"
  width={10}
  height={16}
/>
```
