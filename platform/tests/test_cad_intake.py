import json
import pytest
from fastapi.testclient import TestClient

from engineering_harness.api import create_app
from engineering_harness.config import Settings
from engineering_harness.errors import HarnessError
from engineering_harness.protocol import ProducedArtifact, ToolOutput
from engineering_harness.service import Harness
from engineering_harness.worker import Worker


@pytest.fixture
def setup(tmp_path):
    h = Harness(Settings(data_dir=tmp_path, database_url=f"sqlite:///{tmp_path}/db", environment="pilot"))
    token = h.bootstrap()["token"]
    actor = h.authenticate(token)
    pid = h.create_project(actor, {"name": "CAD handoff"})["id"]
    cad = h.upload_artifact(actor, pid, "line.step", b"ISO-10303-21;\nEND-ISO-10303-21;", "application/step")
    survey = h.upload_artifact(actor, pid, "survey.json", b'{"site":"test only"}', "application/json")
    payload = {"expected_revision": h.get_project(actor, pid)["revision"], "cad_ref": h.ref(cad),
               "survey_ref": h.ref(survey), "source_up_axis": "Z", "declared_length_unit": "mm"}
    return h, actor, pid, payload, token


def test_intake_is_idempotent_freezes_sources_and_worker_runs_in_background(setup):
    h, actor, pid, payload, _ = setup
    intake = h.create_cad_intake(actor, pid, payload, "cad-intake-one")
    assert h.create_cad_intake(actor, pid, payload, "cad-intake-one") == intake
    run = h.get_run(actor, pid, intake["run_id"])
    assert run["state"] == "READY" and run["outputs"] == []
    assert set(run["consumed_baseline_refs"]) == {"cad_source", "cad_manifest", "survey_dataset"}
    seen = []

    def convert(ctx):
        seen.append(ctx.json_input("cad_manifest"))
        return ToolOutput(outputs=[ProducedArtifact("model_glb", b"test-only", media_type="model/gltf-binary"),
                                  ProducedArtifact("cad_conversion_report", {"test_only": True})])

    worker = Worker(h, handlers={"oip.cad_convert": convert})
    assert worker.tick()["accepted"]
    assert len(seen) == 1 and seen[0]["source_sha256"] == payload["cad_ref"]["sha256"]
    assert worker.tick() is None
    status = h.get_cad_intake(actor, pid, intake["id"])
    assert status["state"] == "WAITING_INPUT"
    assert "process_task" in status["missing_output_roles"]
    with h.db.transaction(False) as u:
        assert not u.find("publication", actor.tenant_id, pid)


def test_field_submitter_uses_existing_project_coordinator_without_stage_escalation(setup):
    h, actor, pid, payload, _ = setup
    field = h.create_user(actor, {"name": "field"})
    h.grant_member(actor, pid, {"user_id": field["id"], "roles": ["field_engineer"]})
    person = h.authenticate(field["token"])
    intake = h.create_cad_intake(person, pid, payload, "field-intake-one")
    run = h.get_run(actor, pid, intake["run_id"])
    assert intake["submitted_by"] == person.user_id and run["created_by"] == actor.user_id
    with pytest.raises(HarnessError) as error:
        h.create_run(person, pid, {"stage": "process_model", "baseline_id": intake["baseline_id"]}, "field-direct-run")
    assert error.value.code == "STAGE_ROLE_REQUIRED"


@pytest.mark.parametrize("mutation,code", [
    ({"source_up_axis": "UNKNOWN"}, "CAD_COORDINATES_REQUIRED"),
    ({"expected_revision": 999}, "STALE_REVISION"),
])
def test_intake_rejects_unfrozen_coordinate_or_stale_project(setup, mutation, code):
    h, actor, pid, payload, _ = setup
    with pytest.raises(HarnessError) as error:
        h.create_cad_intake(actor, pid, {**payload, **mutation}, "invalid-intake")
    assert error.value.code == code
    with h.db.transaction(False) as u:
        assert not u.find("cad_intake", actor.tenant_id, pid)


def test_customer_and_other_project_sources_cannot_enter_intake(setup):
    h, actor, pid, payload, _ = setup
    client = h.create_user(actor, {"name": "client"})
    h.grant_member(actor, pid, {"user_id": client["id"], "roles": ["customer"]})
    with pytest.raises(HarnessError):
        h.create_cad_intake(h.authenticate(client["token"]), pid, payload, "customer-intake")
    other = h.create_project(actor, {"name": "other"})["id"]
    stolen = h.upload_artifact(actor, other, "other.step", b"ISO-10303-21;", "application/step")
    with pytest.raises(HarnessError) as error:
        h.create_cad_intake(actor, pid, {**payload, "cad_ref": h.ref(stolen)}, "wrong-project-cad")
    assert error.value.status == 404


def test_published_project_requires_single_use_approved_change(setup):
    h, actor, pid, payload, _ = setup
    with h.db.transaction() as u:
        publication = u.add("publication", actor.tenant_id, pid,
                            {"audience": "customer", "manifest_hash": "a" * 64, "bindings": []})
        change = u.add("change_request", actor.tenant_id, pid,
                       {"publication_id": publication["id"], "manifest_hash": publication["manifest_hash"], "state": "APPROVED", "decision_by": actor.user_id})
    with pytest.raises(HarnessError) as error:
        h.create_cad_intake(actor, pid, payload, "without-change")
    assert error.value.code == "CHANGE_APPROVAL_REQUIRED"
    payload["approved_change_request_id"] = change["id"]
    intake = h.create_cad_intake(actor, pid, payload, "approved-change")
    assert h.create_cad_intake(actor, pid, payload, "approved-change") == intake
    with h.db.transaction(False) as u:
        assert u.get(change["id"])["state"] == "CONSUMED"
        assert u.get(publication["id"]) == publication
    payload["expected_revision"] = h.get_project(actor, pid)["revision"]
    with pytest.raises(HarnessError) as error:
        h.create_cad_intake(actor, pid, payload, "reuse-change-approval")
    assert error.value.code == "CHANGE_APPROVAL_INVALID"


def test_default_workflow_is_background_but_explicit_empty_plan_remains_manual(setup):
    h, actor, pid, _, _ = setup
    baseline = h.create_baseline(actor, pid, {"bindings": []})
    wf = h.create_workflow(actor, pid, {"baseline_id": baseline["id"]}, "default-workflow")
    assert wf["stage_plans"]["T03"][0]["tool"] == "oip.cad_convert"
    assert wf["stage_plans"]["T04"][0]["tool"] == "oip.project_test"
    manual = h.create_workflow(actor, pid, {"baseline_id": baseline["id"], "stage_plans": {}}, "manual-workflow")
    assert manual["stage_plans"] == {}


def test_cad_http_returns_accepted_and_blocks_plan_override(setup):
    h, actor, pid, payload, token = setup
    client = TestClient(create_app(h.settings, h))
    headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": "http-cad-intake"}
    url = f"/api/v1/projects/{pid}/cad-intakes"
    invalid = client.post(url, headers=headers, json={**payload, "plan": []})
    assert invalid.status_code == 422
    result = client.post(url, headers=headers, json=payload)
    assert result.status_code == 202, result.text
    status = client.get(url + "/" + result.json()["id"], headers=headers)
    assert status.status_code == 200 and status.json()["state"] == "READY"


def test_idempotent_intake_rechecks_clearance_after_downgrade(setup):
    h, actor, pid, payload, _ = setup
    field = h.create_user(actor, {"name": "field"})
    h.grant_member(actor, pid, {"user_id": field["id"], "roles": ["field_engineer"]})
    person = h.authenticate(field["token"])
    h.create_cad_intake(person, pid, payload, "clearance-replay")
    h.grant_member(actor, pid, {"user_id": field["id"], "roles": ["field_engineer"], "clearance": "PUBLIC"})
    with pytest.raises(HarnessError) as error:
        h.create_cad_intake(person, pid, payload, "clearance-replay")
    assert error.value.status == 403


def test_replacing_cad_removes_derived_bindings_and_retires_downstream_runs(setup):
    h, actor, pid, payload, _ = setup
    roles = ["requirements", "scene", "process_task", "bom", "technical_package", "final_cashflow_result", "report"]
    bindings = []
    for role in roles:
        artifact = h.upload_artifact(actor, pid, role + ".json", b"{}", "application/json")
        bindings.append({"role": role, "artifact": h.ref(artifact)})
    old = h.create_baseline(actor, pid, {"bindings": bindings})
    downstream = h.create_run(actor, pid, {"stage": "publication", "baseline_id": old["id"]}, "old-publication")
    payload["expected_revision"] = h.get_project(actor, pid)["revision"]
    intake = h.create_cad_intake(actor, pid, payload, "replacement-cad")
    current = h.get_project(actor, pid)
    baseline = next(b for b in current["baselines"] if b["id"] == intake["baseline_id"])
    assert {b["role"] for b in baseline["bindings"]} == {"requirements", "cad_source", "cad_manifest", "survey_dataset"}
    assert h.get_run(actor, pid, downstream["id"])["validity"] == "STALE"
    assert next(b for b in current["baselines"] if b["id"] == old["id"])["bindings"] == old["bindings"]
