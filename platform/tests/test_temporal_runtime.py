"""Offline Temporal SDK activity and sandbox checks. No server is downloaded."""
import asyncio

import pytest

pytest.importorskip("temporalio")
from temporalio import workflow
from temporalio.exceptions import ApplicationError
from temporalio.testing import ActivityEnvironment
from temporalio.worker.workflow_sandbox import SandboxedWorkflowRunner

from engineering_harness.config import Settings
from engineering_harness.errors import HarnessError
from engineering_harness.protocol import ProducedArtifact, ToolOutput
from engineering_harness.service import Harness
from engineering_harness.temporal_runtime import (
    EngineeringHarnessWorkflow, HarnessActivities, HarnessWorkflowInput, _scope_from_store,
    signal_workflow, start_workflow,
)
from engineering_harness.worker import Worker


@pytest.fixture
def scopes(tmp_path):
    settings = Settings(database_url=f"sqlite:///{tmp_path / 'temporal.db'}", data_dir=tmp_path / "data")
    h = Harness(settings)
    pairs = []
    for number in range(2):
        boot = h.bootstrap(tenant_name=f"tenant-{number}")
        actor = h.authenticate(boot["token"])
        project = h.create_project(actor, {"name": f"project-{number}"})
        asset = h.upload_artifact(actor, project["id"], "source.txt", b"source fixture", "text/plain")
        base = h.create_baseline(actor, project["id"], {"bindings": [{"role": "source", "artifact": h.ref(asset)}]})
        wf = h.create_workflow(actor, project["id"], {"baseline_id": base["id"], "stage_plans": {
            "T01": [{"tool": "documents.parse", "params": {"parser_profile": "text.v1"}}]}}, f"workflow-start-{number}")
        pairs.append((actor, wf, HarnessWorkflowInput(actor.tenant_id, project["id"], wf["id"])))
    yield h, settings, pairs
    h.db.close()


def result():
    return ToolOutput(outputs=[ProducedArtifact("extracted_document", {"text": "parsed"})])


def test_real_temporal_activity_runs_only_its_scope_and_heartbeats(scopes):
    h, settings, pairs = scopes
    scope = pairs[0][2]
    calls, beats = [], []
    activities = HarnessActivities(settings, {"documents.parse": lambda ctx: calls.append((ctx.tenant_id, ctx.project_id, ctx.run_id)) or result()})
    env = ActivityEnvironment()
    env.on_heartbeat = lambda *details: beats.append(details)
    async def execute(): return await env.run(activities.tick, scope)
    output = asyncio.run(execute())
    assert output["worked"] is True and output["terminal"] is False
    assert calls == [(scope.tenant_id, scope.project_id, pairs[0][1]["runs"]["T01"])]
    assert len(beats) >= 2
    with h.db.transaction(False) as u:
        assert not u.find("invocation", pairs[1][2].tenant_id, pairs[1][2].project_id)
        other_run = u.get(pairs[1][1]["runs"]["T01"], "run")
        assert other_run["state"] == "READY" and other_run["tool_decisions"] == 0


def test_activity_rejects_cross_tenant_and_wrong_project_before_claim(scopes):
    h, settings, pairs = scopes
    real = pairs[0][2]
    activities = HarnessActivities(settings, {"documents.parse": lambda ctx: pytest.fail("must not execute")})
    env = ActivityEnvironment()
    for forged in (HarnessWorkflowInput(pairs[1][2].tenant_id, real.project_id, real.workflow_id),
                   HarnessWorkflowInput(real.tenant_id, pairs[1][2].project_id, real.workflow_id)):
        async def execute(): return await env.run(activities.tick, forged)
        with pytest.raises(ApplicationError) as exc:
            asyncio.run(execute())
        assert exc.value.type == "TEMPORAL_SCOPE_MISMATCH" and exc.value.non_retryable
    with h.db.transaction(False) as u:
        assert not u.find("invocation")


def test_scoped_worker_filters_plan_claim_and_expiry_recovery(scopes):
    h, _, pairs = scopes
    first = Worker(h, {"documents.parse": lambda ctx: result()}, workflow_id=pairs[0][2].workflow_id)
    second = Worker(h, first.handlers, workflow_id=pairs[1][2].workflow_id)
    assert first.schedule_plans() == 1 and second.schedule_plans() == 1
    first_claim, second_claim = first.claim(), second.claim()
    assert first_claim["run_id"] == pairs[0][1]["runs"]["T01"]
    assert second_claim["run_id"] == pairs[1][1]["runs"]["T01"]
    with h.db.transaction() as u:
        expired = u.get(second_claim["id"], "invocation")
        expired["lease_until"] = 0; u.save(expired)
    assert first.recover_expired() == 0
    assert first.execute(first_claim)["accepted"] is True
    assert first.claim() is None
    with h.db.transaction(False) as u:
        other = u.get(second_claim["id"], "invocation")
        assert other["state"] == "RUNNING" and other["fence"] == second_claim["fence"]
    assert second.recover_expired() == 1


def test_workflow_prepares_in_real_temporal_sandbox_without_io():
    async def prepare():
        SandboxedWorkflowRunner().prepare_workflow(workflow._Definition.must_from_class(EngineeringHarnessWorkflow))
    asyncio.run(prepare())


def test_terminal_business_workflow_skips_tool_dispatch(scopes):
    h, settings, pairs = scopes
    scope = pairs[0][2]
    with h.db.transaction() as u:
        wf = u.get(scope.workflow_id, "workflow"); wf["state"] = "SUCCEEDED"; u.save(wf)
    activities = HarnessActivities(settings, {"documents.parse": lambda ctx: pytest.fail("terminal workflow must not execute")})
    output = activities._tick_once(scope)
    assert output["terminal"] is True and output["worked"] is False


def test_cli_helpers_validate_scope_before_any_connection(scopes, monkeypatch):
    _, settings, pairs = scopes
    from engineering_harness import temporal_runtime as runtime
    async def forbidden(*args): pytest.fail("must validate locally before network")
    monkeypatch.setattr(runtime, "_connect", forbidden)
    with pytest.raises(HarnessError) as exc:
        asyncio.run(start_workflow(settings, "workflow_missing"))
    assert exc.value.code == "WORKFLOW_NOT_FOUND"
    with pytest.raises(HarnessError) as exc:
        asyncio.run(signal_workflow(settings, pairs[0][2].workflow_id, signal="arbitrary"))
    assert exc.value.code == "TEMPORAL_SIGNAL_UNSUPPORTED"
    assert _scope_from_store(settings, pairs[0][2].workflow_id) == pairs[0][2]
