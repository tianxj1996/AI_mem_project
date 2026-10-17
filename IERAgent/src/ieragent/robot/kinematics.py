"""Forward kinematics (standard DH) on top of the Phase 1 transform math.

Convention (reuses src/ieragent/scene_builder/transforms.py, column-vector):
    T_link = Rz(theta) @ Tz(d) @ Tx(a) @ Rx(alpha)
    M_world = M_base @ T_link1 @ ... @ T_linkN @ M_flange
All lengths in mm, angles in deg.
"""
from __future__ import annotations

from typing import Dict, List, Optional, Sequence

from ..scene_builder import transforms as T
from .models import KinematicLink, RobotKinematics, TcpSpec


def dh_transform(a_mm: float, alpha_deg: float, d_mm: float, theta_deg: float) -> T.Mat4:
    """Standard DH link transform (4x4 row-major)."""
    rz = T.rotation_z_deg(theta_deg)
    tz = T.translation(0.0, 0.0, d_mm)
    tx = T.translation(a_mm, 0.0, 0.0)
    rx = T.rotation_x_deg(alpha_deg)
    return T.mat4_mul(T.mat4_mul(rz, tz), T.mat4_mul(tx, rx))


def _joint_variable(link: KinematicLink, q_deg: float) -> float:
    if link.joint_type == "prismatic":
        # q is a prismatic displacement in mm
        return link.d_mm + q_deg
    return link.theta_offset_deg + q_deg


def _link_transform(link: KinematicLink, q_deg: float) -> T.Mat4:
    if link.joint_type == "prismatic":
        return dh_transform(link.a_mm, link.alpha_deg, _joint_variable(link, q_deg), link.theta_offset_deg)
    return dh_transform(link.a_mm, link.alpha_deg, link.d_mm, _joint_variable(link, q_deg))


def forward_kinematics(
    joint_values_deg: Sequence[float],
    kinematics: RobotKinematics,
    base_matrix: Optional[T.Mat4] = None,
) -> Dict:
    """Compute flange pose from joint values.

    Returns:
        dict with keys:
          position       [x, y, z] mm
          rotation       row-major 4x4 rotation+translation matrix (flange)
          quaternion     [x, y, z, w]
          matrix         row-major 4x4 (world = base @ chain)
          world_matrix   column-major 16 floats (Three.js Matrix4.fromArray order)
          frames         list of intermediate frame matrices (len = N + 1)
    """
    if len(joint_values_deg) != kinematics.axis_count:
        raise ValueError(
            f"expected {kinematics.axis_count} joint values, got {len(joint_values_deg)}"
        )

    m = base_matrix if base_matrix is not None else T.identity()
    frames: List[T.Mat4] = [m]
    for link, q in zip(kinematics.links, joint_values_deg):
        m = T.mat4_mul(m, _link_transform(link, float(q)))
        frames.append(m)

    # optional flange offset on top of the last link
    if kinematics.flange and kinematics.flange.get("parent") is not None:
        m = T.mat4_mul(m, T.compose_matrix(
            kinematics.flange.get("position", [0.0, 0.0, 0.0]),
            kinematics.flange.get("rotation", {"rotation_euler_zyx_deg": [0.0, 0.0, 0.0]}),
        ))
        frames.append(m)

    return {
        "position": [m[0][3], m[1][3], m[2][3]],
        "rotation": m,
        "quaternion": T.matrix_to_quaternion(m),
        "matrix": m,
        "world_matrix": T.to_column_major(m),
        "frames": frames,
    }


def flange_pose(joint_values_deg: Sequence[float], kinematics: RobotKinematics,
                base_matrix: Optional[T.Mat4] = None) -> Dict:
    """Alias of forward_kinematics (flange = end of kinematic chain)."""
    return forward_kinematics(joint_values_deg, kinematics, base_matrix=base_matrix)


def tcp_pose(joint_values_deg: Sequence[float], kinematics: RobotKinematics,
             base_matrix: Optional[T.Mat4] = None) -> Dict:
    """Flange pose composed with the TCP transform (flange -> TCP)."""
    flange = forward_kinematics(joint_values_deg, kinematics, base_matrix=base_matrix)
    tcp = kinematics.tcp
    if tcp is None:
        return flange
    m = T.mat4_mul(flange["matrix"], T.compose_matrix(tcp.position, tcp.rotation))
    return {
        "position": [m[0][3], m[1][3], m[2][3]],
        "rotation": m,
        "quaternion": T.matrix_to_quaternion(m),
        "matrix": m,
        "world_matrix": T.to_column_major(m),
        "frames": flange["frames"],
        "flange": flange,
    }


def compose_pose(base: Dict, local_position, local_rotation) -> Dict:
    """Compose a base pose dict with a local transform (used for World->Base->Flange->TCP)."""
    m = T.mat4_mul(base["matrix"], T.compose_matrix(local_position, local_rotation))
    return {
        "position": [m[0][3], m[1][3], m[2][3]],
        "rotation": m,
        "quaternion": T.matrix_to_quaternion(m),
        "matrix": m,
        "world_matrix": T.to_column_major(m),
    }
