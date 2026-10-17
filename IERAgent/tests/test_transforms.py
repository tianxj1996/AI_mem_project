"""Coordinate transform tests — the correctness core of Phase 1."""
import math

from ieragent.scene_builder import transforms as T


def assert_vec_close(a, b, tol=1e-9):
    assert len(a) == len(b)
    for x, y in zip(a, b):
        assert abs(x - y) < tol, f"{a} != {b}"


def assert_mat_close(a, b, tol=1e-9):
    for ra, rb in zip(a, b):
        for x, y in zip(ra, rb):
            assert abs(x - y) < tol, f"{a} != {b}"


E0 = {"rotation_euler_zyx_deg": [0, 0, 0]}


def test_zero_rotation_zero_translation():
    m = T.compose_matrix([0, 0, 0], E0, [1, 1, 1])
    assert_mat_close(m, T.identity())
    assert_vec_close(T.apply_to_point(m, [1, 2, 3]), [1, 2, 3])


def test_pure_translation():
    m = T.compose_matrix([10, 20, 30], E0, [1, 1, 1])
    assert_vec_close(T.apply_to_point(m, [0, 0, 0]), [10, 20, 30])
    assert_vec_close(T.apply_to_point(m, [1, 2, 3]), [11, 22, 33])


def test_single_axis_rotation_z():
    m = T.compose_matrix([0, 0, 0], {"rotation_euler_zyx_deg": [0, 0, 90]}, [1, 1, 1])
    # +X rotates to +Y
    assert_vec_close(T.apply_to_point(m, [1, 0, 0]), [0, 1, 0])


def test_single_axis_rotation_x():
    m = T.compose_matrix([0, 0, 0], {"rotation_euler_zyx_deg": [90, 0, 0]}, [1, 1, 1])
    # +Y rotates to +Z under +90 about X
    assert_vec_close(T.apply_to_point(m, [0, 1, 0]), [0, 0, 1])


def test_single_axis_rotation_y():
    m = T.compose_matrix([0, 0, 0], {"rotation_euler_zyx_deg": [0, 90, 0]}, [1, 1, 1])
    # +X rotates to -Z under +90 about Y
    assert_vec_close(T.apply_to_point(m, [1, 0, 0]), [0, 0, -1])


def test_multi_axis_rotation_intrinsic_zyx():
    # rx=0, ry=90, rz=90  ->  R = Rz(90) @ Ry(90)
    m = T.compose_matrix([0, 0, 0], {"rotation_euler_zyx_deg": [0, 90, 90]}, [1, 1, 1])
    expected = [
        [0.0, -1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [-1.0, 0.0, 0.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]
    assert_mat_close(m, expected)
    assert_vec_close(T.apply_to_point(m, [1, 0, 0]), [0, 0, -1])


def test_parent_child_transform():
    parent = T.compose_matrix([100, 0, 0], E0, [1, 1, 1])
    child_local = T.compose_matrix([10, 5, 2], E0, [1, 1, 1])
    world = T.mat4_mul(parent, child_local)
    assert_vec_close(T.apply_to_point(world, [0, 0, 0]), [110, 5, 2])


def test_parent_child_with_rotation_and_scale():
    parent = T.compose_matrix([0, 0, 100], {"rotation_euler_zyx_deg": [0, 0, 90]}, [1, 1, 1])
    child_local = T.compose_matrix([10, 0, 0], E0, [2, 1, 1])
    world = T.mat4_mul(parent, child_local)
    # child origin in parent frame = [10,0,0] -> rotated +90Z -> [0,10,0] -> +z100
    assert_vec_close(T.apply_to_point(world, [0, 0, 0]), [0, 10, 100])
    # child +x direction (scaled by 2) in parent = [2,0,0] -> [0,2,0]
    assert_vec_close(T.apply_to_vector(world, [1, 0, 0]), [0, 2, 0])


def test_local_to_world_and_back():
    world = T.compose_matrix([50, -20, 30], {"rotation_euler_zyx_deg": [10, 25, -40]}, [1, 1, 1])
    local_pt = [7.5, -3.25, 12.0]
    world_pt = T.apply_to_point(world, local_pt)
    inv = T.invert_matrix(world)
    back = T.apply_to_point(inv, world_pt)
    assert_vec_close(back, local_pt)


def test_euler_roundtrip():
    euler = [12.0, -33.0, 87.0]
    m = T.euler_zyx_to_matrix(*euler)
    recovered = T.matrix_to_euler_zyx_deg(m)
    assert_vec_close(recovered, euler)


def test_quaternion_roundtrip():
    q = [0.1, 0.2, 0.3, math.sqrt(1 - (0.1**2 + 0.2**2 + 0.3**2))]
    m = T.quaternion_to_matrix(*q)
    recovered = T.matrix_to_quaternion(m)
    # quaternion sign ambiguity: accept q or -q
    same = all(abs(a - b) < 1e-9 for a, b in zip(recovered, q))
    neg = all(abs(a + b) < 1e-9 for a, b in zip(recovered, q))
    assert same or neg, f"roundtrip failed: {recovered} vs {q}"


def test_euler_matches_quaternion():
    euler = [30.0, 45.0, 60.0]
    m_euler = T.euler_zyx_to_matrix(*euler)
    q = T.matrix_to_quaternion(m_euler)
    m_quat = T.quaternion_to_matrix(*q)
    assert_mat_close(m_euler, m_quat)


def test_column_major_layout_for_threejs():
    m = T.translation(1, 2, 3)
    flat = T.to_column_major(m)
    # column-major: elements[12..14] = translation (row 0..2 of column 3)
    assert flat[12] == 1 and flat[13] == 2 and flat[14] == 3
    assert flat[15] == 1


def test_unit_conversion():
    assert T.mm_to_m(1000.0) == 1.0
    assert T.m_to_mm(1.0) == 1000.0
    assert T.mm_to_m(250.0) == 0.25


def test_invalid_coords_and_dimensions():
    assert not T.is_finite_vec([1, 2])
    assert not T.is_finite_vec([1, 2, float("nan")])
    assert not T.is_finite_vec([1, 2, float("inf")])
    assert not T.is_finite_vec([1, 2, "3"])
    assert T.is_finite_vec([1, 2, 3])
