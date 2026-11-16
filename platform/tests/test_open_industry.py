import hashlib
import json
from pathlib import Path
import struct
import subprocess

import pytest

from engineering_harness.config import Settings
from engineering_harness.errors import ToolError
from engineering_harness.protocol import AssetInput, ToolContext
from engineering_harness.tools import open_industry as oip


def asset(role, value):
    data = value if isinstance(value, bytes) else json.dumps(value).encode()
    return AssetInput(role, role, hashlib.sha256(data).hexdigest(), "application/octet-stream", data)


def context(tmp_path, **inputs):
    return ToolContext("t", "p", "b", "r", "i", "u", "test", tmp_path / "work",
                       {k: asset(k, v) for k, v in inputs.items()}, {}, Settings())


def cad_context(tmp_path):
    data = b"ISO-10303-21;\nHEADER; ENDSEC; DATA; ENDSEC; END-ISO-10303-21;"
    return context(tmp_path, cad_source=data, cad_manifest={"source_sha256": hashlib.sha256(data).hexdigest(),
        "source_up_axis": "Z", "declared_length_unit": "mm"})


@pytest.fixture
def runtime(monkeypatch, tmp_path):
    monkeypatch.setattr(oip, "_installation", lambda ctx: (tmp_path, "node", {"commit": oip.PINNED_COMMIT}))


def fake_conversion(monkeypatch, *, empty=False, invalid_glb=False):
    def run(ctx, root, node, script, args, workspace):
        assert script == "import-model.mjs"
        assert args[-8:] == ["--up", "z", "--detail", "normal", "--min-part-mm", "0", "--no-merge", "--json"]
        glb = struct.pack("<IIIII", 0x46546C67, 2, 20, 0, 0x4E4F534A)
        (workspace / "model.glb").write_bytes(b"bad" if invalid_glb else glb)
        return 0, json.dumps({"ok": True, "stats": {"solids": 1, "meshes": 1,
            "triangles": 0 if empty else 12, "skipped": 0, "size": [1, 2, 3]}})
    monkeypatch.setattr(oip, "_run", run)


def test_conversion_reports_origin_and_never_promotes_geometry_to_engineering(tmp_path, runtime, monkeypatch):
    fake_conversion(monkeypatch)
    out = oip.cad_convert(cad_context(tmp_path))
    assert [x.role for x in out.outputs] == ["model_glb", "cad_conversion_report"]
    result = out.outputs[1].data
    assert result["geometry"]["source_origin_preserved"] is False
    assert result["geometry"]["survey_registration_required"] is True
    assert result["declared_unit_verified"] is False
    assert result["engineering_verified"] is False
    assert result["model_sha256"] == hashlib.sha256(out.outputs[0].data).hexdigest()
    assert out.evidence_class == "PROVIDED"
    assert out.checks[-1]["status"] == "UNKNOWN"
    assert not list((tmp_path / "work").iterdir())


@pytest.mark.parametrize("update,code", [
    ({"source_sha256": "0" * 64}, "SOURCE_HASH_MISMATCH"),
    ({"source_up_axis": "X"}, "CAD_AXIS_REQUIRED"),
    ({"source_up_axis": None}, "CAD_AXIS_REQUIRED"),
    ({"declared_length_unit": "inch"}, "CAD_UNIT_REQUIRED"),
])
def test_cad_requires_bound_manifest_and_explicit_units(tmp_path, update, code):
    ctx = cad_context(tmp_path)
    manifest = ctx.json_input("cad_manifest") | update
    ctx.inputs["cad_manifest"] = asset("cad_manifest", manifest)
    with pytest.raises(ToolError) as exc:
        oip.cad_convert(ctx)
    assert exc.value.code == code


def test_native_cad_and_unknown_worker_fail_closed(tmp_path):
    ctx = cad_context(tmp_path)
    with pytest.raises(ToolError) as exc:
        oip.cad_convert(ctx)
    assert exc.value.code == "CAPABILITY_UNAVAILABLE"
    ctx.inputs["cad_source"] = asset("cad_source", b"PK\x03\x04 not STEP")
    with pytest.raises(ToolError) as exc:
        oip.cad_convert(ctx)
    assert exc.value.code == "CAD_FORMAT_UNSUPPORTED"


@pytest.mark.parametrize("empty,invalid,code", [(True, False, "CAD_CONVERSION_EMPTY"), (False, True, "CAD_GLB_INVALID")])
def test_bad_converter_output_rejected(tmp_path, runtime, monkeypatch, empty, invalid, code):
    fake_conversion(monkeypatch, empty=empty, invalid_glb=invalid)
    with pytest.raises(ToolError) as exc:
        oip.cad_convert(cad_context(tmp_path))
    assert exc.value.code == code


def template_context(tmp_path):
    folder = tmp_path / "trusted"
    folder.mkdir()
    (folder / "project.json").write_text('{"version":7}')
    (folder / "behavior.js").write_text("// deployment-reviewed fixture")
    digest = oip.template_sha256(folder)
    ctx = context(tmp_path, oip_project={"template_id": "motor.v1", "template_sha256": digest})
    ctx.config.oip_templates = {"motor.v1": {"path": str(folder), "sha256": digest, "demo_only": True}}
    return ctx, folder


@pytest.mark.parametrize("passed", [True, False])
def test_trusted_template_reports_exact_checks_without_customer_cad_claim(tmp_path, runtime, monkeypatch, passed):
    ctx, folder = template_context(tmp_path)
    code = 0 if passed else 1
    def run(ctx, root, node, script, args, workspace):
        assert script == "test-project.mjs"
        assert Path(args[0]) != folder
        assert (Path(args[0]) / "behavior.js").read_text() == "// deployment-reviewed fixture"
        return code, json.dumps({"ok": passed, "exitCode": code, "tests": [
            {"ok": passed, "checks": [{"ok": passed, "detail": "motor latch"}]}]})
    monkeypatch.setattr(oip, "_run", run)
    out = oip.project_test(ctx)
    report = out.outputs[0].data
    assert report["template_sha256"] == oip.template_sha256(folder)
    assert report["customer_cad_linked"] is False
    assert report["approved_capacity_assumption"] is False
    assert out.checks[0]["status"] == ("PASS" if passed else "FAIL")
    assert all(c["status"] == "UNKNOWN" for c in out.checks[1:])
    assert out.outputs[0].metadata["demo_only"] is True


def test_template_tamper_fails_before_process_start(tmp_path, monkeypatch):
    ctx, folder = template_context(tmp_path)
    (folder / "behavior.js").write_text("modified")
    with pytest.raises(ToolError) as exc:
        oip.project_test(ctx)
    assert exc.value.code == "OIP_TEMPLATE_HASH_MISMATCH"


def test_template_symlink_and_unknown_template_rejected(tmp_path):
    ctx, folder = template_context(tmp_path)
    (folder / "leak").symlink_to(tmp_path / "secret")
    with pytest.raises(ToolError) as exc:
        oip.project_test(ctx)
    assert exc.value.code == "OIP_TEMPLATE_INVALID"
    ctx.config.oip_templates = {}
    with pytest.raises(ToolError) as exc:
        oip.project_test(ctx)
    assert exc.value.code == "OIP_TEMPLATE_UNTRUSTED"


@pytest.mark.parametrize("selection", [b"PK\x03\x04ZIP", {"path": "/etc"},
    {"template_id": "../escape", "template_sha256": "0" * 64},
    {"template_id": "safe", "template_sha256": "0" * 64, "behavior": "code"}])
def test_uploaded_project_or_path_never_executes(tmp_path, selection):
    with pytest.raises(ToolError):
        oip.project_test(context(tmp_path, oip_project=selection))


@pytest.mark.parametrize("result", [
    "no tests found", json.dumps({"ok": True, "exitCode": 0, "tests": []}),
    json.dumps({"ok": True, "exitCode": 0, "tests": [{"ok": True, "checks": []}]}),
    json.dumps({"ok": True, "exitCode": 0, "tests": [{"ok": False, "checks": [{"ok": False}]}]}),
])
def test_empty_or_inconsistent_test_report_cannot_pass(tmp_path, runtime, monkeypatch, result):
    ctx, _ = template_context(tmp_path)
    monkeypatch.setattr(oip, "_run", lambda *args: (0, result))
    with pytest.raises(ToolError) as exc:
        oip.project_test(ctx)
    assert exc.value.code in ("OIP_REPORT_INVALID", "OIP_TESTS_REQUIRED")


def test_report_allows_cli_notice_but_rejects_nonfinite_or_trailing_data():
    assert oip._report('note: old project\n{"ok":true}\n') == {"ok": True}
    for text in ('{"value":NaN}', '{"ok":true}\nnot a report', 'x {"ok":true}'):
        with pytest.raises(ToolError):
            oip._report(text)


def test_process_receives_only_fixed_command_and_sanitized_environment(tmp_path, monkeypatch):
    ctx = context(tmp_path)
    monkeypatch.setenv("ARK_API_KEY", "sensitive-test-value")
    monkeypatch.setenv("NODE_OPTIONS", "--inspect")
    def start(command, **kwargs):
        assert command[:3] == ["node", "--max-old-space-size=1536", str(tmp_path / "scripts/test-project.mjs")]
        assert "shell" not in kwargs
        assert "ARK_API_KEY" not in kwargs["env"] and "NODE_OPTIONS" not in kwargs["env"]
        raise OSError("deliberate failure")
    monkeypatch.setattr(subprocess, "Popen", start)
    with pytest.raises(ToolError) as exc:
        oip._run(ctx, tmp_path, "node", "test-project.mjs", ["fixed", "--json"], tmp_path)
    assert exc.value.code == "OIP_EXECUTION_FAILED"


def test_timeout_always_terminates_process_group(tmp_path, monkeypatch):
    ctx = context(tmp_path)
    ctx.config.oip_timeout_seconds = 1
    class Process:
        def poll(self): return None
    process = Process()
    ticks = iter([0, 2])
    terminated = []
    monkeypatch.setattr(subprocess, "Popen", lambda *a, **kw: process)
    monkeypatch.setattr(oip.time, "monotonic", lambda: next(ticks))
    monkeypatch.setattr(oip, "_terminate", lambda p: terminated.append(p))
    with pytest.raises(ToolError) as exc:
        oip._run(ctx, tmp_path, "node", "test-project.mjs", [], tmp_path)
    assert exc.value.code == "OIP_TIMEOUT"
    assert terminated == [process]


@pytest.mark.parametrize("version,commit,dirty,code", [
    ("v22.0.0", oip.PINNED_COMMIT, False, "OIP_CONFIG_INVALID"),
    ("v24.0.0", "f" * 40, False, "OIP_VERSION_MISMATCH"),
    ("v24.0.0", oip.PINNED_COMMIT, True, "OIP_VERSION_MISMATCH"),
])
def test_installed_version_and_clean_checkout_are_required(tmp_path, monkeypatch, version, commit, dirty, code):
    ctx = context(tmp_path)
    ctx.config.oip_enabled, ctx.config.oip_path = True, str(tmp_path)
    (tmp_path / "scripts").mkdir()
    for script in ("import-model.mjs", "test-project.mjs"):
        (tmp_path / "scripts" / script).write_text("// runtime stub")
    monkeypatch.setattr(oip.shutil, "which", lambda _: "node")
    def run(command, **kwargs):
        if command[0] == "node":
            return subprocess.CompletedProcess(command, 0, version.encode())
        if "rev-parse" in command:
            return subprocess.CompletedProcess(command, 0, commit.encode())
        return subprocess.CompletedProcess(command, int(dirty), b"")
    monkeypatch.setattr(subprocess, "run", run)
    with pytest.raises(ToolError) as exc:
        oip._installation(ctx)
    assert exc.value.code == code
