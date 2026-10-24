"""Operator entry points and a real isolated demo through Harness + Worker."""
import hashlib
import json
from pathlib import Path

import pytest

from engineering_harness.cli import main
from engineering_harness.config import Settings
from engineering_harness.demo import run_demo
from engineering_harness.service import Harness
from engineering_harness.worker import RESULT_VALIDATOR


def test_cli_bootstrap_and_one_shot_worker(tmp_path, capsys):
    data = tmp_path / "operator-state"
    assert main(["init", "--data-dir", str(data), "--tenant-name", "测试租户"]) == 0
    created = json.loads(capsys.readouterr().out)
    h = Harness(Settings(database_url=f"sqlite:///{data / 'harness.db'}", data_dir=data))
    assert h.authenticate(created["token"]).tenant_id == created["tenant_id"]
    assert main(["worker", "--data-dir", str(data), "--once"]) == 0
    assert json.loads(capsys.readouterr().out)["worked"] is False
    assert main(["worker", "--data-dir", str(data), "--once", "--queue", "not-a-real-queue"]) == 2
    assert json.loads(capsys.readouterr().out)["error"]["code"] == "CONFIGURATION_ERROR"


def test_demo_actual_tool_envelopes_math_and_review_chain(tmp_path, monkeypatch):
    # An existing user's config must never redirect the isolated demo or turn on billing.
    monkeypatch.setenv("HARNESS_DATABASE_URL", "postgresql://invalid.example/do-not-connect")
    monkeypatch.setenv("HARNESS_ENV", "production")
    monkeypatch.setenv("HARNESS_ENABLE_SEEDANCE", "true")
    monkeypatch.setenv("ARK_API_KEY", "never-send-or-write-this-key")
    import httpx
    def deny_network(*args, **kwargs):
        raise AssertionError("Demo must not send network requests")
    monkeypatch.setattr(httpx.Client, "request", deny_network)
    result = run_demo(tmp_path / "isolated-demo")
    summary = result["summary"]
    assert summary["execution_status"] == "COMPLETED"
    assert summary["external_calls"] == 0
    assert summary["finance"]["fixture_assertions"] == "PASS"
    assert summary["finance"]["actual"] == {
        "investment": "120000.00", "interest": "9000.00", "project_npv": "24000.00",
        "equity_npv": "15000.00", "minimum_dscr": "0.9091"}
    assert len(summary["engineering"]["steps"]) == 4
    assert len(summary["finance"]["steps"]) == 9
    for step in summary["engineering"]["steps"] + summary["finance"]["steps"]:
        envelope = json.loads(Path(step["envelope"]).read_text())
        assert not list(RESULT_VALIDATOR.iter_errors(envelope))
        assert envelope["status"] == "SUCCEEDED"
        for artifact in step["outputs"]:
            assert hashlib.sha256(Path(artifact["path"]).read_bytes()).hexdigest() == artifact["artifact"]["sha256"]
    mock = summary["engineering"]["steps"][-1]
    assert mock["execution_mode"] == "mock"
    assert mock["evidence_class"] == "MOCK"
    chain = summary["workflow"]
    assert len(chain["nodes"]) == 10
    assert all(n["demo_exception"] for n in chain["nodes"])
    assert chain["publication_audience"] == "internal"
    assert chain["real_project_delivered"] is False
    assert chain["bank_submitted"] is False
    path = Path(summary["output_dir"])
    exported = (path / "demo_summary.json").read_text() + (path / "demo_report.md").read_text()
    assert result["token"] not in exported
    assert "never-send-or-write-this-key" not in exported
    assert "SYNTHETIC" in exported
    h = Harness(Settings(database_url=f"sqlite:///{Path(summary['state_dir']) / 'harness.db'}",
                         data_dir=Path(summary["state_dir"])))
    actor = h.authenticate(result["token"])
    for node in chain["nodes"]:
        for binding in node["artifact_bindings"]:
            if binding["role"] in {"simulation_video", "approved_video"}:
                metadata, data = h.read_artifact(actor, chain["project_id"], binding["artifact"]["artifact_id"])
                assert metadata["media_type"] == "application/json"
                assert json.loads(data)["is_video"] is False
    finance_steps = {step["tool"]: step for step in summary["finance"]["steps"]}
    cash_output = finance_steps["cashflow.calculate"]["outputs"][0]
    cash = json.loads(Path(cash_output["path"]).read_text())
    assert cash["input_sources"]["cost_result"]["artifact_id"] == finance_steps["cost.calculate"]["outputs"][0]["artifact"]["artifact_id"]
    assert cash["input_sources"]["debt_schedule"]["artifact_id"] == finance_steps["loan.schedule"]["outputs"][0]["artifact"]["artifact_id"]


def test_demo_refuses_existing_nonempty_directory(tmp_path):
    output = tmp_path / "not-disposable"
    output.mkdir()
    sentinel = output / "customer-file.txt"
    sentinel.write_text("retain this")
    with pytest.raises(ValueError, match="必须为空"):
        run_demo(output)
    assert sentinel.read_text() == "retain this"
