"""Input and scene validation for IERAgent Scene Builder.

Responsibilities (deterministic, no guessing):

* Validate input fragments against their JSON Schema.
* Validate the assembled scene: unique IDs, resolvable parent refs,
  legal/positive dimensions & scale, finite coordinates, source marks,
  no mock data mislabeled as real.
* Produce structured ``errors`` / ``warnings`` (never silently ignore).
"""
from __future__ import annotations

import json
import math
import pathlib
from typing import Dict, List, Tuple

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from .transforms import is_finite_vec

# Frames that are produced by forward kinematics (out of scope in Phase 1).
# A reference to them is legitimate but cannot be resolved statically.
KINEMATIC_FRAMES = {"robot_flange"}

# Sources considered trustworthy for real use.
TRUSTED_SOURCES = {"measured", "cad", "manual", "confirmed"}
UNTRUSTED_SOURCES = {"mock", "assumed"}


class ValidationResult:
    def __init__(self) -> None:
        self.errors: List[dict] = []
        self.warnings: List[dict] = []

    def error(self, code: str, message: str, **ctx) -> None:
        self.errors.append({"code": code, "message": message, **ctx})

    def warning(self, code: str, message: str, **ctx) -> None:
        self.warnings.append({"code": code, "message": message, **ctx})

    @property
    def ok(self) -> bool:
        return not self.errors

    def as_dict(self) -> dict:
        return {
            "valid": self.ok,
            "error_count": len(self.errors),
            "warning_count": len(self.warnings),
            "errors": self.errors,
            "warnings": self.warnings,
        }


def load_schema_registry(schemas_dir: pathlib.Path) -> Tuple[Dict[str, dict], Registry]:
    schemas: Dict[str, dict] = {}
    for p in sorted(schemas_dir.glob("*.json")):
        schemas[p.name] = json.loads(p.read_text(encoding="utf-8"))

    registry = Registry()
    for name, schema in schemas.items():
        registry = registry.with_resource(schema.get("$id", name), Resource.from_contents(schema))
    return schemas, registry


class InputValidator:
    """Validates input fragments against their schemas."""

    def __init__(self, schemas_dir: pathlib.Path):
        self.schemas, self.registry = load_schema_registry(schemas_dir)

    def validate(self, data: dict, schema_name: str) -> List[dict]:
        """Return a list of schema violations (empty = valid)."""
        schema = self.schemas.get(schema_name)
        if schema is None:
            return [{"path": [], "message": f"schema not found: {schema_name}"}]
        validator = Draft202012Validator(schema, registry=self.registry)
        errors = sorted(validator.iter_errors(data), key=lambda e: list(e.path))
        return [{"path": list(e.path), "message": e.message} for e in errors]


class SceneValidator:
    """Validates the assembled Scene Specification."""

    def __init__(self, scene: dict) -> None:
        self.scene = scene
        self.result = ValidationResult()

    def validate(self) -> ValidationResult:
        self._check_top_level()
        self._check_ids_unique()
        self._check_object_fields()
        self._check_parent_refs()
        self._check_world_transforms()
        self._check_source_marks()
        return self.result

    def _check_top_level(self) -> None:
        if self.scene.get("source") != "mock" and not isinstance(self.scene.get("source"), str):
            self.result.error("SCENE_SOURCE", "scene.source must be a string")
        wf = self.scene.get("world_frame") or {}
        if wf.get("id") != "world":
            self.result.error("WORLD_FRAME", "world_frame.id must be 'world'")
        if wf.get("convention") != "right_handed_z_up":
            self.result.error("WORLD_FRAME", "world_frame.convention must be 'right_handed_z_up'")

    def _check_ids_unique(self) -> None:
        seen: Dict[str, str] = {}
        for obj in self.scene.get("objects", []):
            oid = obj.get("id")
            if oid in seen:
                self.result.error("DUPLICATE_ID", f"duplicate object id: {oid}", id=oid)
            else:
                seen[oid] = "object"
        for fr in self.scene.get("frames", []):
            fid = fr.get("id")
            if fid in seen:
                self.result.error(
                    "DUPLICATE_ID", f"frame id collides with {seen[fid]}: {fid}", id=fid
                )
            else:
                seen[fid] = "frame"

    def _check_object_fields(self) -> None:
        for obj in self.scene.get("objects", []):
            oid = obj.get("id", "?")
            pos = obj.get("position")
            if not is_finite_vec(pos):
                self.result.error("BAD_COORD", f"{oid}: position is not finite [x,y,z]", id=oid)
            dims = obj.get("dimensions")
            if dims is not None:
                if not is_finite_vec(dims):
                    self.result.error("BAD_DIMENSION", f"{oid}: dimensions invalid", id=oid)
                elif any(d < 0 for d in dims):
                    self.result.error(
                        "BAD_DIMENSION", f"{oid}: dimensions must be non-negative", id=oid
                    )
            scale = obj.get("scale", [1, 1, 1])
            if not is_finite_vec(scale):
                self.result.error("BAD_SCALE", f"{oid}: scale invalid", id=oid)
            elif any(s <= 0 for s in scale):
                self.result.error("BAD_SCALE", f"{oid}: scale must be positive", id=oid)

    def _check_parent_refs(self) -> None:
        ids = {o.get("id") for o in self.scene.get("objects", [])}
        ids |= {f.get("id") for f in self.scene.get("frames", [])}
        ids.add("world")
        for obj in self.scene.get("objects", []):
            parent = obj.get("parent")
            if parent not in ids:
                if parent in KINEMATIC_FRAMES:
                    self.result.warning(
                        "KINEMATIC_PARENT",
                        f"{obj.get('id')}: parent '{parent}' requires forward kinematics "
                        "(out of Phase 1 scope); world transform is unresolved",
                        id=obj.get("id"),
                        parent=parent,
                    )
                else:
                    self.result.error(
                        "MISSING_REF",
                        f"{obj.get('id')}: parent reference '{parent}' does not exist",
                        id=obj.get("id"),
                        parent=parent,
                    )
        for fr in self.scene.get("frames", []):
            parent = fr.get("parent")
            if parent not in ids and parent not in KINEMATIC_FRAMES:
                self.result.error(
                    "MISSING_REF",
                    f"{fr.get('id')}: parent reference '{parent}' does not exist",
                    id=fr.get("id"),
                    parent=parent,
                )

    def _check_world_transforms(self) -> None:
        for obj in self.scene.get("objects", []):
            wm = obj.get("world_matrix")
            if wm is None:
                if obj.get("resolve_status") != "unresolved_kinematic":
                    self.result.error(
                        "NO_WORLD_TRANSFORM",
                        f"{obj.get('id')}: world_matrix missing without explanation",
                        id=obj.get("id"),
                    )
                continue
            if not (isinstance(wm, list) and len(wm) == 16 and all(math.isfinite(v) for v in wm)):
                self.result.error(
                    "BAD_WORLD_TRANSFORM", f"{obj.get('id')}: world_matrix invalid", id=obj.get("id")
                )

    def _check_source_marks(self) -> None:
        scene_source = self.scene.get("source")
        for obj in self.scene.get("objects", []):
            src = obj.get("source")
            if src not in TRUSTED_SOURCES | UNTRUSTED_SOURCES:
                self.result.error(
                    "BAD_SOURCE", f"{obj.get('id')}: unknown source '{src}'", id=obj.get("id")
                )
            # mock scene must not silently contain "real-looking" data
            if scene_source == "mock" and src in TRUSTED_SOURCES:
                self.result.warning(
                    "SOURCE_MISMATCH",
                    f"{obj.get('id')}: object source '{src}' inside a 'mock' scene",
                    id=obj.get("id"),
                )
            if src in UNTRUSTED_SOURCES:
                # informational: untrusted objects must be surfaced in UI
                self.result.warning(
                    "UNTRUSTED_SOURCE",
                    f"{obj.get('id')}: source '{src}' is not trusted for real use",
                    id=obj.get("id"),
                )
