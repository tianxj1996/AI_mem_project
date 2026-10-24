"""Worker recovery invariants using real persistence and fake offline adapters.

No real network, API credentials, simulator or external charges are involved.
"""
from __future__ import annotations

import json
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from engineering_harness.config import Settings
from engineering_harness.errors import HarnessError, ToolError
from engineering_harness.protocol import ProducedArtifact, ToolOutput
from engineering_harness.service import Harness
from engineering_harness.storage import inbox, outbox
from engineering_harness.worker import Worker, consume_outbox


@pytest.fixture
def system(tmp_path):
    settings = Settings(database_url=f"sqlite:///{tmp_path / 'harness.db'}", data_dir=tmp_path / "data", environment="demo")
    h = Harness(settings)
    boot = h.bootstrap()
    actor = h.authenticate(boot["token"])
    p = h.create_project(actor, {"name": "recovery test", "budget": "100.00"})
    yield SimpleNamespace(h=h, actor=actor, pid=p["id"], token=boot["token"], settings=settings)
    h.db.close()


def make_run(s, paid=False, project_id=None):
    pid = project_id or s.pid
    sources = {"source": {"text": "requirements"}}
    stage = "requirements"
    if paid:
        stage = "visualization"
        sources = {"engineering_review": {"status": "demo_fixture"}, "simulation_video": {"recording": "fixture_only"},
                   "shot_plan": {"shots": [{"shot_id": "s1", "prompt": "示例码垛", "review_status": "APPROVED",
                       "duration": 6, "ratio": "16:9", "resolution": "720p"}]},
                   "reference_media": {"items": [{"shot_id": "s1", "type": "video_url", "role": "reference_video",
                       "url": "https://media.example.com/simulation.mp4", "duration_s": 6}]}}
    bindings = []
    for role, data in sources.items():
        a = s.h.upload_artifact(s.actor, pid, role + ".json", json.dumps(data).encode(), "application/json")
        bindings.append({"role": role, "artifact": s.h.ref(a)})
    baseline = s.h.create_baseline(s.actor, pid, {"bindings": bindings})
    run = s.h.create_run(s.actor, pid, {"stage": stage, "baseline_id": baseline["id"]}, "create-run-" + uuid4().hex)
    return run


def local_payload():
    return {"tool": "documents.parse", "params": {"parser_profile": "text.v1"}}


def paid_payload(s, run, project_id=None):
    """Use the authoritative exact-input approval path before a paid request."""
    pid = project_id or s.pid
    request = {"tool": "video.create", "params": {"shot_id": "s1", "capability_profile": "seedance-2.5.v1", "task_type": "reference"},
               "max_cost": "10.00"}
    current = s.h.get_run(s.actor, pid, run["id"])
    approval = s.h.approve_tool_input(s.actor, pid, run["id"], {**request,
        "expected_revision": current["revision"], "decision": "APPROVE", "comment": "Review exact fixture prompt, media references and spend cap"})
    return {**request, "approval_id": approval["id"]}


def local_result():
    return ToolOutput(outputs=[ProducedArtifact("extracted_document", {"text": "parsed fixture"})])


def accepted_result():
    return ToolOutput(status="ACCEPTED", outputs=[ProducedArtifact("provider_receipt", {"provider_job_id": "cgt-123"})],
        external_job={"provider": "volcengine_ark", "job_id": "cgt-123", "provider_status": "queued"},
        actual_cost=None, metadata={"provider_account_ref": "default"})


def unknown_result():
    return ToolOutput(status="UNKNOWN", actual_cost=None,
        error=ToolError("PROVIDER_OUTCOME_UNKNOWN", "Accepted then lost response", category="OUTCOME_UNKNOWN").as_dict())


def project(s, pid=None):
    with s.h.db.transaction(False) as u:
        return u.get(pid or s.pid, "project")


def record(s, kind, ident):
    with s.h.db.transaction(False) as u:
        return u.get(ident, kind)


def test_idempotent_submit_does_not_execute_twice(system):
    s = system; run = make_run(s); calls = []
    payload = local_payload()
    first = s.h.submit_invocation(s.actor, s.pid, run["id"], payload, "duplicate-key-001")
    duplicate = s.h.submit_invocation(s.actor, s.pid, run["id"], payload, "duplicate-key-001")
    assert duplicate["id"] == first["id"]
    worker = Worker(s.h, {"documents.parse": lambda ctx: calls.append(ctx.invocation_id) or local_result()})
    assert worker.tick()["accepted"] is True
    assert worker.tick() is None
    again = s.h.submit_invocation(s.actor, s.pid, run["id"], payload, "duplicate-key-001")
    assert again["id"] == first["id"] and calls == [first["id"]]
    with pytest.raises(HarnessError) as exc:
        s.h.submit_invocation(s.actor, s.pid, run["id"], {"tool": "documents.parse", "params": {"parser_profile": "changed"}}, "duplicate-key-001")
    assert exc.value.code == "IDEMPOTENCY_CONFLICT"


def test_paid_lost_response_submits_once_and_keeps_budget_reserved(system):
    s = system; run = make_run(s, paid=True); sends = []
    payload = paid_payload(s, run)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], payload, "paid-lost-response")
    duplicate = s.h.submit_invocation(s.actor, s.pid, run["id"], payload, "paid-lost-response")
    assert duplicate["id"] == inv["id"] and project(s)["reserved_cents"] == 1000
    worker = Worker(s.h, {"video.create": lambda ctx: sends.append(ctx.invocation_id) or unknown_result()})
    result = worker.tick()
    assert result["result"]["status"] == "UNKNOWN"
    for _ in range(3): assert worker.tick() is None
    assert sends == [inv["id"]]
    saved = record(s, "invocation", inv["id"])
    assert saved["state"] == "UNKNOWN" and saved["send_state"] == "UNKNOWN" and saved["attempt"] == 1
    assert saved["settled"] is False and project(s)["reserved_cents"] == 1000 and project(s)["spent_cents"] == 0
    assert s.h.get_run(s.actor, s.pid, run["id"])["state"] == "RECONCILING"
    with pytest.raises(HarnessError) as exc:
        s.h.submit_invocation(s.actor, s.pid, run["id"], payload, "another-paid-key")
    assert exc.value.code == "INVOCATION_IN_PROGRESS"


def test_expired_paid_lease_never_resends_and_rejects_old_receipt(system):
    s = system; run = make_run(s, paid=True); sends = []
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], paid_payload(s, run), "paid-lease-expiry")
    old = Worker(s.h, {"video.create": lambda ctx: sends.append(ctx.invocation_id) or accepted_result()}, worker_id="old")
    claimed = old.claim()
    assert claimed["send_state"] == "SUBMITTING"
    replacement = Worker(s.h, old.handlers, worker_id="replacement")
    assert replacement.recover_expired(at=claimed["lease_until"] + 1) == 1
    assert replacement.claim() is None
    assert sends == []  # Persisted send intent alone must already prohibit resubmit.
    saved = record(s, "invocation", inv["id"])
    assert saved["state"] == "UNKNOWN" and saved["fence"] > claimed["fence"]
    assert project(s)["reserved_cents"] == 1000
    late = old.complete(inv["id"], claimed["fence"], accepted_result())
    assert late == {"accepted": False, "reason": "LEASE_LOST"}
    with s.h.db.transaction(False) as u:
        assert not u.find("external_job", s.actor.tenant_id, s.pid)


def test_cancelled_run_discards_old_worker_outputs(system):
    s = system; run = make_run(s)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], local_payload(), "cancel-local-job")
    worker = Worker(s.h, {"documents.parse": lambda ctx: local_result()}, worker_id="original")
    claimed = worker.claim()
    live_run = s.h.get_run(s.actor, s.pid, run["id"])
    cancelled = s.h.cancel_run(s.actor, s.pid, run["id"], {"expected_revision": live_run["revision"]})
    assert cancelled["state"] == "CANCELLED"
    assert worker.complete(inv["id"], claimed["fence"], local_result())["accepted"] is False
    assert s.h.get_run(s.actor, s.pid, run["id"])["outputs"] == []
    with s.h.db.transaction(False) as u:
        assert not [a for a in u.find("artifact", s.actor.tenant_id, s.pid) if a["metadata"].get("origin") == "TOOL"]
    with pytest.raises(ToolError) as exc:
        worker.heartbeat(inv["id"], claimed["fence"])
    assert exc.value.code == "LEASE_LOST"


def test_queued_invocation_survives_service_and_worker_restart(system):
    s = system; run = make_run(s); calls = []
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], local_payload(), "survive-restart-key")
    s.h.db.close()
    s.h = Harness(s.settings)
    s.actor = s.h.authenticate(s.token)
    worker = Worker(s.h, {"documents.parse": lambda ctx: calls.append(ctx.invocation_id) or local_result()}, worker_id="after-restart")
    assert worker.tick()["result"]["status"] == "SUCCEEDED"
    assert calls == [inv["id"]] and record(s, "invocation", inv["id"])["attempt"] == 1
    assert Worker(s.h, worker.handlers, worker_id="third-worker").tick() is None


def test_safe_local_lease_recovery_fences_out_previous_worker(system):
    s = system; run = make_run(s)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], local_payload(), "safe-local-retry")
    old = Worker(s.h, {"documents.parse": lambda ctx: local_result()}, worker_id="old-local")
    claimed = old.claim()
    new = Worker(s.h, old.handlers, worker_id="new-local")
    assert new.recover_expired(at=claimed["lease_until"] + 1) == 1
    saved = record(s, "invocation", inv["id"])
    assert saved["state"] == "RETRY_WAIT"
    assert old.complete(inv["id"], claimed["fence"], local_result())["accepted"] is False
    # Advance the durable retry schedule without sleeping in tests.
    with s.h.db.transaction() as u:
        retry = u.get(inv["id"], "invocation"); retry["retry_at"] = 0; u.save(retry)
    assert new.tick()["result"]["status"] == "SUCCEEDED"
    assert record(s, "invocation", inv["id"])["attempt"] == 2


def test_provider_job_cannot_be_polled_from_another_project(system):
    s = system; run = make_run(s, paid=True)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], paid_payload(s, run), "scope-create-video")
    assert Worker(s.h, {"video.create": lambda ctx: accepted_result()}).tick()["result"]["status"] == "ACCEPTED"
    job_id = record(s, "invocation", inv["id"])["external_job_id"]
    other = s.h.create_project(s.actor, {"name": "other project", "budget": "100.00"})
    other_run = make_run(s, paid=True, project_id=other["id"])
    poll = {"tool": "video.get", "params": {"provider_job_id": "cgt-123", "provider_account_ref": "default"}, "external_job_ref": job_id}
    with pytest.raises(HarnessError) as exc:
        s.h.submit_invocation(s.actor, other["id"], other_run["id"], poll, "cross-project-poll")
    assert exc.value.code == "NOT_FOUND"
    assert record(s, "external_job", job_id)["project_id"] == s.pid


def test_provider_success_poll_resolves_original_without_inventing_zero_cost(system):
    s = system; run = make_run(s, paid=True)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], paid_payload(s, run), "create-for-polling")
    Worker(s.h, {"video.create": lambda ctx: accepted_result()}).tick()
    job_id = record(s, "invocation", inv["id"])["external_job_id"]
    poll = {"tool": "video.get", "params": {"provider_job_id": "cgt-123", "provider_account_ref": "default"}, "external_job_ref": job_id}
    s.h.submit_invocation(s.actor, s.pid, run["id"], poll, "successful-provider-poll")
    result = ToolOutput(outputs=[ProducedArtifact("provider_receipt", {"provider_status": "succeeded", "media_archived": False})],
        external_job={"provider": "volcengine_ark", "job_id": "cgt-123", "provider_status": "succeeded"}, actual_cost=None)
    assert Worker(s.h, {"video.get": lambda ctx: result}).tick()["result"]["status"] == "SUCCEEDED"
    original = record(s, "invocation", inv["id"])
    assert original["state"] == "SUCCEEDED" and original["send_state"] == "RESOLVED"
    assert original["billing_pending"] is True and original["settled"] is False
    assert project(s)["reserved_cents"] == 1000 and project(s)["spent_cents"] == 0


def test_outbox_inbox_deduplicates_and_rolls_back_failed_projection(system):
    s = system; seen = []
    def project_event(u, event):
        seen.append(event["event_id"])
        u.add("projection", event["tenant_id"], event["project_id"], {"source_event_id": event["event_id"]})
    first = consume_outbox(s.h, "projection-test", project_event)
    assert first > 0 and len(seen) == first
    assert consume_outbox(s.h, "projection-test", project_event) == 0
    assert len(seen) == first
    with s.h.db.transaction(False) as u:
        assert len(u.find("projection")) == first
        deliveries = u.c.execute(select(outbox)).mappings().all()
        assert all(row["attempts"] == 1 and row["delivered_at"] for row in deliveries)
    def crash_after_write(u, event):
        u.add("failed_projection", event["tenant_id"], event["project_id"], {"source_event_id": event["event_id"]})
        raise RuntimeError("projection crashed before commit")
    with pytest.raises(RuntimeError): consume_outbox(s.h, "crashing-projection", crash_after_write)
    with s.h.db.transaction(False) as u:
        assert not u.find("failed_projection")
        assert not u.c.execute(select(inbox).where(inbox.c.consumer == "crashing-projection")).first()
    assert consume_outbox(s.h, "crashing-projection", lambda u, event: None) == first


def reconciliation_payload(s, invocation_id, outcome, **extra):
    evidence = s.h.upload_artifact(s.actor, s.pid, "provider-reconciliation.json",
        json.dumps({"fixture": True, "outcome": outcome, "provider_job_id": extra.get("provider_job_id")}).encode(),
        "application/json", classification="CONFIDENTIAL")
    return {"expected_revision": record(s, "invocation", invocation_id)["revision"], "outcome": outcome,
            "evidence_ref": s.h.ref(evidence), "comment": "Operator checked explicit provider receipt; no creation was resent", **extra}


def test_unknown_create_reconciles_to_existing_job_then_polls(system):
    s = system; run = make_run(s, paid=True); sends = []
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], paid_payload(s, run), "unknown-find-job")
    Worker(s.h, {"video.create": lambda ctx: sends.append(ctx.invocation_id) or unknown_result()}).tick()
    resolved = s.h.reconcile_invocation(s.actor, s.pid, inv["id"], reconciliation_payload(s, inv["id"], "ACCEPTED",
        provider_job_id="cgt-recovered", provider_account_ref="default"))
    assert resolved["run_state"] == "WAITING_EXTERNAL"
    assert resolved["invocation"]["send_state"] == "ACCEPTED"
    job_ref = resolved["invocation"]["external_job_id"]
    poll = {"tool": "video.get", "params": {"provider_job_id": "cgt-recovered", "provider_account_ref": "default"}, "external_job_ref": job_ref}
    s.h.submit_invocation(s.actor, s.pid, run["id"], poll, "poll-recovered-job")
    def query(ctx):
        assert ctx.params["provider_job_id"] == "cgt-recovered"
        return ToolOutput(outputs=[ProducedArtifact("provider_receipt", {"status": "succeeded", "media_archived": False})],
            external_job={"provider": "volcengine_ark", "job_id": "cgt-recovered", "provider_status": "succeeded"}, actual_cost=None)
    result = Worker(s.h, {"video.get": query}).tick()
    assert result["result"]["status"] == "SUCCEEDED" and sends == [inv["id"]]
    original = record(s, "invocation", inv["id"])
    assert original["state"] == "SUCCEEDED" and original["billing_pending"] is True
    assert project(s)["reserved_cents"] == 1000
    with s.h.db.transaction(False) as u:
        assert len(u.find("external_job", s.actor.tenant_id, s.pid)) == 1
        assert len(u.find("reconciliation", s.actor.tenant_id, s.pid)) == 1


def test_terminal_reconciliation_settles_once_and_rejects_conflicting_cost(system):
    s = system; run = make_run(s, paid=True)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], paid_payload(s, run), "terminal-cost-settle")
    Worker(s.h, {"video.create": lambda ctx: unknown_result()}).tick()
    first = s.h.reconcile_invocation(s.actor, s.pid, inv["id"], reconciliation_payload(s, inv["id"], "SUCCEEDED",
        provider_job_id="cgt-final", provider_account_ref="default", actual_cost="3.75"))
    assert first["invocation"]["settled"] is True and first["invocation"]["billing_pending"] is False
    assert project(s)["reserved_cents"] == 0 and project(s)["spent_cents"] == 375
    # Re-recording the same conclusion can add an audit record, not another charge.
    s.h.reconcile_invocation(s.actor, s.pid, inv["id"], reconciliation_payload(s, inv["id"], "SUCCEEDED", actual_cost="3.75"))
    assert project(s)["spent_cents"] == 375
    with s.h.db.transaction(False) as u:
        entries = [e for e in u.find("budget_entry", s.actor.tenant_id, s.pid) if e["invocation_id"] == inv["id"]]
        assert len(entries) == 1 and entries[0]["actual_cents"] == 375
    with pytest.raises(HarnessError) as exc:
        s.h.reconcile_invocation(s.actor, s.pid, inv["id"], reconciliation_payload(s, inv["id"], "SUCCEEDED", actual_cost="4.00"))
    assert exc.value.code == "SETTLEMENT_CONFLICT"
    with pytest.raises(HarnessError) as exc:
        s.h.reconcile_invocation(s.actor, s.pid, inv["id"], reconciliation_payload(s, inv["id"], "FAILED", actual_cost="3.75"))
    assert exc.value.code == "TERMINAL_OUTCOME_CONFLICT"


def test_cancel_requested_paid_job_can_be_resolved_with_audit_evidence(system):
    s = system; run = make_run(s, paid=True)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], paid_payload(s, run), "cancel-reconcile-paid")
    worker = Worker(s.h, {"video.create": lambda ctx: accepted_result()})
    claim = worker.claim()
    current = s.h.get_run(s.actor, s.pid, run["id"])
    cancelled = s.h.cancel_run(s.actor, s.pid, run["id"], {"expected_revision": current["revision"]})
    assert cancelled["state"] == "CANCEL_REQUESTED" and project(s)["reserved_cents"] == 1000
    accepted = s.h.reconcile_invocation(s.actor, s.pid, inv["id"], reconciliation_payload(s, inv["id"], "ACCEPTED",
        provider_job_id="cgt-cancelled", provider_account_ref="default"))
    assert accepted["run_state"] == "CANCEL_REQUESTED"
    final = s.h.reconcile_invocation(s.actor, s.pid, inv["id"], reconciliation_payload(s, inv["id"], "FAILED", actual_cost="0.00"))
    assert final["run_state"] == "CANCELLED" and project(s)["reserved_cents"] == 0
    assert worker.complete(inv["id"], claim["fence"], accepted_result())["accepted"] is False
    with s.h.db.transaction(False) as u:
        audit = [r for r in u.find("reconciliation", s.actor.tenant_id, s.pid) if r["invocation_id"] == inv["id"]]
        assert len(audit) == 2 and all(r["evidence_ref"]["sha256"] and r["resolved_by"] == s.actor.user_id for r in audit)
    events = s.h.list_events(s.actor, s.pid)["items"]
    assert len([e for e in events if e["event_type"] == "invocation.reconciled"]) == 2


def test_queued_paid_job_rechecks_independent_reviewer_authority(system):
    s = system; s.settings.environment = "pilot"
    run = make_run(s, paid=True)
    user = s.h.create_user(s.actor, {"name": "media reviewer"})
    reviewer = s.h.authenticate(user["token"])
    s.h.grant_member(s.actor, s.pid, {"user_id": user["id"], "roles": ["media_reviewer"], "clearance": "CONFIDENTIAL"})
    payload = {"tool": "video.create", "params": {"shot_id": "s1", "capability_profile": "seedance-2.5.v1", "task_type": "reference"}, "max_cost": "10.00"}
    approval = s.h.approve_tool_input(reviewer, s.pid, run["id"], {**payload, "decision": "APPROVE", "comment": "Reviewed by separate operator",
        "expected_revision": s.h.get_run(s.actor, s.pid, run["id"])["revision"]})
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], {**payload, "approval_id": approval["id"]}, "revoke-queued-approval")
    s.h.grant_member(s.actor, s.pid, {"user_id": user["id"], "roles": ["viewer"], "clearance": "CONFIDENTIAL"})
    sends = []
    assert Worker(s.h, {"video.create": lambda ctx: sends.append(ctx.invocation_id) or accepted_result()}).tick() is None
    assert sends == [] and record(s, "invocation", inv["id"])["state"] == "FAILED"
    assert project(s)["reserved_cents"] == 0 and project(s)["spent_cents"] == 0


def test_later_rejection_invalidates_queued_paid_request_approval(system):
    s = system; run = make_run(s, paid=True)
    payload = paid_payload(s, run)
    inv = s.h.submit_invocation(s.actor, s.pid, run["id"], payload, "reject-queued-paid")
    current = s.h.get_run(s.actor, s.pid, run["id"])
    s.h.approve_tool_input(s.actor, s.pid, run["id"], {**payload, "expected_revision": current["revision"],
        "decision": "REJECT", "comment": "Withdraw approval before external creation"})
    sends = []
    assert Worker(s.h, {"video.create": lambda ctx: sends.append(ctx.invocation_id) or accepted_result()}).tick() is None
    assert sends == [] and record(s, "invocation", inv["id"])["state"] == "FAILED"
    assert project(s)["reserved_cents"] == 0
