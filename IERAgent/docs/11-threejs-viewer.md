# 11 · Three.js Viewer 接口设计

## 1. 定位

Three.js **只负责 Web 3D 可视化**，是“场景查看器”，不承担动力学/碰撞/运动学计算。

```text
Scene State / Simulation State（JSON）
        │
        ▼
Three.js Viewer（只读渲染）
        │
        ▼
查看：仓库 · 机器人 · 传送带 · 托盘 · 工件 · 轨迹 · TCP · 坐标系 · 碰撞区 · 优化过程
```

## 2. 数据来源

Viewer 读取两个只读状态（由后端 API 提供）：

| 状态 | 内容 | 来源 |
| --- | --- | --- |
| `Scene State` | 各对象世界坐标位姿、尺寸、模型引用 | `scene.json`（Scene Builder 输出） |
| `Simulation State` | 关节轨迹、TCP 轨迹、碰撞事件、节拍 | `simulation/trajectory.json` + `result.json` |

## 3. Viewer 接口（viewer/scene_viewer.js）

```javascript
class SceneViewer {
  constructor(container, options) {}

  // 加载场景
  loadScene(sceneState) {}          // 接收 scene.json（含 objects[]）
  // 加载/更新轨迹
  loadTrajectory(trajectory) {}     // 接收 trajectory.json
  // 播放控制
  play() {}  pause() {}  seek(timeS) {}  reset() {}
  // 显示开关
  showAxes(bool) {}                 // 世界/基座/TCP 坐标系
  showTcp(bool) {}  showTrajectory(bool) {}  showCollisionZones(bool) {}
  // 碰撞高亮
  highlightCollision(pairs) {}      // 高亮碰撞对象对
  // 选中对象
  selectObject(objectId) {}
  // 每帧渲染循环（requestAnimationFrame）
  render() {}
}
```

## 4. 渲染映射（Phase 1，无真实资产时用占位原语）

| Scene Spec `model` | 渲染 |
| --- | --- |
| `box` | `THREE.BoxGeometry(dimensions)` |
| `cylinder` | `THREE.CylinderGeometry(...)` |
| `robot`（无模型时） | 由若干 box/cylinder 组成的占位 6 轴示意 |
| `conveyor` | box + 顶部传送带条带 |
| `pallet` | box（或薄板） |
| `product` | box |
| 坐标系 | 三色箭头（X红/Y绿/Z蓝） |
| TCP | 小球 + 三色箭头 |
| 碰撞区 | 半透明红盒 |

> Phase 1 之后，`model` 可替换为 GLB/GLTF/STEP 资产 id，Viewer 按 id 加载，不改场景数据。

## 5. Web UI 布局（Phase 1，简单版）

```text
┌───────────────────────────────────────────────┐
│              3D Warehouse                      │
│                                                │
│                  Robot 🤖                      │
│              Conveyor ────────                 │
│                                                │
│                  Pallet                        │
└───────────────────────────────────────────────┘
Cycle Time: 8.72 s      Collision: PASS    Reachability: PASS
Pick: PASS   Place: PASS
Iteration: 7 / 20
[ Run Simulation ] [ Optimize ] [ Generate Program ]
```

导航标签：`Project · Scene · Robot · Task · Simulation · Optimization · Program · Report`。

## 6. 与后端交互

- Viewer 通过 REST 拉取 `GET /scene/{id}`、`GET /simulation/{id}`，不做双向实时控制。
- 仿真由后端/仿真器执行，Viewer 只回放导出的轨迹。
- Phase 1 无后端时，可直接用 `examples/mock/` 组装一个静态 Scene State 演示渲染。

## 7. Phase 1 实现状态

- 前端工程位于 `src/ieragent/web/`（Vue 3 + Vite + TypeScript + Three.js），单一工程。
- `SceneViewer` 实现在 `src/ieragent/web/src/scene/SceneViewer.ts`，接口与上文一致：
  `loadScene / selectObject / setShowWorldAxes / setShowLocalFrames / setShowSafetyZones / resetView`。
- 占位几何体在 `src/ieragent/web/src/scene/factories.ts`（全部标记 MOCK，机器人用方块拼的占位示意）。
- Viewer 只消费 Scene Builder 产出的**已解析世界矩阵/四元数**（列主序），不在前端重算欧拉角，避免双实现不一致。
- 模型加载器扩展点：`factories.ts` 中 `buildXxx()` 可替换为 `GLTFLoader`（`model` 字段引用资产 id），不改场景数据结构。
