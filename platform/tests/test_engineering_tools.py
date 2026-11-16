import hashlib
import json
from pathlib import Path

import pytest

from engineering_harness.config import Settings
from engineering_harness.errors import ToolError
from engineering_harness.protocol import AssetInput, ToolContext
from engineering_harness.tools.engineering import HANDLERS, scene_issues

SCENE = {"schema_version": "0.1.0", "name": "palletizing", "source": "mock",
         "units": {"length": "mm", "angle": "deg", "mass": "kg", "time": "s"},
         "world_frame": {"id": "world", "convention": "right_handed_z_up", "position": [0, 0, 0], "rotation_euler_zyx_deg": [0, 0, 0]},
         "objects": [{"id": "robot_1", "type": "robot", "parent": "world", "position": [0, 0, 0],
                      "rotation": {"rotation_euler_zyx_deg": [0, 0, 0]}, "source": "mock"}]}
ROBOT = {"id": "robot_1", "axis_count": 4, "tcp": {"status": "unresolved"}}
TASK = {"home_joint_deg": [0, 0, 0, 0], "pick_pose": {"position": [500, 0, 400], "rotation_euler_zyx_deg": [0, 0, 0]},
        "place_pose": {"position": [1000, 0, 400], "rotation_euler_zyx_deg": [0, 0, 90]}, "approach_mm": 100, "depart_mm": 100,
        "linear_speed_mm_s": 200, "joint_speed_pct": 20, "zone_mm": 0, "tool_ref": "gripper_1", "grasp_timeout_s": 2.0,
        "io_map": {"grasp_do": "DO[1]", "release_do": "DO[2]", "grasp_confirm_di": "DI[1]"}}


def asset(role, data, metadata=None):
    data = json.dumps(data, sort_keys=True).encode()
    return AssetInput(role + "-id", role, hashlib.sha256(data).hexdigest(), "application/json", data, metadata or {})


def ctx(tmp_path, params, **inputs):
    return ToolContext("tenant", "project", "baseline", "run", "invocation", "actor", "test", tmp_path,
                       {k: asset(k, v) for k, v in inputs.items()}, params, Settings())


def test_scene_import_has_real_structure_check_but_no_fake_geometry(tmp_path):
    out = HANDLERS["cad.import"](ctx(tmp_path, {"import_profile": "scene-json.v1"}, cad_source=SCENE))
    assert out.status == "SUCCEEDED"
    assert out.outputs[0].data == SCENE
    assert out.outputs[1].data["geometry_conversion_performed"] is False
    assert out.checks[1]["status"] == "UNKNOWN"


def test_duplicate_cycle_nan_unit_and_rotation_rejected(tmp_path):
    for mutate in (
        lambda s: s["objects"].append(s["objects"][0].copy()),
        lambda s: s["objects"][0].update(parent="robot_1"),
        lambda s: s["objects"][0].update(position=[float("inf"), 0, 0]),
        lambda s: s["units"].update(length="m"),
        lambda s: s["objects"][0].update(rotation={"quaternion_xyzw": [0, 0, 0, 2]}),
    ):
        s = json.loads(json.dumps(SCENE))
        mutate(s)
        assert scene_issues(s)


def test_retired_ieragent_configuration_is_never_loaded(tmp_path):
    c = ctx(tmp_path, {"validation_profile": "structural.v1"}, scene=SCENE)
    c.config.ieragent_path = str(tmp_path / "retired-platform")
    out = HANDLERS["scene.validate"](c)
    assert out.outputs[0].data["valid"] is True
    assert out.outputs[0].data["existing_validator"] is None
    assert all(check["status"] == "UNKNOWN" for check in out.checks[1:])
    c.params = {"import_profile": "ieragent-scene-json.v1"}
    c.inputs["cad_source"] = c.inputs["scene"]
    with pytest.raises(ToolError) as exc:
        HANDLERS["cad.import"](c)
    assert exc.value.code == "CAPABILITY_UNAVAILABLE"


def test_draft_is_deterministic_four_axis_and_requires_process_values(tmp_path):
    c = ctx(tmp_path, {"mode": "draft", "controller_profile": "unverified"}, scene=SCENE, robot_profile=ROBOT, process_task=TASK)
    a, b = HANDLERS["program.build"](c), HANDLERS["program.build"](c)
    assert a.outputs[0].bytes() == b.outputs[0].bytes()
    assert len(a.outputs[0].data["targets"][0]["joint_deg"]) == 4
    assert a.outputs[0].data["metadata"]["controller_approved"] is False
    bad = json.loads(json.dumps(TASK)); bad["pick_pose"]["rotation_euler_zyx_deg"][0] = 20
    c.inputs["process_task"] = asset("process_task", bad)
    with pytest.raises(ToolError, match="Four-axis") as exc:
        HANDLERS["program.build"](c)
    assert exc.value.code == "POSE_DOF_UNSUPPORTED"
    bad = dict(TASK); bad.pop("linear_speed_mm_s")
    c.inputs["process_task"] = asset("process_task", bad)
    with pytest.raises(ToolError) as exc:
        HANDLERS["program.build"](c)
    assert exc.value.code == "INPUT_INCOMPLETE"


def test_mock_cycle_cannot_pass_engineering_checks(tmp_path):
    c = ctx(tmp_path, {"mode": "draft", "controller_profile": "unverified"}, scene=SCENE, robot_profile=ROBOT, process_task=TASK)
    ir = HANDLERS["program.build"](c).outputs[0].data
    c = ctx(tmp_path, {"mode": "mock", "capture_video": False, "max_simulated_cycles": 5}, scene=SCENE, robot_profile=ROBOT, program_ir=ir)
    out = HANDLERS["simulation.run"](c)
    assert out.execution_mode == "mock" and out.evidence_class == "MOCK"
    assert all(k["status"] == "UNKNOWN" for k in out.checks)
    result = out.outputs[0].data
    assert result["single_cycle_s"] == 5.5
    assert result["cycle_time_source"] == "mock_estimate" and result["approved_capacity_assumption"] is False
    assert result["program_ir_sha256"] == c.inputs["program_ir"].sha256
    assert out.outputs[1].data["kinematic_trajectory"] is False


@pytest.mark.parametrize("tool,params,inputs", [
    ("cad.export", {"export_profile": "solidworks"}, {}),
    ("cad.import", {"import_profile": "step"}, {}),
    ("simulation.run", {"mode": "live", "capture_video": False, "max_simulated_cycles": 1}, {"scene": SCENE, "robot_profile": ROBOT, "program_ir": {}}),
    ("simulation.run", {"mode": "replay", "capture_video": False, "max_simulated_cycles": 1}, {"scene": SCENE, "robot_profile": ROBOT, "program_ir": {}}),
    ("simulation.run", {"mode": "mock", "capture_video": True, "max_simulated_cycles": 1}, {"scene": SCENE, "robot_profile": ROBOT, "program_ir": {}}),
])
def test_unconfigured_adapters_never_fake_success(tmp_path, tool, params, inputs):
    with pytest.raises(ToolError) as exc:
        HANDLERS[tool](ctx(tmp_path, params, **inputs))
    assert exc.value.code == "CAPABILITY_UNAVAILABLE"
    assert exc.value.category == "PERMANENT"


def test_validated_emit_rejects_changed_ir_and_mock_even_with_review(tmp_path):
    c = ctx(tmp_path, {"mode": "validated_emit", "controller_profile": "ier"}, scene=SCENE, robot_profile=ROBOT,
            process_task=TASK, program_ir={"targets": []}, simulation_result={}, approved_ir_review={})
    with pytest.raises(ToolError) as exc:
        HANDLERS["program.build"](c)
    assert exc.value.code == "FROZEN_IR_MISMATCH"
    frozen = c.inputs["program_ir"].sha256
    c.inputs["simulation_result"] = asset("simulation_result", {"program_ir_sha256": frozen, "scene_sha256": c.inputs["scene"].sha256,
        "robot_profile_sha256": c.inputs["robot_profile"].sha256, "evidence_class": "MOCK", "domain_checks": []})
    c.inputs["approved_ir_review"] = asset("approved_ir_review", {"program_ir_sha256": frozen, "status": "APPROVED", "reviewer_id": "reviewer"})
    with pytest.raises(ToolError) as exc:
        HANDLERS["program.build"](c)
    assert exc.value.code == "ENGINEERING_CHECKS_INCOMPLETE"


def test_service_engineering_gate_requires_all_checks_and_tool_origin(monkeypatch):
    from engineering_harness.service import Harness
    from engineering_harness.errors import HarnessError
    from engineering_harness.tools.engineering import _CHECKS
    harness = object.__new__(Harness)
    result = {"execution_mode": "live", "domain_checks": [{"check_id": k, "status": "PASS"} for k in _CHECKS]}
    artifact = {"metadata": {"origin": "TOOL", "evidence_class": "ENGINEERING_SIMULATION"}}
    monkeypatch.setattr(harness, "_artifact", lambda *args: artifact)
    monkeypatch.setattr(harness, "_read_asset", lambda *args: json.dumps(result).encode())
    run = {"outputs": [{"role": "simulation_result", "artifact": {"artifact_id": "sim"}}]}
    harness._engineering_gate(None, None, "p", run)
    artifact["metadata"]["origin"] = "HUMAN_UPLOAD"
    with pytest.raises(HarnessError) as exc: harness._engineering_gate(None, None, "p", run)
    assert exc.value.code == "UNVERIFIED_SIMULATOR"
    artifact["metadata"]["origin"] = "TOOL"
    result["domain_checks"].pop()
    with pytest.raises(HarnessError) as exc: harness._engineering_gate(None, None, "p", run)
    assert exc.value.code == "ENGINEERING_EVIDENCE_REQUIRED"


def test_service_poll_uses_registry_job_fields_and_checks_account(monkeypatch):
    from types import SimpleNamespace
    from engineering_harness.service import Harness
    from engineering_harness.errors import HarnessError
    harness = object.__new__(Harness)
    job = {"id": "external-1", "run_id": "r", "job_id": "cgt-123", "provider_account_ref": "default"}
    # This focused seam tests the registry/account contract. Stage authorization
    # is exercised by the real Harness integration tests.
    monkeypatch.setattr(harness, "_stage_scope", lambda *args: None)
    monkeypatch.setattr(harness, "_select_inputs", lambda *args: [])
    monkeypatch.setattr(harness, "_entity", lambda *args: job)
    class U:
        def find(self, *a): return []
        def get(self, *a): return {"budget_cents": 0, "reserved_cents": 0, "spent_cents": 0}
        def add(self, kind, tenant, pid, data): return {"id": "inv", **data}
        def save(self, value): return value
        def emit(self, *a): pass
    run = {"id": "r", "stage": "visualization", "tool_decisions": 0, "consumed_baseline_refs": {}, "baseline_id": "b"}
    payload = {"tool": "video.get", "params": {"provider_job_id": "cgt-123", "provider_account_ref": "default"},
               "external_job_ref": "external-1"}
    out = harness._enqueue(U(), SimpleNamespace(tenant_id="t", user_id="u"), "p", run, payload)
    assert out["external_job_id"] == "external-1"
    payload["params"]["provider_account_ref"] = "other-account"
    with pytest.raises(HarnessError) as exc:
        harness._enqueue(U(), SimpleNamespace(tenant_id="t", user_id="u"), "p", run, payload)
    assert exc.value.code == "EXTERNAL_JOB_SCOPE"
