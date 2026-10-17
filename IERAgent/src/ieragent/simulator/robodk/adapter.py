"""RoboDK adapter (Phase 2) — SKELETON, blocked by environment.

RoboDK (``robolink``/``robodk``) is not installed in the current environment,
so this adapter cannot run. It implements the full ``SimulatorAdapter``
interface and fails loudly/clearly instead of pretending to work.

Real RoboDK integration status: ``BLOCKED BY ENVIRONMENT``.
"""
from __future__ import annotations

from ..base import SimulatorAdapter


class RoboDKNotAvailableError(RuntimeError):
    """Raised when RoboDK is not installed or not reachable."""


class RoboDKAdapter(SimulatorAdapter):
    name = "RoboDK"
    version = "0.0.0"  # filled at connect() from the SDK if available

    def __init__(self) -> None:
        self._rdk = None
        self._robot = None

    @staticmethod
    def is_available() -> bool:
        try:
            import robolink  # noqa: F401
            return True
        except Exception:
            return False

    def connect(self, config: dict | None = None) -> None:
        if not self.is_available():
            raise RoboDKNotAvailableError(
                "RoboDK is not available in this environment "
                "(robolink/robodk not installed). Install RoboDK and its Python API."
            )
        # TODO(Phase 2 integration): real connection
        #   import robolink
        #   self._rdk = robolink.Robolink()
        raise RoboDKNotAvailableError("RoboDK adapter is a skeleton; integration pending.")

    def disconnect(self) -> None:
        self._rdk = None
        self._robot = None

    def load_scene(self, scene_spec: dict) -> None:
        # TODO: map IERAgent scene.json objects -> RoboDK Frames/Shapes (mm)
        self._require_connected()

    def load_robot(self, robot_spec: dict) -> None:
        # TODO: AddFile(real ER60-2000 model) or AddRobot; set base pose via Adapter pose conversion
        self._require_connected()

    def load_program(self, program_ir: dict) -> None:
        # TODO: IR instructions -> RoboDK MoveJ/MoveL/SetDO/WaitDI/...
        self._require_connected()

    def run_simulation(self, params: dict | None = None) -> dict:
        self._require_connected()
        # TODO: program.RunCode / Simulate; collect collisions, reachability, time
        raise RoboDKNotAvailableError("simulation not available: RoboDK integration pending")

    def reset(self) -> None:
        self._require_connected()

    def pause(self) -> None:
        self._require_connected()

    def get_cycle_time(self) -> float | None:
        # TODO: return the *simulated* cycle time reported by RoboDK
        return None

    def get_simulation_result(self) -> dict | None:
        # TODO: normalize RoboDK output -> simulation-result.schema.json
        return None

    def _require_connected(self) -> None:
        if self._rdk is None:
            raise RoboDKNotAvailableError("not connected to RoboDK")
