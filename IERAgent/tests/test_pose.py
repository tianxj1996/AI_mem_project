"""Pose conversion tests (IERAgent <-> RoboDK), Phase 2."""
import pytest

from ieragent.simulator.pose import ieragent_to_robodk_pose, robodk_to_ieragent_pose
from ieragent.scene_builder import transforms as T


def test_euler_roundtrip():
    pos = [100.0, -50.0, 300.0]
    rot = {"rotation_euler_zyx_deg": [10.0, 25.0, -40.0]}
    robodk = ieragent_to_robodk_pose(pos, rot)
    assert robodk == [100.0, -50.0, 300.0, 10.0, 25.0, -40.0]
    back = robodk_to_ieragent_pose(*robodk)
    assert back["position"] == pos
    assert back["rotation"]["rotation_euler_zyx_deg"] == pytest.approx([10.0, 25.0, -40.0])


def test_quaternion_input_converts_to_euler():
    pos = [0, 0, 0]
    q = T.matrix_to_quaternion(T.euler_zyx_to_matrix(30, 45, 60))
    rot = {"rotation_quaternion": q}
    robodk = ieragent_to_robodk_pose(pos, rot)
    # euler recovered should reproduce the same rotation matrix
    m1 = T.euler_zyx_to_matrix(30, 45, 60)
    m2 = T.euler_zyx_to_matrix(*robodk[3:6])
    for a, b in zip(m1, m2):
        assert list(a) == pytest.approx(list(b), abs=1e-9)
