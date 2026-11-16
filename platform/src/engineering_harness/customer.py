"""Release-only customer projection. Customers never enter the internal service scope."""
from __future__ import annotations

from .contracts import CLEARANCE
from .errors import HarnessError
from .storage import now


class CustomerDeliveryMixin:
    def _internal_user(self, u, actor):
        user = self._user(u, actor)
        if user.get("account_type") == "customer" or any(
                m["user_id"] == actor.user_id and "customer" in m["roles"]
                for m in u.find("membership", actor.tenant_id)):
            raise HarnessError("CUSTOMER_PORTAL_ONLY", "客户账号仅可访问已发布成果与变更申请。", 403)
        return user

    def _validate_customer_membership(self, u, user, roles):
        history = [m for m in u.find("membership", user["tenant_id"]) if m["user_id"] == user["id"]]
        is_customer = user.get("account_type") == "customer" or any("customer" in m["roles"] for m in history)
        if "customer" in roles:
            if set(roles) != {"customer"} or user["tenant_admin"] or any(set(m["roles"]) != {"customer"} for m in history):
                raise HarnessError("CUSTOMER_ROLE_EXCLUSIVE", "客户必须使用独立账号，不能与内部角色混用。", 409)
            if not is_customer:
                user["account_type"] = "customer"
                u.save(user)
        elif is_customer:
            raise HarnessError("CUSTOMER_ROLE_EXCLUSIVE", "客户账号不能分配内部角色；请使用独立内部账号。", 409)

    def _customer_scope(self, u, actor, pid):
        self._user(u, actor)
        project = u.get(pid, "project")
        memberships = [m for m in u.find("membership", actor.tenant_id, pid)
                       if m["user_id"] == actor.user_id and m["enabled"] and set(m["roles"]) == {"customer"}]
        if not project or project["tenant_id"] != actor.tenant_id or not memberships:
            raise HarnessError("NOT_FOUND", "客户项目不可访问。", 404)
        return project, memberships[0]

    def _customer_publication(self, u, actor, pid, publication_id):
        _, member = self._customer_scope(u, actor, pid)
        release = self._entity(u, actor, pid, publication_id, "publication")
        if release.get("audience") != "customer" or release.get("demo_only"):
            raise HarnessError("NOT_FOUND", "交付版本不可访问。", 404)
        selected = {(b["artifact"]["artifact_id"], b["artifact"]["sha256"]) for b in release["bindings"]}
        reviews = [u.get(rid, "review") for rid in release["review_ids"]]
        if not any(r and r["decision"] == "APPROVE" and r.get("gate") == "publication.authorize"
                   and not r.get("demo_exception") and self._review_current(u, r)
                   and selected <= {(v["artifact_id"], v["sha256"]) for v in r["target_refs"]} for r in reviews):
            raise HarnessError("RELEASE_UNAVAILABLE", "此版本需要重新确认后才能查看。", 409)
        assets = []
        for binding in release["bindings"]:
            asset = self._entity(u, actor, pid, binding["artifact"]["artifact_id"], "artifact")
            if asset["sha256"] != binding["artifact"]["sha256"]:
                raise HarnessError("HASH_MISMATCH", "交付成果完整性校验失败。", 409)
            if CLEARANCE[asset["classification"]] > CLEARANCE[member["clearance"]]:
                raise HarnessError("NOT_FOUND", "交付版本不可访问。", 404)
            assets.append((binding, asset))
        return release, assets

    def _customer_release_view(self, release, assets):
        return {"id": release["id"], "manifest_hash": release["manifest_hash"],
                "created_at": release["created_at"], "read_only": True,
                "disclaimer": release["disclaimer"],
                "artifacts": [{"role": binding["role"], "filename": asset["filename"], **self.ref(asset)}
                              for binding, asset in assets]}

    def list_customer_projects(self, actor):
        with self.db.transaction(False) as u:
            self._user(u, actor)
            ids = {m["project_id"] for m in u.find("membership", actor.tenant_id)
                   if m["user_id"] == actor.user_id and m["enabled"] and set(m["roles"]) == {"customer"}}
            return {"items": [{"id": p["id"], "name": p["name"]} for p in u.find("project", actor.tenant_id) if p["id"] in ids]}

    def get_customer_project(self, actor, pid):
        with self.db.transaction(False) as u:
            project, _ = self._customer_scope(u, actor, pid)
            releases = []
            for item in u.find("publication", actor.tenant_id, pid):
                try:
                    release, assets = self._customer_publication(u, actor, pid, item["id"])
                    releases.append(self._customer_release_view(release, assets))
                except HarnessError as exc:
                    if exc.code not in {"NOT_FOUND", "RELEASE_UNAVAILABLE"}:
                        raise
            return {"id": pid, "name": project["name"], "status": "RESULTS_AVAILABLE" if releases else "PREPARING",
                    "publications": releases, "read_only": True}

    def get_customer_publication(self, actor, pid, publication_id):
        with self.db.transaction(False) as u:
            return self._customer_release_view(*self._customer_publication(u, actor, pid, publication_id))

    def read_customer_artifact(self, actor, pid, publication_id, aid):
        with self.db.transaction(False) as u:
            _, assets = self._customer_publication(u, actor, pid, publication_id)
            for _, asset in assets:
                if asset["id"] == aid:
                    return {"filename": asset["filename"], **self.ref(asset)}, self._read_asset(asset)
            raise HarnessError("NOT_FOUND", "文件不属于此交付版本。", 404)

    @staticmethod
    def _customer_change_view(request):
        return {k: request[k] for k in ("id", "publication_id", "manifest_hash", "reason", "state", "created_at")}

    def create_customer_change_request(self, actor, pid, payload, idempotency_key):
        with self.db.transaction() as u:
            self._customer_scope(u, actor, pid)
            def action():
                release, _ = self._customer_publication(u, actor, pid, payload.get("publication_id"))
                if payload.get("manifest_hash") != release["manifest_hash"]:
                    raise HarnessError("RELEASE_VERSION_MISMATCH", "请基于当前查看的交付版本提交变更申请。", 409)
                reason = payload.get("reason")
                if not isinstance(reason, str) or not reason.strip() or len(reason) > 5000:
                    raise HarnessError("INVALID_CHANGE_REQUEST", "请填写不超过 5000 字的变更原因。", 422)
                request = u.add("change_request", actor.tenant_id, pid, {
                    "publication_id": release["id"], "manifest_hash": release["manifest_hash"],
                    "reason": reason.strip(), "requested_by": actor.user_id, "state": "SUBMITTED"})
                u.emit(actor.tenant_id, pid, "change_request.submitted", request["id"], actor.user_id,
                       {"publication_id": release["id"], "manifest_hash": release["manifest_hash"]})
                return self._customer_change_view(request)
            return self._idem(u, f"{actor.tenant_id}:{pid}:{actor.user_id}:customer-change", idempotency_key, payload, action)

    def list_customer_change_requests(self, actor, pid):
        with self.db.transaction(False) as u:
            self._customer_scope(u, actor, pid)
            return {"items": [self._customer_change_view(r) for r in u.find("change_request", actor.tenant_id, pid)
                              if r["requested_by"] == actor.user_id]}

    def list_change_requests(self, actor, pid):
        with self.db.transaction(False) as u:
            self._scope(u, actor, pid)
            return {"items": u.find("change_request", actor.tenant_id, pid)}

    def decide_change_request(self, actor, pid, request_id, payload):
        with self.db.transaction() as u:
            _, member = self._scope(u, actor, pid, write=True)
            if "project_manager" not in member["roles"]:
                raise HarnessError("FORBIDDEN", "只有项目负责人可以审批方案变更。", 403)
            request = self._entity(u, actor, pid, request_id, "change_request")
            self._expect(request, payload)
            if request["state"] != "SUBMITTED":
                raise HarnessError("CHANGE_ALREADY_DECIDED", "变更申请已处理。", 409)
            if payload.get("decision") not in {"APPROVE", "REJECT"} or not str(payload.get("comment", "")).strip():
                raise HarnessError("INVALID_REVIEW", "请提供明确决定和审批意见。", 422)
            request.update(state="APPROVED" if payload["decision"] == "APPROVE" else "REJECTED",
                           decision_by=actor.user_id, decision_comment=str(payload["comment"])[:5000], decided_at=now())
            request = u.save(request)
            u.emit(actor.tenant_id, pid, "change_request.decided", request["id"], actor.user_id, {"state": request["state"]})
            return request
