"""HTTP boundary tests: auth, body contracts, download safety and queuing only."""
from __future__ import annotations

import hashlib
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from engineering_harness.api import create_app
from engineering_harness.config import Settings
from engineering_harness.errors import HarnessError


class FakeHarness:
    """A deterministic service seam; actual persistence is tested in test_service."""
    def __init__(self):
        self.calls = []
        self.blob = b"source file"

    def authenticate(self, token):
        if token != "test-token":
            raise HarnessError("UNAUTHENTICATED", "Invalid token", 401)
        return SimpleNamespace(tenant_id="tenant-server", user_id="actor-server")

    def list_projects(self, actor):
        return {"items": [{"id": "prj-1", "name": "示例项目"}]}

    def create_project(self, actor, payload):
        self.calls.append(("create_project", actor, payload))
        return {"id": "prj-1", **payload}

    def create_run(self, actor, project_id, payload, key):
        self.calls.append(("create_run", actor, project_id, payload, key))
        return {"id": "run-1", "state": "READY", "revision": 1, "project_id": project_id}

    def upload_artifact(self, actor, project_id, filename, data, media_type, kind, classification):
        self.calls.append(("upload", actor, project_id, filename, data, media_type, kind, classification))
        return {"id": "artifact-1", "sha256": hashlib.sha256(data).hexdigest(), "filename": filename}

    def read_artifact(self, actor, project_id, artifact_id):
        self.calls.append(("read_artifact", actor, project_id, artifact_id))
        return {"filename": '../../报告\r\nX-Injected: evil.html', "media_type": "text/html"}, self.blob

    def list_events(self, actor, project_id, after=0, limit=100):
        self.calls.append(("events", actor, project_id, after, limit))
        return {"items": [], "next_cursor": after}

    def submit_review(self, actor, project_id, run_id, payload):
        self.calls.append(("review", actor, project_id, run_id, payload))
        return {"id": "review-1", "decision": payload["decision"]}

    def __getattr__(self, name):
        def call(*args, **kwargs):
            self.calls.append((name, *args, kwargs))
            return {"id": name + "-1", "items": []}
        return call


@pytest.fixture
def harness():
    return FakeHarness()


@pytest.fixture
def client(tmp_path, harness):
    settings = Settings(database_url=f"sqlite:///{tmp_path / 'test.db'}", data_dir=tmp_path,
                        max_upload_bytes=64)
    with TestClient(create_app(settings, harness)) as client:
        yield client


AUTH = {"Authorization": "Bearer test-token"}
IDEM = {**AUTH, "Idempotency-Key": "test-request-001"}


def test_health_and_workbench_are_public_without_exposing_settings(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["environment"] == "demo"
    assert "api_key" not in response.text and "database_url" not in response.text
    page = client.get("/")
    assert page.status_code == 200
    assert "AI 工程科" in page.text
    assert "localStorage" not in page.text and "sessionStorage" not in page.text
    assert "innerHTML" not in page.text
    assert "sha256-" in page.headers["content-security-policy"]
    assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
    assert page.headers["x-content-type-options"] == "nosniff"
    assert client.post("/api/v1/bootstrap", json={}).status_code == 404


@pytest.mark.parametrize("header", [{}, {"Authorization": "Basic test-token"},
                                     {"Authorization": "Bearer wrong"},
                                     {"Authorization": "Bearer "}])
def test_authentication_required(client, header):
    response = client.get("/api/v1/projects", headers=header)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json()["trace_id"]


def test_authenticated_read_and_server_principal(client, harness):
    assert client.get("/api/v1/projects", headers=AUTH).json()["items"][0]["id"] == "prj-1"
    response = client.post("/api/v1/projects", headers=AUTH, json={"name": "码垛改造"})
    assert response.status_code == 201
    assert harness.calls[-1][1].tenant_id == "tenant-server"
    assert harness.calls[-1][1].user_id == "actor-server"
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("field", ["tenant_id", "actor_id", "principal", "request_context", "reviewer_id"])
def test_reject_client_identity_overrides(client, harness, field):
    response = client.post("/api/v1/projects", headers=AUTH, json={"name": "x", field: "attacker"})
    assert response.status_code == 422
    assert response.json()["code"] == "TRUSTED_CONTEXT_OVERRIDE"
    assert not harness.calls


@pytest.mark.parametrize("body", [b'[]', b'null', b'{"amount":NaN}', b'{"amount":Infinity}',
                                   b'{"amount":1e999}', b'{bad'])
def test_json_object_and_finite_values_required(client, body):
    response = client.post("/api/v1/projects", headers={**AUTH, "Content-Type": "application/json"}, content=body)
    assert response.status_code == 422


def test_media_type_and_json_limit(client):
    assert client.post("/api/v1/projects", headers=AUTH, content="abc").status_code == 415
    # For a small upload cap the advertised global request cap rejects earlier.
    response = client.post("/api/v1/projects", headers={**AUTH, "Content-Type": "application/json"},
                           content=b'{"value":"' + b'a' * (2 * 1024 * 1024) + b'"}')
    assert response.status_code == 413


@pytest.mark.parametrize("path", ["runs", "workflows", "publications", "runs/run-1/invocations", "runs/run-1/reruns"])
def test_idempotency_key_required_for_queued_and_publication_writes(client, path):
    payload = {"runs": {"stage": "requirements", "baseline_id": "base-1"},
               "workflows": {"baseline_id": "base-1"},
               "publications": {"bindings": [{"role": "requirements", "artifact": {"artifact_id": "a", "sha256": "a" * 64}}]},
               "runs/run-1/invocations": {"tool": "documents.parse"},
               "runs/run-1/reruns": {}}[path]
    response = client.post("/api/v1/projects/prj-1/" + path, headers=AUTH, json=payload)
    assert response.status_code == 422
    assert response.json()["code"] == "IDEMPOTENCY_KEY_REQUIRED"


def test_run_is_accepted_not_executed_in_http_process(client, harness):
    payload = {"stage": "requirements", "baseline_id": "base-1", "plan": []}
    response = client.post("/api/v1/projects/prj-1/runs", headers=IDEM, json=payload)
    assert response.status_code == 202
    assert response.json()["state"] == "READY"
    assert harness.calls[-1][0] == "create_run"
    assert harness.calls[-1][-1] == "test-request-001"
    assert len(harness.calls) == 1
    assert client.post("/api/v1/execute", headers=IDEM, json={}).status_code == 404


def test_upload_digest_and_size_limit(client, harness):
    response = client.post("/api/v1/projects/prj-1/artifacts", headers=AUTH,
                           files={"file": ("survey.txt", b"hello", "text/plain")},
                           data={"kind": "survey_source", "classification": "INTERNAL"})
    assert response.status_code == 201
    assert response.json()["sha256"] == hashlib.sha256(b"hello").hexdigest()
    assert harness.calls[-1][-2:] == ("survey_source", "INTERNAL")
    response = client.post("/api/v1/projects/prj-1/artifacts", headers=AUTH,
                           files={"file": ("large.bin", b"a" * 65)})
    assert response.status_code == 413
    assert response.json()["code"] == "UPLOAD_TOO_LARGE"


def test_download_is_authorized_attachment_and_does_not_execute_html(client, harness):
    assert client.get("/api/v1/projects/prj-1/artifacts/art-1/content").status_code == 401
    response = client.get("/api/v1/projects/prj-1/artifacts/art-1/content", headers=AUTH)
    assert response.content == harness.blob
    assert response.headers["content-type"] == "application/octet-stream"
    assert response.headers["content-disposition"].startswith("attachment;")
    assert "\r" not in response.headers["content-disposition"]
    assert "\n" not in response.headers["content-disposition"]
    assert "x-injected" not in response.headers
    assert "../" not in response.headers["content-disposition"]


def test_review_passes_exact_revision_and_hash_targets(client, harness):
    payload = {"expected_revision": 3, "target_refs": [{"artifact_id": "art-1", "sha256": "a" * 64}],
               "decision": "APPROVE", "comment": "核验完成"}
    response = client.post("/api/v1/projects/prj-1/runs/run-1/reviews", headers=AUTH, json=payload)
    assert response.status_code == 201
    assert harness.calls[-1][-1] == payload
    assert harness.calls[-1][1].user_id == "actor-server"


def test_event_cursor_validation(client, harness):
    response = client.get("/api/v1/projects/prj-1/events?after=17&limit=30", headers=AUTH)
    assert response.json()["next_cursor"] == 17
    assert harness.calls[-1][-2:] == (17, 30)
    assert client.get("/api/v1/projects/prj-1/events?after=-1", headers=AUTH).status_code == 422
    assert client.get("/api/v1/projects/prj-1/events?limit=501", headers=AUTH).status_code == 422


def test_validation_errors_do_not_echo_raw_inputs(client):
    response = client.get("/api/v1/projects/prj-1/events?after=secret-string", headers=AUTH)
    assert response.status_code == 422
    assert "secret-string" not in response.text
    assert response.json()["details"]["errors"][0]["location"] == ["query", "after"]


def test_strict_request_types_and_reserved_internal_fields(client):
    invalid = [
        {"stage": "requirements", "baseline_id": "base-1", "plan": ["bad"]},
        {"stage": "requirements", "baseline_id": "base-1", "plan": [{"tool": "documents.parse", "params": []}]},
        {"stage": "requirements", "baseline_id": "base-1", "_plan_step": 999},
        {"stage": "requirements", "baseline_id": "base-1", "unexpected_option": True},
    ]
    for payload in invalid:
        assert client.post("/api/v1/projects/prj-1/runs", headers=IDEM, json=payload).status_code == 422
    response = client.post("/api/v1/projects/prj-1/runs/run-1/cancel", headers=AUTH,
                           json={"expected_revision": True})
    assert response.status_code == 422


def test_real_service_http_lifecycle_and_cross_tenant_isolation(tmp_path):
    from engineering_harness.service import Harness
    settings = Settings(database_url=f"sqlite:///{tmp_path / 'real.db'}", data_dir=tmp_path / "data")
    harness = Harness(settings)
    admin = harness.bootstrap("甲租户", "甲管理员")
    stranger = harness.bootstrap("乙租户", "乙管理员")
    auth = {"Authorization": "Bearer " + admin["token"]}
    other = {"Authorization": "Bearer " + stranger["token"]}
    with TestClient(create_app(settings, harness)) as client:
        project = client.post("/api/v1/projects", headers=auth,
                              json={"name": "码垛改造验证", "budget": "100.00"}).json()
        prefix = "/api/v1/projects/" + project["id"]
        assert client.get(prefix, headers=other).status_code == 404
        uploaded = client.post(prefix + "/artifacts", headers=auth,
                               files={"file": ("requirements.txt", "需求已确认".encode(), "text/plain")}).json()
        assert client.get(prefix + "/artifacts/" + uploaded["id"] + "/content", headers=other).status_code == 404
        ref = {"artifact_id": uploaded["id"], "sha256": uploaded["sha256"]}
        baseline = client.post(prefix + "/baselines", headers=auth,
                               json={"name": "初始基线", "change_kind": "INITIAL", "bindings": []}).json()
        run_payload = {"stage": "requirements", "baseline_id": baseline["id"], "plan": []}
        request_auth = {**auth, "Idempotency-Key": "integration-run-001"}
        response = client.post(prefix + "/runs", headers=request_auth, json=run_payload)
        assert response.status_code == 202, response.text
        run = response.json()
        assert run["state"] == "READY"
        repeated = client.post(prefix + "/runs", headers=request_auth, json=run_payload)
        assert repeated.json()["id"] == run["id"]
        conflict = client.post(prefix + "/runs", headers=request_auth, json={**run_payload, "stage": "survey"})
        assert conflict.status_code == 409
        run_path = prefix + "/runs/" + run["id"]
        context = client.get(run_path + "/context", headers=auth)
        assert context.status_code == 200 and context.json()["environment"] == "demo"
        attached = client.post(run_path + "/outputs", headers=auth,
                               json={"expected_revision": run["revision"], "bindings": [{"role": "requirements", "artifact": ref}]})
        assert attached.status_code == 201, attached.text
        run = attached.json()
        review_body = {"expected_revision": run["revision"], "target_refs": [ref],
                       "decision": "APPROVE", "comment": "演示环境核验需求输出"}
        stale = client.post(run_path + "/reviews", headers=auth,
                            json={**review_body, "expected_revision": run["revision"] - 1})
        assert stale.status_code == 409
        reviewed = client.post(run_path + "/reviews", headers=auth, json=review_body)
        assert reviewed.status_code == 201, reviewed.text
        assert reviewed.json()["demo_exception"] is True
        final = client.get(run_path, headers=auth).json()
        assert final["state"] == "SUCCEEDED"
        events = client.get(prefix + "/events", headers=auth).json()
        assert events["items"] and events["next_cursor"] > 0
        assert client.get(prefix + "/events", headers=other).status_code == 404
        assert client.get(prefix + "/runs/" + run["id"], headers=other).status_code == 404


def test_chunked_request_limit_without_content_length(client):
    def chunks():
        yield b'{"name":"'
        for _ in range(20):
            yield b'a' * 65536
        yield b'"}'
    response = client.post("/api/v1/projects", headers={**AUTH, "Content-Type": "application/json"},
                           content=chunks())
    assert response.status_code == 413
    assert response.json()["code"] == "REQUEST_TOO_LARGE"


@pytest.mark.parametrize("path,payload,method", [
    ("runs/run-1/input-reviews", {"expected_revision": 2, "tool": "video.create", "params": {},
                                  "inputs": [], "max_cost": "10.00", "decision": "APPROVE", "comment": "授权上限"}, "approve_tool_input"),
    ("invocations/inv-1/reconcile", {"expected_revision": 2, "outcome": "FAILED",
                                    "evidence_ref": {"artifact_id": "a", "sha256": "a" * 64},
                                    "actual_cost": "0.00", "comment": "提供商回执核对"}, "reconcile_invocation"),
    ("artifacts/art-1/media-registrations", {"simulation_result_ref": {"artifact_id": "a", "sha256": "a" * 64},
                                           "duration_s": 6.0}, "register_media"),
    ("knowledge/k-1/reviews", {"expected_revision": 2, "decision": "APPROVE", "comment": "知识来源核验"}, "review_knowledge"),
])
def test_additional_governance_routes_are_authenticated(client, harness, path, payload, method):
    assert client.post("/api/v1/projects/prj-1/" + path, json=payload).status_code == 401
    response = client.post("/api/v1/projects/prj-1/" + path, headers=AUTH, json=payload)
    assert response.status_code in {200, 201}, response.text
    assert harness.calls[-1][0] == method
    assert harness.calls[-1][1].user_id == "actor-server"
    assert harness.calls[-1][-2] == payload


def test_planner_http_context_proposal_and_apply(tmp_path):
    from engineering_harness.service import Harness
    settings = Settings(database_url=f"sqlite:///{tmp_path / 'planner.db'}", data_dir=tmp_path / "objects")
    h = Harness(settings)
    auth = {"Authorization": "Bearer " + h.bootstrap()["token"]}
    with TestClient(create_app(settings, h)) as client:
        project = client.post("/api/v1/projects", headers=auth, json={"name": "HTTP proposal"}).json()
        path = "/api/v1/projects/" + project["id"]
        baseline = client.post(path + "/baselines", headers=auth, json={"bindings": []}).json()
        run = client.post(path + "/runs", headers={**auth, "Idempotency-Key": "planner-run-001"},
                          json={"stage": "requirements", "baseline_id": baseline["id"]}).json()
        run_path = path + "/runs/" + run["id"]
        context = client.get(run_path + "/planner-context", headers=auth).json()
        assert len(context["context_hash"]) == 64
        payload = {"context_hash": context["context_hash"], "response": {
            "decision": "ASK_HUMAN", "reason": "缺少现场数据", "steps": [], "missing_fields": ["现场数据"]}}
        assert client.post(run_path + "/proposals", headers=auth, json=payload).status_code == 422
        response = client.post(run_path + "/proposals", headers={**auth, "Idempotency-Key": "planner-proposal-001"}, json=payload)
        assert response.status_code == 201, response.text
        proposal = response.json()
        assert proposal["state"] == "VALIDATED"
        applied = client.post(run_path + "/proposals/" + proposal["id"] + "/apply", headers=auth,
                              json={"expected_revision": run["revision"]})
        assert applied.status_code == 200, applied.text
        assert applied.json()["state"] == "WAITING_INPUT"
