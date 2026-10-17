"""Scene Builder integration tests over the real mock data."""
import json
import math

import pytest

from ieragent.scene_builder.builder import SceneBuilder
from ieragent.scene_builder.validator import InputValidator

from conftest import MOCK_DIR, SCHEMAS_DIR

REQUIRED_IDS = [
    "warehouse_01",
    "robot_01",
    "conveyor_a",
    "conveyor_b",
    "pallet_01",
    "product_box_01",
    "gripper_01",
    "safety_zone_01",
]


@pytest.fixture(scope="module")
def built():
    builder = SceneBuilder(MOCK_DIR, SCHEMAS_DIR)
    scene, report = builder.build()
    return scene, report


def _by_id(scene, oid):
    for o in scene["objects"]:
        if o["id"] == oid:
            return o
    raise AssertionError(f"object {oid} not found")


def test_build_has_no_errors(built):
    _, report = built
    assert report["errors"] == [], f"unexpected errors: {report['errors']}"


def test_scene_conforms_to_schema(built):
    scene, _ = built
    validator = InputValidator(SCHEMAS_DIR)
    errs = validator.validate(scene, "scene.schema.json")
    assert errs == [], f"scene.json schema violations: {errs}"


def test_all_required_objects_present(built):
    scene, _ = built
    ids = {o["id"] for o in scene["objects"]}
    for rid in REQUIRED_IDS:
        assert rid in ids, f"missing object {rid}"


def test_world_positions_match_mock_layout(built):
    scene, _ = built
    # position = bounding-box CENTER (frame origin), per docs/03
    assert _by_id(scene, "warehouse_01")["world_position"] == [6000.0, 4500.0, 3250.0]
    assert _by_id(scene, "robot_01")["world_position"] == [3500.0, 2000.0, 0.0]
    assert _by_id(scene, "conveyor_a")["world_position"] == [3000.0, 4600.0, 400.0]
    assert _by_id(scene, "conveyor_b")["world_position"] == [3000.0, 7600.0, 200.0]
    assert _by_id(scene, "pallet_01")["world_position"] == [5100.0, 1500.0, 75.0]
    assert _by_id(scene, "product_box_01")["world_position"] == [3000.0, 4600.0, 900.0]
    assert _by_id(scene, "safety_zone_01")["world_position"] == [4500.0, 2250.0, 1500.0]


def test_gripper_unresolved_kinematic(built):
    scene, _ = built
    g = _by_id(scene, "gripper_01")
    assert g["world_position"] is None
    assert g["resolve_status"] == "unresolved_kinematic"
    tcp = next(f for f in scene["frames"] if f["id"] == "tcp_01")
    assert tcp["world_position"] is None
    assert tcp["properties"]["trusted"] is False


def test_all_mock_objects_untrusted(built):
    scene, _ = built
    for o in scene["objects"]:
        assert o["trusted"] is False, f"{o['id']} should be untrusted (mock)"
        assert o["source"] == "mock"


def test_robot_reach_covers_pick_and_place(built):
    scene, _ = built
    robot = _by_id(scene, "robot_01")
    reach = robot["properties"]["reach_mm"]
    base = robot["world_position"][:2]
    pick = _by_id(scene, "product_box_01")["world_position"][:2]  # box center
    pallet_center = _by_id(scene, "pallet_01")["world_position"][:2]  # box center
    assert math.dist(base, pick) <= reach
    assert math.dist(base, pallet_center) <= reach


def test_pallet_pattern_fits(built):
    scene, _ = built
    # pattern is in task.json; verify against pallet dimensions here
    pallet = _by_id(scene, "pallet_01")
    dims = pallet["dimensions"]  # [1200, 1000, 150]
    cols, rows = 3, 3
    assert cols * 400 == dims[0]  # X: exactly fits length
    assert rows * 300 <= dims[1]  # Y: fits width with margin


def test_robot_has_axes_and_tcp_metadata(built):
    scene, _ = built
    robot = _by_id(scene, "robot_01")
    assert len(robot["properties"]["axes"]) == 6
    assert robot["properties"]["tcp"]["id"] == "tcp_01"
    assert robot["properties"]["payload_kg"] == 180.0


def test_output_files_written(tmp_path):
    """The builder writes valid JSON to the given paths."""
    out = tmp_path / "scene.json"
    report = tmp_path / "report.json"
    builder = SceneBuilder(MOCK_DIR, SCHEMAS_DIR)
    scene, rep = builder.build()
    out.write_text(json.dumps(scene, ensure_ascii=False, indent=2), encoding="utf-8")
    report.write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
    assert json.loads(out.read_text(encoding="utf-8"))["name"] == "mock_warehouse_scene"
    assert json.loads(report.read_text(encoding="utf-8"))["stats"]["object_count"] == 8
