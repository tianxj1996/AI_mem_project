"""Open Industry Project CLIs behind a bounded, deployment-owned process boundary.

Only STEP bytes enter the converter. Project tests accept an exact hash of a
server-registered template, never an uploaded ZIP or customer behavior script.
The process boundary is not an OS sandbox: production workers still need network,
memory and filesystem isolation, especially when parsing customer CAD.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import stat
import struct
import subprocess
import tempfile
import time

from ..errors import ToolError
from ..protocol import ToolContext, ToolOutput, ProducedArtifact

PINNED_COMMIT = "d04b0012bc4eb697b2641d94dd3f7a8f92d6aacb"
MAX_INPUT_BYTES = 128 * 1024 * 1024
MAX_OUTPUT_BYTES = 256 * 1024 * 1024
MAX_LOG_BYTES = 8 * 1024 * 1024
MAX_TEMPLATE_FILES = 4096
_ENGINEERING_CHECKS = ("reachability", "collision", "joint_limits", "tcp_calibration",
                       "payload", "io_sequence", "cycle_time", "controller_compatibility")


def _error(code, message):
    raise ToolError(code, message, category="PERMANENT")


def _check(name, status, reason):
    return {"check_id": name, "status": status, "scope": "OPEN_INDUSTRY_LIMITED",
            "reason": reason, "evidence_refs": []}


def _installation(ctx):
    cfg = ctx.config
    if not cfg or not cfg.oip_enabled or not cfg.oip_path:
        _error("CAPABILITY_UNAVAILABLE", "Open Industry worker is not configured")
    root = Path(cfg.oip_path).resolve()
    expected = cfg.oip_commit
    if not re.fullmatch(r"[0-9a-f]{40}", expected):
        _error("OIP_CONFIG_INVALID", "A full Open Industry commit SHA is required")
    node = shutil.which(cfg.oip_node)
    if not node or not (root / "scripts/import-model.mjs").is_file() or not (root / "scripts/test-project.mjs").is_file():
        _error("CAPABILITY_UNAVAILABLE", "Open Industry checkout and Node are required")
    try:
        version = subprocess.run([node, "--version"], capture_output=True, timeout=10, check=True).stdout.decode().strip()
        commit = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True,
                                timeout=10, check=True).stdout.decode().strip()
        clean = subprocess.run(["git", "-C", str(root), "diff", "--quiet", "HEAD", "--", "."],
                               capture_output=True, timeout=10).returncode == 0
    except (OSError, subprocess.SubprocessError, UnicodeError) as exc:
        raise ToolError("OIP_CONFIG_INVALID", "Could not verify the configured runtime", category="PERMANENT") from exc
    if not re.fullmatch(r"v\d+\.\d+\.\d+", version) or int(version[1:].split(".")[0]) < 24:
        _error("OIP_CONFIG_INVALID", "Open Industry requires Node 24 or newer")
    if commit != expected or not clean:
        _error("OIP_VERSION_MISMATCH", "Open Industry checkout must match the configured clean commit")
    if not (root / "node_modules").is_dir():
        _error("CAPABILITY_UNAVAILABLE", "Install the locked Open Industry dependencies first")
    return root, node, {"engine": "Open-Industry-Project", "commit": commit, "node_version": version,
                        "dependency_lock_sha256": hashlib.sha256((root / "package-lock.json").read_bytes()).hexdigest()}


def _terminate(process):
    if process.poll() is None:
        if os.name == "posix":
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        else:
            process.kill()
        process.wait(timeout=10)


def _run(ctx, root, node, script, args, workspace):
    timeout = getattr(ctx.config, "oip_timeout_seconds", 120)
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) or not math.isfinite(timeout) or not 1 <= timeout <= 3600:
        _error("OIP_CONFIG_INVALID", "Open Industry timeout must be between 1 and 3600 seconds")
    # Credentials, NODE_OPTIONS and application configuration never enter the child.
    env = {k: os.environ[k] for k in ("PATH", "SystemRoot", "WINDIR") if k in os.environ}
    env.update({"TMPDIR": str(workspace), "TMP": str(workspace), "TEMP": str(workspace), "NO_COLOR": "1"})
    command = [node, "--max-old-space-size=1536", str(root / "scripts" / script), *map(str, args)]
    with (workspace / "stdout.log").open("w+b") as stdout, (workspace / "stderr.log").open("w+b") as stderr:
        try:
            process = subprocess.Popen(command, cwd=root, env=env, stdin=subprocess.DEVNULL,
                                       stdout=stdout, stderr=stderr, start_new_session=os.name == "posix")
        except OSError as exc:
            raise ToolError("OIP_EXECUTION_FAILED", "Could not start Open Industry", category="PERMANENT") from exc
        start = time.monotonic()
        heartbeat_at = start
        try:
            while process.poll() is None:
                now = time.monotonic()
                if now - start > timeout:
                    _error("OIP_TIMEOUT", "Open Industry exceeded its execution deadline")
                if os.fstat(stdout.fileno()).st_size + os.fstat(stderr.fileno()).st_size > MAX_LOG_BYTES:
                    _error("OIP_OUTPUT_LIMIT", "Open Industry exceeded its output limit")
                generated = workspace / "model.glb"
                if generated.exists() and generated.stat().st_size > MAX_OUTPUT_BYTES:
                    _error("OIP_OUTPUT_LIMIT", "Converted model exceeds the output limit")
                if now - heartbeat_at >= 2:
                    ctx.heartbeat()
                    heartbeat_at = now
                time.sleep(0.05)
            if os.fstat(stdout.fileno()).st_size + os.fstat(stderr.fileno()).st_size > MAX_LOG_BYTES:
                _error("OIP_OUTPUT_LIMIT", "Open Industry exceeded its output limit")
            stdout.seek(0)
            return process.returncode, stdout.read(MAX_LOG_BYTES).decode("utf-8", errors="replace")
        finally:
            _terminate(process)


def _report(text):
    # test-project may print a note before its final JSON. Accept one complete
    # JSON object ending the output, never arbitrary partial or malformed JSON.
    decoder = json.JSONDecoder(parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))
    for match in re.finditer(r"(?m)^\{", text):
        try:
            value, end = decoder.raw_decode(text, match.start())
            if isinstance(value, dict) and not text[end:].strip():
                return value
        except ValueError:
            continue
    _error("OIP_REPORT_INVALID", "Open Industry did not return a complete finite JSON report")


def _workspace(ctx):
    ctx.work_dir.mkdir(parents=True, exist_ok=True)
    return tempfile.TemporaryDirectory(prefix="oip-", dir=ctx.work_dir)


def cad_convert(ctx: ToolContext):
    source = ctx.inputs.get("cad_source")
    if not source or not source.data or len(source.data) > MAX_INPUT_BYTES:
        _error("CAD_INPUT_INVALID", "A STEP source of at most 128 MiB is required")
    if not source.data.lstrip().startswith(b"ISO-10303-21;"):
        _error("CAD_FORMAT_UNSUPPORTED", "The headless converter accepts STEP Part 21, not native CAD or arbitrary archives")
    if hashlib.sha256(source.data).hexdigest() != source.sha256:
        _error("SOURCE_HASH_MISMATCH", "CAD source bytes do not match their recorded hash")
    manifest = ctx.json_input("cad_manifest")
    if not isinstance(manifest, dict) or manifest.get("source_sha256") != source.sha256:
        _error("SOURCE_HASH_MISMATCH", "CAD manifest must be bound to the supplied source")
    up = manifest.get("source_up_axis")
    if up not in ("Y", "Z"):
        _error("CAD_AXIS_REQUIRED", "Declare the CAD source up axis as Y or Z")
    declared_unit = manifest.get("declared_length_unit")
    if declared_unit not in ("mm", "cm", "m"):
        _error("CAD_UNIT_REQUIRED", "Declare the source length unit as mm, cm or m")
    up = up.lower()
    root, node, runtime = _installation(ctx)
    with _workspace(ctx) as temp:
        workspace = Path(temp)
        source_file, output_file = workspace / "input.step", workspace / "model.glb"
        source_file.write_bytes(source.data)
        code, text = _run(ctx, root, node, "import-model.mjs", [source_file, "--out", output_file,
            "--up", up, "--detail", "normal", "--min-part-mm", "0", "--no-merge", "--json"], workspace)
        report = _report(text)
        if code != 0 or report.get("ok") is not True:
            _error("CAD_CONVERSION_FAILED", "Open Industry could not convert the supplied STEP")
        stats = report.get("stats", {})
        if not isinstance(stats, dict) or not all(isinstance(stats.get(k), int) and not isinstance(stats[k], bool)
                and stats[k] > 0 for k in ("solids", "meshes", "triangles")):
            _error("CAD_CONVERSION_EMPTY", "Conversion did not produce nonempty geometry")
        size = stats.get("size")
        if not isinstance(size, list) or len(size) != 3 or not all(isinstance(v, (int, float)) and not isinstance(v, bool)
                and math.isfinite(v) and v >= 0 for v in size):
            _error("OIP_REPORT_INVALID", "Conversion dimensions must be finite and nonnegative")
        if not output_file.is_file() or output_file.stat().st_size > MAX_OUTPUT_BYTES:
            _error("OIP_OUTPUT_LIMIT", "Converted GLB is missing or exceeds 256 MiB")
        glb = output_file.read_bytes()
        if len(glb) < 20 or struct.unpack("<III", glb[:12]) != (0x46546C67, 2, len(glb)):
            _error("CAD_GLB_INVALID", "Converter output is not a GLB 2 container")
    geometry = {"length_unit": "m", "up_axis": "y", "handedness": "right_handed",
                "source_up_axis": up, "origin_policy": "center_xz_floor_y_zero",
                "source_origin_preserved": False, "source_to_scene_transform": None,
                "survey_registration_required": True}
    result = {"schema_version": "1.0.0", "runtime": runtime, "source_artifact_id": source.artifact_id,
              "source_sha256": source.sha256, "model_sha256": hashlib.sha256(glb).hexdigest(),
              "geometry": geometry, "declared_length_unit": declared_unit,
              "unit_conversion_policy": "STEP_embedded_unit_to_meter",
              "declared_unit_verified": False,
              "manifest_sha256": ctx.inputs["cad_manifest"].sha256,
              "conversion_options": {"detail": "normal", "min_part_mm": 0, "merge_by_colour": False},
              "stats": stats, "engineering_verified": False, "cad_to_process_automation": False}
    return ToolOutput(outputs=[ProducedArtifact("model_glb", glb, "model/gltf-binary", "model", metadata=geometry),
                               ProducedArtifact("cad_conversion_report", result)], evidence_class="PROVIDED",
        checks=[_check("step_conversion", "PASS", "STEP tessellated to a nonempty GLB"),
                _check("survey_registration", "UNKNOWN", "Converted geometry is recentered; survey registration is required"),
                _check("engineering_validation", "UNKNOWN", "Rendering geometry does not establish process or robot feasibility")],
        metadata={"engine": "Open-Industry-Project", "scope": "CAD_GEOMETRY_CONVERSION"})


def _template_files(folder):
    folder = Path(folder)
    if folder.is_symlink() or not folder.is_dir():
        _error("OIP_TEMPLATE_INVALID", "Template must be a regular directory")
    result, total = {}, 0
    for directory, dirs, files in os.walk(folder, followlinks=False):
        for name in dirs:
            if (Path(directory) / name).is_symlink():
                _error("OIP_TEMPLATE_INVALID", "Template symlinks are not allowed")
        for name in files:
            path = Path(directory) / name
            mode = path.lstat().st_mode
            if not stat.S_ISREG(mode):
                _error("OIP_TEMPLATE_INVALID", "Template contains a link or special file")
            total += path.stat().st_size
            if total > MAX_INPUT_BYTES or len(result) >= MAX_TEMPLATE_FILES:
                _error("OIP_TEMPLATE_LIMIT", "Template exceeds size or file limits")
            fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
            with os.fdopen(fd, "rb") as stream:
                if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                    _error("OIP_TEMPLATE_INVALID", "Template contains a non-regular file")
                data = stream.read(MAX_INPUT_BYTES + 1)
            if len(data) > MAX_INPUT_BYTES:
                _error("OIP_TEMPLATE_LIMIT", "Template file exceeds the size limit")
            result[path.relative_to(folder).as_posix()] = data
    if "project.json" not in result:
        _error("OIP_TEMPLATE_INVALID", "Template has no project.json")
    if sum(map(len, result.values())) > MAX_INPUT_BYTES:
        _error("OIP_TEMPLATE_LIMIT", "Template exceeds the size limit")
    return result


def _digest(files):
    manifest = {name: hashlib.sha256(data).hexdigest() for name, data in sorted(files.items())}
    return hashlib.sha256(json.dumps(manifest, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()).hexdigest()


def template_sha256(folder):
    """Digest used by the deployment operator when registering a trusted template."""
    return _digest(_template_files(folder))


def project_test(ctx: ToolContext):
    selection = ctx.json_input("oip_project")
    if not isinstance(selection, dict) or set(selection) != {"template_id", "template_sha256"}:
        _error("OIP_TEMPLATE_REQUIRED", "Select a registered template by id and hash; uploaded projects are not executable")
    template_id, expected = selection["template_id"], selection["template_sha256"]
    if not isinstance(template_id, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", template_id):
        _error("OIP_TEMPLATE_REQUIRED", "Template id is invalid")
    templates = getattr(ctx.config, "oip_templates", {})
    registration = templates.get(template_id) if isinstance(templates, dict) else None
    if not isinstance(registration, dict) or not isinstance(registration.get("path"), str):
        _error("OIP_TEMPLATE_UNTRUSTED", "Template is not registered by the deployment operator")
    if not isinstance(expected, str) or not re.fullmatch(r"[0-9a-f]{64}", expected) or expected != registration.get("sha256"):
        _error("OIP_TEMPLATE_HASH_MISMATCH", "Template selection does not match its registered version")
    files = _template_files(Path(registration["path"]))
    if _digest(files) != expected:
        _error("OIP_TEMPLATE_HASH_MISMATCH", "Template content changed after registration")
    root, node, runtime = _installation(ctx)
    with _workspace(ctx) as temp:
        workspace = Path(temp)
        project = workspace / "project"
        for name, data in files.items():
            target = project / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        code, text = _run(ctx, root, node, "test-project.mjs", [project, "--context", "0", "--json"], workspace)
        report = _report(text)
    tests = report.get("tests")
    if code not in (0, 1, 3) or report.get("exitCode") != code or report.get("ok") is not (code == 0):
        _error("OIP_REPORT_INVALID", "Project test exit status and report disagree")
    if not isinstance(tests, list) or not tests:
        _error("OIP_TESTS_REQUIRED", "A project without tests cannot count as validated")
    for test in tests:
        if not isinstance(test, dict) or not isinstance(test.get("ok"), bool):
            _error("OIP_REPORT_INVALID", "Malformed project test result")
        checks = test.get("checks")
        if test["ok"] and (not isinstance(checks, list) or not checks or any(
                not isinstance(c, dict) or c.get("ok") is not True for c in checks)):
            _error("OIP_REPORT_INVALID", "A passing test must contain passing assertions")
    if (code == 0) != all(t["ok"] for t in tests):
        _error("OIP_REPORT_INVALID", "Project result disagrees with individual tests")
    checks = [_check("oip_template_control_tests", "PASS" if code == 0 else "FAIL", "Assertions for the exact registered template")]
    checks += [_check(name, "UNKNOWN", "Template tests are not customer CAD or robot engineering verification") for name in _ENGINEERING_CHECKS]
    result = {"schema_version": "1.0.0", "runtime": runtime, "template_id": template_id,
              "template_sha256": expected, "input_sha256": ctx.inputs["oip_project"].sha256,
              "scope": "TRUSTED_TEMPLATE_CONTROL_LOGIC", "customer_cad_linked": False,
              "engineering_verified": False, "approved_capacity_assumption": False,
              "domain_checks": checks, "result": report}
    return ToolOutput(outputs=[ProducedArtifact("oip_test_report", result, metadata={"demo_only": registration.get("demo_only", True)})],
                      checks=checks, evidence_class="PROVIDED", metadata={"scope": "TRUSTED_TEMPLATE_CONTROL_LOGIC"})


HANDLERS = {"oip.cad_convert": cad_convert, "oip.project_test": project_test}
