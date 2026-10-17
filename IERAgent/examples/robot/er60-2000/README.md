# ER60-2000 真实数据目录（examples/robot/er60-2000）

> ⚠️ 本目录用于存放真实 iER ER60-2000 数据。当前**只有 MOCK 占位示例**，没有任何真实参数。

## 当前状态

| 数据 | 文件 | 状态 |
| --- | --- | --- |
| 运动学（DH） | `robot_kinematics.MOCK.json` | ⚠️ MOCK 占位，真实 UNRESOLVED |
| 3D 模型（STP/STEP） | — | ❌ 未提供 |
| 3D 模型（STL） | — | ❌ 未提供 |
| 手册 iEPM01V30401-01 | — | ❌ 未提供内容 |
| 指令手册 iEPM01V30402-01 | — | ❌ 未提供内容 |

## 建议的真实数据组织（待建模组/机器人软件组补齐后启用）

```text
examples/robot/er60-2000/
├── source/                    # 原始工程模型（保留，勿删）
│   ├── er60-2000.stp
│   └── er60-2000.stl
├── converted/                 # 离线转换后的 GLB/GLTF（供 Three.js）
│   └── er60-2000.glb
├── robot_kinematics.json      # 真实 DH / 关节限位 / 法兰 / TCP（source=manual/measured）
├── metadata.json              # 单位/原点/轴向/版本/部件→关节映射
└── README.md
```

**`robot_kinematics.MOCK.json` 是虚构占位数据，禁止用于真实仿真或程序生成。**
