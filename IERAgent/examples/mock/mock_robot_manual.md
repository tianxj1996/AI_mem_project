# MOCK Robot Manual（模拟机器人手册）

> **⚠️ MOCK 数据**：本文件是虚构的机器人手册，仅用于 Phase 0 验证数据链路、RAG 结构与 Program Agent 的指令检索流程。
> **严禁把本手册的任何参数/指令用于真实机器人。** 真实参数必须来自官方手册并由人工确认（`source = manual/confirmed`）。

## 1. 机型概述（MOCK）

- 制造商：Estun（占位，未确认具体型号）
- 型号：ER180-4-3200（**虚构占位**，非官方型号）
- 类型：6 轴关节式码垛机器人
- 负载：180 kg（MOCK）
- 臂展：3200 mm（MOCK）
- 重复定位精度：±0.15 mm（MOCK）

## 2. 关节限位（MOCK）

| 轴 | 下限 (°) | 上限 (°) |
| --- | --- | --- |
| J1 | -180 | 180 |
| J2 | -50 | 95 |
| J3 | -200 | 80 |
| J4 | -360 | 360 |
| J5 | -130 | 130 |
| J6 | -360 | 360 |

## 3. 坐标系（MOCK）

- 世界坐标系 `world`：右手系，Z 向上，单位 mm。
- 基座坐标系 `robot_base`：安装底座中心，地面。
- 法兰坐标系 `robot_flange`：法兰中心。
- 工具坐标系 `tcp_frame`：TCP 位于法兰下方 250 mm（MOCK，需示教确认）。

## 4. 运动指令（MOCK，详见 mock_robot_instruction.json）

- `MOVJ`：关节插补。
- `MOVL`：直线插补。
- 速度单位：关节 `%`，直线 `mm/s`；过渡 `zone` 单位 mm。

## 5. I/O（MOCK）

- `DO_GRIPPER_CLOSE`（DO1）：吸盘闭合。
- `DO_GRIPPER_OPEN`（DO2）：吸盘释放。
- `DI_GRIPPER_CLOSED`（DI1）：抓取到位反馈。
- `DI_PALLET_READY`（DI2）：托盘就绪。

## 6. 程序结构（MOCK）

```text
Main
 ├─ 初始化 / HOME
 └─ 循环
      ├─ Pick（取料）
      ├─ Move（搬运）
      ├─ Place（放料）
      └─ Palletize（层/计数）
```

## 7. 错误代码（MOCK）

| 代码 | 含义 |
| --- | --- |
| E0001 | 关节超限 |
| E0002 | 目标不可达 |
| E0003 | 奇异点 |

## 8. 说明

- 通信手册、附加轴手册、传送带手册为后续阶段（Phase 5）补充到 `knowledge/robot/` 对应目录。
- 当前所有数值均为 MOCK，进入 Phase 2/3 前必须替换为真实手册数据并经人工确认。
