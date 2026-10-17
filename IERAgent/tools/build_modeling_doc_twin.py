#!/usr/bin/env python3
"""Publish a new CAD twin using only the modeling group's source documents.

Run the CAD importer first with .local/cad-venv, then run this script with
the project's .venv. Existing mock/hand-placed scenes are never read.
"""
from __future__ import annotations

import argparse
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path
import re
import shutil
from zoneinfo import ZoneInfo

from ieragent.scene_builder.transforms import matrix_to_quaternion
from ieragent.scene_builder.validator import InputValidator, SceneValidator

ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "Robot" / "建模组DOC"
PUBLIC = ROOT / "src/ieragent/web/public"


def sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write_json(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    temporary.replace(path)


def device_type(name: str) -> str:
    if re.search(r"iER60|机器人.*(?:Model|本体)", name, re.I):
        return "robot"
    if "输送" in name or "滚筒" in name:
        return "conveyor"
    if name in {"半满垛", "满垛"} or "托盘" in name:
        return "pallet"
    return "obstacle"


def build(manifest_path: Path) -> tuple[dict, dict]:
    manifest_path = manifest_path.resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    source_path = Path(manifest["source_path"])
    if not source_path.is_absolute():
        source_path = ROOT / source_path
    source_path = source_path.resolve()
    if not source_path.is_relative_to(SOURCE_DIR.resolve()):
        raise ValueError("CAD source must come from Robot/建模组DOC")
    source_sha = sha256(source_path)
    if source_sha != manifest["source_sha256"]:
        raise ValueError("Source STEP has changed; run the CAD importer again")
    if manifest.get("unit") != "mm" or manifest.get("up_axis") != "Z":
        raise ValueError("Importer must explicitly provide an mm/Z-up world")
    if manifest.get("validation", {}).get("passed") is not True:
        raise ValueError("CAD split/reassembly validation must pass before publication")
    parts = manifest["parts"]
    if not parts:
        raise ValueError("CAD import produced no parts")
    objects = []
    asset_copies = []
    for part in parts:
        part_id = part["id"]
        if not re.fullmatch(r"[A-Za-z0-9_-]+", part_id):
            raise ValueError(f"Invalid CAD instance ID: {part_id}")
        asset_source = Path(part["glb_path"])
        if not asset_source.is_absolute():
            asset_source = manifest_path.parent / asset_source
        asset_source = asset_source.resolve()
        if not asset_source.is_file() or asset_source.read_bytes()[:4] != b"glTF":
            raise ValueError(f"Missing or invalid GLB: {asset_source}")
        asset_sha = sha256(asset_source)
        if asset_sha != part.get("glb_sha256"):
            raise ValueError(f"CAD asset changed after import: {part_id}")
        matrix = part["world_matrix"]
        if len(matrix) != 16 or not all(isinstance(x, (int, float)) and math.isfinite(x) for x in matrix):
            raise ValueError(f"Invalid world matrix: {part_id}")
        if any(abs(matrix[i]) > 1e-8 for i in (3, 7, 11)) or abs(matrix[15] - 1) > 1e-8:
            raise ValueError(f"World matrix must be affine and column-major: {part_id}")
        position = part.get("world_position", matrix[12:15])
        rotation = part.get("world_rotation_quaternion") or matrix_to_quaternion(
            [[matrix[col * 4 + row] for col in range(4)] for row in range(4)]
        )
        bounds = part["world_bounds_mm"]
        dimensions = [bounds["max"][i] - bounds["min"][i] for i in range(3)]
        scale = part.get("glb_scale_to_mm", manifest.get("glb_scale_to_mm", 1000))
        model = f"/assets/modeling-doc/{source_sha[:12]}/{part_id}.glb"
        product_name = part.get("cad_product_name", part.get("name", part_id))
        objects.append({
            "id": part_id,
            "name": part.get("name", product_name),
            "type": part.get("type", device_type(product_name)),
            "parent": "world",
            "position": position,
            "rotation": {"rotation_quaternion": rotation},
            "scale": [1, 1, 1],
            "dimensions": dimensions,
            "model": model,
            "source": "cad",
            "data_class": "REAL_CAD",
            "trusted": True,
            "resolve_status": "resolved",
            "world_position": position,
            "world_rotation_quaternion": rotation,
            "world_scale": [1, 1, 1],
            "world_matrix": matrix,
            "properties": {
                "cad_source_path": str(source_path.relative_to(ROOT)),
                "cad_source_sha256": source_sha,
                "cad_product_name": product_name,
                "cad_instance_path": part.get("instance_path", part_id),
                "world_bounds_mm": bounds,
                "cad_to_world": {"scale": [scale, scale, scale]},
                "mesh_count": part.get("mesh_count"),
                "triangle_count": part.get("triangle_count"),
                "asset_sha256": asset_sha,
                "pose_source": "STEP assembly placement; no engineering-table override",
                "calibration_status": "not_connected_to_physical_equipment",
            },
        })
        asset_copies.append((asset_source, PUBLIC / model.lstrip("/")))

    sources = [{
        "path": str(path.relative_to(ROOT)), "sha256": sha256(path), "size_bytes": path.stat().st_size,
        "role": "assembly_geometry_and_placements" if path == source_path else "source_reference",
    } for path in sorted(SOURCE_DIR.iterdir()) if path.is_file() and not path.name.startswith(".")]
    notes = [
        "模型、颜色、零件和相对装配位姿来自建模组完整 STEP 总装；未读取旧场景布局或占位模型。",
        "坐标为 CAD 装配坐标，长度 mm，Z 向上；保留原始装配原点和标高，不宣称已与车间或控制器标定。",
        "设备坐标表和布置说明作为独立资料保留，未将其车间坐标强行叠加到 CAD 装配。",
        "结构校验只覆盖数据、坐标与资源完整性；尚未连接现场遥测、控制器、TCP 或运动学模型。",
        "不包含机器人碰撞、可达性、负载、节拍或安全认证结论。",
    ]
    skipped = manifest.get("skipped_source_nodes", [])
    skipped_count = sum(item.get("count", 1) for item in skipped)
    if skipped:
        descriptions = "、".join(f"{item.get('name', '未命名节点')} ×{item.get('count', 1)}" for item in skipped)
        notes.append(f"本次 STEP 导出有 {skipped_count} 个源节点未生成可显示网格：{descriptions}。详见源导入清单；不将这些节点称为已完整还原。")
    scene = {
        "schema_version": "0.1.0",
        "name": "modeling_doc_palletizing_twin",
        "description": "建模组 DOC · 码垛机器人工作站 CAD 数字孪生",
        "source": "cad",
        "units": {"length": "mm", "angle": "deg", "mass": "kg", "time": "s"},
        "world_frame": {"id": "world", "position": [0, 0, 0], "rotation_euler_zyx_deg": [0, 0, 0], "convention": "right_handed_z_up"},
        "objects": objects,
        "frames": [{
            "id": "cad_origin", "type": "reference_frame", "parent": "world", "position": [0, 0, 0],
            "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]}, "source": "cad", "trusted": True,
            "resolve_status": "resolved", "world_position": [0, 0, 0], "world_rotation_quaternion": [0, 0, 0, 1],
            "properties": {"description": "STEP 总装原点；不是已标定的车间/机器人基坐标"},
        }],
        "constraints": {
            "source_sha256": source_sha,
            "source_directory": "Robot/建模组DOC",
            "sources": sources,
            "digital_twin_mode": "cad_static_twin",
            "live_telemetry": False,
            "physical_calibration": False,
            "cad_import_validation": manifest.get("validation", {}),
            "notes": notes,
        },
    }
    schema_errors = InputValidator(ROOT / "schemas").validate(scene, "scene.schema.json")
    validation = SceneValidator(scene).validate()
    if schema_errors or not validation.ok:
        raise ValueError(json.dumps({"schema": schema_errors, "scene": validation.as_dict()}, ensure_ascii=False))
    report = {
        "schema_version": "0.1.0", "name": "modeling_doc_twin_structure_report",
        "generated_at": datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds"),
        "scene": scene["name"], "source": "cad", "source_sha256": source_sha,
        "stats": {"object_count": len(objects), "frame_count": len(scene["frames"]), "resolved_count": len(objects), "unresolved_count": 0},
        "validation": {"scene": validation.as_dict(), "schema": {"valid": True, "errors": []}, "cad_import": manifest.get("validation", {})},
        "errors": [],
        "warnings": validation.warnings + ([{
            "code": "CAD_EXPORT_SKIPPED_NODES", "count": skipped_count,
            "message": f"{skipped_count} 个源节点未生成可显示网格", "nodes": skipped,
        }] if skipped else []),
        "notes": notes,
    }
    # Copy new, source-hash-namespaced assets before publishing their scene refs.
    for source, target in asset_copies:
        target.parent.mkdir(parents=True, exist_ok=True)
        if source != target.resolve():
            shutil.copy2(source, target)
    write_json(ROOT / "data/modeling_doc_twin/source_manifest.json", manifest)
    for destination in (ROOT / "output", PUBLIC):
        write_json(destination / "scene.json", scene)
        write_json(destination / "scene_report.json", report)
    write_json(ROOT / "output/scene_positions.json", {"scene": scene["name"], "source_sha256": source_sha, "count": 0, "objects": {}})
    return scene, report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=ROOT / ".local/cad-audit/manifest.json")
    args = parser.parse_args()
    scene, report = build(args.manifest)
    print(f"Published {scene['name']}: {len(scene['objects'])} CAD assemblies, structure valid={report['validation']['scene']['valid']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
