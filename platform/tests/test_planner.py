import json
import pytest
from engineering_harness.config import Settings
from engineering_harness.errors import HarnessError
from engineering_harness.service import Harness
from engineering_harness.planner import Planner
from engineering_harness.worker import Worker


@pytest.fixture
def case(tmp_path):
    h = Harness(Settings(database_url=f"sqlite:///{tmp_path}/db", data_dir=tmp_path))
    actor = h.authenticate(h.bootstrap()["token"])
    pid = h.create_project(actor, {"name": "planner"})["id"]
    a = h.upload_artifact(actor, pid, "source.txt", b"palletizing requirements", "text/plain")
    b = h.create_baseline(actor, pid, {"bindings": [{"role": "source", "artifact": h.ref(a)}]})
    run = h.create_run(actor, pid, {"stage": "requirements", "baseline_id": b["id"]}, "run-test-001")
    return h, actor, pid, run["id"], Planner(h)


def response(steps=None, decision="CALL_TOOLS"):
    return {"decision": decision, "reason": "Parse source before human requirement review",
            "steps": steps if steps is not None else [{"tool": "documents.parse", "params": {"parser_profile": "text.v1"}}],
            "missing_fields": []}


def propose(case, value, key="proposal-0001"):
    h, a, p, r, planner = case
    return planner.record(a, p, r, {"context_hash": planner.context(a, p, r)["context_hash"], "response": value}, key)


def test_valid_proposal_still_uses_gateway_and_manual_review(case):
    h, a, p, r, planner = case
    proposal = propose(case, response())
    assert proposal["state"] == "VALIDATED"
    assert not h.get_run(a, p, r)["invocations"]
    planner.apply(a, p, r, proposal["id"], {"expected_revision": h.get_run(a, p, r)["revision"]})
    result = Worker(h).tick()
    assert result["result"]["status"] == "SUCCEEDED"
    assert h.get_run(a, p, r)["state"] == "WAITING_INPUT"  # parse does not authoritatively approve requirements


def test_injected_shell_or_unregistered_tool_rejected(case):
    proposal = propose(case, response([{"tool": "shell.exec", "params": {"cmd": "rm -rf /"}}]))
    assert proposal["state"] == "REJECTED"
    h, a, p, r, _ = case
    assert h.get_run(a, p, r)["tool_decisions"] == 0


def test_bad_format_has_initial_attempt_plus_two_repairs(case):
    for i in range(3):
        assert propose(case, "not json", f"proposal-{i:04}")["state"] == "REJECTED"
    with pytest.raises(HarnessError, match="两次格式修复"):
        propose(case, response(), "proposal-0004")


def test_stale_context_and_model_ready_cannot_skip_missing_outputs(case):
    h, a, p, r, planner = case
    old_context = planner.context(a, p, r)["context_hash"]
    proposal = propose(case, response([], "READY_FOR_REVIEW"))
    with pytest.raises(HarnessError) as error:
        planner.apply(a, p, r, proposal["id"], {"expected_revision": h.get_run(a, p, r)["revision"]})
    assert error.value.code == "OUTPUTS_INCOMPLETE"
    run = h.get_run(a, p, r)
    h.cancel_run(a, p, r, {"expected_revision": run["revision"]})
    with pytest.raises(HarnessError) as error:
        planner.record(a, p, r, {"context_hash": old_context, "response": response()}, "stale-proposal")
    assert error.value.code == "STALE_MODEL_CONTEXT"


def test_rejected_proposal_idempotency_does_not_consume_another_repair(case):
    h, a, p, r, planner = case
    payload = {"context_hash": planner.context(a, p, r)["context_hash"], "response": "invalid json"}
    first = planner.record(a, p, r, payload, "repair-idem-001")
    second = planner.record(a, p, r, payload, "repair-idem-001")
    assert first["id"] == second["id"]
    assert h.get_run(a, p, r)["format_repairs"] == 1


def test_replanning_cannot_exceed_two_replacements(case):
    h, a, p, r, planner = case
    for i in range(4):
        proposal = propose(case, response(), f"replan-{i:04}")
        apply = lambda: planner.apply(a, p, r, proposal["id"], {"expected_revision": h.get_run(a, p, r)["revision"]})
        if i < 3:
            apply()
        else:
            with pytest.raises(HarnessError) as error:
                apply()
            assert error.value.code == "REPLAN_LIMIT"


def test_retrieval_freezes_knowledge_snapshot_and_rechecks_revocation(case):
    h, a, p, r, _ = case
    def knowledge(text):
        asset = h.upload_artifact(a, p, "kb.txt", text.encode(), "text/plain")
        k = h.ingest_knowledge(a, p, {"source_artifact_id": asset["id"], "text": text,
            "effective_from": "2026-01-01", "effective_to": "2026-12-31"})
        return h.review_knowledge(a, p, k["id"], {"expected_revision": k["revision"], "decision": "APPROVE", "comment": "demo source"})
    first = knowledge("palletizing original knowledge")
    payload = {"tool": "knowledge.retrieve", "params": {"query": "palletizing", "as_of": "2026-10-24T00:00:00Z", "max_items": 10}}
    invocation = h.submit_invocation(a, p, r, payload, "knowledge-invocation-1")
    knowledge("palletizing later knowledge")
    result = Worker(h).tick()["result"]
    asset_ref = result["output_refs"][0]["artifact"]
    bundle = json.loads(h.read_artifact(a, p, asset_ref["artifact_id"])[1])
    assert len(bundle["evidence"]) == 1
    assert bundle["evidence"][0]["text"] == "palletizing original knowledge"
    second = h.submit_invocation(a, p, r, payload, "knowledge-invocation-2")
    h.review_knowledge(a, p, first["id"], {"expected_revision": first["revision"], "decision": "REJECT", "comment": "withdrawn"})
    assert Worker(h).claim() is None
    assert h.get_invocation(a, p, second["id"])["state"] == "FAILED"


def test_demo_source_remains_demo_after_pilot_derivation(case):
    h, a, p, r, _ = case
    h.settings.environment = "pilot"
    h.submit_invocation(a, p, r, {"tool": "documents.parse", "params": {"parser_profile": "text.v1"}}, "demo-provenance-invoke")
    output = Worker(h).tick()["result"]["output_refs"][0]["artifact"]
    assert h.get_artifact(a, p, output["artifact_id"])["metadata"]["demo_only"] is True
