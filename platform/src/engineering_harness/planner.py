"""Model-neutral proposal boundary.

This module accepts structured output from a model or a human. It deliberately
does not open an unmetered model network connection: generation is an upstream
adapter responsibility. Applying a proposal still queues the ordinary gateway.
"""
from __future__ import annotations
import json

from jsonschema import Draft202012Validator, FormatChecker

from .contracts import NODES, REGISTRY, fingerprint
from .errors import HarnessError


PROPOSAL_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "properties": {
        "decision": {"enum": ["CALL_TOOLS", "ASK_HUMAN", "READY_FOR_REVIEW"]},
        "reason": {"type": "string", "minLength": 1, "maxLength": 2000},
        "steps": {"type": "array", "maxItems": 12, "items": {
            "type": "object", "additionalProperties": False,
            "properties": {"tool": {"type": "string"}, "params": {"type": "object"},
                "inputs": {"type": "array", "items": {"type": "object"}},
                "max_cost": {"type": "string", "pattern": r"^\d+(\.\d{1,2})?$"},
                "approval_id": {"type": "string"}, "external_job_ref": {"type": "string"}},
            "required": ["tool", "params"]}},
        "missing_fields": {"type": "array", "maxItems": 100, "items": {"type": "string", "minLength": 1}}},
    "required": ["decision", "reason", "steps", "missing_fields"]}


class Planner:
    def __init__(self, harness):
        self.h = harness

    def context(self, actor, pid, rid):
        context = self.h.build_context(actor, pid, rid)
        return {"context": context, "context_hash": fingerprint(context), "response_schema": PROPOSAL_SCHEMA}

    def record(self, actor, pid, rid, payload, idempotency_key):
        snapshot = self.context(actor, pid, rid)
        with self.h.db.transaction() as u:
            self.h._scope(u, actor, pid, write=True)
            def action():
                if payload.get("context_hash") != snapshot["context_hash"]:
                    raise HarnessError("STALE_MODEL_CONTEXT", "提案生成时的上下文已失效。", 409)
                _, run = self.h._mutable_run(u, actor, pid, rid)
                if run["revision"] != snapshot["context"]["revision"]:
                    raise HarnessError("STALE_MODEL_CONTEXT", "生成上下文后执行状态已变更。", 409)
                if run["format_repairs"] >= 3:
                    raise HarnessError("FORMAT_REPAIR_LIMIT", "初次提案和两次格式修复均已用尽，需人工处理或重跑。", 409)
                pending = [p for p in u.find("proposal", actor.tenant_id, pid)
                           if p["run_id"] == rid and p["state"] == "VALIDATED"]
                if pending:
                    raise HarnessError("PROPOSAL_PENDING", "先应用或通过重新执行替换当前待处理提案。", 409)
                response = payload.get("response")
                errors = []
                try:
                    if isinstance(response, str):
                        def invalid(value):
                            raise ValueError(value)
                        response = json.loads(response, parse_constant=invalid)
                    fingerprint(response)
                    errors.extend(e.message for e in Draft202012Validator(PROPOSAL_SCHEMA).iter_errors(response))
                except (ValueError, TypeError, HarnessError):
                    errors.append("Expected a finite JSON proposal")
                if not errors:
                    if response["decision"] == "CALL_TOOLS" and not response["steps"]:
                        errors.append("CALL_TOOLS requires at least one step")
                    if response["decision"] != "CALL_TOOLS" and response["steps"]:
                        errors.append("Only CALL_TOOLS may contain executable steps")
                    remaining = NODES[run["stage"]]["run_policy"]["max_tool_decisions"] - run["tool_decisions"]
                    if len(response["steps"]) > remaining:
                        errors.append("Plan exceeds remaining tool budget")
                    for step in response["steps"]:
                        tool = REGISTRY.get(step["tool"])
                        if not tool or step["tool"] not in NODES[run["stage"]]["allowed_tools"]:
                            errors.append("Tool is not allowed for this stage")
                            continue
                        errors.extend(e.message for e in Draft202012Validator(tool["params_schema"],
                            format_checker=FormatChecker()).iter_errors(step["params"]))
                        if "inputs" in step:
                            try:
                                self.h._bindings(u, actor, pid, step["inputs"])
                            except HarnessError as exc:
                                errors.append(exc.code)
                if errors:
                    run["format_repairs"] += 1
                    run["state"] = "WAITING_INPUT"
                    run["last_error"] = {"code": "INVALID_MODEL_PROPOSAL", "errors": errors[:10]}
                    run = u.save(run)
                proposal = u.add("proposal", actor.tenant_id, pid, {"run_id": rid,
                    "state": "REJECTED" if errors else "VALIDATED", "created_by": actor.user_id,
                    "context_hash": snapshot["context_hash"], "expected_run_revision": run["revision"],
                    "response": None if errors else response, "errors": errors[:10],
                    "source_label": str(payload.get("source_label", "external_structured_proposal"))[:100],
                    "source_label_verified": False})
                u.emit(actor.tenant_id, pid, "proposal.recorded", proposal["id"], actor.user_id,
                       {"state": proposal["state"], "run_id": rid})
                return proposal
            return self.h._idem(u, f"{actor.tenant_id}:{pid}:{rid}:proposal", idempotency_key, payload, action)

    def apply(self, actor, pid, rid, proposal_id, payload):
        with self.h.db.transaction() as u:
            _, run = self.h._mutable_run(u, actor, pid, rid)
            self.h._expect(run, payload)
            proposal = self.h._entity(u, actor, pid, proposal_id, "proposal")
            if proposal["run_id"] != rid or proposal["state"] != "VALIDATED":
                raise HarnessError("PROPOSAL_NOT_APPLICABLE", "提案不属于当前任务或已处理。", 409)
            if run["revision"] != proposal["expected_run_revision"]:
                raise HarnessError("STALE_MODEL_CONTEXT", "提案对应的执行版本已变更。", 409)
            if any(i["run_id"] == rid and i["state"] in {"QUEUED", "RUNNING", "RETRY_WAIT", "ACCEPTED", "UNKNOWN"}
                   for i in u.find("invocation", actor.tenant_id, pid)):
                raise HarnessError("INVOCATION_IN_PROGRESS", "执行中不能替换计划。", 409)
            response = proposal["response"]
            if response["decision"] == "CALL_TOOLS":
                if run["plan"]:
                    if run["replans"] >= NODES[run["stage"]]["run_policy"]["max_replans"]:
                        raise HarnessError("REPLAN_LIMIT", "已达到两次重规划上限。", 409)
                    run["replans"] += 1
                run["plan"] = run["plan"][:run["plan_cursor"]] + response["steps"]
                run["state"] = "WAITING_INPUT" if run["missing_roles"] else "READY"
            elif response["decision"] == "ASK_HUMAN":
                run["state"] = "WAITING_INPUT"
                run["last_error"] = {"code": "HUMAN_INPUT_REQUIRED", "reason": response["reason"],
                                     "missing_fields": response["missing_fields"]}
            else:
                missing = set(run["required_output_roles"]) - set(self.h._map(run["outputs"]))
                if missing or run["missing_roles"]:
                    raise HarnessError("OUTPUTS_INCOMPLETE", "模型不能把不完整的阶段标记为待审核。", 409)
                run["state"] = "WAITING_REVIEW"
            proposal["state"] = "APPLIED"
            proposal["applied_by"] = actor.user_id
            u.save(proposal)
            run = u.save(run)
            u.emit(actor.tenant_id, pid, "proposal.applied", proposal_id, actor.user_id,
                   {"run_id": rid, "decision": response["decision"]})
            return run
