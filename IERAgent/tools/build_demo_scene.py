#!/usr/bin/env python3
"""Build the ER60-2000-PL demo palletizing scene.json (real robot + generic MOCK objects).

Reads data/robot/er60-2000-pl/robot_dimensions.json and
data/scenes/demo_palletizing/scene_dimensions.json, then writes:
  output/scene.json + output/scene_report.json
  (and optionally copies scene.json to web/public for the frontend fallback).
"""
from __future__ import annotations

import argparse
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]


def vec(x, y, z):
    return [x, y, z]


def euler(rx=0.0, ry=0.0, rz=0.0):
    return {"rotation_euler_zyx_deg": [rx, ry, rz]}


def build_scene() -> dict:
    robot = json.loads((ROOT / "data/robot/er60-2000-pl/robot_dimensions.json").read_text(encoding="utf-8"))
    dims = json.loads((ROOT / "data/scenes/demo_palletizing/scene_dimensions.json").read_text(encoding="utf-8"))
    L = dims["layout"]

    objects = [
        {
            "id": "robot_er60",
            "type": "robot",
            "name": "ER60-2000-PL 码垛机器人",
            "parent": "world",
            "position": L["robot_base"],
            "rotation": euler(),
            "model": "/assets/robot/er60-2000-pl/robot.glb",
            "source": "cad",
            "data_class": "REAL_CAD",
            "properties": {
                "manufacturer": robot["manufacturer"],
                "robot_model": robot["model"],
                "axis_count": robot["axis_count"],
                "payload_kg": robot["payload_kg"],
                "reach_mm": robot["reach_mm"],
                "cad_to_world": {
                    "scale": [1000.0, 1000.0, 1000.0],  # STEP 单位为 m -> mm
                    "z_offset_mm": 372.0,  # 使底座最低点贴地（待图1.25确认）
                },
                "working_envelope": {
                    "radius_mm": robot["reach_mm"],
                    "height_mm": robot["total_height_mm"],
                    "base_height_mm": robot["base_height_mm"],
                    "source": "REAL_CAD",
                },
            },
        },
        {
            "id": "conveyor_a", "type": "conveyor", "name": "传送带 A（进料）",
            "parent": "world", "position": L["conveyor_a_position"], "rotation": euler(),
            "dimensions": [dims["conveyor_a"]["length"], dims["conveyor_a"]["width"], dims["conveyor_a"]["height"]],
            "model": "box", "source": "mock", "data_class": "MOCK",
            "properties": {"direction": "+X"},
        },
        {
            "id": "conveyor_b", "type": "conveyor", "name": "传送带 B（出料）",
            "parent": "world", "position": L["conveyor_b_position"], "rotation": euler(),
            "dimensions": [dims["conveyor_b"]["length"], dims["conveyor_b"]["width"], dims["conveyor_b"]["height"]],
            "model": "box", "source": "mock", "data_class": "MOCK",
            "properties": {"direction": "-X"},
        },
        {
            "id": "workpiece_01", "type": "product", "name": "纸箱工件（MOCK）",
            "parent": "world", "position": L["workpiece_position"], "rotation": euler(),
            "dimensions": [dims["workpiece"]["length"], dims["workpiece"]["width"], dims["workpiece"]["height"]],
            "model": "box", "source": "mock", "data_class": "MOCK",
            "properties": {"mass_kg": None},
        },
        {
            "id": "gripper_01", "type": "gripper", "name": "平行夹爪（MOCK）",
            "parent": "world", "position": [1000, 0, 600], "rotation": euler(rz=180),
            "dimensions": [dims["gripper"]["body"]["length"], dims["gripper"]["body"]["width"], dims["gripper"]["body"]["height"]],
            "model": "gripper", "source": "mock", "data_class": "MOCK",
            "properties": {
                "gripper": dims["gripper"],
                "note": "MOCK 示意位置（真实需 FK + 工具结构）",
            },
        },
        {
            "id": "pallet_01", "type": "pallet", "name": "托盘（MOCK）",
            "parent": "world", "position": L["pallet_position"], "rotation": euler(),
            "dimensions": [dims["pallet"]["length"], dims["pallet"]["width"], dims["pallet"]["height"]],
            "model": "pallet", "source": "mock", "data_class": "MOCK",
            "properties": {"pallet_frame": {"id": "pallet_frame", "parent": "world", "position": [0, -1600, 150]}},
        },
        {
            "id": "safety_zone_01", "type": "safety_zone", "name": "安全区（MOCK）",
            "parent": "world", "position": L["safety_zone_position"], "rotation": euler(),
            "dimensions": L["safety_zone_dimensions"],
            "model": "box", "source": "mock", "data_class": "MOCK",
            "properties": {"forbidden_entry": True},
        },
    ]

    return {
        "schema_version": "0.1.0",
        "name": "er60_demo_palletizing",
        "description": "ER60-2000-PL 真实 CAD + 通用 MOCK 码垛场景",
        "source": "mock",
        "units": {"length": "mm", "angle": "deg", "mass": "kg", "time": "s"},
        "world_frame": {"id": "world", "position": [0, 0, 0], "rotation_euler_zyx_deg": [0, 0, 0], "convention": "right_handed_z_up"},
        "objects": objects,
        "frames": [
            {"id": "robot_base", "type": "reference_frame", "parent": "world", "position": L["robot_base"], "rotation": euler(), "properties": {"note": "机器人底座中心（J1轴）"}},
            {"id": "tcp_01", "type": "reference_frame", "parent": "robot_flange", "position": [0, 0, 0], "rotation": euler(), "properties": {"trusted": False, "status": "unresolved", "note": "TCP MOCK/未标定"}},
        ],
        "constraints": {
            "work_envelope": {"center": L["robot_base"], "radius_mm": robot["reach_mm"]},
            "safety_zones": ["safety_zone_01"],
        },
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--copy-to-web", action="store_true")
    args = ap.parse_args()

    scene = build_scene()
    out = ROOT / "output" / "scene.json"
    out.write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")

    report = {
        "schema_version": "0.1.0",
        "name": "scene_build_report",
        "scene": scene["name"],
        "source": "mock",
        "stats": {"object_count": len(scene["objects"]), "frame_count": len(scene["frames"])},
        "notes": ["机器人 source=cad (REAL_CAD)；传送带/工件/夹爪/托盘/安全区 source=mock (MOCK)；TCP UNRESOLVED。"],
    }
    (ROOT / "output" / "scene_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    if args.copy_to_web:
        web = ROOT / "src/ieragent/web/public"
        web.mkdir(parents=True, exist_ok=True)
        (web / "scene.json").write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[scene] {out}")
    print(f"[objects] {len(scene['objects'])} objects, {len(scene['frames'])} frames")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
