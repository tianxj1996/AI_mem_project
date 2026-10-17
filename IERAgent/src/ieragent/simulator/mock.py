"""Deterministic mock simulator (no RoboDK required).

Produces a clearly-labelled *estimated* cycle time (``cycle_time_source =
"mock_estimate"``). It is NOT a kinematics/collision engine and must never be
reported as real RoboDK simulation.
"""
from __future__ import annotations

import datetime as _dt
import math

from .base import SimulatorAdapter


class MockSimulator(SimulatorAdapter):
    name = "MockSimulator"
    version = "0.1.0"

    def __init__(self) -> None:
        self.scene: dict | None = None
        self.robot: dict | None = None
        self.program: dict | None = None
        self.last_result: dict | None = None
        self._connected = False

    # ------------------------------------------------------------- lifecycle
    def connect(self, config: dict | None = None) -> None:
        self._connected = True

    def disconnect(self) -> None:
        self._connected = False

    # ---------------------------------------------------------------- loads
    def load_scene(self, scene_spec: dict) -> None:
        self.scene = scene_spec

    def load_robot(self, robot_spec: dict) -> None:
        self.robot = robot_spec

    def load_program(self, program_ir: dict) -> None:
        self.program = program_ir

    # ------------------------------------------------------------ simulation
    def run_simulation(self, params: dict | None = None) -> dict:
        if self.program is None:
            raise RuntimeError("no program loaded")

        cycle_time = self._estimate_cycle_time(self.program)
        targets = {t.get("id"): t for t in self.program.get("targets", [])}

        result = {
            "schema_version": "0.1.0",
            "simulation_id": f"mock_{_dt.datetime.now().strftime('%Y%m%d%H%M%S%f')}",
            "program_ref": self.program.get("program_name"),
            "program_version": self.program.get("version"),
            "scene_ref": (self.scene or {}).get("name"),
            "success": True,
            "cycle_time_s": cycle_time,
            "cycle_time_source": "mock_estimate",
            "collision": False,
            "reachable": True,
            "pick_success": True,
            "place_success": True,
            "joint_limit_violation": False,
            "safety_violation": False,
            "path_length_mm": self._estimate_path_length(self.program, targets),
            "errors": [],
            "warnings": [
                {"code": "MOCK_ESTIMATE", "message": "mock simulator: no real kinematics/collision; cycle time is an estimate"}
            ],
            "simulator": self.name,
            "simulator_version": self.version,
            "source": "mock",
            "timestamp": _dt.datetime.now().isoformat(timespec="seconds"),
        }
        self.last_result = result
        return result

    def reset(self) -> None:
        self.last_result = None

    def pause(self) -> None:
        pass

    def get_cycle_time(self) -> float | None:
        if self.last_result is None:
            return None
        return self.last_result.get("cycle_time_s")

    def get_simulation_result(self) -> dict | None:
        return self.last_result

    # ------------------------------------------------------------- estimate
    def _estimate_cycle_time(self, program: dict) -> float:
        targets = {t.get("id"): t for t in program.get("targets", [])}
        total = 0.0
        prev = None
        for module in program.get("modules", []):
            for ins in module.get("instructions", []):
                op = ins.get("op")
                if op == "move_j":
                    total += 0.8
                elif op == "move_l":
                    t = targets.get(ins.get("target"), {})
                    pos = t.get("position")
                    if pos and prev is not None:
                        dist = math.dist(prev, pos)
                        speed = ins.get("speed_mm_s") or 400.0
                        total += dist / max(speed, 1e-6)
                    elif pos:
                        total += 0.4
                    prev = pos
                elif op == "wait_time":
                    total += float(ins.get("seconds", 0.0))
                elif op == "wait_di":
                    total += float(ins.get("timeout_s", 0.2))
                elif op == "set_do":
                    total += 0.05
        return round(total, 3)

    def _estimate_path_length(self, program: dict, targets: dict) -> float:
        total = 0.0
        prev = None
        for module in program.get("modules", []):
            for ins in module.get("instructions", []):
                if ins.get("op") == "move_l":
                    pos = targets.get(ins.get("target"), {}).get("position")
                    if pos and prev is not None:
                        total += math.dist(prev, pos)
                    prev = pos
        return round(total, 3)
