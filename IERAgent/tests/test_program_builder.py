"""Program (IR) builder tests (Phase 2)."""
from ieragent.program import build_pick_place_program
from ieragent.scene_builder.validator import InputValidator
from conftest import SCHEMAS_DIR


def test_program_conforms_to_schema():
    p = build_pick_place_program(
        program_name="ER60_TEST",
        robot_ref="robot_er60",
        tool_ref="tool_01",
        pick_position=[3000, 4600, 1000],
        place_position=[5100, 1500, 350],
    )
    v = InputValidator(SCHEMAS_DIR)
    errs = v.validate(p, "program.schema.json")
    assert errs == [], f"program schema violations: {errs}"


def test_program_structure():
    p = build_pick_place_program(
        program_name="ER60_TEST",
        robot_ref="robot_er60",
        tool_ref="tool_01",
        pick_position=[3000, 4600, 1000],
        place_position=[5100, 1500, 350],
    )
    names = {m["name"]: m for m in p["modules"]}
    assert set(names) == {"Main", "Home", "Pick", "Place"}
    main_ops = [i["op"] for i in names["Main"]["instructions"]]
    assert main_ops == ["call", "call", "call"]
    target_ids = {t["id"] for t in p["targets"]}
    assert {"home", "pick", "pick_approach", "pick_depart", "place", "place_approach", "place_depart"} <= target_ids
    assert p["metadata"]["syntax_status"] == "mock_template"
