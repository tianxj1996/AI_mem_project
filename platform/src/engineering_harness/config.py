from __future__ import annotations
from dataclasses import dataclass, field
from pathlib import Path
import os
import json


@dataclass
class Settings:
    database_url: str = "sqlite:///./.harness/harness.db"
    data_dir: Path = field(default_factory=lambda: Path(".harness"))
    environment: str = "demo"
    lease_seconds: int = 120
    max_upload_bytes: int = 256 * 1024 * 1024
    seedance_base_url: str = "https://ark.cn-beijing.volces.com/api/v3"
    seedance_api_key: str = ""
    seedance_model: str = ""
    seedance_allowed_media_hosts: tuple[str, ...] = ()
    seedance_enabled: bool = False
    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = ""
    temporal_address: str = "localhost:7233"
    temporal_namespace: str = "default"
    temporal_task_queue: str = "engineering-harness"
    worker_poll_seconds: float = 1.0
    ieragent_path: str = ""
    # Retained above only for old callers; the retired IERAgent package is never loaded.
    oip_enabled: bool = False
    oip_path: str = ""
    oip_commit: str = "d04b0012bc4eb697b2641d94dd3f7a8f92d6aacb"
    oip_node: str = "node"
    oip_timeout_seconds: int = 120
    oip_templates: dict = field(default_factory=dict)

    @classmethod
    def from_env(cls):
        root = Path(os.getenv("HARNESS_DATA_DIR", ".harness")).resolve()
        return cls(database_url=os.getenv("HARNESS_DATABASE_URL", f"sqlite:///{root / 'harness.db'}"),
                   data_dir=root, environment=os.getenv("HARNESS_ENV", "demo"),
                   seedance_api_key=os.getenv("ARK_API_KEY", ""),
                   seedance_model=os.getenv("HARNESS_SEEDANCE_MODEL", ""),
                   seedance_enabled=os.getenv("HARNESS_ENABLE_SEEDANCE", "false").lower() == "true",
                   seedance_allowed_media_hosts=tuple(x.strip() for x in os.getenv("HARNESS_MEDIA_HOSTS", "").split(",") if x.strip()),
                   llm_base_url=os.getenv("HARNESS_LLM_BASE_URL", ""),
                   llm_api_key=os.getenv("HARNESS_LLM_API_KEY", ""),
                   llm_model=os.getenv("HARNESS_LLM_MODEL", ""),
                   temporal_address=os.getenv("TEMPORAL_ADDRESS", "localhost:7233"),
                   temporal_namespace=os.getenv("TEMPORAL_NAMESPACE", "default"),
                   oip_enabled=os.getenv("HARNESS_ENABLE_OIP", "false").lower() == "true",
                   oip_path=os.getenv("HARNESS_OIP_PATH", ""),
                   oip_commit=os.getenv("HARNESS_OIP_COMMIT", "d04b0012bc4eb697b2641d94dd3f7a8f92d6aacb"),
                   oip_node=os.getenv("HARNESS_OIP_NODE", "node"),
                   oip_timeout_seconds=int(os.getenv("HARNESS_OIP_TIMEOUT_SECONDS", "120")),
                   oip_templates=json.loads(os.getenv("HARNESS_OIP_TEMPLATES", "{}")))
