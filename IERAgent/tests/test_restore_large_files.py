import hashlib
import importlib.util
import json
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("restore_large", Path(__file__).resolve().parents[1] / "tools/restore_large_files.py")
restorer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(restorer)


@pytest.fixture
def archive(tmp_path):
    data = b"original source CAD and manual bytes"
    parts = []
    for index, block in enumerate((data[:10], data[10:])):
        path = tmp_path / f"part-{index}"
        path.write_bytes(block)
        parts.append({"path": path.name, "bytes": len(block), "sha256": hashlib.sha256(block).hexdigest()})
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps({"encoding": "raw-file-parts", "files": [{
        "path": "Robot/source.pdf", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "parts": parts,
    }]}))
    return tmp_path, manifest, data


def test_source_restores_losslessly_and_can_be_repeated(archive):
    root, manifest, data = archive
    assert restorer.restore(manifest, root) == 1
    assert (root / "Robot/source.pdf").read_bytes() == data
    assert restorer.restore(manifest, root) == 0


def test_corrupted_part_cannot_publish_source(archive):
    root, manifest, _ = archive
    (root / "part-0").write_bytes(b"corruption")
    with pytest.raises(ValueError, match="checksum mismatch"):
        restorer.restore(manifest, root)
    assert not (root / "Robot/source.pdf").exists()


def test_existing_source_is_never_silently_replaced(archive):
    root, manifest, _ = archive
    target = root / "Robot/source.pdf"
    target.parent.mkdir()
    target.write_bytes(b"user modification")
    with pytest.raises(ValueError, match="refusing to overwrite"):
        restorer.restore(manifest, root)
    assert target.read_bytes() == b"user modification"
