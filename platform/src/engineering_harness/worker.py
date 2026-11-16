"""Durable worker: bounded plans, leases/fencing, no-repeat paid sends and recovery."""
from __future__ import annotations

from dataclasses import asdict
import json
import logging
from pathlib import Path
import threading
import time
from uuid import uuid4

from jsonschema import Draft202012Validator, FormatChecker
from sqlalchemy import select, insert, update

from .contracts import CLEARANCE, NODES, REGISTRY, ROOT, TERMINAL, cents, fingerprint
from .errors import HarnessError, ToolError
from .protocol import AssetInput, ToolContext, ToolOutput
from .storage import events, inbox, outbox, now

log = logging.getLogger(__name__)
_SCHEMA = json.loads((ROOT / "harness.schema.json").read_text())
RESULT_VALIDATOR = Draft202012Validator({"$ref": "#/$defs/ToolResult", "$defs": _SCHEMA["$defs"]},
                                       format_checker=FormatChecker())


def default_handlers():
    from .tools.domain import HANDLERS as domain
    from .tools.engineering import HANDLERS as engineering
    from .tools.video import HANDLERS as video
    from .tools.open_industry import HANDLERS as open_industry
    return {**domain, **engineering, **video, **open_industry}


class Worker:
    def __init__(self, harness, handlers=None, queues=None, worker_id=None, workflow_id=None):
        self.h = harness
        self.workflow_id = workflow_id
        self.handlers = default_handlers() if handlers is None else handlers
        self.queues = set(queues) if queues else None
        self.worker_id = worker_id or "worker_" + uuid4().hex

    def schedule_plans(self):
        scheduled = 0
        with self.h.db.transaction() as u:
            for run in u.find("run"):
                if self.workflow_id is not None and run.get("workflow_id") != self.workflow_id:
                    continue
                if run["state"] != "READY" or run["validity"] == "STALE" or not self.h._active(u, run):
                    continue
                if run["plan_cursor"] >= len(run["plan"]):
                    continue
                if any(i["run_id"] == run["id"] and i["state"] in {"QUEUED", "RUNNING", "RETRY_WAIT", "ACCEPTED", "UNKNOWN"}
                       for i in u.find("invocation", run["tenant_id"], run["project_id"])):
                    continue
                user = u.get(run["created_by"], "user")
                actor = self.h._principal(user)
                try:
                    project, _ = self.h._scope(u, actor, run["project_id"], write=True)
                    if not self.h._compatible(u, project, run):
                        raise HarnessError("STALE_BASELINE", "输入依赖已变更。", 409)
                    step = {**run["plan"][run["plan_cursor"]], "_plan_step": run["plan_cursor"]}
                    # Savepoint prevents a partially reserved budget from surviving a rejected step.
                    with u.c.begin_nested():
                        self.h._enqueue(u, actor, run["project_id"], run, step)
                    scheduled += 1
                except HarnessError as exc:
                    run = u.get(run["id"])
                    run["state"] = "WAITING_INPUT"
                    run["last_error"] = {"code": exc.code, "message": exc.message, "details": exc.details or {}}
                    u.save(run)
                    u.emit(run["tenant_id"], run["project_id"], "plan.blocked", run["id"], actor.user_id,
                           {"code": exc.code, "step": run["plan_cursor"]})
        return scheduled

    def recover_expired(self, at=None):
        at = time.time() if at is None else at
        recovered = 0
        with self.h.db.transaction() as u:
            for inv in u.find("invocation"):
                if inv["state"] != "RUNNING" or inv["lease_until"] > at:
                    continue
                run = u.get(inv["run_id"], "run")
                if self.workflow_id is not None and run.get("workflow_id") != self.workflow_id:
                    continue
                inv["fence"] += 1
                inv["lease_until"] = 0
                if inv["send_state"] == "SUBMITTING":
                    inv["state"] = "UNKNOWN"
                    inv["send_state"] = "UNKNOWN"
                    if run["state"] not in TERMINAL | {"CANCEL_REQUESTED"}:
                        run["state"] = "RECONCILING"
                    code = "PAID_OUTCOME_UNKNOWN"
                elif run["state"] in TERMINAL | {"CANCEL_REQUESTED"} or not self.h._active(u, run):
                    inv["state"] = "CANCELLED"
                    code = "CANCELLED"
                elif inv["attempt"] >= REGISTRY[inv["tool"]]["maximum_attempts"]:
                    inv["state"] = "FAILED"
                    run["state"] = "FAILED"
                    code = "WORKER_LEASE_EXHAUSTED"
                else:
                    inv["state"] = "RETRY_WAIT"
                    inv["retry_at"] = at + min(60, 2 ** inv["attempt"])
                    run["state"] = "RETRY_WAIT"
                    code = "WORKER_LEASE_EXPIRED"
                if inv["state"] in {"FAILED", "CANCELLED"}:
                    self.h._settle(u, inv, 0)
                run["last_error"] = {"code": code, "message": "工作进程租约失效；依据副作用策略恢复。"}
                u.save(inv)
                u.save(run)
                u.emit(inv["tenant_id"], inv["project_id"], "invocation.recovered", inv["id"], self.worker_id,
                       {"state": inv["state"], "fence": inv["fence"]})
                recovered += 1
        return recovered

    def claim(self):
        at = time.time()
        with self.h.db.transaction() as u:
            for inv in u.find("invocation"):
                if inv["state"] not in {"QUEUED", "RETRY_WAIT"} or inv["retry_at"] > at:
                    continue
                if self.queues and inv["queue"] not in self.queues:
                    continue
                run = u.get(inv["run_id"], "run")
                if self.workflow_id is not None and run.get("workflow_id") != self.workflow_id:
                    continue
                project = u.get(inv["project_id"], "project")
                actor = self.h._principal(u.get(inv["created_by"], "user"))
                try:
                    self.h._scope(u, actor, inv["project_id"], write=True)
                    self.h._stage_scope(u, actor, inv["project_id"], run["stage"])
                    self.h._bindings(u, actor, inv["project_id"], inv["inputs"])
                    if REGISTRY[inv["tool"]]["side_effect"] == "EXTERNAL_PAID":
                        self.h._paid_authorization(u, actor, inv["project_id"], run, inv["tool"], inv["params"], inv["inputs"], inv["reserved_cents"],
                                                   approval_id=inv.get("approval_id"), invocation_id=inv["id"])
                    if not self.h._active(u, run) or run["state"] in TERMINAL | {"CANCEL_REQUESTED"}:
                        raise HarnessError("RUN_NOT_ACTIVE", "执行实例已取消或被替代。", 409)
                    if run["validity"] == "STALE" or not self.h._compatible(u, project, run):
                        raise HarnessError("STALE_BASELINE", "输入依赖已失效。", 409)
                except HarnessError as exc:
                    inv["state"] = "FAILED"
                    self.h._settle(u, inv, 0)
                    u.save(inv)
                    if run["state"] not in TERMINAL | {"CANCEL_REQUESTED"}:
                        run["state"] = "WAITING_INPUT"
                        run["last_error"] = {"code": exc.code, "message": exc.message}
                        u.save(run)
                    u.emit(inv["tenant_id"], inv["project_id"], "invocation.rejected", inv["id"], self.worker_id, {"code": exc.code})
                    continue
                inv["state"] = "RUNNING"
                inv["worker_id"] = self.worker_id
                inv["attempt"] += 1
                inv["fence"] += 1
                inv["lease_until"] = at + self.h.settings.lease_seconds
                inv["started_at_epoch"] = at
                if REGISTRY[inv["tool"]]["side_effect"] == "EXTERNAL_PAID":
                    # Persist send intent before invoking the adapter; after a crash this
                    # deliberately favors reconciliation over a possible double charge.
                    inv["send_state"] = "SUBMITTING"
                inv = u.save(inv)
                run["state"] = "RUNNING"
                u.save(run)
                u.emit(inv["tenant_id"], inv["project_id"], "invocation.claimed", inv["id"], self.worker_id,
                       {"attempt": inv["attempt"], "fence": inv["fence"], "send_state": inv["send_state"]})
                return inv
        return None

    def heartbeat(self, iid, fence):
        with self.h.db.transaction() as u:
            inv = u.get(iid, "invocation")
            if not inv or inv["fence"] != fence or inv["state"] != "RUNNING" or inv["worker_id"] != self.worker_id:
                raise ToolError("LEASE_LOST", "Worker lease is no longer valid", category="PERMANENT")
            if time.time() - inv["started_at_epoch"] > REGISTRY[inv["tool"]]["timeout_s"]:
                raise ToolError("TOOL_DEADLINE_EXCEEDED", "Tool execution deadline exceeded", category="PERMANENT")
            inv["lease_until"] = time.time() + self.h.settings.lease_seconds
            u.save(inv)

    def _context(self, inv):
        with self.h.db.transaction(False) as u:
            actor = self.h._principal(u.get(inv["created_by"], "user"))
            self.h._scope(u, actor, inv["project_id"], write=True)
            inputs = {}
            for binding in inv["inputs"]:
                a = self.h._artifact(u, actor, inv["project_id"], binding["artifact"]["artifact_id"])
                inputs[binding["role"]] = AssetInput(a["id"], binding["role"], a["sha256"], a["media_type"],
                                                     self.h._read_asset(a), a["metadata"])
            available = {k["id"]: k for k in self.h._knowledge(u, actor, inv["project_id"])} if inv["tool"] == "knowledge.retrieve" else {}
            knowledge = []
            for ref in inv.get("knowledge_snapshot", []):
                record = available.get(ref["id"])
                if not record or record["revision"] != ref["revision"] or record["sha256"] != ref["sha256"]:
                    raise HarnessError("KNOWLEDGE_SNAPSHOT_STALE", "知识快照权限或审核状态已变更。", 409)
                knowledge.append(record)
        directory = self.h.root / "jobs" / inv["tenant_id"] / inv["id"] / str(inv["fence"])
        directory.mkdir(parents=True, exist_ok=True)
        return ToolContext(tenant_id=inv["tenant_id"], project_id=inv["project_id"], baseline_id=inv["baseline_id"],
            run_id=inv["run_id"], invocation_id=inv["id"], actor_id=inv["created_by"], environment=self.h.settings.environment,
            work_dir=directory, inputs=inputs, params=inv["params"], config=self.h.settings, knowledge=knowledge,
            heartbeat=lambda: self.heartbeat(inv["id"], inv["fence"]))

    def execute(self, inv):
        done = threading.Event()
        def keepalive():
            while not done.wait(max(0.1, self.h.settings.lease_seconds / 3)):
                try:
                    self.heartbeat(inv["id"], inv["fence"])
                except Exception:
                    return
        thread = threading.Thread(target=keepalive, daemon=True)
        thread.start()
        try:
            handler = self.handlers.get(inv["tool"])
            if handler is None:
                raise ToolError("CAPABILITY_UNAVAILABLE", "Tool adapter is not installed", category="PERMANENT")
            result = handler(self._context(inv))
            if not isinstance(result, ToolOutput):
                raise ToolError("INVALID_TOOL_RESULT", "Adapter must return ToolOutput", category="PERMANENT")
            if time.time() - inv["started_at_epoch"] > REGISTRY[inv["tool"]]["timeout_s"]:
                if inv["send_state"] == "SUBMITTING":
                    result = ToolOutput(status="UNKNOWN", actual_cost=None,
                        error=ToolError("DEADLINE_OUTCOME_UNKNOWN", "Paid operation exceeded deadline; reconcile", category="OUTCOME_UNKNOWN").as_dict())
                else:
                    result = ToolOutput(status="FAILED", error=ToolError("TOOL_DEADLINE_EXCEEDED", "Tool deadline exceeded", category="PERMANENT").as_dict())
        except ToolError as exc:
            result = ToolOutput(status="UNKNOWN" if exc.category == "OUTCOME_UNKNOWN" else "FAILED",
                                error=exc.as_dict(), actual_cost=None if exc.category == "OUTCOME_UNKNOWN" else "0.00")
        except HarnessError as exc:
            result = ToolOutput(status="FAILED", error=ToolError(exc.code, exc.message, category="POLICY").as_dict())
        except Exception as exc:
            # Do not persist exception text: SDK errors may echo signed URLs or secrets.
            paid = inv["send_state"] == "SUBMITTING"
            result = ToolOutput(status="UNKNOWN" if paid else "FAILED", actual_cost=None if paid else "0.00",
                error=ToolError("ADAPTER_EXCEPTION", "Adapter execution failed; inspect restricted worker diagnostics",
                    category="OUTCOME_UNKNOWN" if paid else "PERMANENT", details={"exception_type": type(exc).__name__}).as_dict())
        finally:
            done.set()
            thread.join(timeout=1)
        try:
            return self.complete(inv["id"], inv["fence"], result)
        except (ValueError, TypeError, HarnessError) as exc:
            if isinstance(exc, HarnessError) and exc.code not in {"INVALID_TOOL_RESULT", "INVALID_ARTIFACT", "INVALID_CANONICAL_JSON"}:
                raise
            paid = inv["send_state"] == "SUBMITTING"
            invalid = ToolOutput(status="UNKNOWN" if paid else "FAILED", actual_cost=None if paid else "0.00",
                error=ToolError("INVALID_TOOL_RESULT", "Adapter result could not be validated or serialized",
                    category="OUTCOME_UNKNOWN" if paid else "PERMANENT").as_dict())
            return self.complete(inv["id"], inv["fence"], invalid)

    def complete(self, iid, fence, result):
        with self.h.db.transaction() as u:
            inv = u.get(iid, "invocation")
            run = u.get(inv["run_id"], "run")
            if inv["fence"] != fence or inv["state"] != "RUNNING" or inv["worker_id"] != self.worker_id or inv["lease_until"] < time.time():
                u.emit(inv["tenant_id"], inv["project_id"], "invocation.late_result_discarded", iid, self.worker_id, {"fence": fence})
                return {"accepted": False, "reason": "LEASE_LOST"}
            project = u.get(inv["project_id"], "project")
            actor = self.h._principal(u.get(inv["created_by"], "user"))
            if run["state"] in TERMINAL | {"CANCEL_REQUESTED"} or not self.h._active(u, run):
                u.emit(inv["tenant_id"], inv["project_id"], "invocation.late_result_discarded", iid, self.worker_id, {"reason": "RUN_NOT_ACTIVE"})
                return {"accepted": False, "reason": "RUN_NOT_ACTIVE"}
            stale = run["validity"] == "STALE" or not self.h._compatible(u, project, run)
            tool = REGISTRY[inv["tool"]]
            allowed = set(tool["possible_output_roles"])
            roles = [o.role for o in result.outputs]
            checks = [c.get("check_id") for c in result.checks]
            invalid = set(roles) - allowed or len(roles) != len(set(roles)) or len(checks) != len(set(checks))
            if invalid:
                paid = inv["send_state"] == "SUBMITTING"
                result = ToolOutput(status="UNKNOWN" if paid else "FAILED", actual_cost=None if paid else "0.00",
                    error=ToolError("INVALID_TOOL_RESULT", "Output roles or check IDs violate the registry",
                                    category="OUTCOME_UNKNOWN" if paid else "PERMANENT").as_dict())
            output_refs = []
            input_clearance = max((CLEARANCE[u.get(b["artifact"]["artifact_id"], "artifact")["classification"]]
                                   for b in inv["inputs"]), default=0)
            demo_input = any(u.get(b["artifact"]["artifact_id"], "artifact")["metadata"].get("demo_only") for b in inv["inputs"])
            for output in result.outputs:
                # Produced evidence cannot claim to be a system review or to alter its origin.
                meta = {**output.metadata, "origin": "TOOL", "tool": inv["tool"], "invocation_id": iid,
                        "evidence_class": result.evidence_class, "execution_mode": result.execution_mode,
                        "baseline_id": inv["baseline_id"], "dependency_fingerprint": inv["dependency_fingerprint"],
                        "trusted_review": False, "stale_on_arrival": stale, "demo_only": demo_input}
                classification = max((output.classification, next(k for k, v in CLEARANCE.items() if v == input_clearance)), key=CLEARANCE.get)
                a = self.h._put_asset(u, actor, inv["project_id"], output.role + (".json" if output.media_type == "application/json" else ".bin"),
                                     output.bytes(), output.media_type, output.kind, classification, meta)
                output_refs.append({"role": output.role, "artifact": self.h.ref(a)})
            envelope = {"contract_type": "tool_result", "schema_version": "1.0.0", "request_id": iid, "invocation_id": iid,
                "status": result.status, "execution_mode": result.execution_mode, "evidence_class": result.evidence_class,
                "output_refs": output_refs, "domain_checks": result.checks, "missing_fields": result.missing_fields,
                "error": result.error, "external_job": result.external_job,
                "usage": {"currency": "CNY", "actual_cost": result.actual_cost},
                "completed_at": now() if result.status in {"SUCCEEDED", "FAILED"} else None}
            errors = list(RESULT_VALIDATOR.iter_errors(envelope))
            if errors:
                raise HarnessError("INVALID_TOOL_RESULT", "适配器返回违反公共 ToolResult 契约。", 500,
                                   {"errors": [e.message for e in errors[:5]]})
            inv["result"] = envelope
            inv["state"] = result.status
            inv["lease_until"] = 0
            if result.external_job:
                job = u.get(inv["external_job_id"], "external_job") if inv["external_job_id"] else None
                if job:
                    if job["job_id"] != result.external_job["job_id"] or job["provider"] != result.external_job["provider"]:
                        raise HarnessError("EXTERNAL_JOB_SCOPE", "适配器返回了其他外部任务。", 409)
                    job["provider_status"] = result.external_job["provider_status"]
                    job = u.save(job)
                else:
                    job = u.add("external_job", inv["tenant_id"], inv["project_id"], {**result.external_job,
                        "provider_account_ref": result.metadata.get("provider_account_ref", "default"),
                        "run_id": run["id"], "creation_invocation_id": iid, "created_by": inv["created_by"]})
                    inv["external_job_id"] = job["id"]
                if inv["tool"] == "video.get" and result.status in {"SUCCEEDED", "FAILED"}:
                    original = u.get(job["creation_invocation_id"], "invocation")
                    original["state"] = result.status
                    original["send_state"] = "RESOLVED"
                    original["billing_pending"] = not original["settled"]
                    if result.actual_cost is not None:
                        self.h._settle(u, original, cents(result.actual_cost))
                    u.save(original)
            if tool["side_effect"] == "EXTERNAL_PAID":
                inv["send_state"] = {"ACCEPTED": "ACCEPTED", "UNKNOWN": "UNKNOWN"}.get(result.status, "RESOLVED")
                if result.actual_cost is not None and result.status in {"SUCCEEDED", "FAILED"}:
                    self.h._settle(u, inv, cents(result.actual_cost))
            if result.status == "FAILED" and result.error["retryable"] and inv["attempt"] < tool["maximum_attempts"] and tool["side_effect"] != "EXTERNAL_PAID":
                inv["state"] = "RETRY_WAIT"
                inv["retry_at"] = time.time() + min(60, 2 ** inv["attempt"])
                run["state"] = "RETRY_WAIT"
            elif result.status == "UNKNOWN":
                run["state"] = "RECONCILING"
            elif result.status == "ACCEPTED":
                run["state"] = "WAITING_EXTERNAL"
                if inv["tool"] == "video.get":
                    # A successful status read is complete even if the underlying job isn't.
                    inv["state"] = "SUCCEEDED"
            elif result.status == "FAILED":
                run["state"] = "WAITING_INPUT" if result.error["category"] == "INPUT" else "FAILED"
                run["last_error"] = result.error
            else:
                merged = {**self.h._map(run["outputs"]), **self.h._map(output_refs)}
                run["outputs"] = [{"role": k, "artifact": v} for k, v in sorted(merged.items())]
                if inv.get("plan_step") == run["plan_cursor"]:
                    run["plan_cursor"] += 1
                missing = sorted(set(run["required_output_roles"]) - set(merged))
                run["missing_output_roles"] = missing
                fail_checks = any(c["status"] == "FAIL" for c in result.checks)
                if fail_checks or result.missing_fields:
                    run["state"] = "WAITING_INPUT"
                    run["last_error"] = {"code": "DOMAIN_GATE_BLOCKED", "missing_fields": result.missing_fields,
                                         "failed_checks": [c["check_id"] for c in result.checks if c["status"] == "FAIL"]}
                elif run["plan_cursor"] < len(run["plan"]):
                    run["state"] = "READY"
                else:
                    run["state"] = "WAITING_INPUT" if missing else "WAITING_REVIEW"
            if stale:
                run["validity"] = "STALE"
                run["state"] = "WAITING_INPUT" if run["state"] not in {"RECONCILING", "WAITING_EXTERNAL"} else run["state"]
                run["last_error"] = {"code": "STALE_BASELINE", "message": "迟到结果已保存供审计，不能进入新基线。"}
            u.save(inv)
            run = u.save(run)
            u.emit(inv["tenant_id"], inv["project_id"], "invocation.completed", iid, self.worker_id,
                   {"status": result.status, "run_state": run["state"], "stale": stale})
            return {"accepted": True, "invocation_id": iid, "result": envelope, "run_state": run["state"]}

    def tick(self):
        self.recover_expired()
        self.schedule_plans()
        inv = self.claim()
        return self.execute(inv) if inv else None

    def run_until_idle(self, max_steps=100):
        results = []
        for _ in range(max_steps):
            result = self.tick()
            if result is None:
                break
            results.append(result)
        return results

    def serve(self, stop=None):
        stop = stop or threading.Event()
        while not stop.is_set():
            try:
                worked = self.tick()
            except Exception:
                log.exception("Worker iteration failed")
                worked = None
            if not worked:
                stop.wait(self.h.settings.worker_poll_seconds)


def consume_outbox(harness, consumer, handler, limit=100):
    """Deliver to a transactional local projection with inbox deduplication.

    Handler accepts (UnitOfWork, event). For remote sinks use an idempotent event_id
    endpoint and a dedicated dispatcher; a network side effect is not atomic here.
    """
    count = 0
    with harness.db.transaction() as u:
        rows = u.c.execute(select(outbox).join(events, outbox.c.event_id == events.c.event_id).order_by(events.c.sequence)).mappings().all()
        for row in rows:
            exists = u.c.execute(select(inbox).where(inbox.c.consumer == consumer, inbox.c.event_id == row["event_id"])).first()
            if exists:
                continue
            handler(u, row["payload"])
            u.c.execute(insert(inbox).values(consumer=consumer, event_id=row["event_id"], received_at=now()))
            u.c.execute(update(outbox).where(outbox.c.event_id == row["event_id"]).values(delivered_at=now(), attempts=row["attempts"] + 1))
            count += 1
            if count >= limit:
                break
    return count
