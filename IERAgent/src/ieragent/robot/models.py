"""Data models for robot kinematics (Phase 2)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional, Tuple

Vec3 = Tuple[float, float, float]


@dataclass(frozen=True)
class KinematicLink:
    """One link/joint of a standard-DH kinematic chain.

    Units: a_mm in mm, alpha_deg in deg, d_mm in mm, theta_offset_deg in deg.
    For a revolute joint the joint variable is ``theta = theta_offset + q``;
    for a prismatic joint it is ``d = d_mm + q``.
    """

    index: int
    name: str
    joint_type: str = "revolute"  # revolute | prismatic
    a_mm: float = 0.0
    alpha_deg: float = 0.0
    d_mm: float = 0.0
    theta_offset_deg: float = 0.0
    limit_min_deg: Optional[float] = None
    limit_max_deg: Optional[float] = None
    note: Optional[str] = None

    @classmethod
    def from_dict(cls, d: dict) -> "KinematicLink":
        return cls(
            index=int(d["index"]),
            name=d["name"],
            joint_type=d.get("joint_type", "revolute"),
            a_mm=float(d.get("a_mm", 0.0)),
            alpha_deg=float(d.get("alpha_deg", 0.0)),
            d_mm=float(d.get("d_mm", 0.0)),
            theta_offset_deg=float(d.get("theta_offset_deg", 0.0)),
            limit_min_deg=_opt_float(d.get("limit_min_deg")),
            limit_max_deg=_opt_float(d.get("limit_max_deg")),
            note=d.get("note"),
        )


@dataclass(frozen=True)
class TcpSpec:
    """Tool Center Point relative to its parent (usually the flange)."""

    id: str
    parent: str
    position: Vec3 = (0.0, 0.0, 0.0)
    rotation: dict = field(default_factory=lambda: {"rotation_euler_zyx_deg": [0.0, 0.0, 0.0]})
    tool_mass_kg: Optional[float] = None
    tool_cog: Optional[Vec3] = None
    status: str = "unresolved"  # resolved | unresolved | mock
    trusted: bool = False
    note: Optional[str] = None

    @classmethod
    def from_dict(cls, d: dict) -> "TcpSpec":
        return cls(
            id=d["id"],
            parent=d.get("parent", "robot_flange"),
            position=tuple(d.get("position", [0.0, 0.0, 0.0])),
            rotation=d.get("rotation", {"rotation_euler_zyx_deg": [0.0, 0.0, 0.0]}),
            tool_mass_kg=_opt_float(d.get("tool_mass_kg")),
            tool_cog=tuple(d["tool_cog"]) if d.get("tool_cog") else None,
            status=d.get("status", "unresolved"),
            trusted=bool(d.get("trusted", False)),
            note=d.get("note"),
        )


@dataclass
class RobotKinematics:
    """A robot kinematic model loaded from robot-kinematics.schema.json data."""

    robot_ref: str
    convention: str = "standard_dh"
    links: List[KinematicLink] = field(default_factory=list)
    model: Optional[str] = None
    manufacturer: Optional[str] = None
    flange: Optional[dict] = None
    tcp: Optional[TcpSpec] = None
    source: str = "mock"
    status: str = "unresolved"  # resolved | partial | unresolved | mock
    note: Optional[str] = None

    @property
    def axis_count(self) -> int:
        return len(self.links)

    @classmethod
    def from_dict(cls, d: dict) -> "RobotKinematics":
        return cls(
            robot_ref=d["robot_ref"],
            convention=d.get("convention", "standard_dh"),
            links=[KinematicLink.from_dict(x) for x in d.get("links", [])],
            model=d.get("model"),
            manufacturer=d.get("manufacturer"),
            flange=d.get("flange"),
            tcp=TcpSpec.from_dict(d["tcp"]) if d.get("tcp") else None,
            source=d.get("source", "mock"),
            status=d.get("status", "unresolved"),
            note=d.get("note"),
        )


def _opt_float(v) -> Optional[float]:
    return None if v is None else float(v)
