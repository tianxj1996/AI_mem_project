"""Offline engineering adapters; no robot network or controller execution.

JSON input is a versioned interchange boundary. Native CAD export, native STEP
conversion, certified controller postprocessing and live simulation are explicitly
unavailable until a separately tested worker is installed.
"""
from __future__ import annotations

import copy
import hashlib
import importlib
import importlib.util
import math
from pathlib import Path
import sys
import threading

from ..errors import ToolError
from ..protocol import ToolContext, ToolOutput, ProducedArtifact

_LOCK = threading.Lock()
_SCENE_KEYS = {"schema_version", "name", "description", "source", "units", "world_frame", "objects", "frames", "constraints"}
_CHECKS = ("reachability", "collision", "joint_limits", "tcp_calibration", "payload", "io_sequence", "cycle_time", "controller_compatibility")


def _check(name, status, reason, scope="OFFLINE_ENGINEERING"):
    return {"check_id": name, "status": status, "scope": scope, "reason": reason, "evidence_refs": []}


def _unavailable(message):
    raise ToolError("CAPABILITY_UNAVAILABLE", message, category="PERMANENT")


def _number(x):
    try:
        return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)
    except OverflowError:
        return False


def _vec(x, n=3):
    return isinstance(x, list) and len(x) == n and all(_number(v) for v in x)


def _pose_errors(pose, field):
    issues = []
    if not isinstance(pose, dict) or not _vec(pose.get("position")):
        return [{"field": field, "code": "INVALID_POSITION"}]
    rotation = pose.get("rotation", pose)
    if not isinstance(rotation, dict):
        return [{"field": field, "code": "INVALID_ROTATION"}]
    q = rotation.get("quaternion_xyzw", rotation.get("rotation_quaternion"))
    e = rotation.get("rotation_euler_zyx_deg")
    if q is not None:
        if not _vec(q, 4) or abs(sum(v * v for v in q) - 1) > 1e-6:
            issues.append({"field": field, "code": "INVALID_QUATERNION"})
    elif not _vec(e):
        issues.append({"field": field, "code": "ROTATION_REQUIRED"})
    return issues


def scene_issues(scene):
    """Pure validation: no model path, URL, file or script is ever dereferenced."""
    if not isinstance(scene, dict):
        return [{"field": "scene", "code": "OBJECT_REQUIRED"}]
    issues = []
    extra = sorted(set(scene) - _SCENE_KEYS)
    if extra:
        issues.append({"field": "scene", "code": "UNSUPPORTED_FIELDS", "fields": extra})
    for key in ("schema_version", "name", "source"):
        if not isinstance(scene.get(key), str) or not scene[key].strip():
            issues.append({"field": key, "code": "REQUIRED"})
    if scene.get("schema_version") != "0.1.0":
        issues.append({"field": "schema_version", "code": "VERSION_UNSUPPORTED"})
    if scene.get("units") != {"length": "mm", "angle": "deg", "mass": "kg", "time": "s"}:
        issues.append({"field": "units", "code": "EXPLICIT_ENGINEERING_UNITS_REQUIRED"})
    world = scene.get("world_frame")
    if not isinstance(world, dict) or world.get("id") != "world" or world.get("convention") != "right_handed_z_up":
        issues.append({"field": "world_frame", "code": "WORLD_FRAME_INVALID"})
    else:
        issues += _pose_errors(world, "world_frame")
    nodes = []
    for collection in ("objects", "frames"):
        items = scene.get(collection, [] if collection == "frames" else None)
        if not isinstance(items, list):
            issues.append({"field": collection, "code": "ARRAY_REQUIRED"})
            continue
        nodes.extend(items)
    ids = {"world"}
    parents = {}
    for index, obj in enumerate(nodes):
        field = f"nodes[{index}]"
        if not isinstance(obj, dict):
            issues.append({"field": field, "code": "OBJECT_REQUIRED"})
            continue
        oid = obj.get("id")
        if not isinstance(oid, str) or not oid or oid in ids:
            issues.append({"field": field, "code": "ID_MISSING_OR_DUPLICATE"})
            continue
        ids.add(oid)
        parent = obj.get("parent")
        if not isinstance(parent, str):
            issues.append({"field": field + ".parent", "code": "PARENT_REQUIRED"})
        else:
            parents[oid] = parent
        issues += _pose_errors(obj, field)
        for key in ("dimensions", "scale"):
            if key in obj and (not _vec(obj[key]) or any(v <= 0 for v in obj[key])):
                issues.append({"field": field + "." + key, "code": "POSITIVE_VECTOR_REQUIRED"})
        scale = obj.get("scale")
        if _vec(scale) and max(scale) - min(scale) > 1e-9:
            issues.append({"field": field + ".scale", "code": "NONUNIFORM_SCALE_UNSUPPORTED"})
        # Legacy matrices are only accepted with explicit column-major convention.
        if "world_matrix" in obj:
            m = obj["world_matrix"]
            if not _vec(m, 16) or obj.get("matrix_layout") != "column_major":
                issues.append({"field": field + ".world_matrix", "code": "MATRIX_LAYOUT_REQUIRED"})
            elif any(abs(m[i] - value) > 1e-6 for i, value in ((3, 0), (7, 0), (11, 0), (15, 1))):
                issues.append({"field": field + ".world_matrix", "code": "INVALID_RIGID_TRANSFORM"})
            else:
                cols = [[m[c * 4 + r] for r in range(3)] for c in range(3)]
                det = (cols[0][0]*(cols[1][1]*cols[2][2]-cols[1][2]*cols[2][1])
                       -cols[1][0]*(cols[0][1]*cols[2][2]-cols[0][2]*cols[2][1])
                       +cols[2][0]*(cols[0][1]*cols[1][2]-cols[0][2]*cols[1][1]))
                if abs(det - 1) > 1e-6 or any(abs(sum(a*b for a,b in zip(cols[i],cols[j]))-(i==j)) > 1e-6 for i in range(3) for j in range(3)):
                    issues.append({"field": field + ".world_matrix", "code": "NON_RIGID_ROTATION"})
    for oid, parent in parents.items():
        if parent not in ids:
            issues.append({"field": oid + ".parent", "code": "UNRESOLVED_FRAME"})
        seen = set()
        node = oid
        while node in parents:
            if node in seen:
                issues.append({"field": oid + ".parent", "code": "FRAME_CYCLE"})
                break
            seen.add(node)
            node = parents[node]
    return issues


def _require_scene(scene):
    issues = scene_issues(scene)
    if issues:
        raise ToolError("SCENE_INVALID", "Scene structure requires correction", details={"issues": issues})


def _existing_validator(ctx, scene):
    """Load only a deployment-configured IERAgent package, under its own namespace.

    This does not call SceneBuilder or CAD scripts that publish global output.
    """
    configured = getattr(ctx.config, "ieragent_path", "") if ctx.config else ""
    if not configured:
        return None
    root = Path(configured).resolve()
    package = root / "src" / "ieragent"
    if not (package / "__init__.py").is_file():
        _unavailable("Configured IERAgent installation has no Python package")
    name = "_harness_ieragent_" + hashlib.sha256(str(root).encode()).hexdigest()[:12]
    with _LOCK:
        if name not in sys.modules:
            spec = importlib.util.spec_from_file_location(name, package / "__init__.py", submodule_search_locations=[str(package)])
            module = importlib.util.module_from_spec(spec)
            sys.modules[name] = module
            try:
                spec.loader.exec_module(module)
            except Exception as exc:
                sys.modules.pop(name, None)
                raise ToolError("IERAGENT_LOAD_FAILED", "Configured IERAgent package could not be loaded", category="PERMANENT") from exc
        try:
            module = importlib.import_module(name + ".scene_builder.validator")
            transforms = importlib.import_module(name + ".scene_builder.transforms")
            resolved = copy.deepcopy(scene)
            nodes = {o["id"]: o for o in resolved.get("objects", []) + resolved.get("frames", [])}
            world = resolved["world_frame"]
            matrices = {"world": transforms.compose_matrix(world["position"], {"rotation_euler_zyx_deg": world["rotation_euler_zyx_deg"]})}
            def matrix(oid):
                if oid not in matrices:
                    obj = nodes[oid]
                    rotation = dict(obj["rotation"])
                    if "quaternion_xyzw" in rotation:
                        rotation["rotation_quaternion"] = rotation.pop("quaternion_xyzw")
                    matrices[oid] = transforms.mat4_mul(matrix(obj["parent"]), transforms.compose_matrix(obj["position"], rotation, obj.get("scale", [1, 1, 1])))
                return matrices[oid]
            for oid, obj in nodes.items():
                m = matrix(oid)
                computed = [m[r][c] for c in range(4) for r in range(4)]
                if "world_matrix" in obj and any(abs(a-b) > 1e-6 for a,b in zip(computed, obj["world_matrix"])):
                    raise ToolError("WORLD_TRANSFORM_MISMATCH", "Provided world transform does not match the frame graph")
                obj["world_matrix"] = computed
            return module.SceneValidator(resolved).validate().as_dict()
        except ToolError:
            raise
        except Exception as exc:
            raise ToolError("IERAGENT_VALIDATION_FAILED", "Existing validator could not evaluate this scene", category="PERMANENT") from exc


def cad_import(ctx: ToolContext):
    if ctx.params["import_profile"] not in ("scene-json.v1", "ieragent-scene-json.v1"):
        _unavailable("Native STEP/CAD conversion requires a configured, tested converter; use scene-json.v1 for JSON scenes")
    scene = ctx.json_input("cad_source")
    _require_scene(scene)
    existing = _existing_validator(ctx, scene)
    if existing is not None and not existing["valid"]:
        raise ToolError("SCENE_INVALID", "IERAgent structural validation failed", details={"validation": existing})
    manifest = ctx.json_input("cad_manifest") if "cad_manifest" in ctx.inputs else {}
    if not isinstance(manifest, dict):
        raise ToolError("MANIFEST_INVALID", "CAD manifest must be an object")
    if manifest and manifest.get("source_sha256") != ctx.inputs["cad_source"].sha256:
        raise ToolError("SOURCE_HASH_MISMATCH", "CAD manifest is not bound to the supplied source")
    geometry = manifest.get("geometry", {})
    if geometry and geometry.get("convention") not in ("gltf_y_up_m", "legacy_step_z_up_m"):
        raise ToolError("GEOMETRY_CONVENTION_REQUIRED", "Geometry units and basis must be explicit")
    output_manifest = {"schema_version": "1.0.0", "source_sha256": ctx.inputs["cad_source"].sha256,
                       "conversion": "json_interchange_only", "geometry_conversion_performed": False,
                       "mesh_completeness": "UNKNOWN", "geometry": geometry,
                       "source_artifact_id": ctx.inputs["cad_source"].artifact_id,
                       "instance_ids": [o["id"] for o in scene["objects"]], "existing_validator": existing}
    return ToolOutput(outputs=[ProducedArtifact("scene", scene), ProducedArtifact("model_manifest", output_manifest)],
                      checks=[_check("scene_structure", "PASS", "Explicit units, frame graph and finite coordinates validated"),
                              _check("cad_geometry_completeness", "UNKNOWN", "JSON import did not parse CAD solids or load meshes")])


def cad_export(ctx):
    _unavailable("SOLIDWORKS export requires an isolated licensed Windows CAD worker; none is configured")


def scene_validate(ctx):
    scene = ctx.json_input("scene")
    issues = scene_issues(scene)
    existing = _existing_validator(ctx, scene) if not issues else None
    if existing and not existing["valid"]:
        issues += existing["errors"]
    checks = [_check("scene_structure", "FAIL" if issues else "PASS", "Structural validation only")]
    checks += [_check(k, "UNKNOWN", "Not evaluated by structural scene validation") for k in _CHECKS]
    return ToolOutput(outputs=[ProducedArtifact("scene_report", {"schema_version": "1.0.0", "valid": not issues,
        "scene_sha256": ctx.inputs["scene"].sha256, "issues": issues, "existing_validator": existing,
        "domain_checks": checks})], checks=checks)


def _robot_and_task(robot, task):
    if not isinstance(robot, dict) or not isinstance(task, dict):
        raise ToolError("INPUT_INCOMPLETE", "Robot profile and process task must be objects")
    axes = robot.get("axes")
    count = len(axes) if isinstance(axes, list) and axes else robot.get("axis_count")
    if not isinstance(count, int) or isinstance(count, bool) or not 1 <= count <= 7:
        raise ToolError("ROBOT_AXES_REQUIRED", "Robot axis count must be explicit")
    required = ("home_joint_deg", "pick_pose", "place_pose", "approach_mm", "depart_mm", "linear_speed_mm_s", "joint_speed_pct", "zone_mm", "tool_ref", "io_map", "grasp_timeout_s")
    missing = [k for k in required if k not in task]
    if missing:
        raise ToolError("INPUT_INCOMPLETE", "Draft generation requires explicit process parameters", details={"fields": missing})
    if not _vec(task["home_joint_deg"], count):
        raise ToolError("JOINT_COUNT_MISMATCH", "Home joint vector must match the actual axis count")
    for name in ("pick_pose", "place_pose"):
        pose = task[name]
        if _pose_errors(pose, name) or not _vec(pose.get("rotation_euler_zyx_deg")):
            raise ToolError("INVALID_POSE", "Draft builder currently requires explicit Euler pose", details={"field": name})
        if count == 4:
            supported = robot.get("fixed_roll_pitch_deg", [0, 0])
            if not _vec(supported, 2) or any(abs(a-b) > 1e-6 for a,b in zip(pose["rotation_euler_zyx_deg"][:2], supported)):
                raise ToolError("POSE_DOF_UNSUPPORTED", "Four-axis robot cannot realize the requested roll/pitch")
    for key in ("approach_mm", "depart_mm", "linear_speed_mm_s", "joint_speed_pct", "zone_mm", "grasp_timeout_s"):
        val = task[key]
        if not _number(val) or val < 0 or (key != "zone_mm" and val == 0) or (key == "joint_speed_pct" and val > 100):
            raise ToolError("INVALID_PROCESS_PARAMETER", "Process parameters require explicit valid units/ranges", details={"field": key})
    io = task["io_map"]
    if not isinstance(io, dict) or any(not isinstance(io.get(k), str) or not io[k] for k in ("grasp_do", "release_do", "grasp_confirm_di")):
        raise ToolError("IO_MAP_REQUIRED", "Explicit grasp/release/confirmation I/O mapping is required")
    return count


def program_build(ctx):
    scene, robot, task = (ctx.json_input(r) for r in ("scene", "robot_profile", "process_task"))
    _require_scene(scene)
    if ctx.params["mode"] == "validated_emit":
        ir, sim, review = (ctx.json_input(r) for r in ("program_ir", "simulation_result", "approved_ir_review"))
        frozen_hash = ctx.inputs["program_ir"].sha256
        if sim.get("program_ir_sha256") != frozen_hash or review.get("program_ir_sha256") != frozen_hash:
            raise ToolError("FROZEN_IR_MISMATCH", "Simulation and review must refer to the exact supplied IR bytes")
        if review.get("status") != "APPROVED" or not review.get("reviewer_id"):
            raise ToolError("IR_REVIEW_REQUIRED", "Selected IR needs an approved review; gateway also verifies authorization")
        if sim.get("scene_sha256") != ctx.inputs["scene"].sha256 or sim.get("robot_profile_sha256") != ctx.inputs["robot_profile"].sha256:
            raise ToolError("SIMULATION_INPUT_MISMATCH", "Simulation is from a different scene or robot profile")
        checks = sim.get("domain_checks", [])
        by_id = {c.get("check_id"): c for c in checks if isinstance(c, dict)}
        if sim.get("evidence_class") not in ("ENGINEERING_SIMULATION", "CONTROLLER_VERIFIED", "FIELD_MEASURED") or any(by_id.get(k, {}).get("status") != "PASS" for k in _CHECKS):
            raise ToolError("ENGINEERING_CHECKS_INCOMPLETE", "Selected simulation must pass applicable engineering checks")
        tcp = robot.get("tcp", {})
        if not isinstance(tcp, dict) or tcp.get("status") != "confirmed" or _pose_errors(tcp, "tcp"):
            raise ToolError("TCP_UNCONFIRMED", "Confirmed TCP is required; flange pose is not a substitute")
        _unavailable("No certified postprocessor is configured; existing IER emitter remains mock_template. Frozen IR was not modified")
    _robot_and_task(robot, task)
    targets = [{"id": "home", "type": "joint", "joint_deg": task["home_joint_deg"]}]
    for name in ("pick", "place"):
        pose = task[name + "_pose"]
        for suffix, offset in (("approach", task["approach_mm"]), ("", 0), ("depart", task["depart_mm"])):
            targets.append({"id": name + ("_" + suffix if suffix else ""), "type": "cartesian", "frame": "world",
                "position": [pose["position"][0], pose["position"][1], pose["position"][2] + offset],
                "rotation_euler_zyx_deg": pose["rotation_euler_zyx_deg"]})
    ins = []
    def add(op, **kw):
        ins.append({"instruction_id": f"i{len(ins)+1:03d}", "op": op, **kw})
    def move(op, target):
        field, speed = ("speed_pct", task["joint_speed_pct"]) if op == "move_j" else ("speed_mm_s", task["linear_speed_mm_s"])
        add(op, target=target, **{field: speed}, zone_mm=task["zone_mm"])
    move("move_j", "home")
    move("move_j", "pick_approach")
    move("move_l", "pick")
    add("set_do", signal="grasp_do", value=True)
    add("wait_di", signal="grasp_confirm_di", value=True, timeout_s=task["grasp_timeout_s"], on_timeout="GRASP_FAULT")
    move("move_l", "pick_depart")
    move("move_j", "place_approach")
    move("move_l", "place")
    add("set_do", signal="release_do", value=True)
    move("move_l", "place_depart")
    move("move_j", "home")
    ir = {"schema_version": "1.0.0", "program_name": task.get("program_name", "palletizing_candidate"),
          "robot_ref": robot.get("id"), "tool_ref": task["tool_ref"], "frame_ref": "world", "targets": targets,
          "modules": [{"name": "Main", "type": "main", "instructions": ins}], "io_map": task["io_map"],
          "faults": {"GRASP_FAULT": {"action": "stop_and_require_operator"}},
          "metadata": {"syntax_status": "DRAFT_IR", "controller_approved": False,
                       "source_hashes": {r: ctx.inputs[r].sha256 for r in ("scene", "robot_profile", "process_task")},
                       "scope": "one fixed pick-place cycle; not complete pallet planning",
                       "assumptions": ["mock wait estimate is not I/O validation", "no attach physics or grip force validation"]}}
    checks = [_check(k, "UNKNOWN", "Draft IR has not been simulated or commissioned") for k in _CHECKS]
    return ToolOutput(outputs=[ProducedArtifact("program_ir", ir)], checks=checks)


def _mock_cycle(ir):
    if not isinstance(ir, dict) or not isinstance(ir.get("targets"), list) or not isinstance(ir.get("modules"), list):
        raise ToolError("INVALID_IR", "IR requires targets and modules")
    targets = {t.get("id"): t for t in ir["targets"] if isinstance(t, dict)}
    modules = {m.get("name"): m for m in ir["modules"] if isinstance(m, dict)}
    if len(targets) != len(ir["targets"]) or len(modules) != len(ir["modules"]) or "Main" not in modules:
        raise ToolError("INVALID_IR", "IR contains duplicate targets/modules or lacks Main")
    timeline, clock, previous = [], 0.0, None
    def run(name, stack):
        nonlocal clock, previous
        if len(stack) > 128 or name in stack or name not in modules:
            raise ToolError("INVALID_IR", "Recursive or unresolved module call")
        for ins in modules[name].get("instructions", []):
            if len(timeline) >= 10000:
                raise ToolError("IR_COMPLEXITY_LIMIT", "Mock instruction limit exceeded")
            if not isinstance(ins, dict):
                raise ToolError("INVALID_IR", "Instructions must be structured objects")
            op = ins.get("op")
            if op == "call":
                run(ins.get("module"), stack + [name]); continue
            elapsed = 0.0
            if op in ("move_j", "move_l"):
                target = targets.get(ins.get("target"))
                if not target:
                    raise ToolError("INVALID_IR", "Motion references an unknown target")
                position = target.get("position")
                if position is not None and not _vec(position):
                    raise ToolError("INVALID_IR", "Motion target position is invalid")
                if op == "move_j":
                    elapsed = 0.8  # Deliberately marked mock; no acceleration model.
                else:
                    speed = ins.get("speed_mm_s")
                    if not _number(speed) or speed <= 0:
                        raise ToolError("INVALID_IR", "Linear speed must be positive mm/s")
                    elapsed = math.dist(previous, position)/speed if previous is not None and position is not None else 0.4
                previous = position
            elif op == "set_do":
                elapsed = 0.05
            elif op == "wait_di":
                if not ins.get("on_timeout"):
                    raise ToolError("IO_TIMEOUT_BRANCH_REQUIRED", "wait_di requires a fault branch")
                elapsed = 0.2  # Timing hypothesis only; does not simulate a successful signal.
            elif op == "wait_time":
                elapsed = ins.get("seconds")
                if not _number(elapsed) or elapsed < 0:
                    raise ToolError("INVALID_IR", "Wait duration is invalid")
            else:
                raise ToolError("IR_OP_UNSUPPORTED", "Mock adapter refuses unmapped instruction", details={"op": op})
            clock += elapsed
            timeline.append({"instruction_id": ins.get("instruction_id"), "op": op, "time_s": round(clock, 6),
                             "target": ins.get("target"), "joint_solution": None, "io_outcome": "UNKNOWN"})
    run("Main", [])
    return round(clock, 6), timeline


def simulation_run(ctx):
    scene, robot, ir = (ctx.json_input(r) for r in ("scene", "robot_profile", "program_ir"))
    _require_scene(scene)
    mode = ctx.params["mode"]
    if mode == "live":
        _unavailable("RoboDK integration is a skeleton, not an executable validated adapter")
    if mode == "replay":
        _unavailable("Replay requires approved evidence ingestion and a signed provenance verifier; none is configured")
    if ctx.params["capture_video"]:
        _unavailable("Mock estimates do not render engineering video; an actual scene/trajectory renderer is required")
    if not isinstance(robot, dict):
        raise ToolError("ROBOT_AXES_REQUIRED", "Robot profile must be an object")
    axes = robot.get("axes")
    count = len(axes) if isinstance(axes, list) and axes else robot.get("axis_count")
    if not isinstance(count, int) or isinstance(count, bool) or not 1 <= count <= 7:
        raise ToolError("ROBOT_AXES_REQUIRED", "Actual axis count is required for mock interpretation")
    if isinstance(ir, dict):
        original_hashes = ir.get("metadata", {}).get("source_hashes", {})
        for role in ("scene", "robot_profile"):
            if role in original_hashes and original_hashes[role] != ctx.inputs[role].sha256:
                raise ToolError("IR_INPUT_MISMATCH", "IR refers to different engineering inputs", details={"role": role})
        for target in ir.get("targets", []):
            if not isinstance(target, dict):
                raise ToolError("INVALID_IR", "Targets must be objects")
            if target.get("type") == "joint" and not _vec(target.get("joint_deg"), count):
                raise ToolError("JOINT_COUNT_MISMATCH", "IR joint vector does not match robot axes")
            rotation = target.get("rotation_euler_zyx_deg")
            if count == 4 and rotation is not None:
                fixed = robot.get("fixed_roll_pitch_deg", [0, 0])
                if not _vec(rotation) or not _vec(fixed, 2) or any(abs(a-b)>1e-6 for a,b in zip(rotation[:2], fixed)):
                    raise ToolError("POSE_DOF_UNSUPPORTED", "IR roll/pitch is unsupported by the four-axis robot")
    seconds, timeline = _mock_cycle(ir)
    checks = [_check(k, "UNKNOWN", "Mock timings do not establish engineering validity") for k in _CHECKS]
    result = {"schema_version": "1.0.0", "execution_mode": "mock", "evidence_class": "MOCK",
              "cycle_time_source": "mock_estimate", "single_cycle_s": seconds, "units_per_cycle": 1,
              "steady_state_units_per_hour": 3600/seconds if seconds > 0 else None,
              "scenario_effective_units_per_hour": None, "pallet_completion_s": None, "pallet_change_s": None,
              "cycles_evaluated": 1, "requested_max_cycles": ctx.params["max_simulated_cycles"],
              "scene_sha256": ctx.inputs["scene"].sha256, "robot_profile_sha256": ctx.inputs["robot_profile"].sha256,
              "program_ir_sha256": ctx.inputs["program_ir"].sha256, "domain_checks": checks,
              "assumptions": {"joint_move_s": 0.8, "unknown_linear_move_s": 0.4, "set_do_s": 0.05, "wait_di_estimate_s": 0.2},
              "excluded": ["acceleration", "real I/O outcomes", "pallet change", "downtime", "arrival distribution", "grip physics"],
              "approved_capacity_assumption": False}
    trajectory = {"schema_version": "1.0.0", "kind": "instruction_timeline_only", "kinematic_trajectory": False,
                  "program_ir_sha256": ctx.inputs["program_ir"].sha256, "samples": timeline}
    return ToolOutput(outputs=[ProducedArtifact("simulation_result", result), ProducedArtifact("trajectory", trajectory)],
                      checks=checks, execution_mode="mock", evidence_class="MOCK")


def media_prepare(ctx):
    sim = ctx.json_input("simulation_result")
    video = ctx.inputs["simulation_video"]
    if video.media_type not in ("video/mp4", "video/quicktime") or len(video.data) < 12 or video.data[4:8] != b"ftyp":
        raise ToolError("ENGINEERING_VIDEO_REQUIRED", "Actual MP4/MOV recording is required, not a URL receipt or placeholder")
    if video.metadata.get("simulation_result_sha256") != ctx.inputs["simulation_result"].sha256:
        raise ToolError("VIDEO_PROVENANCE_MISMATCH", "Recording must be bound to this simulation result")
    duration = video.metadata.get("duration_s")
    if not _number(duration) or duration <= 0:
        raise ToolError("VIDEO_METADATA_REQUIRED", "Reviewed video duration is required")
    plan = ctx.json_input("shot_plan") if "shot_plan" in ctx.inputs else {"schema_version": "1.0.0", "shots": [{
        "shot_id": "overview", "prompt": "参考工程录屏展示机械臂取料、搬运与码垛。保持设备数量、布局和动作次序。画面标注：AI 效果展示。",
        "duration": min(30, max(4, math.ceil(duration))), "ratio": "16:9", "resolution": "720p", "review_status": "PENDING"}]}
    refs = {"schema_version": "1.0.0", "items": [{"shot_id": shot["shot_id"], "type": "video_url", "role": "reference_video",
                "url": video.metadata.get("public_url"), "duration_s": duration,
                "artifact_id": video.artifact_id, "sha256": video.sha256} for shot in plan["shots"]],
            "presentation_only": True, "source_evidence_class": sim.get("evidence_class", "PROVIDED"),
            "media_upload_required": not bool(video.metadata.get("public_url"))}
    return ToolOutput(outputs=[ProducedArtifact("shot_plan", plan), ProducedArtifact("reference_media", refs)],
                      checks=[_check("media_engineering_evidence", "UNKNOWN", "AI display is not engineering validation")])


HANDLERS = {"cad.import": cad_import, "cad.export": cad_export, "scene.validate": scene_validate,
            "program.build": program_build, "simulation.run": simulation_run, "media.prepare": media_prepare}
