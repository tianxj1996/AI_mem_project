import hashlib
import json
import socket

import httpx
import pytest

from engineering_harness.config import Settings
from engineering_harness.errors import ToolError
from engineering_harness.protocol import AssetInput, ToolContext
from engineering_harness.tools import video


def asset(role, data):
    raw = json.dumps(data).encode()
    return AssetInput(role, role, hashlib.sha256(raw).hexdigest(), "application/json", raw)


def context(tmp_path):
    cfg = Settings(seedance_enabled=True, seedance_api_key="secret-never-log", seedance_model="deployment-model",
                   seedance_allowed_media_hosts=("media.example.com", "result.example.com"))
    inputs = {"shot_plan": asset("shot_plan", {"shots": [{"shot_id": "s1", "prompt": "参考仿真展示码垛", "review_status": "APPROVED",
              "duration": 6, "ratio": "16:9", "resolution": "720p"}]}),
              "reference_media": asset("reference_media", {"items": [{"shot_id": "s1", "type": "video_url", "role": "reference_video",
                  "url": "https://media.example.com/sim.mp4", "duration_s": 6}]})}
    return ToolContext("t", "p", "b", "r", "i", "u", "test", tmp_path, inputs,
                       {"shot_id": "s1", "capability_profile": "seedance-2.5.v1", "task_type": "reference"}, cfg)


@pytest.fixture(autouse=True)
def public_dns(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **kw: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("8.8.8.8", 443))])


def mocked(monkeypatch, fn):
    monkeypatch.setattr(video, "_client", lambda: httpx.Client(transport=httpx.MockTransport(fn), follow_redirects=False))


def test_create_uses_official_fields_no_credential_payload(tmp_path, monkeypatch):
    seen = []
    def handle(req):
        seen.append(req)
        assert req.method == "POST"
        assert req.url.path == "/api/v3/contents/generations/tasks"
        body = json.loads(req.content)
        assert "secret-never-log" not in req.content.decode()
        assert req.headers["Authorization"] == "Bearer secret-never-log"
        assert body["content"][1] == {"type": "video_url", "video_url": {"url": "https://media.example.com/sim.mp4"}, "role": "reference_video"}
        assert body["omni_reference_task_type"] == "reference"
        return httpx.Response(200, json={"id": "cgt-123"})
    mocked(monkeypatch, handle)
    out = video.video_create(context(tmp_path))
    assert out.status == "ACCEPTED" and out.actual_cost is None
    assert out.external_job == {"provider": "volcengine_ark", "job_id": "cgt-123", "provider_status": "queued"}
    assert "secret-never-log" not in str(out)
    assert len(seen) == 1


@pytest.mark.parametrize("scenario", ["timeout", "fivehundred", "invalidjson", "missingid"])
def test_paid_create_uncertainty_is_unknown_never_retry(tmp_path, monkeypatch, scenario):
    requests = []
    def handle(req):
        requests.append(req)
        if scenario == "timeout": raise httpx.ReadTimeout("possibly accepted", request=req)
        if scenario == "fivehundred": return httpx.Response(503, text="bad gateway")
        if scenario == "invalidjson": return httpx.Response(200, text="not JSON")
        return httpx.Response(200, json={})
    mocked(monkeypatch, handle)
    out = video.video_create(context(tmp_path))
    assert out.status == "UNKNOWN"
    assert out.error["category"] == "OUTCOME_UNKNOWN" and out.error["retryable"] is False
    assert len(requests) == 1


def test_400_is_permanent_and_does_not_echo_provider_body(tmp_path, monkeypatch):
    mocked(monkeypatch, lambda req: httpx.Response(400, json={"error": {"message": "secret-never-log"}}))
    with pytest.raises(ToolError) as exc:
        video.video_create(context(tmp_path))
    assert exc.value.category == "PERMANENT"
    assert "secret-never-log" not in str(exc.value.as_dict())


@pytest.mark.parametrize("url", ["http://media.example.com/x", "https://media.example.com.evil/x", "https://u:p@media.example.com/x", "https://127.0.0.1/x", "https://media.example.com:8000/x", "file:///etc/passwd"])
def test_media_ssrf_rejected(url):
    with pytest.raises(ToolError):
        video.validate_media_url(url, ("media.example.com", "127.0.0.1"))


def test_allowed_host_resolving_private_address_rejected(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("169.254.169.254", 443))])
    with pytest.raises(ToolError) as exc:
        video.validate_media_url("https://media.example.com/x", ("media.example.com",))
    assert exc.value.code == "MEDIA_PRIVATE_ADDRESS"


@pytest.mark.parametrize("status,expected", [("queued", "ACCEPTED"), ("running", "ACCEPTED"), ("succeeded", "SUCCEEDED"), ("failed", "FAILED"), ("cancelled", "FAILED"), ("expired", "FAILED")])
def test_get_maps_provider_states_and_keeps_receipt_not_fake_binary(tmp_path, monkeypatch, status, expected):
    mocked(monkeypatch, lambda req: httpx.Response(200, json={"id": "cgt-123", "status": status,
        "content": {"video_url": "https://result.example.com/out.mp4"}, "usage": {"completion_tokens": 100},
        "error": {"message": "secret-never-log"}}))
    c = context(tmp_path); c.params = {"provider_job_id": "cgt-123", "provider_account_ref": "default"}
    out = video.video_get(c)
    assert out.status == expected and out.outputs[0].data["media_archived"] is False
    assert "secret-never-log" not in str(out)
    assert all(a.role == "provider_receipt" for a in out.outputs)


def test_edit_constraints_checked_before_paid_request(tmp_path, monkeypatch):
    mocked(monkeypatch, lambda req: pytest.fail("must not make paid call"))
    c = context(tmp_path); c.params["task_type"] = "edit"
    with pytest.raises(ToolError) as exc:
        video.video_create(c)
    assert exc.value.code == "TASK_TYPE_CONSTRAINT"


def test_unreviewed_shot_and_disabled_provider_do_not_call(tmp_path, monkeypatch):
    mocked(monkeypatch, lambda req: pytest.fail("must not call provider"))
    c = context(tmp_path); c.config.seedance_enabled = False
    with pytest.raises(ToolError) as exc: video.video_create(c)
    assert exc.value.code == "CAPABILITY_UNAVAILABLE"
    c.config.seedance_enabled = True
    p = c.json_input("shot_plan"); p["shots"][0]["review_status"] = "PENDING"
    c.inputs["shot_plan"] = asset("shot_plan", p)
    with pytest.raises(ToolError) as exc: video.video_create(c)
    assert exc.value.code == "SHOT_REVIEW_REQUIRED"
