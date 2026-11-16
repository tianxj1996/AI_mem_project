"""Authenticated HTTP boundary for the durable engineering Harness.

The API queues work; workers execute it. CLI bootstrap is deliberately the only
way to create the first administrator and obtain an access token.
"""
from __future__ import annotations

import hashlib
import base64
import json
from pathlib import Path
import re
from typing import Any, Literal
from urllib.parse import quote
from uuid import uuid4

from fastapi import Depends, FastAPI, File, Form, Header, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from .config import Settings
from .errors import HarnessError

MAX_JSON_BYTES = 2 * 1024 * 1024
TRUSTED_FIELDS = frozenset({"tenant_id", "actor_id", "principal", "request_context", "context", "reviewer_id", "operator_id"})


async def json_payload(request: Request) -> dict[str, Any]:
    """Bound JSON independently of Content-Length, including chunked requests."""
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HarnessError("UNSUPPORTED_MEDIA_TYPE", "请求体必须使用 application/json。", 415)
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_JSON_BYTES:
            raise HarnessError("REQUEST_TOO_LARGE", "JSON 请求体超过 2 MiB。", 413)
    try:
        def reject_constant(value: str):
            raise ValueError("Non-finite number")
        payload = json.loads(data, parse_constant=reject_constant)
    except (ValueError, UnicodeDecodeError, RecursionError):
        raise HarnessError("INVALID_JSON", "请求体必须是合法的有限值 JSON 对象。", 422)
    if not isinstance(payload, dict):
        raise HarnessError("INVALID_PAYLOAD", "请求体必须是 JSON 对象。", 422)
    invalid = TRUSTED_FIELDS.intersection(payload) | {key for key in payload if key.startswith("_")}
    if invalid:
        raise HarnessError("TRUSTED_CONTEXT_OVERRIDE", "身份与租户上下文由服务端确定。", 422,
                           {"fields": sorted(invalid)})
    # JSON's exponent form can overflow even when NaN/Infinity tokens are banned.
    def finite(value: Any, depth: int = 0):
        import math
        if depth > 60:
            raise HarnessError("INVALID_PAYLOAD", "JSON 嵌套层级超过限制。", 422)
        if isinstance(value, float) and not math.isfinite(value):
            raise HarnessError("INVALID_PAYLOAD", "JSON 数值必须是有限值。", 422)
        if isinstance(value, dict):
            for child in value.values():
                finite(child, depth + 1)
        elif isinstance(value, list):
            for child in value:
                finite(child, depth + 1)
    finite(payload)
    return payload



class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class ArtifactRef(RequestModel):
    artifact_id: str = Field(min_length=1, max_length=200)
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    media_type: str | None = None
    size_bytes: int | None = Field(default=None, ge=0)


class Binding(RequestModel):
    role: str = Field(min_length=1, max_length=100)
    artifact: ArtifactRef


class ProjectRequest(RequestModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    budget: str = Field(default="0.00", pattern=r"^\d+(?:\.\d{1,2})?$")


class UserRequest(RequestModel):
    name: str = Field(default="成员", min_length=1, max_length=200)
    user_id: str | None = None
    enabled: bool = True


class MembershipRequest(RequestModel):
    user_id: str = Field(min_length=1, max_length=200)
    roles: list[str] = Field(default_factory=lambda: ["viewer"], max_length=20)
    clearance: Literal["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] = "INTERNAL"
    enabled: bool = True


class BaselineRequest(RequestModel):
    name: str = Field(default="基线", min_length=1, max_length=200)
    parent_baseline_id: str | None = None
    change_kind: Literal["INITIAL", "STAGE_EXTENSION", "REVISION"] | None = None
    bindings: list[Binding] = Field(default_factory=list, max_length=100)


class RevisionRequest(RequestModel):
    expected_revision: int = Field(ge=0)


class ToolRequest(RequestModel):
    tool: str = Field(min_length=1, max_length=100)
    params: dict[str, Any] = Field(default_factory=dict)
    inputs: list[Binding] | None = Field(default=None, max_length=100)
    max_cost: str | None = Field(default=None, pattern=r"^\d+(?:\.\d{1,2})?$")
    external_job_ref: str | None = None
    approval_id: str | None = None


class RunRequest(RequestModel):
    stage: str = Field(min_length=1, max_length=100)
    baseline_id: str = Field(min_length=1, max_length=200)
    plan: list[ToolRequest] = Field(default_factory=list, max_length=12)
    output_roles: list[str] | None = None
    task_id: str | None = None


class CancelRequest(RevisionRequest):
    reason: str = Field(default="", max_length=5000)


class RerunRequest(RequestModel):
    reason: str = Field(default="", max_length=5000)
    baseline_id: str | None = None
    plan: list[ToolRequest] | None = Field(default=None, max_length=12)


class OutputsRequest(RevisionRequest):
    bindings: list[Binding] = Field(min_length=1, max_length=100)


class ReviewRequest(RevisionRequest):
    target_refs: list[ArtifactRef] = Field(min_length=1, max_length=100)
    decision: Literal["APPROVE", "REJECT"]
    comment: str = Field(min_length=1, max_length=5000)


class PublicationRequest(RequestModel):
    audience: Literal["internal", "customer", "bank"] = "internal"
    bindings: list[Binding] = Field(min_length=1, max_length=100)


class CustomerChangeRequest(RequestModel):
    publication_id: str = Field(min_length=1, max_length=200)
    manifest_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    reason: str = Field(min_length=1, max_length=5000)


class ChangeDecisionRequest(RevisionRequest):
    decision: Literal["APPROVE", "REJECT"]
    comment: str = Field(min_length=1, max_length=5000)


class WorkflowRequest(RequestModel):
    baseline_id: str = Field(min_length=1, max_length=200)
    name: str = Field(default="机械臂码垛改造", min_length=1, max_length=200)
    stage_plans: dict[str, list[ToolRequest]] = Field(default_factory=dict)


class KnowledgeRequest(RequestModel):
    source_artifact_id: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=100000)
    locator: dict[str, Any] | None = None
    effective_from: str | None = None
    effective_to: str | None = None



class InputReviewRequest(ToolRequest):
    expected_revision: int = Field(ge=0)
    decision: Literal["APPROVE", "REJECT"]
    comment: str = Field(min_length=1, max_length=5000)


class ReconciliationRequest(RevisionRequest):
    outcome: Literal["ACCEPTED", "SUCCEEDED", "FAILED"]
    evidence_ref: ArtifactRef
    provider_job_id: str | None = None
    provider_account_ref: str = "default"
    actual_cost: str | None = Field(default=None, pattern=r"^\d+(?:\.\d{1,2})?$")
    comment: str = Field(min_length=1, max_length=5000)


class MediaRegistrationRequest(RequestModel):
    simulation_result_ref: ArtifactRef
    duration_s: float = Field(gt=0)
    public_url: str | None = None


class KnowledgeReviewRequest(RevisionRequest):
    decision: Literal["APPROVE", "REJECT"]
    comment: str = Field(min_length=1, max_length=5000)


class ProposalRequest(RequestModel):
    context_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    response: dict[str, Any] | str
    source_label: str = Field(default="manual", max_length=200)


def validated(model):
    async def validate(payload=Depends(json_payload)):
        try:
            return model.model_validate(payload).model_dump(exclude_unset=True)
        except ValidationError as exc:
            errors = [{"location": ["body", *e["loc"]], "type": e["type"]} for e in exc.errors()]
            raise HarnessError("INVALID_REQUEST", "请求字段不符合接口契约。", 422, {"errors": errors})
    return validate


def idempotency_key(value: str | None = Header(None, alias="Idempotency-Key")) -> str:
    if not value or not re.fullmatch(r"[A-Za-z0-9._:-]{8,160}", value):
        raise HarnessError("IDEMPOTENCY_KEY_REQUIRED", "请提供 8–160 位的 Idempotency-Key（字母、数字、点、冒号、下划线或连字符）。", 422)
    return value



class RequestBodyLimit:
    """Bound multipart/chunked receive bytes before they can fill a spool file."""
    def __init__(self, app, max_bytes: int):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        received = 0
        async def bounded_receive():
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    raise HarnessError("REQUEST_TOO_LARGE", "请求超过上传大小限制。", 413)
            return message
        await self.app(scope, bounded_receive, send)


def create_app(settings: Settings | None = None, harness: Any | None = None) -> FastAPI:
    settings = settings or (getattr(harness, "settings", None) if harness is not None else None) or Settings.from_env()
    if harness is None:
        from .service import Harness
        harness = Harness(settings)
    app = FastAPI(title="AI 工程科 · Engineering Harness", version="0.2.0",
                  docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(RequestBodyLimit, max_bytes=settings.max_upload_bytes + 1024 * 1024)
    app.state.harness = harness
    app.state.settings = settings
    static_path = Path(__file__).parent / "static" / "index.html"
    source = static_path.read_text(encoding="utf-8") if static_path.exists() else ""
    customer_path = static_path.with_name("customer.html")
    source += customer_path.read_text(encoding="utf-8") if customer_path.exists() else ""
    hashes = {tag: ["'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'"
                    for s in re.findall(rf"<{tag}[^>]*>(.*?)</{tag}>", source, re.S)]
              for tag in ("script", "style")}
    csp = ("default-src 'none'; connect-src 'self'; img-src 'self' data:; "
           + "script-src " + (" ".join(hashes["script"]) or "'none'") + "; "
           + "style-src " + (" ".join(hashes["style"]) or "'none'") + "; "
           + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'")

    @app.middleware("http")
    async def response_headers(request: Request, call_next):
        request.state.trace_id = uuid4().hex
        # Reject an oversized advertised multipart body before parsing it.
        length = request.headers.get("content-length")
        if length:
            try:
                too_large = int(length) > settings.max_upload_bytes + 1024 * 1024
                if int(length) < 0:
                    raise ValueError
            except ValueError:
                return JSONResponse({"code": "INVALID_CONTENT_LENGTH", "message": "无效的请求长度。",
                                     "trace_id": request.state.trace_id, "retryable": False, "details": {}}, status_code=400)
            if too_large:
                return JSONResponse({"code": "REQUEST_TOO_LARGE", "message": "请求超过上传大小限制。",
                                     "trace_id": request.state.trace_id, "retryable": False, "details": {}}, status_code=413)
        response = await call_next(request)
        response.headers["X-Trace-Id"] = request.state.trace_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = csp
        return response

    @app.exception_handler(HarnessError)
    async def harness_error(request: Request, error: HarnessError):
        return JSONResponse({"code": error.code, "message": error.message,
                             "trace_id": getattr(request.state, "trace_id", ""),
                             "retryable": False, "details": error.details or {}}, status_code=error.status,
                            headers={"WWW-Authenticate": "Bearer"} if error.status == 401 else None)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, error: RequestValidationError):
        # Do not echo inputs: validation failures may contain bearer tokens or PII.
        details = [{"location": list(e["loc"]), "type": e["type"]} for e in error.errors()]
        return JSONResponse({"code": "INVALID_REQUEST", "message": "请求参数不符合接口要求。",
                             "trace_id": getattr(request.state, "trace_id", ""), "retryable": False,
                             "details": {"errors": details}}, status_code=422)

    def actor(authorization: str | None = Header(None)):
        if not authorization:
            raise HarnessError("UNAUTHENTICATED", "请使用 CLI 生成的访问令牌连接工作台。", 401)
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token.strip() or " " in token.strip():
            raise HarnessError("UNAUTHENTICATED", "需要有效的 Bearer 访问令牌。", 401)
        return harness.authenticate(token.strip())

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(static_path, media_type="text/html")

    @app.get("/customer", include_in_schema=False)
    def customer_index():
        return FileResponse(customer_path, media_type="text/html")

    @app.get("/health", include_in_schema=False)
    @app.get("/api/v1/health")
    def health():
        return {"status": "ok", "environment": settings.environment, "version": "0.2.0",
                "execution": "worker", "bank_submission": "disabled"}

    @app.get("/api/v1/tools")
    def tools(current=Depends(actor)):
        return harness.list_tools(current)

    @app.post("/api/v1/users", status_code=201)
    def create_user(payload=Depends(validated(UserRequest)), current=Depends(actor)):
        return harness.create_user(current, payload)

    @app.get("/api/v1/projects")
    def list_projects(current=Depends(actor)):
        return harness.list_projects(current)

    @app.post("/api/v1/projects", status_code=201)
    def create_project(payload=Depends(validated(ProjectRequest)), current=Depends(actor)):
        return harness.create_project(current, payload)

    @app.get("/api/v1/projects/{project_id}")
    def get_project(project_id: str, current=Depends(actor)):
        return harness.get_project(current, project_id)

    @app.post("/api/v1/projects/{project_id}/members", status_code=201)
    def grant_member(project_id: str, payload=Depends(validated(MembershipRequest)), current=Depends(actor)):
        return harness.grant_member(current, project_id, payload)

    @app.post("/api/v1/projects/{project_id}/artifacts", status_code=201)
    async def upload_artifact(project_id: str, file: UploadFile = File(...), kind: str = Form("source"),
                              classification: str = Form("INTERNAL"), current=Depends(actor)):
        data = bytearray()
        try:
            while chunk := await file.read(1024 * 1024):
                data.extend(chunk)
                if len(data) > settings.max_upload_bytes:
                    raise HarnessError("UPLOAD_TOO_LARGE", "文件超过当前部署的上传大小限制。", 413)
            return await run_in_threadpool(harness.upload_artifact, current, project_id,
                                          file.filename or "upload.bin", bytes(data),
                                          file.content_type or "application/octet-stream", kind, classification)
        finally:
            await file.close()

    @app.get("/api/v1/projects/{project_id}/artifacts/{artifact_id}")
    def get_artifact(project_id: str, artifact_id: str, current=Depends(actor)):
        return harness.get_artifact(current, project_id, artifact_id)

    @app.get("/api/v1/projects/{project_id}/artifacts/{artifact_id}/content")
    def read_artifact(project_id: str, artifact_id: str, current=Depends(actor)):
        metadata, data = harness.read_artifact(current, project_id, artifact_id)
        filename = str(metadata.get("filename") or artifact_id).replace("\\", "/").rsplit("/", 1)[-1]
        filename = "".join(ch for ch in filename if ord(ch) >= 32 and ord(ch) != 127)[:180] or "artifact.bin"
        return Response(data, media_type="application/octet-stream",
                        headers={"Content-Disposition": "attachment; filename=artifact.bin; filename*=UTF-8''" + quote(filename, safe="")})

    @app.post("/api/v1/projects/{project_id}/baselines", status_code=201)
    def create_baseline(project_id: str, payload=Depends(validated(BaselineRequest)), current=Depends(actor)):
        return harness.create_baseline(current, project_id, payload)

    @app.post("/api/v1/projects/{project_id}/baselines/{baseline_id}/promote")
    def promote_baseline(project_id: str, baseline_id: str, payload=Depends(validated(RevisionRequest)), current=Depends(actor)):
        return harness.promote_baseline(current, project_id, baseline_id, payload)

    @app.get("/api/v1/projects/{project_id}/runs")
    def list_runs(project_id: str, current=Depends(actor)):
        return harness.list_runs(current, project_id)

    @app.post("/api/v1/projects/{project_id}/runs", status_code=202)
    def create_run(project_id: str, payload=Depends(validated(RunRequest)), key=Depends(idempotency_key), current=Depends(actor)):
        return harness.create_run(current, project_id, payload, key)

    @app.get("/api/v1/projects/{project_id}/runs/{run_id}")
    def get_run(project_id: str, run_id: str, current=Depends(actor)):
        return harness.get_run(current, project_id, run_id)

    @app.get("/api/v1/projects/{project_id}/runs/{run_id}/context")
    def context(project_id: str, run_id: str, current=Depends(actor)):
        return harness.build_context(current, project_id, run_id)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/invocations", status_code=202)
    def submit_invocation(project_id: str, run_id: str, payload=Depends(validated(ToolRequest)),
                          key=Depends(idempotency_key), current=Depends(actor)):
        return harness.submit_invocation(current, project_id, run_id, payload, key)

    @app.get("/api/v1/projects/{project_id}/invocations/{invocation_id}")
    def get_invocation(project_id: str, invocation_id: str, current=Depends(actor)):
        return harness.get_invocation(current, project_id, invocation_id)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/cancel", status_code=202)
    def cancel_run(project_id: str, run_id: str, payload=Depends(validated(CancelRequest)), current=Depends(actor)):
        return harness.cancel_run(current, project_id, run_id, payload)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/reruns", status_code=202)
    def rerun(project_id: str, run_id: str, payload=Depends(validated(RerunRequest)), key=Depends(idempotency_key), current=Depends(actor)):
        return harness.rerun(current, project_id, run_id, payload, key)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/outputs", status_code=201)
    def attach_outputs(project_id: str, run_id: str, payload=Depends(validated(OutputsRequest)), current=Depends(actor)):
        return harness.attach_outputs(current, project_id, run_id, payload)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/reviews", status_code=201)
    def review(project_id: str, run_id: str, payload=Depends(validated(ReviewRequest)), current=Depends(actor)):
        return harness.submit_review(current, project_id, run_id, payload)

    @app.post("/api/v1/projects/{project_id}/publications", status_code=201)
    def publication(project_id: str, payload=Depends(validated(PublicationRequest)), key=Depends(idempotency_key), current=Depends(actor)):
        return harness.create_publication(current, project_id, payload, key)

    @app.get("/api/v1/projects/{project_id}/events")
    def events(project_id: str, after: int = 0, limit: int = 100, current=Depends(actor)):
        if after < 0 or not 1 <= limit <= 500:
            raise HarnessError("INVALID_CURSOR", "after 必须非负；limit 范围为 1–500。", 422)
        return harness.list_events(current, project_id, after=after, limit=limit)

    @app.post("/api/v1/projects/{project_id}/workflows", status_code=202)
    def workflow(project_id: str, payload=Depends(validated(WorkflowRequest)), key=Depends(idempotency_key), current=Depends(actor)):
        return harness.create_workflow(current, project_id, payload, key)

    @app.get("/api/v1/projects/{project_id}/workflows/{workflow_id}")
    def get_workflow(project_id: str, workflow_id: str, current=Depends(actor)):
        return harness.get_workflow(current, project_id, workflow_id)

    @app.post("/api/v1/projects/{project_id}/knowledge", status_code=201)
    def ingest_knowledge(project_id: str, payload=Depends(validated(KnowledgeRequest)), current=Depends(actor)):
        return harness.ingest_knowledge(current, project_id, payload)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/input-reviews", status_code=201)
    def input_review(project_id: str, run_id: str, payload=Depends(validated(InputReviewRequest)), current=Depends(actor)):
        return harness.approve_tool_input(current, project_id, run_id, payload)

    @app.post("/api/v1/projects/{project_id}/invocations/{invocation_id}/reconcile")
    def reconcile(project_id: str, invocation_id: str, payload=Depends(validated(ReconciliationRequest)), current=Depends(actor)):
        return harness.reconcile_invocation(current, project_id, invocation_id, payload)

    @app.post("/api/v1/projects/{project_id}/artifacts/{artifact_id}/media-registrations", status_code=201)
    def media_registration(project_id: str, artifact_id: str, payload=Depends(validated(MediaRegistrationRequest)), current=Depends(actor)):
        return harness.register_media(current, project_id, artifact_id, payload)

    @app.post("/api/v1/projects/{project_id}/knowledge/{knowledge_id}/reviews", status_code=201)
    def knowledge_review(project_id: str, knowledge_id: str, payload=Depends(validated(KnowledgeReviewRequest)), current=Depends(actor)):
        return harness.review_knowledge(current, project_id, knowledge_id, payload)

    @app.get("/api/v1/projects/{project_id}/runs/{run_id}/planner-context")
    def planner_context(project_id: str, run_id: str, current=Depends(actor)):
        from .planner import Planner
        return Planner(harness).context(current, project_id, run_id)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/proposals", status_code=201)
    def proposal(project_id: str, run_id: str, payload=Depends(validated(ProposalRequest)),
                 key=Depends(idempotency_key), current=Depends(actor)):
        from .planner import Planner
        return Planner(harness).record(current, project_id, run_id, payload, key)

    @app.post("/api/v1/projects/{project_id}/runs/{run_id}/proposals/{proposal_id}/apply")
    def apply_proposal(project_id: str, run_id: str, proposal_id: str,
                       payload=Depends(validated(RevisionRequest)), current=Depends(actor)):
        from .planner import Planner
        return Planner(harness).apply(current, project_id, run_id, proposal_id, payload)

    @app.get("/api/v1/customer/projects")
    def customer_projects(current=Depends(actor)):
        return harness.list_customer_projects(current)

    @app.get("/api/v1/customer/projects/{project_id}")
    def customer_project(project_id: str, current=Depends(actor)):
        return harness.get_customer_project(current, project_id)

    @app.get("/api/v1/customer/projects/{project_id}/publications/{publication_id}")
    def customer_publication(project_id: str, publication_id: str, current=Depends(actor)):
        return harness.get_customer_publication(current, project_id, publication_id)

    @app.get("/api/v1/customer/projects/{project_id}/publications/{publication_id}/artifacts/{artifact_id}/content")
    def customer_artifact(project_id: str, publication_id: str, artifact_id: str, current=Depends(actor)):
        metadata, data = harness.read_customer_artifact(current, project_id, publication_id, artifact_id)
        filename = str(metadata["filename"]).replace("\\", "/").rsplit("/", 1)[-1]
        filename = "".join(ch for ch in filename if ord(ch) >= 32 and ord(ch) != 127)[:180] or "result.bin"
        return Response(data, media_type="application/octet-stream",
                        headers={"Content-Disposition": "attachment; filename=result.bin; filename*=UTF-8''" + quote(filename, safe="")})

    @app.get("/api/v1/customer/projects/{project_id}/change-requests")
    def customer_changes(project_id: str, current=Depends(actor)):
        return harness.list_customer_change_requests(current, project_id)

    @app.post("/api/v1/customer/projects/{project_id}/change-requests", status_code=201)
    def customer_change(project_id: str, payload=Depends(validated(CustomerChangeRequest)),
                        key=Depends(idempotency_key), current=Depends(actor)):
        return harness.create_customer_change_request(current, project_id, payload, key)

    @app.get("/api/v1/projects/{project_id}/change-requests")
    def changes(project_id: str, current=Depends(actor)):
        return harness.list_change_requests(current, project_id)

    @app.post("/api/v1/projects/{project_id}/change-requests/{request_id}/decision")
    def change_decision(project_id: str, request_id: str, payload=Depends(validated(ChangeDecisionRequest)), current=Depends(actor)):
        return harness.decide_change_request(current, project_id, request_id, payload)

    from .intake_api import register_intake_routes
    register_intake_routes(app, harness, actor, json_payload, idempotency_key)

    return app
