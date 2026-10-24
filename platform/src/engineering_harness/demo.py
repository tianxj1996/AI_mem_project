"""Reproducible, isolated demonstrations of execution and review mechanics.

All business inputs are SYNTHETIC. Deterministic math actually runs; engineering
simulation is explicitly MOCK. The ten-stage workflow is a control-flow test,
not a claim that a physical retrofit or a bank application has been completed.
"""
from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
from importlib.resources import files
import json
from pathlib import Path
from typing import Any
from uuid import uuid4

from .config import Settings
from .contracts import NODES, WORKFLOW
from .service import Harness
from .worker import Worker

WARNING = "SYNTHETIC / DEMO ONLY：所有企业、报价、贷款条款和审批示例均为合成数据；不构成工程验收、融资承诺或客户授权。"


def _json(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _fixture(name):
    return json.loads(files("engineering_harness").joinpath("fixtures", name).read_text(encoding="utf-8"))


class DemoProject:
    def __init__(self, harness, actor, name, output):
        self.h = harness
        self.actor = actor
        self.project = harness.create_project(actor, {"name": name, "description": WARNING, "budget": "0.00"})
        self.pid = self.project["id"]
        self.output = output
        self.refs = {}
        self.steps = []
        self.worker = Worker(harness)

    def upload(self, role, value, *, label=True, media_type="application/json", kind="synthetic_demo_source"):
        if media_type == "application/json":
            if label and isinstance(value, dict):
                value = {**deepcopy(value), "_demo": {"data_class": "SYNTHETIC", "warning": WARNING}}
            data = json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2).encode("utf-8")
        else:
            data = value.encode("utf-8") if isinstance(value, str) else value
        a = self.h.upload_artifact(self.actor, self.pid, role + ".synthetic.json", data,
                                   media_type, kind, "INTERNAL")
        self.refs[role] = self.h.ref(a)
        return self.refs[role]

    def placeholder(self, role, *, reason=None):
        return self.upload(role, {"role": role, "artifact_type": "DEMO_PLACEHOLDER",
            "warning": WARNING, "engineering_approved": False, "bank_submitted": False,
            "is_video": False, "reason": reason or "仅用于验证 Harness 控制流；没有对应的真实业务证据。"}, kind="demo_placeholder")

    def freeze(self, roles=None):
        project = self.h.get_project(self.actor, self.pid)
        bindings = [{"role": role, "artifact": self.refs[role]} for role in sorted(roles or self.refs)]
        parent = project["current_baseline_id"]
        existing = self.h._map(next((b["bindings"] for b in project["baselines"] if b["id"] == parent), []))
        replacement = any(b["role"] in existing and existing[b["role"]] != b["artifact"] for b in bindings)
        baseline = self.h.create_baseline(self.actor, self.pid, {
            "name": "DEMO 来源快照 " + str(len(project["baselines"]) + 1),
            "parent_baseline_id": parent,
            "change_kind": ("REVISION" if replacement else "STAGE_EXTENSION") if parent else "INITIAL",
            "bindings": bindings})
        if parent:
            current = self.h.get_project(self.actor, self.pid)
            self.h.promote_baseline(self.actor, self.pid, baseline["id"], {"expected_revision": current["revision"]})
        return baseline

    def ensure_stage(self, stage):
        for role in NODES[stage]["required_input_roles"]:
            if role not in self.refs:
                self.placeholder(role)
        return self.freeze()

    def invoke(self, stage, tool, params, roles):
        baseline = self.ensure_stage(stage)
        run = self.h.create_run(self.actor, self.pid, {"stage": stage, "baseline_id": baseline["id"], "plan": []},
                                "demo-run-" + uuid4().hex)
        call = self.h.submit_invocation(self.actor, self.pid, run["id"], {
            "tool": tool, "params": params,
            "inputs": [{"role": role, "artifact": self.refs[role]} for role in roles]},
            "demo-invoke-" + uuid4().hex)
        self.worker.run_until_idle(max_steps=100)
        call = self.h.get_invocation(self.actor, self.pid, call["id"])
        if call["state"] != "SUCCEEDED" or not call.get("result"):
            raise RuntimeError(f"Demo tool {tool} did not succeed: {call.get('result')}")
        result = call["result"]
        step_no = len(self.steps) + 1
        stem = f"{step_no:02d}-{tool.replace('.', '-')}.synthetic-inputs"
        envelope_path = self.output / (stem + ".envelope.json")
        _json(envelope_path, result)
        exports = []
        for binding in result["output_refs"]:
            role, ref = binding["role"], binding["artifact"]
            self.refs[role] = ref
            meta, data = self.h.read_artifact(self.actor, self.pid, ref["artifact_id"])
            suffix = {"application/json": ".json", "text/markdown": ".md", "text/plain": ".txt"}.get(meta["media_type"], ".bin")
            path = self.output / (stem + "--" + role + suffix)
            path.write_bytes(data)
            exports.append({"role": role, "artifact": ref, "path": str(path)})
        run = self.h.get_run(self.actor, self.pid, run["id"])
        item = {"tool": tool, "run_id": run["id"], "invocation_id": call["id"],
                "execution_state": call["state"], "run_state": run["state"],
                "demo_inputs": "SYNTHETIC", "execution_mode": result["execution_mode"],
                "evidence_class": result["evidence_class"], "envelope": str(envelope_path), "outputs": exports}
        self.steps.append(item)
        return result

    def data(self, role):
        _, data = self.h.read_artifact(self.actor, self.pid, self.refs[role]["artifact_id"])
        return json.loads(data)


def _engineering(h, actor, output):
    case = DemoProject(h, actor, "DEMO 01 · 工程适配器与 MOCK 仿真", output / "engineering")
    case.upload("cad_source", _fixture("scene.mock.json"), label=False)
    case.upload("robot_profile", _fixture("robot.mock.json"), label=False)
    case.upload("process_task", _fixture("process-task.mock.json"), label=False)
    case.placeholder("survey_dataset", reason="工程结构验证输入；不是现场测绘。")
    case.invoke("process_model", "cad.import", {"import_profile": "scene-json.v1"}, ["cad_source"])
    case.invoke("process_model", "scene.validate", {"validation_profile": "structural.v1"}, ["scene"])
    case.invoke("control_simulation", "program.build", {"mode": "draft", "controller_profile": "unverified"},
                ["scene", "robot_profile", "process_task"])
    case.invoke("control_simulation", "simulation.run",
                {"mode": "mock", "capture_video": False, "max_simulated_cycles": 1},
                ["scene", "robot_profile", "program_ir"])
    return {"project_id": case.pid, "steps": case.steps,
            "physical_engineering_validated": False, "video_generated": False,
            "limitation": "仅 scene JSON 结构、草稿 IR 与 MOCK 结果；真实 CAD、运动学/动力学、碰撞及视频采集未接通。"}


def _finance(h, actor, output):
    fixture = _fixture("domain-demo.json")
    steps = {s["tool"]: s for s in fixture["steps"]}
    case = DemoProject(h, actor, "DEMO 02 · 合成财务数据确定性重算", output / "finance")
    derived = {"cost_result", "debt_schedule", "cashflow_result", "loan_match_result"}
    sources = {}
    for step in fixture["steps"]:
        for role, value in step.get("inputs", {}).items():
            if role not in derived:
                sources.setdefault(role, deepcopy(value))
    license_ref = case.upload("synthetic_business_license", {"title": "合成营业执照占位资料", "valid_license": False})
    policy_text = "SYNTHETIC / DEMO：码垛升级贷款；本条目仅验证检索与规则筛选，不是真实银行产品。"
    policy_ref = case.upload("synthetic_policy", policy_text, media_type="text/plain")
    for doc in sources["borrower_profile"].get("documents", []):
        doc.update(artifact_id=license_ref["artifact_id"], sha256=license_ref["sha256"])
    for product in sources["product_snapshot"]["products"]:
        product["source_refs"] = [{**policy_ref, "locator": "line:1"}]
    for role, value in sources.items():
        if role != "publication_manifest":
            case.upload(role, value)
    case.refs["survey_sources"] = case.refs["survey"]
    case.placeholder("requirements")
    case.placeholder("technical_package")
    case.freeze()
    # Entries are not retrievable until an authorized review records a decision.
    knowledge = h.ingest_knowledge(actor, case.pid, {"source_artifact_id": policy_ref["artifact_id"],
        "text": policy_text, "effective_from": "2026-01-01", "effective_to": "2026-12-31"})
    knowledge_review = None
    if hasattr(h, "review_knowledge"):
        knowledge_review = h.review_knowledge(actor, case.pid, knowledge["id"], {
            "expected_revision": knowledge["revision"], "decision": "APPROVE",
            "comment": "DEMO 合成知识条目，仅批准用于隔离测试，不代表有效银行产品。"})
    stage_for = {"documents.parse": "requirements", "knowledge.retrieve": "requirements", "survey.validate": "survey",
                 "cost.calculate": "investment", "loan.schedule": "finance_recalculation", "cashflow.calculate": "investment",
                 "loan.match": "loan_match", "application.prepare": "publication", "report.build": "publication"}
    order = ["documents.parse", "knowledge.retrieve", "survey.validate", "cost.calculate", "loan.schedule",
             "cashflow.calculate", "loan.match", "application.prepare", "report.build"]
    for tool in order:
        step = steps[tool]
        if tool == "application.prepare":
            case.refs["final_cost_result"] = case.refs["cost_result"]
            case.refs["final_cashflow_result"] = case.refs["cashflow_result"]
        if tool == "report.build":
            manifest = deepcopy(sources["publication_manifest"])
            manifest["sections"][0]["source_refs"] = [
                {**case.refs["cost_result"], "locator": "/total_investment"},
                {**case.refs["debt_schedule"], "locator": "/totals/interest"},
                {**case.refs["cashflow_result"], "locator": "/npv"}]
            case.upload("publication_manifest", manifest)
        case.invoke(stage_for[tool], tool, step["params"], list(step.get("inputs", {})))
    cost, debt, cash = (case.data(r) for r in ("cost_result", "debt_schedule", "cashflow_result"))
    actual = {"investment": cost["total_investment"], "interest": debt["totals"]["interest"],
              "project_npv": cash["npv"]["project_fcf"], "equity_npv": cash["npv"]["equity_fcf"],
              "minimum_dscr": cash["minimum_dscr"]}
    if actual != fixture["expected"]:
        raise RuntimeError(f"Deterministic finance fixture mismatch: {actual}")
    return {"project_id": case.pid, "steps": case.steps, "expected": fixture["expected"], "actual": actual,
            "fixture_assertions": "PASS", "knowledge_review_recorded": knowledge_review is not None,
            "bank_submitted": False, "loan_approved": False,
            "interpretation": "财务公式真实计算；所有业务假设均为合成测试值。DSCR 是项目增量口径，并非借款人整体偿债能力。"}


def _workflow(h, actor, output):
    case = DemoProject(h, actor, "DEMO 03 · 十阶段人工复核控制流（合成占位）", output / "workflow")
    produced = {role for node in WORKFLOW["nodes"] for role in node["output_roles"]}
    initial = {role for node in WORKFLOW["nodes"] for role in node["required_input_roles"]} - produced
    for role in sorted(initial):
        case.placeholder(role)
    baseline = case.freeze()
    workflow = h.create_workflow(actor, case.pid, {"name": "SYNTHETIC 十阶段控制流验证",
        "baseline_id": baseline["id"], "stage_plans": {}}, "demo-workflow-" + uuid4().hex)
    records, publish_bindings = [], []
    for node in WORKFLOW["nodes"]:
        current = h.get_workflow(actor, case.pid, workflow["id"])
        run = h.get_run(actor, case.pid, current["runs"][node["node_id"]])
        bindings = []
        for role in node["output_roles"]:
            ref = case.placeholder(role, reason=f"{node['node_id']} {node['stage']} 只验证编排/人工审核门；不是实际交付证据。")
            binding = {"role": role, "artifact": ref}
            bindings.append(binding)
            publish_bindings.append(binding)
        run = h.attach_outputs(actor, case.pid, run["id"], {"expected_revision": run["revision"], "bindings": bindings})
        review = h.submit_review(actor, case.pid, run["id"], {"expected_revision": run["revision"],
            "target_refs": [b["artifact"] for b in bindings], "decision": "APPROVE",
            "comment": WARNING + " 本次签署仅确认合成占位资料可用于控制流测试，禁止外发。"})
        records.append({"node_id": node["node_id"], "stage": node["stage"], "run_id": run["id"],
                        "review_id": review["id"], "demo_exception": review["demo_exception"],
                        "state": review["run_state"], "artifact_bindings": bindings})
    completed = h.get_workflow(actor, case.pid, workflow["id"])
    if completed["state"] != "SUCCEEDED" or not all(r["demo_exception"] for r in records):
        raise RuntimeError("DEMO control-flow review chain did not finish as declared")
    publication = h.create_publication(actor, case.pid, {"audience": "internal", "bindings": publish_bindings},
                                       "demo-publication-" + uuid4().hex)
    _json(output / "workflow" / "synthetic-review-chain.json", records)
    _json(output / "workflow" / "internal-publication.json", publication)
    return {"project_id": case.pid, "workflow_id": completed["id"], "control_flow_state": completed["state"],
            "all_reviews_are_demo_exceptions": True, "nodes": records,
            "publication_id": publication["id"], "publication_audience": "internal",
            "real_project_delivered": False, "bank_submitted": False, "real_video_produced": False}


def run_demo(output_dir: str | Path | None = None) -> dict[str, Any]:
    """Return a one-time bootstrap token; never persist it in exported reports."""
    if output_dir is None:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        output_dir = Path(".harness-demo") / (stamp + "-" + uuid4().hex[:6])
    output = Path(output_dir).expanduser().resolve()
    if output.exists() and any(output.iterdir()):
        raise ValueError("演示输出目录必须为空；请指定新的路径，避免修改已有项目数据。")
    output.mkdir(parents=True, exist_ok=True)
    state = output / "state"
    # Never inherit database/model/payment credentials from the user's environment.
    settings = Settings(database_url=f"sqlite:///{state / 'harness.db'}", data_dir=state, environment="demo",
                        seedance_enabled=False, seedance_api_key="", seedance_model="")
    harness = Harness(settings)
    bootstrap = harness.bootstrap("SYNTHETIC 演示租户", "DEMO 管理员")
    actor = harness.authenticate(bootstrap["token"])
    summary = {"schema_version": "1.0.0", "demo_only": True, "input_data_class": "SYNTHETIC",
               "warning": WARNING, "created_at": datetime.now(timezone.utc).isoformat(),
               "output_dir": str(output), "state_dir": str(state), "tenant_id": bootstrap["tenant_id"],
               "external_calls": 0, "real_robot_control": False, "bank_submission": False}
    try:
        summary["engineering"] = _engineering(harness, actor, output)
        summary["finance"] = _finance(harness, actor, output)
        summary["workflow"] = _workflow(harness, actor, output)
        summary["execution_status"] = "COMPLETED"
    except Exception as exc:
        summary["execution_status"] = "FAILED"
        summary["error"] = {"type": type(exc).__name__, "message": str(exc)}
        _json(output / "demo_summary.json", summary)
        raise
    _json(output / "demo_summary.json", summary)
    finance = summary["finance"]["actual"]
    report = f"# Engineering Harness 本地演示结果\n\n{WARNING}\n\n"
    report += "演示实际通过持久化 Harness 和 Worker 运行。外部网络、付费视频和银行接口调用次数为 0。\n\n"
    report += "## 已验证的行为\n\n"
    report += "- 工程项目：JSON 场景导入、结构检查、草稿 IR 和 MOCK 仿真；公共结果信封与原始工件均已导出。\n"
    report += "- 财务项目：原始合成来源经实际工具计算，上一步真实产物作为下一步输入，未用 fixture 的预计算副本替代。\n"
    report += "- 控制流项目：10 个阶段分别绑定合成 JSON 占位产出、记录精确哈希审核，完成 internal 发布清单。所有审核是 DEMO 特例。\n\n"
    report += "## 合成财务场景的计算断言\n\n| 项目 | 计算值 |\n|---|---:|\n"
    for label, key in (("投资额（CNY）", "investment"), ("利息总额（CNY）", "interest"),
                       ("项目 NPV（CNY）", "project_npv"), ("股权 NPV（CNY）", "equity_npv"), ("最小项目增量 DSCR", "minimum_dscr")):
        report += f"| {label} | {finance[key]} |\n"
    report += "\n这些结果只验证公式与数据链路。没有真实企业、市场报价、完整授信资料或银行承诺；DSCR 不是借款人整体口径。\n\n"
    report += "## 实际边界\n\n没有真实 SOLIDWORKS 转换、动力学/碰撞验收、实际视频、贷款获批或放款。simulation_video/approved_video 在控制流演示中是带明确标识的 JSON 占位工件，不是伪造的视频文件。\n\n"
    report += "所有公共结果信封位于 engineering/ 和 finance/；精确工件与审计日志保存在 state/。demo_summary.json 不包含访问令牌。\n"
    (output / "demo_report.md").write_text(report, encoding="utf-8")
    return {"summary": summary, "token": bootstrap["token"]}
