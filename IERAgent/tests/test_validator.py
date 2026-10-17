"""SceneValidator edge-case tests."""
from ieragent.scene_builder.validator import SceneValidator


def _scene(objects=None, frames=None, source="mock"):
    return {
        "schema_version": "0.1.0",
        "name": "t",
        "source": source,
        "world_frame": {"id": "world", "convention": "right_handed_z_up"},
        "objects": objects or [],
        "frames": frames or [],
    }


def _obj(oid, parent="world", position=None, rotation=None, source="mock", **kw):
    return {
        "id": oid,
        "type": "obstacle",
        "parent": parent,
        "position": position if position is not None else [0, 0, 0],
        "rotation": rotation or {"rotation_euler_zyx_deg": [0, 0, 0]},
        "source": source,
        **kw,
    }


def test_duplicate_id_detected():
    s = _scene(objects=[_obj("a"), _obj("a")])
    r = SceneValidator(s).validate()
    assert any(e["code"] == "DUPLICATE_ID" for e in r.errors)


def test_missing_reference_detected():
    s = _scene(objects=[_obj("a", parent="nope")])
    r = SceneValidator(s).validate()
    assert any(e["code"] == "MISSING_REF" for e in r.errors)


def test_kinematic_parent_is_warning_not_error():
    s = _scene(objects=[_obj("gripper", parent="robot_flange", world_matrix=None, resolve_status="unresolved_kinematic")])
    r = SceneValidator(s).validate()
    assert not r.errors
    assert any(w["code"] == "KINEMATIC_PARENT" for w in r.warnings)


def test_bad_dimension_detected():
    s = _scene(objects=[_obj("a", dimensions=[1, 2, -3])])
    r = SceneValidator(s).validate()
    assert any(e["code"] == "BAD_DIMENSION" for e in r.errors)


def test_bad_coord_detected():
    s = _scene(objects=[_obj("a", position=[1, float("nan"), 3])])
    r = SceneValidator(s).validate()
    assert any(e["code"] == "BAD_COORD" for e in r.errors)


def test_source_mismatch_warning():
    s = _scene(objects=[_obj("a", source="cad")], source="mock")
    r = SceneValidator(s).validate()
    assert any(w["code"] == "SOURCE_MISMATCH" for w in r.warnings)


def test_mock_objects_flagged_untrusted():
    s = _scene(objects=[_obj("a", source="mock")])
    r = SceneValidator(s).validate()
    assert any(w["code"] == "UNTRUSTED_SOURCE" for w in r.warnings)
