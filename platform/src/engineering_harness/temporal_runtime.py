"""Optional Temporal driver over the authoritative database-backed Harness.

Install the ``temporal`` extra. Importing this module does not connect to a server.
Workflow history contains scope identifiers and compact status snapshots only;
credentials, documents, approvals and tool payloads remain in the Harness store.
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.common import RetryPolicy


@dataclass(frozen=True)
class HarnessWorkflowInput:
    tenant_id: str
    project_id: str
    workflow_id: str


@workflow.defn(name="EngineeringHarnessDriver")
class EngineeringHarnessWorkflow:
    """Deterministic wake/timer loop. All I/O stays inside the activity."""
    def __init__(self):
        self._wake_generation = 0

    @workflow.signal(name="wake")
    def wake(self):
        self._wake_generation += 1

    @workflow.run
    async def run(self, scope: HarnessWorkflowInput) -> dict:
        for _ in range(200):
            generation = self._wake_generation
            snapshot = await workflow.execute_activity(
                "engineering_harness.tick", scope, result_type=dict,
                start_to_close_timeout=timedelta(minutes=65),
                heartbeat_timeout=timedelta(seconds=30),
                retry_policy=RetryPolicy(initial_interval=timedelta(seconds=1), maximum_interval=timedelta(seconds=10), maximum_attempts=3),
            )
            if snapshot["terminal"]:
                return snapshot
            if not snapshot["worked"]:
                try:
                    await workflow.wait_condition(lambda: self._wake_generation != generation, timeout=timedelta(seconds=30))
                except asyncio.TimeoutError:
                    pass
        # Signals are synchronous; no I/O handlers can be outstanding here.
        await workflow.wait_condition(workflow.all_handlers_finished)
        workflow.continue_as_new(scope)


class HarnessActivities:
    def __init__(self, settings, handlers=None):
        self.settings = settings
        self.handlers = handlers  # Trusted test/deployment injection only.

    def _tick_once(self, scope: HarnessWorkflowInput):
        from .service import Harness
        from .worker import Worker
        from .errors import HarnessError
        h = Harness(self.settings)
        try:
            with h.db.transaction(False) as u:
                wf = u.get(scope.workflow_id, "workflow")
                if not wf or wf["tenant_id"] != scope.tenant_id or wf["project_id"] != scope.project_id:
                    raise HarnessError("TEMPORAL_SCOPE_MISMATCH", "Temporal activity scope does not match the persisted workflow", 403)
                user = u.get(wf["created_by"], "user")
                if not user:
                    raise HarnessError("TEMPORAL_ACTOR_MISSING", "Workflow initiator is unavailable", 403)
                h._scope(u, h._principal(user), scope.project_id, write=True)
                if wf["state"] in {"SUCCEEDED", "FAILED", "CANCELLED"}:
                    return {"workflow_id": scope.workflow_id, "state": wf["state"], "terminal": True, "worked": False}
            result = Worker(h, self.handlers, workflow_id=scope.workflow_id).tick()
            with h.db.transaction(False) as u:
                wf = u.get(scope.workflow_id, "workflow")
                rid = wf["runs"].get(wf.get("current_node"))
                run = u.get(rid, "run") if rid else None
                return {"workflow_id": scope.workflow_id, "state": wf["state"], "current_node": wf.get("current_node"),
                        "run_state": run["state"] if run else None,
                        "terminal": wf["state"] in {"SUCCEEDED", "FAILED", "CANCELLED"}, "worked": result is not None}
        finally:
            h.db.close()

    @activity.defn(name="engineering_harness.tick")
    async def tick(self, scope: HarnessWorkflowInput) -> dict:
        from temporalio.exceptions import ApplicationError
        from .errors import HarnessError
        activity.heartbeat({"workflow_id": scope.workflow_id, "phase": "starting"})
        job = asyncio.create_task(asyncio.to_thread(self._tick_once, scope))
        try:
            while True:
                try:
                    result = await asyncio.wait_for(asyncio.shield(job), timeout=5)
                    activity.heartbeat({"workflow_id": scope.workflow_id, "phase": "completed"})
                    return result
                except asyncio.TimeoutError:
                    activity.heartbeat({"workflow_id": scope.workflow_id, "phase": "executing"})
        except HarnessError as exc:
            raise ApplicationError(exc.message, type=exc.code, non_retryable=exc.status < 500) from None
        except asyncio.CancelledError:
            # Cancelling an asyncio waiter cannot stop a Python thread or undo a
            # remote paid request. Let its durable worker transaction finish; no
            # replacement POST is launched here. Business cancellation uses API.
            try:
                await asyncio.shield(job)
            except Exception:
                pass
            raise


def _scope_from_store(settings, workflow_id):
    from .service import Harness
    from .errors import HarnessError
    if not isinstance(workflow_id, str) or not workflow_id.startswith("workflow_") or len(workflow_id) > 128:
        raise HarnessError("INVALID_WORKFLOW_ID", "A persisted Harness workflow ID is required")
    h = Harness(settings)
    try:
        with h.db.transaction(False) as u:
            wf = u.get(workflow_id, "workflow")
            if not wf:
                raise HarnessError("WORKFLOW_NOT_FOUND", "Harness workflow does not exist", 404)
            user = u.get(wf["created_by"], "user")
            if not user:
                raise HarnessError("TEMPORAL_ACTOR_MISSING", "Workflow initiator is unavailable", 403)
            h._scope(u, h._principal(user), wf["project_id"], write=True)
            return HarnessWorkflowInput(wf["tenant_id"], wf["project_id"], workflow_id)
    finally:
        h.db.close()


def _temporal_id(scope):
    return f"engineering-harness:{scope.tenant_id}:{scope.workflow_id}"


async def _connect(settings):
    from temporalio.client import Client
    from .errors import HarnessError
    try:
        return await Client.connect(settings.temporal_address, namespace=settings.temporal_namespace)
    except Exception:
        raise HarnessError("TEMPORAL_UNAVAILABLE", "Cannot connect to the configured Temporal service", 503) from None


async def run_worker(settings):
    """Connect only on explicit invocation; blocks until the worker is stopped."""
    from temporalio.worker import Worker as TemporalWorker
    client = await _connect(settings)
    activities = HarnessActivities(settings)
    worker = TemporalWorker(client, task_queue=settings.temporal_task_queue,
                            workflows=[EngineeringHarnessWorkflow], activities=[activities.tick])
    await worker.run()


async def start_workflow(settings, workflow_id):
    from temporalio.common import WorkflowIDReusePolicy
    from temporalio.exceptions import WorkflowAlreadyStartedError
    from .errors import HarnessError
    scope = await asyncio.to_thread(_scope_from_store, settings, workflow_id)
    client = await _connect(settings)
    ident = _temporal_id(scope)
    try:
        await client.start_workflow(EngineeringHarnessWorkflow.run, scope, id=ident,
                                   task_queue=settings.temporal_task_queue,
                                   id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE)
        started = True
    except WorkflowAlreadyStartedError:
        started = False
    except Exception:
        raise HarnessError("TEMPORAL_START_FAILED", "Temporal rejected workflow startup", 503) from None
    return {"workflow_id": workflow_id, "temporal_workflow_id": ident, "started": started}


async def signal_workflow(settings, workflow_id, signal="wake"):
    from .errors import HarnessError
    if signal != "wake":
        raise HarnessError("TEMPORAL_SIGNAL_UNSUPPORTED", "Only the wake signal is supported")
    scope = await asyncio.to_thread(_scope_from_store, settings, workflow_id)
    client = await _connect(settings)
    try:
        await client.get_workflow_handle(_temporal_id(scope)).signal("wake")
    except Exception:
        raise HarnessError("TEMPORAL_SIGNAL_FAILED", "Temporal rejected the wake signal", 503) from None
    return {"workflow_id": workflow_id, "signalled": "wake"}
