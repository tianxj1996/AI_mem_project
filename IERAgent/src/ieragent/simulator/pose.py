"""IERAgent <-> RoboDK pose conversion (Phase 2).

IMPORTANT: this assumes RoboDK ``Pose(x, y, z, rx, ry, rz)`` uses the same
intrinsic ZYX convention as IERAgent (R = Rz(rz) @ Ry(ry) @ Rx(rx)).
This assumption MUST be verified against a real RoboDK install in Phase 2
integration; any convention mismatch is handled ONLY here, never in the
Phase 1 scene transform layer.
"""
from __future__ import annotations

from typing import Dict, List, Tuple


def ieragent_to_robodk_pose(position, rotation) -> List[float]:
    """IERAgent pose -> RoboDK [x, y, z, rx, ry, rz] (mm, deg)."""
    x, y, z = float(position[0]), float(position[1]), float(position[2])
    if isinstance(rotation, dict) and "rotation_euler_zyx_deg" in rotation:
        rx, ry, rz = rotation["rotation_euler_zyx_deg"]
        return [x, y, z, float(rx), float(ry), float(rz)]
    if isinstance(rotation, dict) and "rotation_quaternion" in rotation:
        # quaternion -> euler ZYX (via matrix) to keep single source of truth
        from ..scene_builder import transforms as T
        m = T.quaternion_to_matrix(*rotation["rotation_quaternion"])
        rx, ry, rz = T.matrix_to_euler_zyx_deg(m)
        return [x, y, z, rx, ry, rz]
    raise ValueError(f"unsupported rotation: {rotation!r}")


def robodk_to_ieragent_pose(x, y, z, rx, ry, rz) -> Dict:
    """RoboDK [x, y, z, rx, ry, rz] -> IERAgent pose dict."""
    return {
        "position": [float(x), float(y), float(z)],
        "rotation": {"rotation_euler_zyx_deg": [float(rx), float(ry), float(rz)]},
    }
