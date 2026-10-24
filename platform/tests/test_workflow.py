import pytest
from engineering_harness.config import Settings
from engineering_harness.errors import HarnessError
from engineering_harness.service import Harness


def test_upstream_rerun_retires_descendants_and_bounds_scenario_iterations(tmp_path):
    h = Harness(Settings(data_dir=tmp_path, database_url=f"sqlite:///{tmp_path}/db"))
    actor = h.authenticate(h.bootstrap()["token"])
    pid = h.create_project(actor, {"name": "versioned workflow"})["id"]
    baseline = h.create_baseline(actor, pid, {"bindings": []})
    wf = h.create_workflow(actor, pid, {"baseline_id": baseline["id"]}, "workflow-001")
    rid = wf["runs"]["T01"]
    artifact = h.upload_artifact(actor, pid, "requirements.txt", b"DEMO REQUIREMENTS", "text/plain")
    run = h.get_run(actor, pid, rid)
    run = h.attach_outputs(actor, pid, rid, {"expected_revision": run["revision"],
        "bindings": [{"role": "requirements", "artifact": h.ref(artifact)}]})
    h.submit_review(actor, pid, rid, {"expected_revision": run["revision"], "decision": "APPROVE",
        "comment": "Demo only", "target_refs": [h.ref(artifact)]})
    old_child = h.get_workflow(actor, pid, wf["id"])["runs"]["T02"]
    successor = h.rerun(actor, pid, rid, {}, "scenario-two")
    retired = h.get_run(actor, pid, old_child)
    assert retired["state"] == "CANCELLED" and retired["validity"] == "STALE"
    active = h.get_workflow(actor, pid, wf["id"])
    assert active["scenario_iteration"] == 2 and active["runs"] == {"T01": successor["id"]}
    third = h.rerun(actor, pid, successor["id"], {}, "scenario-three")
    with pytest.raises(HarnessError) as error:
        h.rerun(actor, pid, third["id"], {}, "scenario-four")
    assert error.value.code == "SCENARIO_ITERATION_LIMIT"


def test_professional_roles_do_not_gain_other_stage_execution_rights(tmp_path):
    h = Harness(Settings(data_dir=tmp_path, database_url=f"sqlite:///{tmp_path}/db", environment="pilot"))
    actor = h.authenticate(h.bootstrap()["token"])
    pid = h.create_project(actor, {"name": "roles"})["id"]
    baseline = h.create_baseline(actor, pid, {"bindings": []})
    person = h.create_user(actor, {"name": "control engineer"})
    h.grant_member(actor, pid, {"user_id": person["id"], "roles": ["control_engineer"]})
    engineer = h.authenticate(person["token"])
    with pytest.raises(HarnessError) as error:
        h.create_run(engineer, pid, {"stage": "loan_match", "baseline_id": baseline["id"]}, "wrong-role-run")
    assert error.value.code == "STAGE_ROLE_REQUIRED"


def test_workflow_details_cannot_bypass_run_clearance(tmp_path):
    h = Harness(Settings(data_dir=tmp_path, database_url=f"sqlite:///{tmp_path}/db"))
    actor = h.authenticate(h.bootstrap()["token"])
    pid = h.create_project(actor, {"name": "restricted workflow"})["id"]
    baseline = h.create_baseline(actor, pid, {"bindings": []})
    wf = h.create_workflow(actor, pid, {"baseline_id": baseline["id"]}, "restricted-workflow")
    rid = wf["runs"]["T01"]
    asset = h.upload_artifact(actor, pid, "secret.txt", b"restricted", "text/plain", classification="RESTRICTED")
    run = h.get_run(actor, pid, rid)
    h.attach_outputs(actor, pid, rid, {"expected_revision": run["revision"], "bindings": [{"role": "requirements", "artifact": h.ref(asset)}]})
    viewer = h.create_user(actor, {"name": "viewer"})
    h.grant_member(actor, pid, {"user_id": viewer["id"], "roles": ["viewer"], "clearance": "INTERNAL"})
    limited = h.authenticate(viewer["token"])
    with pytest.raises(HarnessError):
        h.get_run(limited, pid, rid)
    result = h.get_workflow(limited, pid, wf["id"])
    assert result["nodes"][0]["run"] is None and result["nodes"][0]["restricted"] is True
    assert result["stage_plans"] == {}
