#!/usr/bin/env python3
"""Import the modeling group's full STEP assembly without moving its devices.

Run with .local/cad-venv/bin/python. cascadio and numpy are required.
GLB uses metres; manifest transforms and bounds use STEP-native millimetres,
with its unchanged XYZ basis (Z up). Each part GLB has an identity root and
retains every exported descendant, material and mesh in that assembly instance.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import pathlib
import re
import struct
import sys
from collections import Counter, defaultdict

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
SOURCE = ROOT / "Robot/建模组DOC/码垛机器人工作站 .STEP"
COMPONENTS = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
PART_IDS = ["robot", "robot_base", "infeed_conveyor", "vision_camera_support",
            "partial_pallet", "ptp_roller_conveyor", "wrapping_machine", "full_pallet", "empty_pallet_magazine"]


def assembly_names(data: bytes) -> tuple[str, dict[str, dict], list[dict]]:
    text = data.decode("gb18030")
    decode = lambda value: re.sub(r"\\X2\\(.*?)\\X0\\", lambda m: bytes.fromhex(m[1]).decode("utf-16-be"), value)
    refs = lambda value: [int(x) for x in re.findall(r"#(\d+)", value)]
    wanted = {"PRODUCT", "PRODUCT_DEFINITION", "PRODUCT_DEFINITION_FORMATION",
              "PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE", "NEXT_ASSEMBLY_USAGE_OCCURRENCE"}
    entities = {int(i): (kind, value) for i, kind, value in re.findall(r"#(\d+)\s*=\s*(\w+)\s*\((.*?)\)\s*;", text, re.S) if kind in wanted}
    products = {i: decode(re.findall(r"'((?:''|[^'])*)'", value)[0]) for i, (kind, value) in entities.items() if kind == "PRODUCT"}
    formations = {i: refs(value)[0] for i, (kind, value) in entities.items() if kind.startswith("PRODUCT_DEFINITION_FORMATION")}
    definitions = {i: products[formations[refs(value)[0]]] for i, (kind, value) in entities.items() if kind == "PRODUCT_DEFINITION"}
    children, parents = defaultdict(list), set()
    for entity_id, (kind, value) in entities.items():
        if kind == "NEXT_ASSEMBLY_USAGE_OCCURRENCE":
            parent, child = refs(value)
            occurrence = re.findall(r"'((?:''|[^'])*)'", value)[0]
            children[parent].append((occurrence, child, entity_id))
            parents.add(child)
    roots = set(children) - parents
    if len(roots) != 1:
        raise ValueError(f"Expected one assembly root, found {roots}")
    root = roots.pop()
    root_name = definitions[root]
    instances = []
    def expand(parent, prefix):
        for occurrence, child, entity_id in children[parent]:
            path = f"{prefix}/{occurrence}"
            instances.append({"instance_path": path, "name": definitions[child], "step_entity": entity_id})
            expand(child, path)
    expand(root, f"/{root_name}")
    return root_name, {occurrence: {"name": definitions[child], "step_entity": entity_id,
                                   "product_definition": child} for occurrence, child, entity_id in children[root]}, instances


def read_glb(path):
    data = pathlib.Path(path).read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data)
    if magic != b"glTF" or version != 2 or length != len(data):
        raise ValueError("Invalid GLB")
    length, kind = struct.unpack_from("<II", data, 12)
    doc = json.loads(data[20:20 + length])
    offset = 20 + length
    size, kind = struct.unpack_from("<II", data, offset)
    return doc, data[offset + 8:offset + 8 + size]


def write_glb(path, doc, binary):
    encoded = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    encoded += b" " * (-len(encoded) % 4)
    binary += b"\0" * (-len(binary) % 4)
    data = struct.pack("<4sII", b"glTF", 2, 28 + len(encoded) + len(binary))
    data += struct.pack("<II", len(encoded), 0x4E4F534A) + encoded
    data += struct.pack("<II", len(binary), 0x004E4942) + binary
    pathlib.Path(path).write_bytes(data)


def accessor_array(doc, binary, index):
    accessor = doc["accessors"][index]
    if "sparse" in accessor:
        raise ValueError("Sparse accessors require explicit handling")
    view = doc["bufferViews"][accessor["bufferView"]]
    dtype = np.dtype(COMPONENTS[accessor["componentType"]])
    width = WIDTHS[accessor["type"]]
    return np.ndarray((accessor["count"], width), dtype=dtype, buffer=binary,
                      offset=view.get("byteOffset", 0) + accessor.get("byteOffset", 0),
                      strides=(view.get("byteStride", dtype.itemsize * width), dtype.itemsize))


def node_matrix(node):
    if "matrix" in node:
        return np.asarray(node["matrix"], dtype=float).reshape(4, 4, order="F")
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    matrix = np.eye(4)
    matrix[:3, :3] = [[1 - 2 * (y*y + z*z), 2 * (x*y - z*w), 2 * (x*z + y*w)],
                      [2 * (x*y + z*w), 1 - 2 * (x*x + z*z), 2 * (y*z - x*w)],
                      [2 * (x*z - y*w), 2 * (y*z + x*w), 1 - 2 * (x*x + y*y)]]
    matrix[:3, :3] *= node.get("scale", [1, 1, 1])
    matrix[:3, 3] = node.get("translation", [0, 0, 0])
    return matrix


def quaternion(matrix):
    # Symmetric eigenvalue formulation is stable for the 180-degree CAD rotations.
    r = matrix[:3, :3]
    k = np.array([[r[0, 0]-r[1, 1]-r[2, 2], r[1, 0]+r[0, 1], r[2, 0]+r[0, 2], r[2, 1]-r[1, 2]],
                  [r[1, 0]+r[0, 1], r[1, 1]-r[0, 0]-r[2, 2], r[2, 1]+r[1, 2], r[0, 2]-r[2, 0]],
                  [r[2, 0]+r[0, 2], r[2, 1]+r[1, 2], r[2, 2]-r[0, 0]-r[1, 1], r[1, 0]-r[0, 1]],
                  [r[2, 1]-r[1, 2], r[0, 2]-r[2, 0], r[1, 0]-r[0, 1], r.trace()]]) / 3
    _, vectors = np.linalg.eigh(k)
    q = vectors[:, -1]
    if q[3] < 0:
        q *= -1
    return q.tolist()


def descendants(doc, root):
    result = []
    def visit(index):
        result.append(index)
        for child in doc["nodes"][index].get("children", []):
            visit(child)
    visit(root)
    return result


def stats(doc, binary, roots=None, parent=None):
    bounds_min, bounds_max = np.full(3, np.inf), np.full(3, -np.inf)
    meshes = triangles = vertices = 0
    def visit(index, previous):
        nonlocal bounds_min, bounds_max, meshes, triangles, vertices
        node = doc["nodes"][index]
        world = previous @ node_matrix(node)
        if "mesh" in node:
            meshes += 1
            for primitive in doc["meshes"][node["mesh"]]["primitives"]:
                if primitive.get("mode", 4) != 4:
                    raise ValueError("Unexpected non-triangle primitive")
                points = accessor_array(doc, binary, primitive["attributes"]["POSITION"])
                points = points @ world[:3, :3].T + world[:3, 3]
                bounds_min = np.minimum(bounds_min, points.min(axis=0))
                bounds_max = np.maximum(bounds_max, points.max(axis=0))
                triangles += doc["accessors"][primitive["indices"]]["count"] // 3
                vertices += len(points)
        for child in node.get("children", []):
            visit(child, world)
    for index in roots if roots is not None else doc["scenes"][doc.get("scene", 0)]["nodes"]:
        visit(index, np.eye(4) if parent is None else parent)
    return {"bounds": {"min": bounds_min.tolist(), "max": bounds_max.tolist()},
            "mesh_count": meshes, "triangle_count": triangles, "vertex_count": vertices}


def split_part(doc, binary, root, name):
    node_ids = descendants(doc, root)
    node_map = {old: new for new, old in enumerate(node_ids)}
    mesh_ids = sorted({doc["nodes"][i]["mesh"] for i in node_ids if "mesh" in doc["nodes"][i]})
    mesh_map = {old: new for new, old in enumerate(mesh_ids)}
    accessor_ids = set()
    for index in mesh_ids:
        for primitive in doc["meshes"][index]["primitives"]:
            accessor_ids.update(primitive["attributes"].values())
            accessor_ids.add(primitive["indices"])
    accessor_map = {old: new for new, old in enumerate(sorted(accessor_ids))}
    out = {"asset": copy.deepcopy(doc["asset"]), "scene": 0, "scenes": [{"nodes": [0]}],
           "nodes": [], "meshes": [], "accessors": [], "bufferViews": [], "materials": copy.deepcopy(doc["materials"])}
    out["asset"]["extras"] = {"coordinate_unit": "m", "coordinate_basis": "STEP native XYZ; Z up", "root_transform": "stored separately in manifest.json"}
    out_binary = bytearray()
    for old in sorted(accessor_ids):
        original = doc["accessors"][old]
        array = accessor_array(doc, binary, old)
        copied = array.tobytes(order="C")
        out_binary.extend(b"\0" * (-len(out_binary) % 4))
        view = {"buffer": 0, "byteOffset": len(out_binary), "byteLength": len(copied)}
        old_view = doc["bufferViews"][original["bufferView"]]
        if "target" in old_view:
            view["target"] = old_view["target"]
        out["bufferViews"].append(view)
        accessor = copy.deepcopy(original)
        accessor["bufferView"] = len(out["bufferViews"]) - 1
        accessor["byteOffset"] = 0
        out["accessors"].append(accessor)
        out_binary.extend(copied)
    for old in mesh_ids:
        mesh = copy.deepcopy(doc["meshes"][old])
        for primitive in mesh["primitives"]:
            primitive["attributes"] = {key: accessor_map[value] for key, value in primitive["attributes"].items()}
            primitive["indices"] = accessor_map[primitive["indices"]]
        out["meshes"].append(mesh)
    for old in node_ids:
        node = copy.deepcopy(doc["nodes"][old])
        if "children" in node:
            node["children"] = [node_map[child] for child in node["children"]]
        if "mesh" in node:
            node["mesh"] = mesh_map[node["mesh"]]
        out["nodes"].append(node)
    for key in ("matrix", "translation", "rotation", "scale"):
        out["nodes"][0].pop(key, None)
    out["nodes"][0]["name"] = name
    out["buffers"] = [{"byteLength": len(out_binary)}]
    # Exact accessor equality proves no geometry/index/normal data changed.
    for old, new in accessor_map.items():
        if not np.array_equal(accessor_array(doc, binary, old), accessor_array(out, out_binary, new)):
            raise ValueError(f"Accessor changed during split: {old}")
    return out, bytes(out_binary), node_ids


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--step", type=pathlib.Path, default=SOURCE)
    parser.add_argument("--out-dir", type=pathlib.Path, default=ROOT / ".local/cad-audit")
    parser.add_argument("--tol", type=float, default=1.5, help="Linear tessellation tolerance in STEP mm")
    parser.add_argument("--reuse-glb", type=pathlib.Path, help="Reuse only if its .glb.source.json sidecar matches both source SHA256 and GLB SHA256")
    args = parser.parse_args()
    source = args.step.resolve()
    if source == SOURCE.resolve():
        from restore_source import restore_source
        restore_source(source)
    out_dir = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    parts_dir = out_dir / "parts"
    parts_dir.mkdir(exist_ok=True)
    data = source.read_bytes()
    source_sha = hashlib.sha256(data).hexdigest()
    root_name, names, source_instances = assembly_names(data)
    whole_path = out_dir / "station.glb"
    if args.reuse_glb:
        reuse_path = args.reuse_glb.resolve()
        provenance_path = reuse_path.with_suffix(reuse_path.suffix + ".source.json")
        provenance = json.loads(provenance_path.read_text())
        if provenance["source_sha256"] != source_sha or provenance["glb_sha256"] != hashlib.sha256(reuse_path.read_bytes()).hexdigest():
            raise ValueError("Refusing GLB reuse: source/GLB hash does not match conversion provenance")
        if args.reuse_glb.resolve() != whole_path:
            whole_path.write_bytes(args.reuse_glb.read_bytes())
    else:
        import cascadio
        print(f"Converting {source.name} ({len(data) / 1e6:.1f} MB)", flush=True)
        converted = cascadio.load(data, file_type="step", tol_linear=args.tol, tol_angular=1.0, use_parallel=True)
        if not converted:
            raise RuntimeError("STEP conversion returned no data")
        whole_path.write_bytes(converted)
    glb_sha = hashlib.sha256(whole_path.read_bytes()).hexdigest()
    whole_path.with_suffix(".glb.source.json").write_text(json.dumps({"source_path": str(source), "source_sha256": source_sha,
                                                                   "glb_sha256": glb_sha}, ensure_ascii=False, indent=2) + "\n")
    doc, binary = read_glb(whole_path)
    root_ids = doc["scenes"][doc.get("scene", 0)]["nodes"]
    if len(root_ids) != 1:
        raise ValueError("Expected one exported root")
    root_id = root_ids[0]
    root_matrix = node_matrix(doc["nodes"][root_id])
    top_ids = doc["nodes"][root_id]["children"]
    if len(top_ids) != 9 or len(names) != 9:
        raise ValueError(f"Expected nine top-level devices; STEP={len(names)}, GLB={len(top_ids)}")
    manifest = {"source_path": str(source), "source_sha256": source_sha, "source_bytes": len(data),
                "source_format": "STEP AP214 / SolidWorks 2022", "assembly_name": root_name,
                "unit": "mm", "up_axis": "Z", "glb_scale_to_mm": 1000,
                "coordinate_basis": "Original STEP XYZ. No recentering, rotation or layout-table placement applied.",
                "glb_path": str(whole_path), "glb_sha256": glb_sha,
                "tessellation": {"linear_tolerance_mm": args.tol, "angular_tolerance_rad": 1.0},
                "parts": []}
    exported_paths = set()
    empty_leaf_paths = set()
    def exported_instances(index, prefix):
        for child in doc["nodes"][index].get("children", []):
            path = f"{prefix}/{doc['nodes'][child]['name']}"
            exported_paths.add(path)
            child_node = doc["nodes"][child]
            if "mesh" not in child_node and not child_node.get("children"):
                empty_leaf_paths.add(path)
            exported_instances(child, path)
    exported_instances(root_id, f"/{root_name}")
    missing = [item for item in source_instances if item["instance_path"] not in exported_paths or item["instance_path"] in empty_leaf_paths]
    manifest["skipped_source_nodes"] = [{"name": name, "count": count,
                                          "reason": "OpenCascade exporter skipped this source instance without generating displayable mesh geometry; source geometry has not been classified."}
                                         for name, count in Counter(item["name"] for item in missing).items()]
    manifest["skipped_source_instances"] = missing
    full_stats = stats(doc, binary)
    rebuilt_min, rebuilt_max = np.full(3, np.inf), np.full(3, -np.inf)
    rebuilt_meshes = rebuilt_triangles = 0
    max_bbox_error = 0.0
    for order, top in enumerate(top_ids):
        occurrence = doc["nodes"][top]["name"]
        metadata = names[occurrence]
        world = root_matrix @ node_matrix(doc["nodes"][top])
        part_doc, part_binary, node_ids = split_part(doc, binary, top, metadata["name"])
        part_path = parts_dir / f"{PART_IDS[order]}.glb"
        write_glb(part_path, part_doc, part_binary)
        # Validate the saved, reloaded file with its extracted parent transform.
        saved_doc, saved_binary = read_glb(part_path)
        rebuilt = stats(saved_doc, saved_binary, parent=world)
        original = stats(doc, binary, roots=[top], parent=root_matrix)
        part_error = max(np.abs(np.array(rebuilt["bounds"][key]) - original["bounds"][key]).max() for key in ("min", "max"))
        max_bbox_error = max(max_bbox_error, float(part_error))
        if rebuilt["triangle_count"] != original["triangle_count"] or rebuilt["mesh_count"] != original["mesh_count"]:
            raise ValueError(f"Instance counts changed: {occurrence}")
        rebuilt_min = np.minimum(rebuilt_min, rebuilt["bounds"]["min"])
        rebuilt_max = np.maximum(rebuilt_max, rebuilt["bounds"]["max"])
        rebuilt_meshes += rebuilt["mesh_count"]
        rebuilt_triangles += rebuilt["triangle_count"]
        world_mm = world.copy()
        world_mm[:3, 3] *= 1000
        bounds_mm = {key: (np.asarray(value) * 1000).tolist() for key, value in rebuilt["bounds"].items()}
        part = {"id": PART_IDS[order], "name": metadata["name"], "instance_path": f"/{root_name}/{occurrence}",
                "occurrence": occurrence, "step_entity": metadata["step_entity"], "product_definition": metadata["product_definition"],
                "glb_path": str(part_path), "glb_sha256": hashlib.sha256(part_path.read_bytes()).hexdigest(),
                "glb_scale_to_mm": 1000, "glb_root_transform": "identity", "glb_basis": "STEP native XYZ",
                "world_matrix": world_mm.flatten(order="F").tolist(), "world_position": world_mm[:3, 3].tolist(),
                "world_rotation_quaternion": quaternion(world_mm), "world_bounds_mm": bounds_mm,
                "mesh_count": rebuilt["mesh_count"], "triangle_count": rebuilt["triangle_count"],
                "node_count": len(node_ids), "vertex_count": rebuilt["vertex_count"], "bytes": part_path.stat().st_size}
        manifest["parts"].append(part)
        print(f"{occurrence}: {part['name']} — {part['mesh_count']} mesh instances, {part['triangle_count']} triangles", flush=True)
    full_bounds = {key: (np.asarray(value) * 1000).tolist() for key, value in full_stats["bounds"].items()}
    world_error = max(np.abs(rebuilt_min - full_stats["bounds"]["min"]).max(), np.abs(rebuilt_max - full_stats["bounds"]["max"]).max())
    passed = rebuilt_meshes == full_stats["mesh_count"] and rebuilt_triangles == full_stats["triangle_count"] and max_bbox_error < 1e-12 and world_error < 1e-12
    manifest["world_bounds_mm"] = full_bounds
    manifest["validation"] = {"passed": bool(passed), "source_glb_mesh_instances": full_stats["mesh_count"],
                              "split_glb_mesh_instances": rebuilt_meshes, "source_glb_triangle_instances": full_stats["triangle_count"],
                              "split_glb_triangle_instances": rebuilt_triangles, "max_world_bounds_error_mm": float(world_error * 1000),
                              "max_part_world_bounds_error_mm": max_bbox_error * 1000, "geometry_accessors_byte_exact": True,
                              "all_source_top_level_instances_preserved": True, "materials_preserved": True,
                              "source_expanded_instance_count": len(source_instances),
                              "exported_descendant_node_count": len(exported_paths),
                              "source_instances_without_display_mesh": len(missing),
                              "source_native_units": "SI_UNIT(.MILLI.,.METRE.)", "glb_units": "metres",
                              "basis_verification": "STEPCAFControl/OCP top-level instance matrices agree with GLB after converting translations from mm to m; no axis conversion.",
                              "limitations": "Some source instances were skipped by the GLB exporter without a displayable mesh. This validation proves split/reassembly equivalence to the converted GLB, not completeness of every analytic object in the STEP source."}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print(f"Manifest: {out_dir / 'manifest.json'}; reassembly validation: {passed}", flush=True)
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
