"""Validation for robot kinematics / TCP / joint values (Phase 2)."""
from __future__ import annotations

import math
from typing import List, Optional, Sequence

from .models import RobotKinematics, TcpSpec


class KinematicsError(Exception):
    """Raised when kinematic data or joint values are invalid."""


def joint_values_error(joint_values_deg: Sequence[float], kinematics: RobotKinematics) -> Optional[str]:
    """Return an error message if joint values violate count/limits, else None."""
    if len(joint_values_deg) != kinematics.axis_count:
        return f"joint count {len(joint_values_deg)} != axis count {kinematics.axis_count}"
    for link, q in zip(kinematics.links, joint_values_deg):
        q = float(q)
        if not math.isfinite(q):
            return f"{link.name}: joint value is not finite ({q})"
        lo = link.limit_min_deg
        hi = link.limit_max_deg
        if lo is not None and q < lo:
            return f"{link.name}: {q} < limit_min {lo}"
        if hi is not None and q > hi:
            return f"{link.name}: {q} > limit_max {hi}"
    return None


def validate_kinematics(kinematics: RobotKinematics) -> List[str]:
    """Structural checks on a RobotKinematics object. Returns list of errors."""
    errors: List[str] = []
    if kinematics.convention != "standard_dh":
        errors.append(f"unsupported convention: {kinematics.convention}")
    if kinematics.axis_count < 1:
        errors.append("kinematic chain has no links")
    seen = set()
    for link in kinematics.links:
        if link.index in seen:
            errors.append(f"duplicate link index {link.index}")
        seen.add(link.index)
        if link.joint_type not in ("revolute", "prismatic"):
            errors.append(f"{link.name}: bad joint_type {link.joint_type}")
        if link.limit_min_deg is not None and link.limit_max_deg is not None and \
                link.limit_min_deg > link.limit_max_deg:
            errors.append(f"{link.name}: limit_min > limit_max")
    return errors


def validate_tcp(tcp: Optional[TcpSpec]) -> List[str]:
    """Return errors if the TCP spec is unusable (but unresolved is allowed, not an error)."""
    errors: List[str] = []
    if tcp is None:
        return errors
    p = tcp.position
    if len(p) != 3 or not all(isinstance(c, (int, float)) and math.isfinite(c) for c in p):
        errors.append("tcp.position must be 3 finite numbers")
    if tcp.status not in ("resolved", "unresolved", "mock"):
        errors.append(f"tcp.status invalid: {tcp.status}")
    return errors
