"""Forward kinematics tests (Phase 2). Uses clearly-marked MOCK kinematic data."""
import json
import math

import pytest

from ieragent.robot import dh_transform, forward_kinematics, tcp_pose
from ieragent.robot.models import RobotKinematics
from ieragent.scene_builder import transforms as T
from conftest import PROJECT_ROOT

KIN = PROJECT_ROOT / "examples" / "robot" / "er60-2000" / "robot_kinematics.MOCK.json"


@pytest.fixture(scope="module")
def kinematics():
    data = json.loads(KIN.read_text(encoding="utf-8"))
    return RobotKinematics.from_dict(data)


def _is_orthonormal(m):
    # check 3x3 rotation part orthonormal, det=+1
    r = [[m[i][j] for j in range(3)] for i in range(3)]
    for i in range(3):
        for j in range(3):
            dot = sum(r[i][k] * r[j][k] for k in range(3))
            assert abs(dot - (1.0 if i == j else 0.0)) < 1e-9, "rotation not orthonormal"
    det = (
        r[0][0] * (r[1][1] * r[2][2] - r[1][2] * r[2][1])
        - r[0][1] * (r[1][0] * r[2][2] - r[1][2] * r[2][0])
        + r[0][2] * (r[1][0] * r[2][1] - r[1][1] * r[2][0])
    )
    assert abs(det - 1.0) < 1e-9, "rotation det != +1"


def test_axis_count(kinematics):
    assert kinematics.axis_count == 4


def test_dh_transform_pure_z_rotation():
    m = dh_transform(0, 0, 0, 90)
    assert T.apply_to_point(m, [1, 0, 0]) == pytest.approx([0, 1, 0], abs=1e-9)


def test_dh_transform_pure_x_rotation():
    m = dh_transform(0, 90, 0, 0)
    assert T.apply_to_point(m, [0, 1, 0]) == pytest.approx([0, 0, 1], abs=1e-9)


def test_fk_zero_pose(kinematics):
    r = forward_kinematics([0, 0, 0, 0], kinematics)
    assert len(r["position"]) == 3
    assert all(math.isfinite(v) for v in r["position"])
    assert len(r["world_matrix"]) == 16
    _is_orthonormal(r["rotation"])
    # quaternion consistent with matrix
    assert T.matrix_to_quaternion(r["matrix"]) == pytest.approx(r["quaternion"], abs=1e-9)


def test_fk_single_axis_j1(kinematics):
    zero = forward_kinematics([0, 0, 0, 0], kinematics)
    q1 = forward_kinematics([90, 0, 0, 0], kinematics)
    expected = T.apply_to_point(T.rotation_z_deg(90), zero["position"])
    assert q1["position"] == pytest.approx(expected, abs=1e-9)


def test_fk_multi_axis_deterministic(kinematics):
    q = [30, -45, 60, 10]
    a = forward_kinematics(q, kinematics)
    b = forward_kinematics(q, kinematics)
    assert a["position"] == b["position"]
    assert a["quaternion"] == b["quaternion"]
    _is_orthonormal(a["rotation"])
    # not equal to zero pose
    assert a["position"] != forward_kinematics([0, 0, 0, 0], kinematics)["position"]


def test_fk_wrong_joint_count(kinematics):
    with pytest.raises(ValueError):
        forward_kinematics([0, 0, 0], kinematics)


def test_tcp_transform(kinematics):
    q = [10, 20, 30, 40]
    flange = forward_kinematics(q, kinematics)
    tcp = tcp_pose(q, kinematics)
    # tcp world position = flange_matrix applied to tcp local offset [0,0,100]
    expected = T.apply_to_point(flange["matrix"], kinematics.tcp.position)
    assert tcp["position"] == pytest.approx(expected, abs=1e-9)
