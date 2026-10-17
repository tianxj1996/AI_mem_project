"""Failed imports and altered CAD assets must never replace the active twin."""
import hashlib
import importlib.util
import json
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("modeling_doc_builder", Path(__file__).resolve().parents[1] / "tools/build_modeling_doc_twin.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


@pytest.fixture
def source_manifest(tmp_path, monkeypatch):
    source_dir = tmp_path / "Robot/建模组DOC"
    source_dir.mkdir(parents=True)
    source = source_dir / "source.STEP"
    source.write_bytes(b"source-cad")
    monkeypatch.setattr(builder, "ROOT", tmp_path)
    monkeypatch.setattr(builder, "SOURCE_DIR", source_dir)
    manifest_path = tmp_path / "manifest.json"
    manifest = {
        "source_path": str(source), "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "unit": "mm", "up_axis": "Z",
    }
    return manifest_path, manifest, tmp_path


@pytest.mark.parametrize("validation", [{}, {"passed": False}])
def test_failed_import_does_not_publish(source_manifest, validation):
    path, manifest, root = source_manifest
    path.write_text(json.dumps({**manifest, "validation": validation}))
    with pytest.raises(ValueError, match="validation must pass"):
        builder.build(path)
    assert not (root / "output").exists()


def test_asset_modified_after_import_does_not_publish(source_manifest):
    path, manifest, root = source_manifest
    glb = root / "part.glb"
    original = b"glTF-original"
    glb.write_bytes(b"glTF-modified")
    path.write_text(json.dumps({
        **manifest, "validation": {"passed": True},
        "parts": [{"id": "robot", "glb_path": str(glb), "glb_sha256": hashlib.sha256(original).hexdigest()}],
    }))
    with pytest.raises(ValueError, match="asset changed after import"):
        builder.build(path)
    assert not (root / "output").exists()
