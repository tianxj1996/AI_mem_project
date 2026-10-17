"""Unified simulator interface (business logic must not depend on a specific SDK)."""
from __future__ import annotations

from abc import ABC, abstractmethod


class SimulatorAdapter(ABC):
    """Abstract interface all simulators implement.

    All methods return/accept standardized JSON-compatible dicts, never SDK objects.
    """

    name: str = "base"
    version: str = "0.0.0"

    @abstractmethod
    def connect(self, config: dict | None = None) -> None: ...

    @abstractmethod
    def disconnect(self) -> None: ...

    @abstractmethod
    def load_scene(self, scene_spec: dict) -> None: ...

    @abstractmethod
    def load_robot(self, robot_spec: dict) -> None: ...

    @abstractmethod
    def load_program(self, program_ir: dict) -> None: ...

    @abstractmethod
    def run_simulation(self, params: dict | None = None) -> dict: ...

    @abstractmethod
    def reset(self) -> None: ...

    @abstractmethod
    def pause(self) -> None: ...

    @abstractmethod
    def get_cycle_time(self) -> float | None: ...

    @abstractmethod
    def get_simulation_result(self) -> dict: ...
