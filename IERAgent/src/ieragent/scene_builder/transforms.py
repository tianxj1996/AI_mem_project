"""Deterministic 3D transform math for IERAgent.

Conventions (must stay in sync with docs/03-schema-overview.md):

* Right-handed coordinate system, Z-up.
* Column-vector convention: ``p_world = M @ p_local``.
* ``position = [x, y, z]`` in mm.
* ``rotation`` is either:
    - ``rotation_euler_zyx_deg = [rx, ry, rz]`` (intrinsic ZYX, degrees):
      ``R = Rz(rz) @ Ry(ry) @ Rx(rx)``
    - ``rotation_quaternion = [x, y, z, w]``
* ``scale = [sx, sy, sz]`` (default ``[1, 1, 1]``).
* World transform: ``M = T(position) @ R @ S``.

This module is pure Python (no numpy) and is the single source of truth for
coordinate math. Three.js only *consumes* resolved matrices/quaternions.
"""
from __future__ import annotations

import math
from typing import List, Sequence, Tuple, Union

# 4x4 matrices are stored as row-major list-of-lists: m[row][col].
Mat4 = List[List[float]]

Vec3 = Union[Sequence[float], Tuple[float, float, float]]


def identity() -> Mat4:
    return [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def translation(x: float, y: float, z: float) -> Mat4:
    m = identity()
    m[0][3] = x
    m[1][3] = y
    m[2][3] = z
    return m


def scaling(sx: float, sy: float, sz: float) -> Mat4:
    return [
        [sx, 0.0, 0.0, 0.0],
        [0.0, sy, 0.0, 0.0],
        [0.0, 0.0, sz, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def rotation_x_deg(deg: float) -> Mat4:
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    return [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, c, -s, 0.0],
        [0.0, s, c, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def rotation_y_deg(deg: float) -> Mat4:
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    return [
        [c, 0.0, s, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [-s, 0.0, c, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def rotation_z_deg(deg: float) -> Mat4:
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    return [
        [c, -s, 0.0, 0.0],
        [s, c, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def mat4_mul(a: Mat4, b: Mat4) -> Mat4:
    """Matrix product ``a @ b`` (row-major 4x4)."""
    out = [[0.0] * 4 for _ in range(4)]
    for i in range(4):
        for j in range(4):
            out[i][j] = (
                a[i][0] * b[0][j]
                + a[i][1] * b[1][j]
                + a[i][2] * b[2][j]
                + a[i][3] * b[3][j]
            )
    return out


def _rotation_part(m: Mat4) -> Mat4:
    return [row[:3] + [0.0] for row in m[:3]] + [[0.0, 0.0, 0.0, 1.0]]


def euler_zyx_to_matrix(rx_deg: float, ry_deg: float, rz_deg: float) -> Mat4:
    """Intrinsic ZYX Euler angles -> 4x4 rotation matrix ``Rz(rz) @ Ry(ry) @ Rx(rx)``."""
    return mat4_mul(
        rotation_z_deg(rz_deg), mat4_mul(rotation_y_deg(ry_deg), rotation_x_deg(rx_deg))
    )


def quaternion_to_matrix(x: float, y: float, z: float, w: float) -> Mat4:
    """Unit quaternion [x, y, z, w] (Hamilton) -> 4x4 rotation matrix."""
    n = math.sqrt(x * x + y * y + z * z + w * w)
    if n == 0.0:
        return identity()
    x, y, z, w = x / n, y / n, z / n, w / n
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    return [
        [1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy), 0.0],
        [2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx), 0.0],
        [2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy), 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def rotation_to_matrix(rotation: dict) -> Mat4:
    """Convert the schema ``rotation`` object to a 4x4 rotation matrix."""
    if "rotation_euler_zyx_deg" in rotation:
        rx, ry, rz = _as_vec3(rotation["rotation_euler_zyx_deg"])
        return euler_zyx_to_matrix(rx, ry, rz)
    if "rotation_quaternion" in rotation:
        x, y, z, w = rotation["rotation_quaternion"]
        return quaternion_to_matrix(x, y, z, w)
    raise ValueError(f"rotation must be euler or quaternion, got: {rotation!r}")


def compose_matrix(position: Vec3, rotation: dict, scale: Vec3 = (1, 1, 1)) -> Mat4:
    """Compose the local transform ``T(position) @ R @ S``."""
    x, y, z = _as_vec3(position)
    sx, sy, sz = _as_vec3(scale)
    return mat4_mul(
        mat4_mul(translation(x, y, z), rotation_to_matrix(rotation)),
        scaling(sx, sy, sz),
    )


def apply_to_point(m: Mat4, p: Vec3) -> List[float]:
    x, y, z = _as_vec3(p)
    return [
        m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3],
        m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3],
        m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3],
    ]


def apply_to_vector(m: Mat4, v: Vec3) -> List[float]:
    """Apply only the linear (rotation @ scale) part — no translation."""
    x, y, z = _as_vec3(v)
    return [
        m[0][0] * x + m[0][1] * y + m[0][2] * z,
        m[1][0] * x + m[1][1] * y + m[1][2] * z,
        m[2][0] * x + m[2][1] * y + m[2][2] * z,
    ]


def invert_matrix(m: Mat4) -> Mat4:
    """Invert a 4x4 matrix via Gauss-Jordan elimination."""
    n = 4
    a = [row[:] + [1.0 if i == j else 0.0 for j in range(n)] for i, row in enumerate(m)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(a[r][col]))
        if abs(a[pivot][col]) < 1e-12:
            raise ValueError("matrix is singular and cannot be inverted")
        a[col], a[pivot] = a[pivot], a[col]
        pv = a[col][col]
        a[col] = [v / pv for v in a[col]]
        for r in range(n):
            if r != col:
                factor = a[r][col]
                a[r] = [a[r][c] - factor * a[col][c] for c in range(2 * n)]
    return [row[n:] for row in a]


def matrix_to_quaternion(m: Mat4) -> List[float]:
    """Extract unit quaternion [x, y, z, w] from a 4x4 rotation matrix."""
    tr = m[0][0] + m[1][1] + m[2][2]
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        return [
            (m[2][1] - m[1][2]) / s,
            (m[0][2] - m[2][0]) / s,
            (m[1][0] - m[0][1]) / s,
            0.25 * s,
        ]
    if m[0][0] > m[1][1] and m[0][0] > m[2][2]:
        s = math.sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2.0
        return [
            0.25 * s,
            (m[0][1] + m[1][0]) / s,
            (m[0][2] + m[2][0]) / s,
            (m[2][1] - m[1][2]) / s,
        ]
    if m[1][1] > m[2][2]:
        s = math.sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2.0
        return [
            (m[0][1] + m[1][0]) / s,
            0.25 * s,
            (m[1][2] + m[2][1]) / s,
            (m[0][2] - m[2][0]) / s,
        ]
    s = math.sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2.0
    return [
        (m[0][2] + m[2][0]) / s,
        (m[1][2] + m[2][1]) / s,
        0.25 * s,
        (m[1][0] - m[0][1]) / s,
    ]


def matrix_to_euler_zyx_deg(m: Mat4) -> List[float]:
    """Extract intrinsic ZYX Euler angles (deg) from ``R = Rz(rz) @ Ry(ry) @ Rx(rx)``."""
    # R[2][0] = -sin(ry)
    ry = math.degrees(math.asin(max(-1.0, min(1.0, -m[2][0]))))
    rz = math.degrees(math.atan2(m[1][0], m[0][0]))
    rx = math.degrees(math.atan2(m[2][1], m[2][2]))
    return [rx, ry, rz]


def to_column_major(m: Mat4) -> List[float]:
    """Flatten a row-major 4x4 into Three.js ``Matrix4.elements`` order (column-major)."""
    return [
        m[0][0], m[1][0], m[2][0], m[3][0],
        m[0][1], m[1][1], m[2][1], m[3][1],
        m[0][2], m[1][2], m[2][2], m[3][2],
        m[0][3], m[1][3], m[2][3], m[3][3],
    ]


MM_PER_M = 1000.0


def mm_to_m(mm: float) -> float:
    """Convert millimetres to metres."""
    return mm / MM_PER_M


def m_to_mm(m: float) -> float:
    """Convert metres to millimetres."""
    return m * MM_PER_M


def _as_vec3(v: Vec3) -> Tuple[float, float, float]:
    if len(v) != 3:  # type: ignore[arg-type]
        raise ValueError(f"expected 3-element vector, got {v!r}")
    return float(v[0]), float(v[1]), float(v[2])


def is_finite_vec(v: Sequence[float], n: int = 3) -> bool:
    return (
        isinstance(v, (list, tuple))
        and len(v) == n
        and all(isinstance(c, (int, float)) and math.isfinite(c) for c in v)
    )
