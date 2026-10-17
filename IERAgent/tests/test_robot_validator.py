"""Robot validator tests (Phase 2)."""
import json

import pytest

from ieragent.robot import (
    validate_kinematics,
    validate_tcp,
    joint_values_error,
)
from ieragent.robot.models import KinematicLink, RobotKinematics, TcpSpec
from ieragent.scene_builder.validator import InputValidator
from conftest import PROJECT_ROOT, SCHEMAS_DIR

KIN = PROJECT_ROOT / "examples" / "robot" / "er60-2000" / "robot_kinematics.MOCK.json"


def _mk_kinematics(links=None, **kw):
    return RobotKinematics(robot_ref="r1", links=links or [], **kw)


def test_joint_values_within_limits():
    links = [
        KinematicLink(1, "J1", "revolute", limit_min_deg=-170, limit_max_deg=170),
        KinematicLink(2, "J2", "revolute", limit_min_deg=-60, limit_max_deg=120),
    ]
    k = _mk_kinematics(links=links)
    assert joint_values_error([0, 0], k) is None


def test_joint_values_out_of_limits():
    links = [KinematicLink(1, "J1", "revolute", limit_min_deg=-170, limit_max_deg=170)]
    k = _mk_kinematics(links=links)
    assert "J1" in joint_values_error([200], k)
    assert "J1" in joint_values_error([-200], k)


def test_joint_values_wrong_count():
    k = _mk_kinematics(links=[KinematicLink(1, "J1", "revolute")])
    assert "count" in joint_values_error([1, 2, 3], k)


def test_validate_kinematics_duplicate_index():
    links = [KinematicLink(1, "J1"), KinematicLink(1, "J1_dup")]
    errs = validate_kinematics(_mk_kinematics(links=links))
    assert any("duplicate" in e for e in errs)


def test_validate_kinematics_bad_joint_type():
    links = [KinematicLink(1, "J1", joint_type="bad")]
    errs = validate_kinematics(_mk_kinematics(links=links))
    assert any("joint_type" in e for e in errs)


def test_validate_tcp():
    ok = TcpSpec(id="tcp_01", parent="robot_flange", position=(0, 0, 100), status="mock")
    assert validate_tcp(ok) == []
    bad = TcpSpec(id="tcp_bad", parent="robot_flange", position=(0, 0), status="mock")
    assert any("position" in e for e in validate_tcp(bad))


def test_mock_kinematics_json_conforms_to_schema():
    data = json.loads(KIN.read_text(encoding="utf-8"))
    v = InputValidator(SCHEMAS_DIR)
    errs = v.validate(data, "robot-kinematics.schema.json")
    assert errs == [], f"kinematics schema violations: {errs}"
