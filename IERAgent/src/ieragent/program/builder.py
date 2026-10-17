"""Minimal robot program IR builder (Phase 2).

Reuses ``schemas/program.schema.json``. Produces a robot-agnostic IR with
``Home -> Pick -> Place -> Home`` structure. This is a *prototype IR*, NOT a
final controller program: iER syntax/parameters are UNRESOLVED until the
instruction manual is provided.
"""
from __future__ import annotations

from typing import Sequence


def _euler(rx=0.0, ry=0.0, rz=0.0) -> dict:
    return {"rotation_euler_zyx_deg": [rx, ry, rz]}


def _offset_top(position: Sequence[float], dz_mm: float) -> list:
    return [position[0], position[1], position[2] + dz_mm]


def build_pick_place_program(
    program_name: str,
    robot_ref: str,
    tool_ref: str,
    frame_ref: str = "world",
    home_joint_deg: Sequence[float] = (0, 0, 0, 0),
    pick_position: Sequence[float] = (0, 0, 0),
    pick_rotation: dict | None = None,
    place_position: Sequence[float] = (0, 0, 0),
    place_rotation: dict | None = None,
    approach_dist_mm: float = 100.0,
    depart_dist_mm: float = 100.0,
    linear_speed_mm_s: float = 400.0,
    joint_speed_pct: float = 50.0,
    zone_mm: float = 20.0,
    version: int = 1,
    io_grasp: str = "DO_GRIPPER_CLOSE",
    io_release: str = "DO_GRIPPER_OPEN",
    io_confirm: str = "DI_GRIPPER_CLOSED",
) -> dict:
    """Build a minimal Home -> Pick -> Place -> Home program IR."""
    pick_rotation = pick_rotation or _euler()
    place_rotation = place_rotation or _euler()

    targets = [
        {"id": "home", "type": "joint", "joint_deg": [float(q) for q in home_joint_deg]},
        {
            "id": "pick_approach", "type": "cartesian", "frame": frame_ref,
            "position": _offset_top(pick_position, approach_dist_mm),
            "rotation_euler_zyx_deg": pick_rotation["rotation_euler_zyx_deg"],
        },
        {
            "id": "pick", "type": "cartesian", "frame": frame_ref,
            "position": [float(v) for v in pick_position],
            "rotation_euler_zyx_deg": pick_rotation["rotation_euler_zyx_deg"],
        },
        {
            "id": "pick_depart", "type": "cartesian", "frame": frame_ref,
            "position": _offset_top(pick_position, depart_dist_mm),
            "rotation_euler_zyx_deg": pick_rotation["rotation_euler_zyx_deg"],
        },
        {
            "id": "place_approach", "type": "cartesian", "frame": frame_ref,
            "position": _offset_top(place_position, approach_dist_mm),
            "rotation_euler_zyx_deg": place_rotation["rotation_euler_zyx_deg"],
        },
        {
            "id": "place", "type": "cartesian", "frame": frame_ref,
            "position": [float(v) for v in place_position],
            "rotation_euler_zyx_deg": place_rotation["rotation_euler_zyx_deg"],
        },
        {
            "id": "place_depart", "type": "cartesian", "frame": frame_ref,
            "position": _offset_top(place_position, depart_dist_mm),
            "rotation_euler_zyx_deg": place_rotation["rotation_euler_zyx_deg"],
        },
    ]

    modules = [
        {
            "name": "Main",
            "type": "main",
            "instructions": [
                {"op": "call", "module": "Home"},
                {"op": "call", "module": "Pick"},
                {"op": "call", "module": "Place"},
            ],
        },
        {
            "name": "Home",
            "type": "subprogram",
            "instructions": [
                {"op": "move_j", "target": "home", "speed_pct": joint_speed_pct, "zone_mm": zone_mm},
            ],
        },
        {
            "name": "Pick",
            "type": "subprogram",
            "instructions": [
                {"op": "move_j", "target": "pick_approach", "speed_pct": joint_speed_pct, "zone_mm": zone_mm},
                {"op": "move_l", "target": "pick", "speed_mm_s": linear_speed_mm_s, "zone_mm": zone_mm},
                {"op": "set_do", "signal": io_grasp, "value": True},
                {"op": "wait_di", "signal": io_confirm, "value": True, "timeout_s": 2.0},
                {"op": "move_l", "target": "pick_depart", "speed_mm_s": linear_speed_mm_s, "zone_mm": zone_mm},
            ],
        },
        {
            "name": "Place",
            "type": "subprogram",
            "instructions": [
                {"op": "move_j", "target": "place_approach", "speed_pct": joint_speed_pct, "zone_mm": zone_mm},
                {"op": "move_l", "target": "place", "speed_mm_s": linear_speed_mm_s, "zone_mm": zone_mm},
                {"op": "set_do", "signal": io_release, "value": True},
                {"op": "move_l", "target": "place_depart", "speed_mm_s": linear_speed_mm_s, "zone_mm": zone_mm},
                {"op": "move_j", "target": "home", "speed_pct": joint_speed_pct, "zone_mm": zone_mm},
            ],
        },
    ]

    return {
        "schema_version": "0.1.0",
        "program_name": program_name,
        "version": version,
        "robot_ref": robot_ref,
        "tool_ref": tool_ref,
        "frame_ref": frame_ref,
        "modules": modules,
        "targets": targets,
        "io_map": {
            io_grasp: "DO[1]",
            io_release: "DO[2]",
            io_confirm: "DI[1]",
        },
        "metadata": {
            "generated_by": "ieragent.program.builder",
            "syntax_status": "mock_template",
            "note": "prototype IR; iER syntax/parameters UNRESOLVED until manual provided",
        },
    }
