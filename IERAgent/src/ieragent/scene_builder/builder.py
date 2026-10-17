"""Scene Builder: assemble mock input fragments into a unified Scene Specification.

Inputs  (examples/mock/*.json)          -> validated per schema
Outputs (output/scene.json + report)    -> world-coordinate scene graph

The builder only does deterministic work: read, validate, convert, and resolve
world transforms. It never guesses missing kinematic data.
"""
from __future__ import annotations

import datetime as _dt
import json
import pathlib
from typing import Dict, List, Optional

from . import transforms as T
from .validator import (
    KINEMATIC_FRAMES,
    TRUSTED_SOURCES,
    InputValidator,
    SceneValidator,
    ValidationResult,
)

# Explicit input manifest: which file maps to which schema and role.
# (mock_robot_manual.md / mock_robot_instruction.json are knowledge data, not scene inputs.)
SCENE_OBJECT_INPUTS = {
    "warehouse.json": "warehouse.schema.json",
    "robot.json": "robot.schema.json",
    "conveyor.json": "scene-object.schema.json",
    "conveyor_b.json": "scene-object.schema.json",
    "pallet.json": "scene-object.schema.json",
    "product.json": "scene-object.schema.json",
    "gripper.json": "scene-object.schema.json",
    "safety_zone.json": "scene-object.schema.json",
}
TASK_INPUT = ("task.json", "task.schema.json")


def _default_scale(data: dict) -> list:
    return data.get("scale", [1.0, 1.0, 1.0])


def _trusted(source: str) -> bool:
    return source in TRUSTED_SOURCES


class SceneBuilder:
    def __init__(self, mock_dir: pathlib.Path, schemas_dir: pathlib.Path):
        self.mock_dir = pathlib.Path(mock_dir)
        self.schemas_dir = pathlib.Path(schemas_dir)
        self.input_validator = InputValidator(self.schemas_dir)
        self.report: dict = {}

    # ---------------------------------------------------------------- loading
    def _read_json(self, name: str) -> Optional[dict]:
        p = self.mock_dir / name
        if not p.exists():
            return None
        return json.loads(p.read_text(encoding="utf-8"))

    def load_inputs(self) -> tuple:
        """Return (inputs: dict[filename -> data], errors: list)."""
        inputs: Dict[str, dict] = {}
        errors: List[dict] = []
        for name in list(SCENE_OBJECT_INPUTS) + [TASK_INPUT[0]]:
            data = self._read_json(name)
            if data is None:
                errors.append({"code": "MISSING_INPUT", "file": name, "message": "input file not found"})
            else:
                inputs[name] = data
        return inputs, errors

    # -------------------------------------------------------------- building
    def build(self) -> dict:
        """Run the full pipeline and return (scene, report)."""
        inputs, load_errors = self.load_inputs()

        # 1) validate every input against its schema
        input_results: Dict[str, dict] = {}
        all_input_errors: List[dict] = load_errors[:]
        for name, schema_name in {**SCENE_OBJECT_INPUTS, TASK_INPUT[0]: TASK_INPUT[1]}.items():
            data = inputs.get(name)
            if data is None:
                input_results[name] = {"file": name, "status": "missing", "errors": []}
                continue
            errs = self.input_validator.validate(data, schema_name)
            input_results[name] = {
                "file": name,
                "schema": schema_name,
                "status": "ok" if not errs else "invalid",
                "errors": errs,
            }
            if errs:
                for e in errs:
                    all_input_errors.append(
                        {"code": "SCHEMA_VIOLATION", "file": name, **e}
                    )

        # 2) convert each input to scene objects / frames
        objects: List[dict] = []
        frames: List[dict] = []

        for name, data in inputs.items():
            if name == TASK_INPUT[0]:
                continue
            if name == "robot.json":
                robot_obj, robot_frames = self._convert_robot(data)
                objects.append(robot_obj)
                frames.extend(robot_frames)
            elif name == "pallet.json":
                obj, pallet_frame = self._convert_pallet(data)
                objects.append(obj)
                if pallet_frame:
                    frames.append(pallet_frame)
            else:
                objects.append(self._convert_plain_object(data))

        # 3) resolve world transforms (deterministic)
        resolution = self._resolve_world_transforms(objects, frames)

        # 4) assemble scene
        scene = {
            "schema_version": "0.1.0",
            "name": "mock_warehouse_scene",
            "description": "Phase 1 数字孪生码垛场景（MOCK，由 Scene Builder 从 examples/mock 生成）",
            "source": "mock",
            "units": {"length": "mm", "angle": "deg", "mass": "kg", "time": "s"},
            "world_frame": {
                "id": "world",
                "position": [0, 0, 0],
                "rotation_euler_zyx_deg": [0, 0, 0],
                "convention": "right_handed_z_up",
            },
            "objects": objects,
            "frames": frames,
            "constraints": {
                "safety_zones": ["safety_zone_01"],
                "work_envelope": {"center": [3500, 2000, 0], "radius_mm": 3200.0},
            },
        }

        # 5) validate assembled scene
        scene_validation = SceneValidator(scene).validate()

        # 6) build report
        report = self._make_report(input_results, scene_validation, resolution, objects, frames)
        self.report = report
        return scene, report

    # ----------------------------------------------------------- conversions
    def _convert_plain_object(self, data: dict) -> dict:
        return {
            "id": data["id"],
            "type": data["type"],
            "name": data.get("name", data["id"]),
            "parent": data["parent"],
            "position": data["position"],
            "rotation": data["rotation"],
            "scale": _default_scale(data),
            "dimensions": data.get("dimensions"),
            "model": data.get("model", "box"),
            "coordinate_frame": data.get("coordinate_frame", data["id"]),
            "properties": data.get("properties", {}),
            "source": data["source"],
        }

    def _convert_robot(self, data: dict) -> tuple:
        bf = data["base_frame"]
        obj = {
            "id": data["id"],
            "type": "robot",
            "name": data.get("name", data["id"]),
            "parent": bf["parent"],
            "position": bf["position"],
            "rotation": bf["rotation"],
            "scale": [1.0, 1.0, 1.0],
            "model": data.get("model", "robot"),
            "coordinate_frame": "robot_base",
            "properties": {
                "manufacturer": data.get("manufacturer"),
                "robot_model": data.get("model"),
                "robot_type": data.get("robot_type"),
                "payload_kg": data.get("payload_kg"),
                "reach_mm": data.get("reach_mm"),
                "repeatability_mm": data.get("repeatability_mm"),
                "axes": data.get("axes", []),
                "tcp": data.get("tcp"),
                "tool": data.get("tool"),
                "io": data.get("io"),
                "controller": data.get("controller"),
                "knowledge_refs": data.get("knowledge_refs", []),
            },
            "source": data["source"],
        }
        frames: List[dict] = []
        # robot base frame (resolvable)
        frames.append(
            {
                "id": "robot_base",
                "type": "reference_frame",
                "parent": bf["parent"],
                "position": bf["position"],
                "rotation": bf["rotation"],
                "properties": {"note": "机器人安装底座中心（地面）"},
                "source": data["source"],
            }
        )
        # TCP frame (kinematic parent -> unresolved in Phase 1)
        tcp = data.get("tcp") or {}
        frames.append(
            {
                "id": tcp.get("id", "tcp_01"),
                "type": "reference_frame",
                "parent": tcp.get("parent", "robot_flange"),
                "position": tcp.get("position", [0, 0, 0]),
                "rotation": tcp.get("rotation", {"rotation_euler_zyx_deg": [0, 0, 0]}),
                "properties": {
                    "note": "工具中心点 TCP（相对机器人法兰，位姿需运动学求解，当前未可信）",
                    "tool_mass_kg": tcp.get("tool_mass_kg"),
                    "tool_cog": tcp.get("tool_cog"),
                    "trusted": False,
                },
                "source": data["source"],
            }
        )
        return obj, frames

    def _convert_pallet(self, data: dict) -> tuple:
        obj = self._convert_plain_object(data)
        frame = None
        pf = (data.get("properties") or {}).get("pallet_frame")
        if pf:
            rot = pf.get("rotation")
            if rot is None and "rotation_euler_zyx_deg" in pf:
                rot = {"rotation_euler_zyx_deg": pf["rotation_euler_zyx_deg"]}
            frame = {
                "id": pf.get("id", "pallet_frame"),
                "type": "reference_frame",
                "parent": pf.get("parent", "world"),
                "position": pf.get("position", [0, 0, 0]),
                "rotation": rot if rot is not None else {"rotation_euler_zyx_deg": [0, 0, 0]},
                "properties": {"note": pf.get("note", "托盘货位原点")},
                "source": data["source"],
            }
        return obj, frame

    # --------------------------------------------------------- resolution
    def _resolve_world_transforms(self, objects: List[dict], frames: List[dict]) -> dict:
        nodes: Dict[str, dict] = {
            "world": {"parent": None, "local": T.identity()},
        }
        for o in objects:
            nodes[o["id"]] = {"parent": o["parent"], "local": T.compose_matrix(
                o["position"], o["rotation"], o.get("scale", [1, 1, 1])
            )}
        for f in frames:
            nodes[f["id"]] = {"parent": f["parent"], "local": T.compose_matrix(
                f["position"], f["rotation"], [1.0, 1.0, 1.0]
            )}

        resolved: Dict[str, Optional[T.Mat4]] = {}
        resolving: List[str] = []
        errors: List[dict] = []

        def resolve(nid: str) -> Optional[T.Mat4]:
            if nid in resolved:
                return resolved[nid]
            if nid in resolving:
                errors.append({"code": "CYCLE", "id": nid, "message": f"parent cycle at {nid}"})
                resolved[nid] = None
                return None
            node = nodes.get(nid)
            if node is None:
                resolved[nid] = None
                return None
            if node["parent"] is None:
                resolved[nid] = node["local"]
                return node["local"]
            if node["parent"] in KINEMATIC_FRAMES:
                resolved[nid] = None
                return None
            resolving.append(nid)
            parent_world = resolve(node["parent"])
            resolving.pop()
            if parent_world is None:
                resolved[nid] = None
            else:
                resolved[nid] = T.mat4_mul(parent_world, node["local"])
            return resolved[nid]

        def attach(target: dict, matrix: Optional[T.Mat4], parent: str) -> None:
            target["world_matrix"] = T.to_column_major(matrix) if matrix is not None else None
            if matrix is not None:
                target["world_position"] = [
                    round(matrix[0][3], 6),
                    round(matrix[1][3], 6),
                    round(matrix[2][3], 6),
                ]
                target["world_rotation_quaternion"] = [
                    round(v, 6) for v in T.matrix_to_quaternion(matrix)
                ]
                target["world_scale"] = [
                    round(math_norm(matrix[0][0], matrix[1][0], matrix[2][0]), 6),
                    round(math_norm(matrix[0][1], matrix[1][1], matrix[2][1]), 6),
                    round(math_norm(matrix[0][2], matrix[1][2], matrix[2][2]), 6),
                ]
                target["resolve_status"] = "resolved"
            else:
                target["world_position"] = None
                target["world_rotation_quaternion"] = None
                target["world_scale"] = None
                target["resolve_status"] = (
                    "unresolved_kinematic"
                    if parent in KINEMATIC_FRAMES
                    else "unresolved_missing_ref"
                )

        for o in objects:
            attach(o, resolve(o["id"]), o["parent"])
        for f in frames:
            attach(f, resolve(f["id"]), f["parent"])

        for o in objects:
            o["trusted"] = _trusted(o["source"])
        for f in frames:
            f["trusted"] = _trusted(f["source"])

        return {
            "resolved": {k: (v is not None) for k, v in resolved.items()},
            "errors": errors,
        }

    # -------------------------------------------------------------- report
    def _make_report(
        self,
        input_results: Dict[str, dict],
        scene_validation: ValidationResult,
        resolution: dict,
        objects: List[dict],
        frames: List[dict],
    ) -> dict:
        resolved_count = sum(1 for o in objects if o.get("world_matrix") is not None)
        return {
            "schema_version": "0.1.0",
            "name": "scene_build_report",
            "generated_at": _dt.datetime.now().isoformat(timespec="seconds"),
            "scene": "mock_warehouse_scene",
            "source": "mock",
            "inputs": list(input_results.values()),
            "objects": [
                {
                    "id": o["id"],
                    "type": o["type"],
                    "parent": o["parent"],
                    "world_position": o.get("world_position"),
                    "resolve_status": o.get("resolve_status"),
                    "trusted": o.get("trusted"),
                    "source": o["source"],
                }
                for o in objects
            ],
            "frames": [
                {
                    "id": f["id"],
                    "parent": f["parent"],
                    "world_position": f.get("world_position"),
                    "resolve_status": f.get("resolve_status"),
                    "trusted": f.get("trusted"),
                }
                for f in frames
            ],
            "validation": {
                "inputs": input_results,
                "scene": scene_validation.as_dict(),
            },
            "resolution_errors": resolution["errors"],
            "stats": {
                "object_count": len(objects),
                "frame_count": len(frames),
                "resolved_count": resolved_count,
                "unresolved_count": len(objects) - resolved_count,
            },
            "errors": [
                *[e for e in resolution["errors"]],
                *[e for e in scene_validation.errors],
            ],
            "warnings": scene_validation.warnings,
            "notes": [
                "所有数据 source=mock，禁止用于真实机器人。",
                "robot_flange 需要前向运动学（Phase 2/3 接入），因此 gripper 与 TCP 的世界位姿在 Phase 1 为 unresolved。",
            ],
        }


def math_norm(x: float, y: float, z: float) -> float:
    return (x * x + y * y + z * z) ** 0.5
