"""Ark Seedance 2.5 adapter. Paid creates never automatically retry.

This module returns provider receipts, not persisted video binaries. The gateway
owns budget reservations, authorization, idempotency and job ownership. No live
provider calls are made by unit tests; replace _client with HTTPX MockTransport.
"""
from __future__ import annotations

import ipaddress
import re
import socket
from urllib.parse import urlsplit

import httpx

from ..errors import ToolError
from ..protocol import ToolContext, ToolOutput, ProducedArtifact

_PROFILE = "seedance-2.5.v1"
_JOB_ID = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
_ENDPOINT = "/contents/generations/tasks"
_STATUS = {"queued", "running", "succeeded", "failed", "cancelled", "expired"}


def _client():
    return httpx.Client(timeout=httpx.Timeout(30.0, connect=10.0), follow_redirects=False, trust_env=False)


def _settings(ctx):
    c = ctx.config
    if not c or not c.seedance_enabled or not c.seedance_api_key or not c.seedance_model:
        raise ToolError("CAPABILITY_UNAVAILABLE", "Seedance is disabled or lacks server-side credentials/model", category="PERMANENT")
    base = c.seedance_base_url.rstrip("/")
    # This implementation has been written against the Beijing Ark API only.
    if base != "https://ark.cn-beijing.volces.com/api/v3":
        raise ToolError("CAPABILITY_UNAVAILABLE", "This adapter supports the official Beijing Ark API base URL only", category="PERMANENT")
    return c, base


def validate_media_url(url, allowed_hosts):
    """Exact host allowlist, HTTPS only, no local/private/link-local IPs.

    URLs are not fetched locally. DNS validation protects accidental local routes;
    allowlisted media storage must additionally forbid redirects to private hosts.
    """
    if not isinstance(url, str) or not url or len(url) > 8192 or any(ord(c) < 33 for c in url) or "\\" in url:
        raise ToolError("MEDIA_URL_INVALID", "Media requires a valid HTTPS URL")
    try:
        u = urlsplit(url)
        host = (u.hostname or "").lower()
        port = u.port
    except ValueError as exc:
        raise ToolError("MEDIA_URL_INVALID", "Media URL could not be parsed") from exc
    allowed = {h.lower() for h in allowed_hosts if isinstance(h, str)}
    if u.scheme != "https" or u.username is not None or u.password is not None or u.fragment or port not in (None, 443) or host not in allowed:
        raise ToolError("MEDIA_URL_NOT_ALLOWED", "Media URL host/scheme is not in the deployment allowlist")
    try:
        literal = ipaddress.ip_address(host)
        addresses = [literal]
    except ValueError:
        try:
            addresses = [ipaddress.ip_address(entry[4][0]) for entry in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]
        except (OSError, ValueError) as exc:
            raise ToolError("MEDIA_HOST_UNRESOLVED", "Media host DNS resolution failed") from exc
    if not addresses or any(not address.is_global for address in addresses):
        raise ToolError("MEDIA_PRIVATE_ADDRESS", "Media host resolves to a non-public address")
    return url


def _unknown(code="PROVIDER_OUTCOME_UNKNOWN", job=None):
    return ToolOutput(status="UNKNOWN", actual_cost=None, external_job=job,
        error=ToolError(code, "Provider may have accepted the request; reconcile without resubmitting", category="OUTCOME_UNKNOWN").as_dict(),
        metadata={"resubmit_allowed": False, "provider_account_ref": "default"})


def _job(job_id, status):
    return {"provider": "volcengine_ark", "job_id": job_id, "provider_status": status}


def _receipt(data):
    return ProducedArtifact("provider_receipt", data, kind="provider_receipt", classification="CONFIDENTIAL",
                            metadata={"contains_temporary_media_url": bool(data.get("video_url")), "presentation_only": True})


def _request_body(ctx, config):
    if ctx.params["capability_profile"] != _PROFILE:
        raise ToolError("CAPABILITY_PROFILE_UNSUPPORTED", "Use the verified seedance-2.5.v1 request profile")
    plan, media = ctx.json_input("shot_plan"), ctx.json_input("reference_media")
    if not isinstance(plan, dict) or not isinstance(plan.get("shots"), list) or not isinstance(media, dict) or not isinstance(media.get("items"), list):
        raise ToolError("MEDIA_INPUT_INVALID", "Shot plan and reference media require structured item lists")
    matches = [s for s in plan["shots"] if isinstance(s, dict) and s.get("shot_id") == ctx.params["shot_id"]]
    if len(matches) != 1:
        raise ToolError("SHOT_NOT_UNIQUE", "Requested shot must appear exactly once")
    shot = matches[0]
    if shot.get("review_status") != "APPROVED":
        raise ToolError("SHOT_REVIEW_REQUIRED", "Prompt and shot plan must be reviewed before a paid request", category="POLICY")
    prompt = shot.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 10000:
        raise ToolError("PROMPT_INVALID", "Reviewed shot prompt must be nonempty and within the adapter limit")
    duration, ratio, resolution = shot.get("duration"), shot.get("ratio"), shot.get("resolution")
    if not isinstance(duration, int) or isinstance(duration, bool) or duration not in {-1, *range(4, 31)}:
        raise ToolError("VIDEO_DURATION_INVALID", "Seedance 2.5 duration must be -1 or 4 through 30 seconds")
    if ratio not in {"16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"} or resolution not in {"480p", "720p", "1080p"}:
        raise ToolError("VIDEO_FORMAT_INVALID", "Unsupported Seedance 2.5 ratio/resolution")
    task_type = ctx.params["task_type"]
    if task_type not in {"reference", "edit", "extend"}:
        raise ToolError("TASK_TYPE_INVALID", "Unsupported task type")
    if task_type in {"edit", "extend"} and ratio != "adaptive":
        raise ToolError("TASK_TYPE_CONSTRAINT", "Editing and extending require adaptive ratio")
    if task_type == "edit" and duration != -1:
        raise ToolError("TASK_TYPE_CONSTRAINT", "Editing requires duration -1")
    content = [{"type": "text", "text": prompt}]
    videos, total_seconds = 0, 0.0
    for item in media["items"]:
        if not isinstance(item, dict) or item.get("shot_id") != ctx.params["shot_id"]:
            continue
        # Deliberately narrow MVP: only engineering video references, not face,
        # audio, draft-task or arbitrary provider options supplied by callers.
        if item.get("type") != "video_url" or item.get("role") != "reference_video":
            raise ToolError("MEDIA_TYPE_UNSUPPORTED", "This adapter currently supports reference_video items only")
        seconds = item.get("duration_s")
        minimum = 4 if task_type == "edit" else 2
        if not isinstance(seconds, (int, float)) or isinstance(seconds, bool) or not minimum <= seconds <= 30:
            raise ToolError("REFERENCE_DURATION_INVALID", "Reference duration is missing or outside provider bounds")
        total_seconds += seconds
        videos += 1
        url = validate_media_url(item.get("url"), config.seedance_allowed_media_hosts)
        content.append({"type": "video_url", "video_url": {"url": url}, "role": "reference_video"})
    if not 1 <= videos <= 10 or total_seconds > 30:
        raise ToolError("REFERENCE_COUNT_INVALID", "Provide 1–10 reference videos totalling at most 30 seconds")
    return {"model": config.seedance_model, "content": content, "omni_reference_task_type": task_type,
            "duration": duration, "ratio": ratio, "resolution": resolution,
            "watermark": True, "generate_audio": False, "output_format": "mp4"}


def video_create(ctx: ToolContext):
    config, base = _settings(ctx)
    body = _request_body(ctx, config)
    ctx.heartbeat()
    try:
        with _client() as client:
            response = client.post(base + _ENDPOINT, headers={"Authorization": "Bearer " + config.seedance_api_key}, json=body)
    except httpx.RequestError:
        return _unknown()
    # 408/5xx or redirects might occur after the provider accepted the paid job.
    if response.status_code >= 500 or response.status_code == 408 or 300 <= response.status_code < 400:
        return _unknown()
    if response.status_code >= 400:
        raise ToolError("PROVIDER_REQUEST_REJECTED", "Provider explicitly rejected creation", category="PERMANENT",
                        details={"http_status": response.status_code})
    try:
        payload = response.json()
        job_id = payload.get("id")
    except (ValueError, AttributeError):
        return _unknown("PROVIDER_RECEIPT_INVALID")
    if not isinstance(job_id, str) or not _JOB_ID.fullmatch(job_id):
        return _unknown("PROVIDER_RECEIPT_INVALID")
    receipt = {"provider": "volcengine_ark", "provider_job_id": job_id, "provider_status": "queued",
               "model": config.seedance_model, "shot_id": ctx.params["shot_id"], "provider_account_ref": "default",
               "media_archived": False, "presentation_only": True}
    return ToolOutput(status="ACCEPTED", outputs=[_receipt(receipt)], external_job=_job(job_id, "queued"),
                      actual_cost=None, metadata={"provider_account_ref": "default", "resubmit_allowed": False})


def video_get(ctx: ToolContext):
    config, base = _settings(ctx)
    job_id = ctx.params["provider_job_id"]
    if not isinstance(job_id, str) or not _JOB_ID.fullmatch(job_id):
        raise ToolError("PROVIDER_JOB_ID_INVALID", "Invalid provider job identifier")
    # Core verifies that the job belongs to this tenant/project/run. Single-account
    # adapter rejects cross-account routing rather than trusting user input.
    if ctx.params["provider_account_ref"] != "default":
        raise ToolError("PROVIDER_ACCOUNT_MISMATCH", "This adapter is bound to the default configured account", category="POLICY")
    try:
        with _client() as client:
            response = client.get(base + _ENDPOINT + "/" + job_id, headers={"Authorization": "Bearer " + config.seedance_api_key})
    except httpx.RequestError as exc:
        raise ToolError("PROVIDER_QUERY_UNAVAILABLE", "Provider status query failed; query may be retried", retryable=True, category="TRANSIENT") from exc
    if response.status_code >= 500 or response.status_code in (408, 429):
        raise ToolError("PROVIDER_QUERY_UNAVAILABLE", "Provider status query temporarily unavailable", retryable=True, category="TRANSIENT")
    if response.status_code != 200:
        raise ToolError("PROVIDER_QUERY_REJECTED", "Provider rejected status query; do not create a replacement job", category="PERMANENT",
                        details={"http_status": response.status_code})
    try:
        payload = response.json()
        status = payload.get("status")
        valid = payload.get("id") == job_id and status in _STATUS
    except (ValueError, AttributeError, TypeError):
        valid = False
    if not valid:
        return _unknown("PROVIDER_QUERY_RECEIPT_INVALID", _job(job_id, "unknown"))
    receipt = {"provider": "volcengine_ark", "provider_job_id": job_id, "provider_status": status,
               "provider_account_ref": "default", "presentation_only": True, "media_archived": False}
    # Keep only typed operational data; never store raw responses or error text
    # that could contain prompts, signed input URLs or echoed credentials.
    for name in ("created_at", "updated_at", "duration", "framespersecond"):
        if isinstance(payload.get(name), int) and not isinstance(payload[name], bool):
            receipt[name] = payload[name]
    usage = payload.get("usage")
    if isinstance(usage, dict):
        receipt["usage"] = {k: usage[k] for k in ("completion_tokens", "total_tokens") if isinstance(usage.get(k), int) and not isinstance(usage[k], bool) and usage[k] >= 0}
    job = _job(job_id, status)
    if status == "succeeded":
        content = payload.get("content")
        if not isinstance(content, dict) or not isinstance(content.get("video_url"), str):
            return _unknown("PROVIDER_VIDEO_MISSING", job)
        try:
            receipt["video_url"] = validate_media_url(content["video_url"], config.seedance_allowed_media_hosts)
        except ToolError:
            return _unknown("PROVIDER_MEDIA_URL_REJECTED", job)
        receipt["retention_action"] = "Archive approved provider output before its temporary URL expires; binary not downloaded by this adapter"
        return ToolOutput(outputs=[_receipt(receipt)], external_job=job, actual_cost=None,
                          metadata={"provider_account_ref": "default", "media_archived": False})
    if status in {"queued", "running"}:
        return ToolOutput(status="ACCEPTED", outputs=[_receipt(receipt)], external_job=job, actual_cost=None,
                          metadata={"provider_account_ref": "default"})
    return ToolOutput(status="FAILED", outputs=[_receipt(receipt)], external_job=job, actual_cost=None,
                      error=ToolError("PROVIDER_JOB_" + status.upper(), "Provider job reached an unsuccessful terminal state", category="PERMANENT").as_dict(),
                      metadata={"provider_account_ref": "default"})


HANDLERS = {"video.create": video_create, "video.get": video_get}
