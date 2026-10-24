"""Trusted worker protocol. HTTP clients never construct these contexts directly."""
from __future__ import annotations
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable
import json

from .errors import ToolError


@dataclass(frozen=True)
class AssetInput:
    artifact_id: str
    role: str
    sha256: str
    media_type: str
    data: bytes
    metadata: dict = field(default_factory=dict)

    def json(self) -> Any:
        try:
            return json.loads(self.data, parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))
        except (ValueError, UnicodeError) as exc:
            raise ToolError("INVALID_JSON_ASSET", "Input is not valid finite JSON", details={"role": self.role}) from exc


@dataclass
class ToolContext:
    tenant_id: str
    project_id: str
    baseline_id: str
    run_id: str
    invocation_id: str
    actor_id: str
    environment: str
    work_dir: Path
    inputs: dict[str, AssetInput]
    params: dict
    config: Any = None
    knowledge: list[dict] = field(default_factory=list)
    heartbeat: Callable[[], None] = lambda: None

    def json_input(self, role: str):
        if role not in self.inputs:
            raise ToolError("INPUT_INCOMPLETE", "Required input missing", details={"role": role})
        return self.inputs[role].json()


@dataclass
class ProducedArtifact:
    role: str
    data: bytes | dict | list | str
    media_type: str = "application/json"
    kind: str = "result"
    classification: str = "INTERNAL"
    metadata: dict = field(default_factory=dict)

    def bytes(self) -> bytes:
        if isinstance(self.data, bytes):
            return self.data
        if isinstance(self.data, str):
            return self.data.encode("utf-8")
        return json.dumps(self.data, ensure_ascii=False, sort_keys=True, allow_nan=False).encode("utf-8")


@dataclass
class ToolOutput:
    status: str = "SUCCEEDED"
    outputs: list[ProducedArtifact] = field(default_factory=list)
    checks: list[dict] = field(default_factory=list)
    missing_fields: list[dict] = field(default_factory=list)
    external_job: dict | None = None
    actual_cost: str | None = "0.00"
    execution_mode: str = "live"
    evidence_class: str = "PROVIDED"
    error: dict | None = None
    metadata: dict = field(default_factory=dict)


ToolHandler = Callable[[ToolContext], ToolOutput]
