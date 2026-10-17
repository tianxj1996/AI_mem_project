"""Robot package: kinematic model + forward kinematics + validation (Phase 2).

Deterministic, robot-agnostic. Real ER60-2000 parameters are UNRESOLVED;
tests use clearly-marked MOCK kinematic data.
"""
from .kinematics import dh_transform, forward_kinematics, flange_pose, tcp_pose
from .models import KinematicLink, RobotKinematics, TcpSpec
from .validator import (
    KinematicsError,
    joint_values_error,
    validate_kinematics,
    validate_tcp,
)

__all__ = [
    "dh_transform",
    "forward_kinematics",
    "flange_pose",
    "tcp_pose",
    "KinematicLink",
    "RobotKinematics",
    "TcpSpec",
    "KinematicsError",
    "joint_values_error",
    "validate_kinematics",
    "validate_tcp",
]
