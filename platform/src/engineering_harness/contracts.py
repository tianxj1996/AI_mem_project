"""Public JSON contracts plus gateway semantic validation."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
from decimal import Decimal, InvalidOperation
import re
import rfc8785
from jsonschema import Draft202012Validator, FormatChecker
from .errors import HarnessError

ROOT = Path(__file__).parent / "contracts"
REGISTRY = {t["name"]: t for t in json.loads((ROOT / "tool-registry.v1.json").read_text())["tools"]}
WORKFLOW = json.loads((ROOT / "workflow.palletizing.v1.json").read_text())
NODES = {n["stage"]: n for n in WORKFLOW["nodes"]}
NODE_IDS = {n["node_id"]: n for n in WORKFLOW["nodes"]}
TERMINAL = {"SUCCEEDED", "FAILED", "CANCELLED"}
CLEARANCE = {"PUBLIC": 0, "INTERNAL": 1, "CONFIDENTIAL": 2, "RESTRICTED": 3}
REVIEW_ROLES = {
    "requirements": {"project_manager"}, "survey": {"field_engineer", "process_engineer"},
    "process_model": {"process_engineer"}, "control_simulation": {"control_engineer"},
    "visualization": {"media_reviewer"}, "investment": {"cost_engineer"},
    "loan_match": {"finance_engineer"}, "finance_recalculation": {"finance_engineer"},
    "publication": {"publisher"}, "application_followup": {"bank_operator"}}
ROLES = {"customer", "viewer", "project_manager", "field_engineer", "process_engineer", "control_engineer",
         "media_reviewer", "cost_engineer", "finance_engineer", "publisher", "bank_operator"}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fingerprint(value) -> str:
    try:
        return digest(rfc8785.dumps(value))
    except (ValueError, OverflowError, TypeError) as exc:
        raise HarnessError("INVALID_CANONICAL_JSON", "参数必须是有限值、可规范化的 JSON。") from exc


def cents(value) -> int:
    try:
        if isinstance(value, (float, bool)):
            raise ValueError
        amount = Decimal(str(value))
        if not amount.is_finite() or amount < 0 or amount > Decimal("1000000000000") or amount.as_tuple().exponent < -2:
            raise ValueError
        return int(amount * 100)
    except (ValueError, InvalidOperation):
        raise HarnessError("INVALID_MONEY", "金额必须为非负、最多两位小数的十进制字符串。")


def money(value: int) -> str:
    return f"{Decimal(value) / 100:.2f}"


def validate_key(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9._:-]{8,160}", value):
        raise HarnessError("IDEMPOTENCY_KEY_REQUIRED", "需要 8–160 位合法幂等键。")


def validate_tool(name, params, bindings):
    tool = REGISTRY.get(name)
    if tool is None:
        raise HarnessError("TOOL_NOT_ALLOWED", "工具未注册。")
    errors = sorted(Draft202012Validator(tool["params_schema"], format_checker=FormatChecker()).iter_errors(params),
                    key=lambda e: str(e.path))
    if errors:
        raise HarnessError("INVALID_TOOL_PARAMS", "工具参数不符合契约。", details={"errors": [e.message for e in errors[:10]]})
    roles = [b["role"] for b in bindings]
    if len(roles) != len(set(roles)):
        raise HarnessError("DUPLICATE_INPUT_ROLE", "每个输入角色只能绑定一个明确版本。")
    allowed = set(tool["input_role_cardinality"])
    if set(roles) - allowed:
        raise HarnessError("UNKNOWN_INPUT_ROLE", "工具含未声明的输入角色。", details={"roles": sorted(set(roles) - allowed)})
    required = set(tool["required_input_roles"])
    for rule in tool.get("conditional_input_requirements", []):
        if all(params.get(k) == v for k, v in rule["when_params_equal"].items()):
            required.update(rule["additional_required_input_roles"])
    if required - set(roles):
        raise HarnessError("INPUT_INCOMPLETE", "工具缺少必需输入。", details={"missing_roles": sorted(required - set(roles))})
    return tool
