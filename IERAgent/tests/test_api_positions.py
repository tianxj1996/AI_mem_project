"""A stale browser must not replace a new CAD scene's exported layout."""
import importlib
import json

import pytest
from fastapi.testclient import TestClient

api = importlib.import_module("ieragent.api.app")


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "OUTPUT_DIR", tmp_path)
    (tmp_path / "scene.json").write_text(json.dumps({
        "name": "modeling_doc_station",
        "constraints": {"source_sha256": "current-cad"},
        "objects": [{"id": "robot"}],
    }))
    return TestClient(api.app), tmp_path


def payload():
    return {
        "scene": "modeling_doc_station", "source_sha256": "current-cad", "count": 999,
        "objects": {"robot": {"position": [10, 20, 30], "rotation_euler_zyx_deg": [0, 0, 90]}},
    }


def test_valid_export_counts_actual_devices(client):
    http, output = client
    response = http.post("/api/save-positions", json=payload())
    assert response.status_code == 200
    saved = json.loads((output / "scene_positions.json").read_text())
    assert saved["objects"] == payload()["objects"]
    assert saved["count"] == response.json()["count"] == 1


@pytest.mark.parametrize("field,value", [("scene", "old-scene"), ("source_sha256", "old-cad")])
def test_stale_scene_cannot_overwrite_layout(client, field, value):
    http, output = client
    sentinel = b'{"original": true}'
    (output / "scene_positions.json").write_bytes(sentinel)
    stale = payload()
    stale[field] = value
    assert http.post("/api/save-positions", json=stale).status_code == 409
    assert (output / "scene_positions.json").read_bytes() == sentinel


@pytest.mark.parametrize("objects", [
    {"missing-device": {"position": [0, 0, 0], "rotation_euler_zyx_deg": [0, 0, 0]}},
    {"robot": {"position": [1, 2], "rotation_euler_zyx_deg": [0, 0, 0]}},
    {"robot": {"position": [True, 2, 3], "rotation_euler_zyx_deg": [0, 0, 0]}},
    [],
])
def test_invalid_transform_does_not_create_export(client, objects):
    http, output = client
    invalid = {**payload(), "objects": objects}
    assert http.post("/api/save-positions", json=invalid).status_code == 422
    assert not (output / "scene_positions.json").exists()
