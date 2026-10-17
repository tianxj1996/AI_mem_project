"""Mock simulator tests (Phase 2)."""
import pytest

from ieragent.program import build_pick_place_program
from ieragent.simulator.mock import MockSimulator
from ieragent.scene_builder.validator import InputValidator
from conftest import SCHEMAS_DIR


@pytest.fixture(scope="module")
def program():
    return build_pick_place_program(
        program_name="ER60_TEST",
        robot_ref="robot_er60",
        tool_ref="tool_01",
        home_joint_deg=[0, 0, 0, 0],
        pick_position=[3000, 4600, 1000],
        place_position=[5100, 1500, 350],
    )


def test_mock_run_returns_result(program):
    sim = MockSimulator()
    sim.connect()
    sim.load_scene({"name": "mock_warehouse_scene", "source": "mock"})
    sim.load_robot({"id": "robot_er60"})
    sim.load_program(program)
    result = sim.run_simulation()
    assert result["success"] is True
    assert result["collision"] is False
    assert result["cycle_time_s"] > 0
    assert result["cycle_time_source"] == "mock_estimate"
    assert result["simulator"] == "MockSimulator"
    assert sim.get_cycle_time() == result["cycle_time_s"]


def test_mock_result_conforms_to_schema(program):
    sim = MockSimulator()
    sim.connect()
    sim.load_scene({"name": "s", "source": "mock"})
    sim.load_program(program)
    result = sim.run_simulation()
    v = InputValidator(SCHEMAS_DIR)
    errs = v.validate(result, "simulation-result.schema.json")
    assert errs == [], f"simulation-result schema violations: {errs}"


def test_mock_requires_program():
    sim = MockSimulator()
    sim.connect()
    with pytest.raises(RuntimeError):
        sim.run_simulation()
