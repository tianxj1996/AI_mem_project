"""iER emitter tests (Phase 2) — real MovJ/MovL syntax from the manual."""
from ieragent.program import build_pick_place_program, emit_ier_program


def test_emit_contains_real_ier_syntax():
    p = build_pick_place_program(
        program_name="ER60_TEST",
        robot_ref="robot_er60",
        tool_ref="tool_01",
        pick_position=[3000, 4600, 1000],
        place_position=[5100, 1500, 350],
        linear_speed_mm_s=400,
        joint_speed_pct=50,
        zone_mm=20,
    )
    text = emit_ier_program(p)
    assert "MovJ(" in text
    assert "MovL(" in text
    assert 'b="RELATIVE"' in text
    assert "c=S.C20" in text
    assert "v=S.V50" in text  # MovJ uses joint speed %
    assert "v=S.V400" in text  # MovL uses linear speed (unit待确认)
    # program structure: modules as named blocks
    for name in ("Main", "Home", "Pick", "Place"):
        assert f"{name}:" in text
