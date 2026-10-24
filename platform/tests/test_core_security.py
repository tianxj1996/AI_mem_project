"""Cross-component security invariants against the real transactional service."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import json

import pytest

from engineering_harness.config import Settings
from engineering_harness.contracts import NODES
from engineering_harness.errors import HarnessError
from engineering_harness.service import Harness
from engineering_harness.tools.domain import HANDLERS
from engineering_harness.worker import Worker


@pytest.fixture
def system(tmp_path):
    harness = Harness(Settings(database_url=f"sqlite:///{tmp_path / 'security.db'}", data_dir=tmp_path / "objects", environment="pilot"))
    actor = harness.authenticate(harness.bootstrap("tenant-a", "administrator")["token"])
    project = harness.create_project(actor, {"name": "security project", "budget": "10.00"})
    yield harness, actor, project["id"]
    harness.db.close()


def member(harness, actor, pid, *, roles=None, clearance="RESTRICTED"):
    user = harness.create_user(actor, {"name": "reviewer"})
    harness.grant_member(actor, pid, {"user_id": user["id"], "roles": roles or ["project_manager"], "clearance": clearance})
    return harness.authenticate(user["token"])


def upload(harness, actor, pid, text, classification="INTERNAL"):
    return harness.upload_artifact(actor, pid, "source.txt", text.encode(), "text/plain", classification=classification)


def binding(harness, asset, role):
    return {"role": role, "artifact": harness.ref(asset)}


def prepared_requirements(harness, actor, pid, *, classification="INTERNAL"):
    source = upload(harness, actor, pid, "confirmed source specification", classification)
    baseline = harness.create_baseline(actor, pid, {"bindings": [binding(harness, source, "source")]})
    run = harness.create_run(actor, pid, {"stage": "requirements", "baseline_id": baseline["id"]}, "requirements-run-001")
    harness.submit_invocation(actor, pid, run["id"], {"tool": "documents.parse", "params": {"parser_profile": "utf8-structured-v1"}}, "parse-invoke-001")
    result = Worker(harness, handlers=HANDLERS).tick()
    assert result["accepted"]
    current = harness.get_run(actor, pid, run["id"])
    current = harness.attach_outputs(actor, pid, run["id"], {"expected_revision": current["revision"], "bindings": [binding(harness, source, "requirements")]})
    return source, baseline, current


def approve(harness, actor, pid, run):
    return harness.submit_review(actor, pid, run["id"], {"expected_revision": run["revision"], "decision": "APPROVE", "comment": "Reviewed exact input and output versions", "target_refs": [item["artifact"] for item in run["outputs"]]})


def publish_payload(harness, asset):
    return {"audience": "internal", "bindings": [binding(harness, asset, "requirements")]}


def test_cross_tenant_project_asset_run_and_binding_are_inaccessible(system):
    h, actor, pid = system
    source, baseline, run = prepared_requirements(h, actor, pid)
    stranger = h.authenticate(h.bootstrap("tenant-b", "other administrator")["token"])
    other_project = h.create_project(stranger, {"name": "other"})
    for operation in [lambda: h.get_project(stranger, pid), lambda: h.read_artifact(stranger, pid, source["id"]),
                      lambda: h.get_run(stranger, pid, run["id"]), lambda: h.list_events(stranger, pid),
                      lambda: h.create_baseline(stranger, other_project["id"], {"bindings": [binding(h, source, "source")]})]:
        with pytest.raises(HarnessError) as error:
            operation()
        assert error.value.status == 404


def test_restricted_source_is_hidden_in_context_and_cannot_bind_lower_clearance(system):
    h, actor, pid = system
    source, baseline, run = prepared_requirements(h, actor, pid, classification="RESTRICTED")
    viewer = member(h, actor, pid, roles=["viewer"], clearance="INTERNAL")
    with pytest.raises(HarnessError) as error:
        h.read_artifact(viewer, pid, source["id"])
    assert error.value.status == 403
    ctx = h.build_context(viewer, pid, run["id"])
    assert "source" in ctx["restricted_roles"] and "requirements" in ctx["restricted_roles"]
    assert source["id"] not in {item["artifact"]["artifact_id"] for item in ctx["inputs"]}


def test_derived_output_cannot_downgrade_restricted_source(system):
    h, actor, pid = system
    source, baseline, run = prepared_requirements(h, actor, pid, classification="RESTRICTED")
    viewer = member(h, actor, pid, roles=["viewer"], clearance="INTERNAL")
    derived = next(item for item in run["outputs"] if item["role"] == "extracted_document")
    assert h.get_artifact(actor, pid, derived["artifact"]["artifact_id"])["classification"] == "RESTRICTED"
    with pytest.raises(HarnessError) as error:
        h.read_artifact(viewer, pid, derived["artifact"]["artifact_id"])
    assert error.value.status == 403


def test_source_text_must_occur_in_referenced_document_and_cannot_self_verify(system):
    h, actor, pid = system
    source = upload(h, actor, pid, "The evidenced rate is 0.10.\nOther source text.")
    with pytest.raises(HarnessError) as error:
        h.ingest_knowledge(actor, pid, {"source_artifact_id": source["id"], "text": "The rate is 0.01."})
    assert error.value.code == "SOURCE_MISMATCH"
    record = h.ingest_knowledge(actor, pid, {"source_artifact_id": source["id"], "text": "The evidenced rate is 0.10.", "verification_status": "VERIFIED", "locator": "line:1"})
    assert record["verification_status"] == "PROVIDED"
    assert record["sha256"] == source["sha256"]


def test_knowledge_acl_filters_restricted_after_independent_verification(system):
    h, actor, pid = system
    public = upload(h, actor, pid, "public knowledge")
    secret = upload(h, actor, pid, "restricted knowledge", "RESTRICTED")
    one = h.ingest_knowledge(actor, pid, {"source_artifact_id": public["id"], "text": "public knowledge"})
    two = h.ingest_knowledge(actor, pid, {"source_artifact_id": secret["id"], "text": "restricted knowledge"})
    reviewer = member(h, actor, pid, roles=["finance_engineer"])
    for record in (one, two):
        h.review_knowledge(reviewer, pid, record["id"], {"expected_revision": record["revision"], "decision": "APPROVE", "comment": "Source and validity checked"})
    low = member(h, actor, pid, roles=["viewer"], clearance="INTERNAL")
    with h.db.transaction(False) as u:
        assert [record["id"] for record in h._knowledge(u, low, pid)] == [one["id"]]
    h.grant_member(actor, pid, {"user_id": reviewer.user_id, "roles": ["viewer"], "clearance": "RESTRICTED"})
    with h.db.transaction(False) as u:
        assert h._knowledge(u, low, pid) == []


def test_review_requires_fresh_revision_and_independent_reviewer(system):
    h, actor, pid = system
    source, baseline, run = prepared_requirements(h, actor, pid)
    with pytest.raises(HarnessError) as error:
        approve(h, actor, pid, run)
    assert error.value.code == "SEPARATION_OF_DUTIES"
    reviewer = member(h, actor, pid)
    with pytest.raises(HarnessError) as error:
        approve(h, reviewer, pid, {**run, "revision": run["revision"] - 1})
    assert error.value.code == "STALE_REVISION"


def test_stage_extension_keeps_review_current_but_source_revision_invalidates(system):
    h, actor, pid = system
    source, baseline, run = prepared_requirements(h, actor, pid)
    reviewer = member(h, actor, pid, roles=["project_manager", "publisher"])
    review = approve(h, reviewer, pid, run)
    additional = upload(h, actor, pid, "new downstream detail")
    extension = h.create_baseline(actor, pid, {"parent_baseline_id": baseline["id"], "change_kind": "STAGE_EXTENSION", "bindings": [binding(h, additional, "downstream_detail")]})
    result = h.promote_baseline(actor, pid, extension["id"], {"expected_revision": h.get_project(actor, pid)["revision"]})
    assert run["id"] not in result["invalidated_run_ids"]
    h.create_publication(reviewer, pid, publish_payload(h, source), "extension-publish-001")
    with h.db.transaction(False) as u:
        assert h._review_current(u, u.get(review["id"], "review"))
    revised_source = upload(h, actor, pid, "changed upstream specification")
    revision = h.create_baseline(actor, pid, {"parent_baseline_id": extension["id"], "change_kind": "REVISION", "bindings": [binding(h, revised_source, "source")]})
    result = h.promote_baseline(actor, pid, revision["id"], {"expected_revision": h.get_project(actor, pid)["revision"]})
    assert run["id"] in result["invalidated_run_ids"]
    with pytest.raises(HarnessError) as error:
        h.create_publication(reviewer, pid, publish_payload(h, source), "revision-publish-001")
    assert error.value.code == "CURRENT_APPROVAL_REQUIRED"


@pytest.mark.parametrize("revocation", ["role", "user", "clearance"])
def test_reviewer_revocation_invalidates_existing_approval(system, revocation):
    h, actor, pid = system
    source, baseline, run = prepared_requirements(h, actor, pid, classification="RESTRICTED")
    reviewer = member(h, actor, pid, roles=["project_manager"])
    publisher = member(h, actor, pid, roles=["publisher"])
    approve(h, reviewer, pid, run)
    if revocation == "user":
        h.create_user(actor, {"user_id": reviewer.user_id, "enabled": False})
    else:
        h.grant_member(actor, pid, {"user_id": reviewer.user_id, "roles": ["viewer"] if revocation == "role" else ["project_manager"], "clearance": "INTERNAL" if revocation == "clearance" else "RESTRICTED"})
    with pytest.raises(HarnessError) as error:
        h.create_publication(publisher, pid, publish_payload(h, source), "revoked-publish-001")
    assert error.value.code == "CURRENT_APPROVAL_REQUIRED"


def test_budget_reservation_is_atomic_under_concurrent_runs(system):
    h, actor, pid = system
    # Paid-send approval is a separate independent review, bound to exact params/inputs/cap.
    reviewer = member(h, actor, pid, roles=["media_reviewer"])
    roles = set(NODES["visualization"]["required_input_roles"]) | {"shot_plan", "reference_media"}
    bindings = [binding(h, upload(h, actor, pid, json.dumps({"role": role})), role) for role in sorted(roles)]
    baseline = h.create_baseline(actor, pid, {"bindings": bindings})
    params = {"shot_id": "shot-1", "capability_profile": "test-profile", "task_type": "reference"}
    runs = [h.create_run(actor, pid, {"stage": "visualization", "baseline_id": baseline["id"]}, f"budget-run-{i:03}") for i in range(2)]
    for run in runs:
        h.approve_tool_input(reviewer, pid, run["id"], {"expected_revision": run["revision"], "tool": "video.create", "params": params, "max_cost": "7.00", "decision": "APPROVE", "comment": "Approve bounded synthetic provider request"})
    barrier = Barrier(2)
    def enqueue(index):
        barrier.wait()
        try:
            h.submit_invocation(actor, pid, runs[index]["id"], {"tool": "video.create", "params": params, "max_cost": "7.00"}, f"budget-invoke-{index:03}")
            return "QUEUED"
        except HarnessError as exc:
            return exc.code
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(enqueue, [0, 1]))
    assert sorted(outcomes) == ["BUDGET_EXCEEDED", "QUEUED"]
    project = h.get_project(actor, pid)
    assert project["reserved"] == "7.00" and project["spent"] == "0.00"
    assert project["reserved_cents"] + project["spent_cents"] <= project["budget_cents"]


def test_attaching_same_incomplete_tool_output_cannot_bypass_domain_gate(system):
    h, actor, pid = system
    reviewer = member(h, actor, pid, roles=["process_engineer"])
    raw = h.upload_artifact(actor, pid, "survey.json", b"{}", "application/json")
    baseline = h.create_baseline(actor, pid, {"bindings": [binding(h, raw, role) for role in ("requirements", "survey_sources", "survey")]})
    run = h.create_run(actor, pid, {"stage": "survey", "baseline_id": baseline["id"]}, "incomplete-survey-run")
    h.submit_invocation(actor, pid, run["id"], {"tool": "survey.validate", "params": {"validation_profile": "structural-measurements-v1"}}, "incomplete-survey-invoke")
    Worker(h, handlers=HANDLERS).tick()
    current = h.get_run(actor, pid, run["id"])
    assert current["state"] == "WAITING_INPUT"
    assert current["invocations"][0]["result"]["missing_fields"]
    report = next(output for output in current["outputs"] if output["role"] == "survey_report")
    try:
        rebound = h.attach_outputs(actor, pid, run["id"], {"expected_revision": current["revision"], "bindings": [binding(h, raw, "survey_dataset"), report]})
        approve(h, reviewer, pid, rebound)
    except HarnessError:
        pass
    else:
        pytest.fail("Rebinding the same incomplete tool evidence must not convert it into an approvable result")


def test_paid_claim_rechecks_revoked_approver_and_releases_reservation(system):
    h, actor, pid = system
    reviewer = member(h, actor, pid, roles=["media_reviewer"])
    roles = set(NODES["visualization"]["required_input_roles"]) | {"shot_plan", "reference_media"}
    baseline = h.create_baseline(actor, pid, {"bindings": [binding(h, upload(h, actor, pid, json.dumps({"role": role})), role) for role in sorted(roles)]})
    params = {"shot_id": "shot-1", "capability_profile": "test-profile", "task_type": "reference"}
    run = h.create_run(actor, pid, {"stage": "visualization", "baseline_id": baseline["id"]}, "paid-revoke-run-001")
    h.approve_tool_input(reviewer, pid, run["id"], {"expected_revision": run["revision"], "tool": "video.create", "params": params, "max_cost": "7.00", "decision": "APPROVE", "comment": "Approve bounded request"})
    inv = h.submit_invocation(actor, pid, run["id"], {"tool": "video.create", "params": params, "max_cost": "7.00"}, "paid-revoke-invoke-001")
    h.grant_member(actor, pid, {"user_id": reviewer.user_id, "roles": ["viewer"], "clearance": "RESTRICTED"})
    assert Worker(h, handlers={}).claim() is None
    assert h.get_invocation(actor, pid, inv["id"])["state"] == "FAILED"
    assert h.get_project(actor, pid)["reserved"] == "0.00"


def test_external_publication_review_must_cover_exact_published_assets(system):
    h, actor, pid = system
    source, initial, requirements_run = prepared_requirements(h, actor, pid, classification="RESTRICTED")
    reviewer = member(h, actor, pid, roles=["project_manager", "publisher"])
    approve(h, reviewer, pid, requirements_run)
    stage_inputs = [binding(h, upload(h, actor, pid, f"publication input {role}"), role) for role in NODES["publication"]["required_input_roles"]]
    extended = h.create_baseline(actor, pid, {"parent_baseline_id": initial["id"], "change_kind": "STAGE_EXTENSION", "bindings": stage_inputs})
    h.promote_baseline(actor, pid, extended["id"], {"expected_revision": h.get_project(actor, pid)["revision"]})
    publication_run = h.create_run(actor, pid, {"stage": "publication", "baseline_id": extended["id"]}, "publication-exact-run")
    output_assets = {role: upload(h, actor, pid, f"approved publication {role}") for role in NODES["publication"]["output_roles"]}
    publication_run = h.attach_outputs(actor, pid, publication_run["id"], {"expected_revision": publication_run["revision"], "bindings": [binding(h, asset, role) for role, asset in output_assets.items()]})
    approve(h, reviewer, pid, publication_run)
    allowed = h.create_publication(reviewer, pid, {"audience": "customer", "bindings": [binding(h, output_assets["report"], "report")]}, "publication-exact-valid")
    assert allowed["audience"] == "customer"
    with pytest.raises(HarnessError) as error:
        h.create_publication(reviewer, pid, {"audience": "customer", "bindings": [binding(h, source, "requirements")]}, "publication-exact-invalid")
    assert error.value.status == 409
