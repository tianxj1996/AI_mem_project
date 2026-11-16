"""Freeze a site CAD handoff and queue conversion without a customer editor."""
from pathlib import PurePath
import json

from .contracts import CLEARANCE, NODES
from .errors import HarnessError


def default_stage_plans():
    """Internal review gates still separate conversion, process work and testing."""
    return {
        "T03": [{"tool": "oip.cad_convert", "params": {}}],
        "T04": [{"tool": "oip.project_test", "params": {}}],
    }


class CadIntakeMixin:
    def create_cad_intake(self, actor, pid, payload, idempotency_key):
        with self.db.transaction() as u:
            project, member = self._scope(u, actor, pid, write=True)
            if not set(member["roles"]) & {"field_engineer", "project_manager"}:
                raise HarnessError("FIELD_ROLE_REQUIRED", "现场人员或项目负责人才能受理 CAD。", 403)

            def action():
                if payload.get("expected_revision") != project["revision"]:
                    raise HarnessError("STALE_REVISION", "项目已更新，请刷新后提交。", 409)
                axis = payload.get("source_up_axis")
                unit = payload.get("declared_length_unit")
                if axis not in {"Y", "Z"} or unit not in {"mm", "cm", "m"}:
                    raise HarnessError("CAD_COORDINATES_REQUIRED", "必须声明 CAD 竖直轴及长度单位。")
                bindings = self._bindings(u, actor, pid, [
                    {"role": "cad_source", "artifact": payload.get("cad_ref", {})},
                    {"role": "survey_dataset", "artifact": payload.get("survey_ref", {})},
                ])
                refs = self._map(bindings)
                cad = self._artifact(u, actor, pid, refs["cad_source"]["artifact_id"])
                if PurePath(cad["filename"]).suffix.lower() not in {".step", ".stp"}:
                    raise HarnessError("CAD_FORMAT_UNSUPPORTED", "后台入口目前接受 STEP/STP；原生装配请先导出 STEP。")
                data = self._read_asset(cad)
                if not data.lstrip().startswith(b"ISO-10303-21;"):
                    raise HarnessError("CAD_SIGNATURE_INVALID", "文件不是 STEP Part 21 数据。")
                publications = [p for p in u.find("publication", actor.tenant_id, pid) if p["audience"] == "customer"]
                change_id = payload.get("approved_change_request_id")
                change = None
                if publications or change_id:
                    if not change_id:
                        raise HarnessError("CHANGE_APPROVAL_REQUIRED", "已交付项目须先审批变更申请，再生成新版本。", 409)
                    change = self._entity(u, actor, pid, change_id, "change_request")
                    source = self._entity(u, actor, pid, change["publication_id"], "publication")
                    if (change["state"] != "APPROVED" or change.get("intake_id")
                            or change["manifest_hash"] != source["manifest_hash"]
                            or source["audience"] != "customer"
                            or (publications and source["id"] != publications[-1]["id"])):
                        raise HarnessError("CHANGE_APPROVAL_INVALID", "变更批准已使用、已失效或不属于最新交付版本。", 409)
                    reviewer = u.get(change.get("decision_by"), "user")
                    if not reviewer or not reviewer.get("enabled"):
                        raise HarnessError("CHANGE_APPROVAL_INVALID", "变更审批人已失效，需要重新审批。", 409)
                    try:
                        _, reviewer_member = self._scope(u, self._principal(reviewer), pid, write=True)
                        if "project_manager" not in reviewer_member["roles"]:
                            raise HarnessError("FORBIDDEN", "变更审批人已撤权。", 403)
                    except HarnessError:
                        raise HarnessError("CHANGE_APPROVAL_INVALID", "变更审批人已撤权，需要重新审批。", 409)
                # The project owner is the service coordinator. The field submitter
                # never acquires the owner's general process/finance permissions.
                owner = u.get(project["owner_id"], "user")
                if not owner:
                    raise HarnessError("COORDINATOR_UNAVAILABLE", "需要有效的项目负责人。", 409)
                coordinator = self._principal(owner)
                self._stage_scope(u, coordinator, pid, "process_model")
                self._bindings(u, coordinator, pid, bindings)
                classification = max(
                    (u.get(b["artifact"]["artifact_id"], "artifact")["classification"] for b in bindings),
                    key=lambda value: CLEARANCE[value])
                manifest = self._put_asset(u, actor, pid, "cad-intake.json", json.dumps({
                    "schema_version": "2.0.0", "source_sha256": cad["sha256"], "cad_ref": refs["cad_source"],
                    "survey_ref": refs["survey_dataset"], "source_up_axis": axis,
                    "declared_length_unit": unit, "backend": "open-industry-project",
                    "engineering_approval": False,
                }, ensure_ascii=False).encode(), "application/json", "cad_manifest", classification,
                    {"origin": "CAD_INTAKE", "evidence_class": "PROVIDED"})
                bindings.append({"role": "cad_manifest", "artifact": self.ref(manifest)})
                downstream = {stage for stage, node in NODES.items() if int(node["node_id"][1:]) >= 3}
                retired_roles = {role for stage in downstream for role in NODES[stage]["output_roles"]}
                retired_roles.update({"model_glb", "cad_conversion_report", "oip_test_report"})
                for previous in u.find("run", actor.tenant_id, pid):
                    if previous["stage"] in downstream:
                        retired_roles.update(b["role"] for b in previous["outputs"])
                baseline = self._baseline(u, coordinator, pid, {
                    "name": "现场 CAD 受理", "parent_baseline_id": project["current_baseline_id"],
                    "change_kind": "REVISION" if project["current_baseline_id"] else "INITIAL", "bindings": bindings,
                    "_retired_roles": sorted(retired_roles)})
                self._promote(u, coordinator, project, baseline)
                retired = []
                for previous in u.find("run", actor.tenant_id, pid):
                    if previous["stage"] in downstream:
                        previous["validity"] = "STALE"
                        u.save(previous)
                        retired.append(previous["id"])
                if retired:
                    u.emit(actor.tenant_id, pid, "cad_intake.downstream_invalidated", baseline["id"], actor.user_id,
                           {"run_ids": retired, "removed_roles": sorted(retired_roles)})
                run = self._new_run(u, coordinator, pid, {
                    "stage": "process_model", "baseline_id": baseline["id"],
                    "plan": default_stage_plans()["T03"]})
                # Freeze all handoff dependencies before the worker claims them.
                run["consumed_baseline_refs"].update(self._map(bindings))
                run = u.save(run)
                intake = u.add("cad_intake", actor.tenant_id, pid, {
                    "baseline_id": baseline["id"], "run_id": run["id"], "cad_ref": refs["cad_source"],
                    "submitted_by": actor.user_id, "execution_mode": "BACKGROUND",
                    "backend": "open-industry-project", "approved_change_request_id": change_id,
                    "customer_editable": False,
                    "next_gate": "PROCESS_CONFIGURATION_AND_REVIEW",
                })
                if change:
                    change.update(state="CONSUMED", intake_id=intake["id"], run_id=run["id"])
                    u.save(change)
                u.emit(actor.tenant_id, pid, "cad_intake.queued", intake["id"], actor.user_id,
                       {"baseline_id": baseline["id"], "run_id": run["id"], "backend": intake["backend"]})
                return intake

            result = self._idem(u, f"{actor.tenant_id}:{pid}:cad-intake", idempotency_key, payload, action)
            self._can_read_run(u, actor, pid, self._entity(u, actor, pid, result["run_id"], "run"))
            return result

    def get_cad_intake(self, actor, pid, intake_id):
        with self.db.transaction(False) as u:
            self._scope(u, actor, pid)
            intake = self._entity(u, actor, pid, intake_id, "cad_intake")
            run = self._entity(u, actor, pid, intake["run_id"], "run")
            self._can_read_run(u, actor, pid, run)
            return {**intake, "state": run["state"], "validity": run["validity"],
                    "missing_output_roles": run.get("missing_output_roles", []), "last_error": run["last_error"]}
