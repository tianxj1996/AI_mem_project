#!/usr/bin/env python3
"""Build the target palletizing scene matching the SolidWorks reference (robot base @ origin).

Layout from robot/补充数据/设备朝向表.md + 设备CAD/README.md.
Devices use parametric (generated) STEP->GLB geometry (data_class=REFERENCE_CAD);
robot uses real CAD (REAL_CAD); workpiece is MOCK.
"""
from __future__ import annotations

import argparse
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
A = "/assets/stations/er60_palletizing"


def euler(rz=0.0):
    return {"rotation_euler_zyx_deg": [0, 0, rz]}


def glb_obj(did, name, typ, model, pos, data_class, extra=None, cad_scale=None, z_off=0.0):
    o = {
        "id": did, "type": typ, "name": name, "parent": "world",
        "position": pos, "rotation": euler(),
        "model": model, "source": "mock", "data_class": data_class,
        "properties": {
            "cad_to_world": {"scale": cad_scale or [1000.0, 1000.0, 1000.0], "z_offset_mm": z_off},
        },
    }
    if extra:
        o["properties"].update(extra)
    return o


def build() -> dict:
    objects = [
        glb_obj("robot_er60", "ER60-2000-PL 码垛机器人", "robot", "/assets/robot/er60-2000-pl/robot.glb",
                [0, 0, 0], "REAL_CAD",
                extra={"working_envelope": {"radius_mm": 2010, "height_mm": 1730, "base_height_mm": 550, "source": "REAL_CAD"}},
                z_off=372.0),
        glb_obj("conveyor_infeed", "来料皮带线 A", "conveyor", f"{A}/conveyor_infeed/conveyor_infeed.glb", [1800, -1000, 0], "REFERENCE_CAD"),
        glb_obj("conveyor_pallet", "滚筒输送线 B", "conveyor", f"{A}/conveyor_pallet/conveyor_pallet.glb", [1000, 1600, 0], "REFERENCE_CAD"),
        glb_obj("pallet_01", "码垛位托盘 P1", "pallet", f"{A}/pallet/pallet.glb", [-1100, 200, 0], "REFERENCE_CAD"),
        glb_obj("pallet_02", "码垛位托盘 P2", "pallet", f"{A}/pallet/pallet.glb", [-1100, 1200, 0], "REFERENCE_CAD"),
        glb_obj("pallet_magazine", "空托盘库", "obstacle", f"{A}/pallet_magazine/pallet_magazine.glb", [-2600, 700, 0], "REFERENCE_CAD"),
        glb_obj("pallet_wrapper", "在线缠膜机", "obstacle", f"{A}/pallet_wrapper/pallet_wrapper.glb", [2600, 1600, 0], "REFERENCE_CAD"),
        glb_obj("safety_fence", "安全围栏（网片式）", "safety_zone", f"{A}/safety_fence/safety_fence.glb", [0, 0, 0], "REFERENCE_CAD"),
        glb_obj("robot_cabinet", "机器人控制柜", "obstacle", f"{A}/robot_cabinet/robot_cabinet.glb", [2200, -2200, 0], "REFERENCE_CAD"),
        glb_obj("camera_3d", "3D视觉相机", "obstacle", f"{A}/camera_3d/camera_3d.glb", [0, 0, 1400], "REFERENCE_CAD",
                extra={"note": "随机器人法兰，位置示意（无FK）"}),
        glb_obj("hmi_station", "HMI 操作台", "obstacle", f"{A}/hmi_station/hmi_station.glb", [2200, -1800, 0], "REFERENCE_CAD"),
        glb_obj("beacon", "三色警示灯", "obstacle", f"{A}/beacon/beacon.glb", [3000, -1800, 0], "REFERENCE_CAD"),
        glb_obj("e_stop", "急停按钮盒", "obstacle", f"{A}/e_stop/e_stop.glb", [1500, -1800, 1400], "REFERENCE_CAD"),
        glb_obj("gripper_01", "吸盘式码垛夹爪", "gripper", f"{A}/gripper/gripper.glb", [1000, 0, 800], "REFERENCE_CAD",
                extra={"note": "MOCK 位置（真实随机器人腕部，待FK）"}),
        glb_obj("workpiece_01", "纸箱工件", "product", "box", [1500, -1000, 975], "MOCK",
                extra={"note": "MOCK 纸箱，位于来料线 A 取料位"}),
    ]
    # workpiece 用参数化 box + 捆带/标签（见 viewer）
    for o in objects:
        if o["id"] == "workpiece_01":
            o["dimensions"] = [400, 300, 250]
            o["properties"]["straps"] = True
            o["properties"]["label"] = "纸箱"

    return {
        "schema_version": "0.1.0",
        "name": "er60_palletizing_target",
        "description": "ER60-2000-PL 码垛工作站（对照 SolidWorks 参考，机器人底座@原点）",
        "source": "mock",
        "units": {"length": "mm", "angle": "deg", "mass": "kg", "time": "s"},
        "world_frame": {"id": "world", "position": [0, 0, 0], "rotation_euler_zyx_deg": [0, 0, 0], "convention": "right_handed_z_up"},
        "objects": objects,
        "frames": [
            {"id": "robot_base", "type": "reference_frame", "parent": "world", "position": [0, 0, 0], "rotation": euler(), "properties": {"note": "机器人底座中心"}},
            {"id": "tcp_01", "type": "reference_frame", "parent": "robot_flange", "position": [0, 0, 0], "rotation": euler(), "properties": {"trusted": False, "status": "unresolved"}},
        ],
        "constraints": {"work_envelope": {"center": [0, 0, 0], "radius_mm": 2010.0}},
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--copy-to-web", action="store_true")
    args = ap.parse_args()
    scene = build()
    (ROOT / "output/scene.json").write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "output/scene_report.json").write_text(json.dumps({
        "schema_version": "0.1.0", "scene": scene["name"],
        "stats": {"object_count": len(scene["objects"])},
        "notes": ["布局来源：设备朝向表 + 设备CAD README（机器人底座@原点）；设备几何为参数化 REFERENCE_CAD，机器人 REAL_CAD，工件 MOCK。"],
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.copy_to_web:
        web = ROOT / "src/ieragent/web/public"
        web.mkdir(parents=True, exist_ok=True)
        (web / "scene.json").write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[scene] {len(scene['objects'])} objects")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
