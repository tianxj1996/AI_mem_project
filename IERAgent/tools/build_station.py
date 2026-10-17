#!/usr/bin/env python3
"""Build the ER60-2000-PL palletizing workstation station model from real engineering data.

Reads robot/设备坐标参数表.xlsx (REAL coordinates) and produces:
  data/stations/er60_palletizing/{station,devices,coordinates,dimensions,sources}.json
  output/station.json + output/station_report.json
  output/scene.json (REAL_LAYOUT) [+ copy to web/public]

Rules:
- Robot: REAL_CAD (glb). Other devices: REAL_LAYOUT (simplified box/cylinder).
- Workpiece/Gripper: MOCK (not in the engineering table).
- Rotation not given by the table -> Rz=0, marked "orientation: UNRESOLVED".
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parents[1]
XLSX = ROOT / "Robot" / "建模组DOC" / "设备坐标参数表.xlsx"  # 建模组正式发布
if not XLSX.exists():
    XLSX = ROOT / "robot" / "设备坐标参数表.xlsx"


# 设备名称 -> (id, type, data_class, shape)
DEVICE_MAP = {
    "码垛机器人": ("robot_er60", "robot", "REAL_CAD", "glb"),
    "机器人设备基础": ("robot_foundation", "obstacle", "REAL_LAYOUT", "box"),
    "来料输送线": ("conveyor_infeed", "conveyor", "REAL_LAYOUT", "box"),
    "取料定位工位": ("pick_station", "obstacle", "REAL_LAYOUT", "box"),
    "3D视觉相机": ("camera_3d", "obstacle", "REAL_LAYOUT", "box"),
    "托盘输送线": ("conveyor_pallet", "conveyor", "REAL_LAYOUT", "box"),
    "码垛工位托盘": ("pallet_01", "pallet", "REAL_LAYOUT", "box"),
    "空托盘库": ("pallet_magazine", "obstacle", "REAL_LAYOUT", "box"),
    "满垛输出位": ("full_pallet_output", "obstacle", "REAL_LAYOUT", "box"),
    "自动缠膜机": ("pallet_wrapper", "obstacle", "REAL_LAYOUT", "box"),
    "叉车取货区": ("forklift_area", "obstacle", "REAL_LAYOUT", "box"),
    "安全围栏": ("safety_fence", "safety_zone", "REAL_LAYOUT", "box"),
    "安全门(带门锁)": ("safety_door", "safety_zone", "REAL_LAYOUT", "box"),
    "安全光栅A(来料口)": ("light_curtain_a", "safety_zone", "REAL_LAYOUT", "box"),
    "安全光栅B(满垛口)": ("light_curtain_b", "safety_zone", "REAL_LAYOUT", "box"),
    "机器人控制柜": ("robot_cabinet", "obstacle", "REAL_LAYOUT", "box"),
    "主控柜/安全PLC": ("plc_cabinet", "obstacle", "REAL_LAYOUT", "box"),
    "操作台 HMI": ("hmi_station", "obstacle", "REAL_LAYOUT", "box"),
    "三色警示灯": ("beacon", "obstacle", "REAL_LAYOUT", "cylinder"),
    "急停按钮盒": ("e_stop", "obstacle", "REAL_LAYOUT", "cylinder"),
}


def parse_dims(s: str, default_h: float = 100.0) -> tuple[list[float], str]:
    """Parse '700x700x2500' / '540x300' / 'φ120x300' -> ([L,W,H], shape)."""
    s = str(s).strip().replace("×", "x").replace("X", "x")
    if s.startswith("φ"):
        nums = re.findall(r"[\d.]+", s)
        if len(nums) >= 2:
            d, h = float(nums[0]), float(nums[-1])
            return [d, d, h], "cylinder"
        return [100, 100, 100], "cylinder"
    nums = re.findall(r"[\d.]+", s)
    if len(nums) >= 3:
        return [float(nums[0]), float(nums[1]), float(nums[2])], "box"
    if len(nums) == 2:
        return [float(nums[0]), float(nums[1]), default_h], "box"
    return [100, 100, 100], "box"


def z_center(elevation: str, height: float) -> float:
    e = str(elevation).strip()
    if e.startswith("顶面+"):
        top = float(re.findall(r"[\d.]+", e)[0])
        return top - height / 2
    if e.startswith("±0"):
        return height / 2
    if e.startswith("-"):
        # below ground, e.g. -0.3 m
        thick = abs(float(re.findall(r"[\d.]+", e)[0])) * 1000
        return -thick / 2
    if "~" in e:
        a, b = re.findall(r"[\d.]+", e)
        return (float(a) + float(b)) / 2
    try:
        return float(re.findall(r"[\d.]+", e)[0])
    except Exception:
        return height / 2


DEFAULT_H = {
    "取料定位工位": 100.0,
    "满垛输出位": 50.0,
    "叉车取货区": 10.0,
    "安全围栏": 2000.0,
}

# 设备 -> CAD 模型映射（有真实 CAD 的设备）
CAD_MODELS = {
    "robot_er60": {
        "geometry_type": "REAL_CAD",
        "cad_source": "robot/iER60-2000-PL Model(STP)/iER60-2000-PL  Model(STP).STEP",
        "cad_format": "STEP",
        "converted_asset": "/assets/robot/er60-2000-pl/robot.glb",
        "unit": "m", "scale_to_mm": 1000.0,
        "status": "REAL_CAD",
    },
    "robot_cabinet": {
        "geometry_type": "REAL_CAD",
        "cad_source": "robot/049356A 1-集成式机器人控制柜  ERC3-S2A(航插).STEP",
        "cad_format": "STEP",
        "converted_asset": "/assets/stations/er60_palletizing/cabinet/erc3_s2a.glb",
        "unit": "m", "scale_to_mm": 1000.0,
        "status": "REAL_CAD",
        "note": "CAD 包围盒约 1.58×1.07×1.13m，与坐标参数表尺寸 0.7×0.6×1.8m 不一致，待人工确认",
    },
}

# 有示意/参考 STEP 几何的设备（非真实 CAD，仅参考外观）
REFERENCE_MODELS = {
    "pallet_01": "/assets/stations/er60_palletizing/pallet/pallet.glb",
    "conveyor_infeed": "/assets/stations/er60_palletizing/conveyor_infeed/conveyor_infeed.glb",
    "safety_fence": "/assets/stations/er60_palletizing/safety_fence/safety_fence.glb",
    "robot_cabinet": "/assets/stations/er60_palletizing/robot_cabinet/robot_cabinet.glb",
}

# 建模组分设备真实 STEP -> GLB（data_class=REAL_CAD，几何/尺寸来自建模组）
# rot=[rx,ry,rz]°（内旋 ZYX）；offset=[dx,dy,dz]mm 把 GLB 包围盒中心对齐到原点；
# z = 设备中心的世界高度(mm)（= 期望底面/顶面 ± 高度/2）
REAL_DEVICE_GLB = {
    "conveyor_infeed": {"asset": "/assets/stations/er60_palletizing/conveyor_infeed_real/conveyor_infeed_real.glb", "rot": [0, 0, 90], "offset": [650, -1886, -5], "x": 4350, "y": 716, "z": 345, "note": "真实来料输送线 1500x3987x610，**长边沿Y**（垂直于滚筒线）；末端接机器人"},
    "conveyor_pallet": {"asset": "/assets/stations/er60_palletizing/conveyor_pallet_real/conveyor_pallet_real.glb", "rot": [90, 0, 0], "offset": [-2648, 2925, -42], "x": 5353, "y": 4600, "z": 513, "note": "真实PTP滚筒输送机（L形，两段5900成90°），与来料线成90°摆放"},
    "pallet_magazine": {"asset": "/assets/stations/er60_palletizing/pallet_magazine_real/pallet_magazine_real.glb", "rot": [0, 0, 0], "offset": [0, -261, 0], "x": 1650, "y": 4600, "z": 1000, "note": "真实空托盘库（装配体 NAUO9，在机器人-X远侧）"},
    "pallet_01": {"asset": "/assets/stations/er60_palletizing/pallet_half_real/pallet_half_real.glb", "rot": [90, 0, 0], "offset": [0, 0, -100], "x": 4400, "y": 4600, "z": 700, "note": "真实半满垛托盘 1000x1000x200"},
    "camera_3d": {"asset": "/assets/stations/er60_palletizing/camera_bracket_real/camera_bracket_real.glb", "rot": [90, 0, 0], "offset": [-500, 1700, -2800], "x": 4500, "y": 2200, "z": 2800, "note": "真实视觉相机/桁架龙门支架（装配体 NAUO4，5600长沿X）"},
    "robot_foundation": {"asset": "/assets/stations/er60_palletizing/robot_base_real/robot_base_real.glb", "rot": [0, 0, 0], "offset": [0, 0, 170], "x": 4400, "y": 3300, "z": -200, "note": "真实码垛机器人底座 800x800x400（装配体 NAUO2）"},
}

# 设备 -> 参数化 GLB（放置时按真实坐标 + Rz 朝向；data_class=REFERENCE_CAD）
DEVICE_GLB = {
    "conveyor_infeed": {"asset": "/assets/stations/er60_palletizing/conveyor_infeed/conveyor_infeed.glb", "rz": 90, "note": "参数化皮带线(2800x800x850)，Rz=90 使长边沿 Y（朝向机器人）"},
    "conveyor_pallet": {"asset": "/assets/stations/er60_palletizing/conveyor_pallet/conveyor_pallet.glb", "rz": 90, "note": "参数化滚筒线(3900x950x900)，Rz=90 使长边沿 X（输送方向）"},
    "pallet_01": {"asset": "/assets/stations/er60_palletizing/pallet/pallet.glb", "rz": 0, "note": "参数化托盘(1200x940x150)"},
    "pallet_magazine": {"asset": "/assets/stations/er60_palletizing/pallet_magazine/pallet_magazine.glb", "rz": 0, "note": "参数化空托盘库(1500x1200x2200)"},
    "pallet_wrapper": {"asset": "/assets/stations/er60_palletizing/pallet_wrapper/pallet_wrapper.glb", "rz": 0, "x": 9282, "y": 5105, "note": "参数化缠膜机(2125x1650x2400)，装配体 NAUO7(2207x3257x3055)"},
    "camera_3d": {"asset": "/assets/stations/er60_palletizing/camera_3d/camera_3d.glb", "rz": 0, "note": "参数化相机(90x70x155)"},
    "hmi_station": {"asset": "/assets/stations/er60_palletizing/hmi_station/hmi_station.glb", "rz": 0, "note": "参数化HMI操作台"},
    "beacon": {"asset": "/assets/stations/er60_palletizing/beacon/beacon.glb", "rz": 0, "note": "参数化三色灯"},
    "e_stop": {"asset": "/assets/stations/er60_palletizing/e_stop/e_stop.glb", "rz": 0, "note": "参数化急停按钮盒"},
    "robot_cabinet": {"asset": "/assets/stations/er60_palletizing/robot_cabinet/robot_cabinet.glb", "rz": 0, "note": "参数化控制柜(800x600x2000)，与表尺寸700x600x1800接近"},
}


def build() -> dict:
    wb = openpyxl.load_workbook(XLSX, data_only=True)
    ws = wb["设备坐标参数表"]
    rows = list(ws.iter_rows(values_only=True))[1:]  # skip header

    devices = []
    coordinates = []
    dimensions = []
    for row in rows:
        seq, name, spec, cx, cy, dims_raw, elev, note = row
        if name is None:
            continue
        meta = DEVICE_MAP.get(str(name).strip())
        if meta is None:
            meta = (f"device_{seq}", "obstacle", "REAL_LAYOUT", "box")
        dev_id, dev_type, data_class, shape = meta
        default_h = DEFAULT_H.get(str(name).strip(), 100.0)
        dims, parsed_shape = parse_dims(dims_raw, default_h)
        shape = parsed_shape if parsed_shape == "cylinder" else shape
        h = dims[2]
        x, y = float(cx), float(cy)
        z = z_center(str(elev), h)
        if dev_type == "robot":
            z = 0.0  # 机器人 GLB 原点即底座安装面（地面）

        devices.append({
            "id": dev_id,
            "name": str(name).strip(),
            "seq": int(seq),
            "type": dev_type,
            "spec": str(spec).strip(),
            "source": "设备坐标参数表",
            "data_source": "modeling_team",
            "data_class": data_class,
            "position": [x, y, round(z, 2)],
            "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]},
            "orientation": "UNRESOLVED",
            "dimensions": [round(v, 2) for v in dims],
            "shape": shape,
            "elevation": str(elev).strip(),
            "note": str(note).strip() if note else "",
        })
        coordinates.append({
            "device_id": dev_id,
            "coordinate_system": "WORLD",
            "position_mm": {"x": x, "y": y, "z": round(z, 2)},
            "rotation_deg": {"rx": 0, "ry": 0, "rz": 0},
            "source": "设备坐标参数表",
            "confidence": "high",
            "orientation": "UNRESOLVED",
        })
        dimensions.append({
            "device_id": dev_id,
            "dimensions_mm": [round(v, 2) for v in dims],
            "shape": shape,
            "elevation": str(elev).strip(),
            "source": "设备坐标参数表",
        })

    station = {
        "schema_version": "0.1.0",
        "station_id": "er60_palletizing",
        "name": "ER60-2000-PL 码垛机器人工作站",
        "unit": "mm",
        "coordinate_system": "WORLD",
        "convention": "right_handed_z_up",
        "source": "engineering_documents",
        "sources": [
            {"file": "robot/设备坐标参数表.xlsx", "type": "engineering_document"},
            {"file": "robot/码垛机器人工作站平面布置图.pdf", "type": "engineering_drawing", "note": "无文本层，尺寸以坐标参数表为准"},
        ],
        "layout_transform": {
            "source": "ENGINEERING_DRAWING", "target": "WORLD",
            "translation_mm": {"x": 0, "y": 0, "z": 0}, "rotation_deg": {"rx": 0, "ry": 0, "rz": 0}, "scale": 1.0,
        },
        "devices": devices,
    }

    report = {
        "schema_version": "0.1.0",
        "station_id": "er60_palletizing",
        "total_devices": len(devices),
        "REAL_CAD": sum(1 for d in devices if d["id"] in CAD_MODELS),
        "REAL_LAYOUT": sum(1 for d in devices if d["id"] not in CAD_MODELS and d["data_class"] == "REAL_LAYOUT"),
        "MOCK": 0,
        "UNRESOLVED": sum(1 for d in devices if d["orientation"] == "UNRESOLVED"),
        "CONFLICT": sum(1 for d in devices if d["id"] in CAD_MODELS and "不一致" in CAD_MODELS[d["id"]].get("note", "")),
    }
    return station, report, devices, coordinates, dimensions


def build_scene(station: dict) -> dict:
    objects = []
    for d in station["devices"]:
        obj = {
            "id": d["id"], "type": d["type"], "name": d["name"],
            "parent": "world", "position": d["position"], "rotation": d["rotation"],
            "source": "cad" if d["data_class"] == "REAL_CAD" else "manual",
            "data_class": d["data_class"],
            "properties": {"device_type": d["name"], "shape": d["shape"], "note": d["note"], "orientation": d["orientation"]},
        }
        if d["type"] == "robot":
            obj["model"] = "/assets/robot/er60-2000-pl/robot.glb"
            obj["properties"]["device_rotation"] = [90, 0, 0]  # 机器人 STEP 为 Y-up -> 立起
            obj["properties"]["geometry_offset"] = [0, 0, 160]  # 底座贴地
            obj["properties"]["robot_spec"] = {"axes": 4, "payload_kg": 60, "reach_mm": 2000}
            obj["properties"]["robot_rz_deg"] = 0  # 机器人绕 Z 朝向，可在 Viewer 中用滑块调整
        elif d["id"] in REAL_DEVICE_GLB:
            g = REAL_DEVICE_GLB[d["id"]]
            obj["model"] = g["asset"]
            px = g.get("x", d["position"][0])
            py = g.get("y", d["position"][1])
            obj["position"] = [float(px), float(py), float(g["z"])]
            obj["rotation"] = {"rotation_euler_zyx_deg": [0, 0, 0]}
            obj["properties"]["device_rotation"] = g["rot"]
            obj["properties"]["geometry_offset"] = g["offset"]
            obj["properties"]["cad_to_world"] = {"scale": [1000.0, 1000.0, 1000.0]}
            obj["properties"]["note"] = g["note"]
            obj["data_class"] = "REAL_CAD"
        elif d["id"] in DEVICE_GLB:
            g = DEVICE_GLB[d["id"]]
            z_ground = {
                "conveyor_infeed": 0, "conveyor_pallet": 0, "pallet_01": 600,
                "pallet_magazine": 0, "pallet_wrapper": 0, "camera_3d": 2800,
                "hmi_station": 0, "beacon": 2400, "e_stop": 1200, "robot_cabinet": 0,
            }[d["id"]]
            obj["model"] = g["asset"]
            obj["position"] = [float(g.get("x", d["position"][0])), float(g.get("y", d["position"][1])), float(z_ground)]
            obj["rotation"] = {"rotation_euler_zyx_deg": [0, 0, g["rz"]]}
            obj["properties"]["cad_to_world"] = {"scale": [1000.0, 1000.0, 1000.0], "z_offset_mm": 0.0}
            obj["properties"]["note"] = g.get("note", "")
            obj["data_class"] = "REFERENCE_CAD"
        elif d["id"] in CAD_MODELS and CAD_MODELS[d["id"]]["geometry_type"] == "REAL_CAD":
            m = CAD_MODELS[d["id"]]
            obj["model"] = m["converted_asset"]
            obj["properties"]["cad_to_world"] = {"scale": [m["scale_to_mm"]] * 3, "z_offset_mm": 0.0}
            obj["properties"]["cad_source"] = m["cad_source"]
            obj["data_class"] = "REAL_CAD"
        elif d["shape"] == "cylinder":
            obj["model"] = "cylinder"
            obj["dimensions"] = d["dimensions"]
        else:
            obj["model"] = "box"
            obj["dimensions"] = d["dimensions"]
        objects.append(obj)

    # MOCK workpiece + gripper (not in engineering table)
    objects.append({
        "id": "workpiece_01", "type": "product", "name": "纸箱工件（MOCK）",
        "parent": "world", "position": [4400, 2200, 775], "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]},
        "dimensions": [400, 300, 250], "model": "box", "source": "mock", "data_class": "MOCK",
        "properties": {"note": "MOCK 工件，位于取料定位工位上方"},
    })
    objects.append({
        "id": "gripper_01", "type": "gripper", "name": "吸盘式码垛夹爪",
        "parent": "world", "position": [4400, 3300, 900], "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]},
        "model": "/assets/stations/er60_palletizing/gripper/gripper.glb", "source": "mock", "data_class": "REFERENCE_CAD",
        "properties": {"cad_to_world": {"scale": [1000.0, 1000.0, 1000.0], "z_offset_mm": 0.0}, "note": "参数化吸盘夹爪，位置示意（真实随机器人腕部，待FK）"},
    })

    # 装配体 NAUO5/NAUO8 识别设备（建模组未给独立STEP → 用圆盘/台面占位，estimated）
    objects.append({
        "id": "rotary_table", "type": "external_axis", "name": "回转圆盘台（占位）",
        "parent": "world", "position": [4400, 4580, 240], "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]},
        "dimensions": [1000, 1000, 480], "model": "cylinder", "source": "assumed", "data_class": "MOCK",
        "properties": {"note": "装配体 NAUO5（1000x1000x480），无独立STEP，圆盘占位，estimated"},
    })
    objects.append({
        "id": "belt_outfeed_table", "type": "obstacle", "name": "皮带出料工作台（占位）",
        "parent": "world", "position": [8604, 4580, 340], "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]},
        "dimensions": [1000, 1000, 680], "model": "box", "source": "assumed", "data_class": "MOCK",
        "properties": {"note": "装配体 NAUO8（1000x1000x680），无独立STEP，台面占位，estimated"},
    })

    return {
        "schema_version": "0.1.0",
        "name": "er60_palletizing_station",
        "description": "ER60-2000-PL 真实设备布局（REAL_LAYOUT）+ 真实机器人 CAD（REAL_CAD）+ MOCK 工件/夹爪",
        "source": "manual",
        "units": {"length": "mm", "angle": "deg", "mass": "kg", "time": "s"},
        "world_frame": {"id": "world", "position": [0, 0, 0], "rotation_euler_zyx_deg": [0, 0, 0], "convention": "right_handed_z_up"},
        "objects": objects,
        "frames": [
            {"id": "robot_base", "type": "reference_frame", "parent": "world", "position": [4400, 3300, 0], "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]}, "properties": {"note": "机器人底座中心（J1轴）"}},
            {"id": "tcp_01", "type": "reference_frame", "parent": "robot_flange", "position": [0, 0, 0], "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]}, "properties": {"trusted": False, "status": "unresolved"}},
        ],
        "constraints": {},
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--copy-to-web", action="store_true")
    args = ap.parse_args()

    station, report, devices, coordinates, dimensions = build()

    out_dir = ROOT / "data/stations/er60_palletizing"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "station.json").write_text(json.dumps(station, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "devices.json").write_text(json.dumps(devices, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "coordinates.json").write_text(json.dumps(coordinates, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "dimensions.json").write_text(json.dumps(dimensions, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "sources.json").write_text(json.dumps(station["sources"], ensure_ascii=False, indent=2), encoding="utf-8")

    device_models = []
    for d in devices:
        if d["id"] in CAD_MODELS:
            device_models.append({
                "device_id": d["id"], "engineering_status": "REAL_LAYOUT",
                "geometry_status": "REAL_CAD", **CAD_MODELS[d["id"]],
            })
        else:
            device_models.append({
                "device_id": d["id"], "name": d["name"],
                "engineering_status": "REAL_LAYOUT",
                "geometry_status": "REFERENCE_CAD" if d["id"] in REFERENCE_MODELS else "SIMPLIFIED_REAL",
                "geometry_type": "REFERENCE_CAD" if d["id"] in REFERENCE_MODELS else "SIMPLIFIED_REAL",
                "cad_source": None, "cad_format": None, "converted_asset": REFERENCE_MODELS.get(d["id"]),
                "unit": "mm", "local_origin": "bbox_center", "local_axis": "right_handed_z_up",
                "status": "SIMPLIFIED_REAL",
            })
    (out_dir / "device_models.json").write_text(json.dumps(device_models, ensure_ascii=False, indent=2), encoding="utf-8")

    (ROOT / "output/station.json").write_text(json.dumps(station, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "output/station_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    scene = build_scene(station)
    (ROOT / "output/scene.json").write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.copy_to_web:
        web = ROOT / "src/ieragent/web/public"
        web.mkdir(parents=True, exist_ok=True)
        (web / "scene.json").write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[station] {len(devices)} devices")
    print(f"[report] {report}")
    print(f"[scene] {len(scene['objects'])} objects")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
