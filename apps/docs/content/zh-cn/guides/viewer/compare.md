# PanoCompare

在 `PanoViewer` 中使用 `PanoCompare` 作为全景来源。每组由两份 `sphere`、`tile` 或 `sphereTile` 来源配置组成，并使用唯一且稳定的 `id`。

```tsx
<PanoViewer viewLimits={{ fov: { min: 35, max: 90 } }} style={{ height: 480 }}>
  <PanoCompare
    scenes={[{ id: "room", before: originalRoom, after: renovatedRoom }]}
    presentation="split-view"
    layout="left-right"
    dividerColor="#38bdf8"
    dividerWidth={4}
  />
</PanoViewer>
```

`presentation="wipe"` 默认使用整窗投影，拖动分隔线露出两张图各自的一部分。`"split-view"` 将窗口等分，两格各自居中并完整取景。两种显示方式都支持 `"left-right"`（默认）和 `"top-bottom"`。用 `split` 与 `onSplitChange` 受控更新擦拭比例，或通过 `defaultSplit` 设置初始值。范围为 0 到 1，默认 0.5。切到完整双画面时，两侧的取景中心向外分开；切回擦拭时再向中间合拢。切换摆放方向时会短暂淡入淡出。两种过渡都遵循系统的减少动态效果偏好。

`activeSceneId`、`defaultActiveSceneId` 和 `onActiveSceneIdChange` 沿用 `Scenes` 约定。每组的 ID 可用于查看器场景切换方法和 `PanoSceneMenu`。当前组保留到下一组两侧都可显示时，瓦片来源使用预览完成交接。`onSceneReady(id)` 在新组显示时触发，`onSceneError({ sceneId, side, error })` 报告导致切换失败的来源。切组默认保留当前视角，新组的 `initialView` 可覆盖指定字段。

在外层 `PanoViewer` 上通过 `viewLimits.fov` 设置两侧共用的垂直视角范围。单位为度，
角度越小画面越近。两种模式都支持 `dividerColor` 和 `dividerWidth`，默认白色、
`2px`。非正数或非有限线宽使用默认值。设置 `showDividerHandle` 可在擦拭分隔线
中央显示拖动提示。手柄仅作视觉引导，整条分隔线仍可拖动。分屏模式不显示手柄。

`renderHotspots(scene)` 挂载一套共享热点，在完整双画面的两格各投影一次。操作、浮层和弹窗共用。内嵌 iframe 在两格各有独立文档。进入 WebVR 时整窗显示当前组的 `before` 来源，退出后恢复对比。

[打开 Playground 对比示例](https://pano-view-playground.vercel.app/compare)。
